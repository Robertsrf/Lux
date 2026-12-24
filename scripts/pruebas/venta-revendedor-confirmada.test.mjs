import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { esquemaEnsayo } from './ensayo-sql.mjs';

const leer = (ruta) => readFile(new URL('../../' + ruta, import.meta.url), 'utf8');

test('revendedor confirma ventas de stock propio, de Lux y mixtas', async (t) => {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(esquemaEnsayo);
  for (const [, ruta] of (await leer('INSTALACION.md')).matchAll(/^\| \d+ \| `(esquema[^`]+)` \|/gm)) {
    await db.exec(await leer(ruta));
  }
  await db.exec(await leer('esquema-ventas-confirmadas-revendedor.sql'));
  await db.exec(`
    insert into auth.users values ('95000000-0000-4000-8000-000000000001');
    insert into perfiles (id,nombre,rol,activo)
    values ('95000000-0000-4000-8000-000000000001','Admin de ensayo','admin',true);
    select set_config('request.jwt.claim.sub','95000000-0000-4000-8000-000000000001', false);
    insert into tasas(tasa_venta,tasa_bcv,vigente) values (40,25,true);
    insert into clientes(cedula,nombre,apellido,telefono) values ('95000001','Cuenta','Ensayo','04120000001');
    insert into revendedores(nombre,usuario,clave_hash,cliente_id,dias_credito,tope_manual_usd)
    values ('Ensayo RV','ensayo-rv','fixture-sin-inicio',1,5,500),
           ('Otro RV','otro-rv','otro-fixture',null,null,500);
    insert into modelos(sku,nombre,categoria,costo_unitario_usd,precio_override_usd)
    values ('ENS-95','Collar de ensayo','collar',1,20), ('ENS-96','Arete de ensayo','arete',1,20);
    insert into existencias(modelo_id,ubicacion_id,cantidad) values (1,1,5), (2,1,2);
    select vender_para_inventario('detal','efectivo_bs',
           '[{"modelo_id":1,"ubicacion_id":1,"cantidad":2}]',p_cliente_id=>1);
  `);
  const sesion = randomUUID();
  const otraSesion = randomUUID();
  await db.query(`insert into revendedor_sesiones(token_hash,revendedor_id,expira_en)
    values (encode(sha256(convert_to($1,'UTF8')),'hex'),1,now()+interval '1 day'),
           (encode(sha256(convert_to($2,'UTF8')),'hex'),2,now()+interval '1 day')`, [sesion, otraSesion]);
  const valor = async (sql, params) => (await db.query(sql, params)).rows[0]?.valor;
  const vender = (d, solicitud = randomUUID(), quien = sesion) =>
    valor('select rv_vender_confirmado($1,$2,$3) valor', [quien, solicitud, d]);
  const datos = (modelo, cantidad, lux, monto) => ({
    items: [{ modelo_id: modelo, cantidad }], cedula: null, nombre: 'Clienta',
    apellido: null, telefono: '04120000002', total_usd: 20.10 * cantidad,
    lux_usd: lux, tasa_bcv: 25, tasa_venta: 40,
    pago: { metodo: 'efectivo_bs', monto, referencia: null },
  });

  const inicio = await valor('select rv_resumen($1) valor', [sesion]);
  assert.equal(inicio.abiertos, 0);
  assert.equal(await valor("select disponible valor from rv_catalogo_publico('ensayo-rv') where id=1"), 5);
  await assert.rejects(vender(datos(1, 1, 0, 502.50), randomUUID(), 'invalida'), { code: '28000' });
  await assert.rejects(vender({ ...datos(1, 1, 0, 502.50), tasa_bcv: 24 }), { code: 'LUX01' });
  await assert.rejects(vender({ ...datos(1, 1, 0, 502.50), lux_usd: 16 }), { code: 'LUX01' });
  assert.equal(await valor('select count(*)::int valor from apartados'), 0);

  assert.equal((await valor('select rv_mi_inventario($1) valor', [sesion]))[0].libre, 2);
  const propia = datos(1, 1, 0, 502.50);
  const solicitud = randomUUID();
  await db.exec('set role anon');
  const a = await vender(propia, solicitud);
  assert.deepEqual(await vender(propia, solicitud), a);
  await assert.rejects(vender({ ...propia, nombre: 'Cambio' }, solicitud));
  const cliente = await valor("select (rv_clientes($1)->0->>'id')::bigint valor", [sesion]);
  await assert.rejects(vender({ ...propia, cliente_id: cliente }, randomUUID(), otraSesion), /clienta/i);
  await db.exec('reset role');
  assert.equal(a.lux_usd, 0);
  assert.equal(a.fase, 'entregado');
  assert.equal(await valor('select count(*)::int valor from apartado_abonos where apartado_id=$1', [a.id]), 1);
  assert.equal((await valor('select rv_ver_apartado($1) valor', [a.token])).pagado_neto_usd, 20.1);

  const mixta = await vender(datos(1, 2, 16, 500));
  assert.equal(mixta.fase, 'por_pagar_lux');
  assert.equal(mixta.lux_usd, 16);
  const partes = (await db.query('select de_su_inventario, cantidad from apartado_items where apartado_id=$1 order by de_su_inventario desc', [mixta.id])).rows;
  assert.deepEqual(partes, [{ de_su_inventario: true, cantidad: 1 }, { de_su_inventario: false, cantidad: 1 }]);
  const panel = await valor('select rv_apartados($1) valor', [sesion]);
  assert.equal(panel.find((p) => p.id === mixta.id).falta_usd, 20.2);
  assert.equal((await valor('select rv_resumen($1) valor', [sesion])).credito_usd, 20.2);

  const stockPropio = (await valor('select rv_mi_inventario($1) valor', [sesion]))[0];
  assert.equal(stockPropio.libre, 0);
  assert.equal(stockPropio.apartadas, 1);
  assert.equal(await valor('select rv_fijar_precios($1,$2) valor',
    [sesion, JSON.stringify([{ modelo_id: 1, precio_usd: 25 }])]), 1);
  assert.equal(Number(await valor("select precio_usd valor from rv_catalogo_publico('ensayo-rv') where id=1")), 25);
  await assert.rejects(vender({ ...propia, pago: null, lux_usd: 16 }), { code: 'LUX01' });

  const deLux = await vender(datos(2, 1, 16, 502.50));
  assert.equal(deLux.fase, 'por_pagar_lux');
  const pago = await valor("select rv_pagar_lux($1,$2,'pago_movil',400,'95000001',current_date) valor", [sesion, deLux.id]);
  assert.equal(pago.fase, 'en_revision');
  const venta = await valor('select aprobar_apartado($1) valor', [deLux.id]);
  assert.ok(Number(venta) > 0);
  await valor('select marcar_entregado($1) valor', [deLux.id]);
  assert.equal((await valor('select rv_ver_apartado($1) valor', [deLux.token])).fase, 'entregado');
});
