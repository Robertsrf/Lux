import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { esquemaEnsayo } from './ensayo-sql.mjs';

const leer = (p) => readFile(new URL('../../' + p, import.meta.url), 'utf8');

test('cierre, conteo y selección del catálogo con el esquema de ensayo', async (t) => {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  t.after(() => db.close());
  const valor = async (sql, params) => (await db.query(sql, params)).rows[0]?.valor;
  await db.exec(esquemaEnsayo);
  const orden = [...(await leer('INSTALACION.md')).matchAll(/^\| (\d+) \| \x60(esquema[^\x60]+)\x60 \|/gm)];
  for (const [, , archivo] of orden) await db.exec(await leer(archivo));
  await db.exec(await leer('esquema-conteos-reintentables.sql'));
  await db.exec(await leer('esquema-seleccion-publica.sql'));
  const uid = randomUUID();
  await db.query('insert into auth.users values($1)', [uid]);
  await db.query("insert into perfiles(id,nombre,rol,activo) values($1,'Encargada de ensayo','vendedora',true)", [uid]);
  await db.exec("update ubicaciones set activo=true, cuenta_en_cuadre=true where id=1; update ubicaciones set cuenta_en_cuadre=false where id=2;");
  await db.exec("insert into tasas(tasa_venta,tasa_bcv,vigente) values(40,25,true);");
  await db.exec("insert into modelos(sku,nombre,categoria,costo_unitario_usd,precio_override_usd,creado_en) values ('ENS-1','Nuevo','anillo',1,15,now()),('ENS-2','Clásico','anillo',1,10,now()-interval '40 days'),('ENS-3','Agotado','anillo',1,10,now());");
  await db.exec('insert into existencias(modelo_id,ubicacion_id,cantidad) values(1,1,9),(2,1,20);');
  const ejecutar = (tipo, id, datos) => valor('select guardar_conteo_una_vez($1,$2,$3) valor', [tipo, id, datos]);

  await t.test('el cierre se recupera por ubicación y el conteo semanal espera autorización', async () => {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid]);
    await db.exec('set role authenticated;');
    const id = randomUUID();
    const datos = { p_ubicacion_id: 1, p_contado: 29, p_notas: null };
    const cierre = await ejecutar('cerrar_dia', id, datos);
    assert.equal(await ejecutar('cerrar_dia', id, datos), cierre);
    await assert.rejects(ejecutar('cerrar_dia', id, { ...datos, p_contado: 27 }));
    await assert.rejects(ejecutar('cerrar_dia', randomUUID(), { ...datos, p_ubicacion_id: 2 }), /ubicación no pertenece/);

    const semanal = { p_ubicacion_id: 1, p_detalle: [{ modelo_id: 1, contada: 8, vista: 9 }], p_notas: null };
    const intento = randomUUID();
    const resultado = await ejecutar('registrar_conteo', intento, semanal);
    assert.equal(resultado.con_diferencia, 1);
    assert.deepEqual(await ejecutar('registrar_conteo', intento, semanal), resultado);
    await db.exec('reset role;');
    assert.equal(await valor('select count(*)::int valor from conteos'), 2);
    assert.equal(await valor('select cantidad valor from existencias where modelo_id=1 and ubicacion_id=1'), 9);
  });

  await t.test('rechaza al público y a una encargada pausada', async () => {
    const datos = { p_ubicacion_id: 1, p_contado: 29 };
    await db.exec('set role anon;');
    await assert.rejects(ejecutar('cerrar_dia', randomUUID(), datos), { code: '42501' });
    await db.exec('reset role;');
    await db.query('update perfiles set activo=false where id=$1', [uid]);
    await db.exec('set role authenticated;');
    await assert.rejects(ejecutar('cerrar_dia', randomUUID(), datos), /personal activo/);
    await db.exec('reset role;');
  });

  await t.test('las novedades y compras muestran solo familias disponibles y devuelven solo IDs', async () => {
    await db.query(
      'insert into ventas(usuario_id,metodo,tasa_venta_usada,tasa_bcv_usada,por_verificar,anulada) values ' +
      "($1,'efectivo_bs',40,25,false,false),($1,'efectivo_bs',40,25,false,false)," +
      "($1,'efectivo_bs',40,25,true,false),($1,'efectivo_bs',40,25,false,true)",
      [uid],
    );
    const insertarLinea = 'insert into venta_items(venta_id,modelo_id,ubicacion_id,cantidad,precio_unitario_usd,precio_unitario_bs,costo_puesto_usd_snap';
    await db.exec(insertarLinea + ') values (1,2,1,1,10,250,1),(2,2,1,1,10,250,1),(3,1,1,1,15,375,1),(4,1,1,1,15,375,1)');
    const seleccion = () => valor('select seleccion_publica_catalogo() valor');
    await db.exec('set role anon;');
    assert.deepEqual(await seleccion(), { novedades: [1], preferidas: [2] });
    await db.exec('reset role;');
    await db.query("insert into ventas(usuario_id,metodo,tasa_venta_usada,tasa_bcv_usada,devolucion_de) values($1,'efectivo_bs',40,25,2)", [uid]);
    await db.exec(insertarLinea + ',devuelve_item_id) values (5,2,1,-1,10,250,1,2)');
    assert.deepEqual(await seleccion(), { novedades: [1], preferidas: [] });
  });
});
