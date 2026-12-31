import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFile } from 'node:fs/promises';
import { esquemaEnsayo } from './ensayo-sql.mjs';

test('nota de entrega usa los importes guardados y requiere personal activo', async (t) => {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  t.after(() => db.close());
  const raiz = new URL('../../', import.meta.url);
  const instalacion = await readFile(new URL('INSTALACION.md', raiz), 'utf8');
  const orden = Array.from(instalacion.matchAll(/^\| \d+ \| `(esquema[\w-]*\.sql)` \|/gm), ([, archivo]) => archivo);
  assert.ok(orden.includes('esquema-nota-entrega.sql'));
  await db.exec(esquemaEnsayo);
  for (const archivo of orden) await db.exec(await readFile(new URL(archivo, raiz), 'utf8'));

  const admin = '97000000-0000-4000-8000-000000000001';
  const vendedora = '97000000-0000-4000-8000-000000000002';
  const pausada = '97000000-0000-4000-8000-000000000003';
  const sinPerfil = '97000000-0000-4000-8000-000000000004';
  await db.query('insert into auth.users values ($1), ($2), ($3), ($4)', [admin, vendedora, pausada, sinPerfil]);
  await db.query(`insert into perfiles (id, nombre, rol, activo) values
    ($1, 'Administrador', 'admin', true), ($2, 'Vendedora', 'vendedora', true),
    ($3, 'Pausada', 'vendedora', false)`, [admin, vendedora, pausada]);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [admin]);
  await db.exec(`
    insert into clientes (cedula, nombre, apellido, telefono, descuento_pct)
    values ('97000001', 'Clienta', 'Ensayo', '04120000001', 20);
    insert into tasas (tasa_venta, tasa_bcv, vigente) values (1200, 1000, true);
    insert into modelos (sku, nombre, categoria, costo_unitario_usd, precio_override_usd, foto_thumb_path, foto_path)
    values ('NOTA-1', 'Collar de ensayo', 'collar', 2, 20, 'ensayo-thumb.webp', null),
           ('NOTA-2', 'Anillo de ensayo', 'anillo', 2, 30, null, 'ensayo-grande.webp');
    insert into existencias (modelo_id, ubicacion_id, cantidad) values (1, 1, 10);
    insert into reservas (cliente_nombre, cliente_apellido, expira_en, piezas, subtotal_usd, total_usd)
    values ('Clienta', 'Pedido', now() + interval '1 hour', 2, 60, 48),
           ('Clienta', 'Pedido anterior', now() + interval '1 hour', 1, null, null);
    insert into reserva_items (reserva_id, modelo_id, cantidad, precio_lista_usd, precio_usd)
    values (1, 2, 2, 30, 24), (2, 1, 1, null, null);
    insert into revendedores (nombre, usuario, clave_hash) values ('Joyería de ensayo', 'ensayo', 'prueba-nota');
    insert into revendedor_clientes (revendedor_id, nombre) values (1, 'Clienta del revendedor');
    insert into apartados (revendedor_id, cliente_id, expira_en, confirmado_en)
    values (1, 1, now() + interval '1 hour', now());
    insert into apartado_items (apartado_id, modelo_id, cantidad, precio_lista_usd, precio_lux_usd, precio_clienta_usd, de_su_inventario)
    values (1, 1, 3, 20, 16, 25, false), (1, 2, 1, 30, 0, 37, true);
    insert into abonos (reserva_id, apartado_id, fecha, pago_fecha, metodo, monto_bs, monto_usd, monto_bcv,
                        tasa_bcv, tasa_venta, verificado_en, anulado_en, pago_cedula, pago_telefono)
    values (1, null, '2026-12-23 19:00+00', '2026-12-21', 'binance', 15000, 12, 15,
            1000, 1250, '2026-12-23 20:00+00', null, '97000001', '04120000001'),
           (1, null, '2026-12-25 02:00+00', null, 'pago_movil', 7000, null, 5,
            1400, 1600, null, null, null, null),
           (1, null, '2026-12-25 02:30+00', null, 'pago_movil', 5600, null, 4,
            1400, 1600, null, '2026-12-25 14:00+00', null, null),
           (null, 1, '2026-12-24 14:00+00', null, 'efectivo_bs', 16000, null, 16,
            1000, 1200, '2026-12-24 14:00+00', null, null, null);
  `);
  const { id: venta } = (await db.query(`
    select registrar_venta('detal', 'efectivo_bs',
      '[{"modelo_id":1,"ubicacion_id":1,"cantidad":2}]'::jsonb,
      p_cliente_id => 1, p_extra_bs => 3000, p_extra_nota => 'Cargo de ensayo') as id
  `)).rows[0];
  const { id: ventaPendiente } = (await db.query(`
    select registrar_venta('detal', 'transferencia',
      '[{"modelo_id":1,"ubicacion_id":1,"cantidad":3}]'::jsonb,
      p_cliente_id => 1, p_por_verificar => true) as id
  `)).rows[0];
  await db.query("select lux_interno.anotar_devolucion($1, null, null, null, 'Reintegro de ensayo', 'efectivo_bs', 5000, 5)", [venta]);
  await db.exec(`
    update tasas set vigente = false;
    insert into tasas (tasa_venta, tasa_bcv, vigente) values (1600, 1400, true);
    update modelos set precio_override_usd = 50;
  `);

  async function como(uid) {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid ?? '']);
    await db.exec(uid ? 'set role authenticated' : 'set role anon');
  }
  async function leer(tipo, id) {
    return (await db.query('select nota_de_entrega_con_abonos($1, $2) as nota', [tipo, id])).rows[0].nota;
  }

  for (const uid of [null, sinPerfil, pausada]) {
    await como(uid);
    await assert.rejects(leer('venta', venta), { code: '42501' });
  }
  await como(vendedora);
  const notaVenta = await leer('venta', venta);
  assert.equal(notaVenta.referencia, `Venta #${venta}`);
  assert.equal(notaVenta.destinatario, 'Clienta Ensayo');
  assert.equal(notaVenta.subtotal_lista_bcv, 40);
  assert.equal(notaVenta.total_bcv, 35);
  assert.equal(notaVenta.total_bs, 35000);
  assert.equal(notaVenta.extra_bcv, 3);
  assert.deepEqual(notaVenta.lineas, [{
    nombre: 'Collar de ensayo', sku: 'NOTA-1', variante: null, foto: 'ensayo-thumb.webp',
    cantidad: 2, lista_bcv: 20, unitario_bcv: 16,
  }]);
  assert.ok(Object.keys(notaVenta).every((clave) => !/cedula|telefono|costo/.test(clave)));
  assert.deepEqual(notaVenta.abonos, []);
  assert.equal(notaVenta.pagado_neto_bcv, 30);
  assert.equal(notaVenta.devuelto_bcv, 5);
  assert.equal(notaVenta.saldo_bcv, 0);
  assert.equal((await leer('venta', ventaPendiente)).saldo_bcv, 48);

  const pedido = await leer('pedido', 1);
  assert.match(pedido.referencia, /^Pedido LX-[A-F0-9]{6}$/);
  assert.equal(pedido.subtotal_lista_bcv, 60);
  assert.equal(pedido.total_bcv, 48);
  assert.equal(pedido.total_bs, null);
  assert.equal(pedido.lineas[0].foto, 'ensayo-grande.webp');
  assert.equal(pedido.lineas[0].unitario_bcv, 24);
  assert.deepEqual(pedido.abonos, [
    { fecha: '2026-12-21', metodo: 'binance', monto_bs: 15000, monto_usd: 12, monto_bcv: 15,
      tasa_bcv: 1000, tasa_venta: 1250, verificado: true },
    { fecha: '2026-12-24', metodo: 'pago_movil', monto_bs: 7000, monto_usd: null, monto_bcv: 5,
      tasa_bcv: 1400, tasa_venta: 1600, verificado: false },
  ]);
  assert.equal(pedido.pagado_neto_bcv, 15);
  assert.equal(pedido.abonos_por_verificar_bcv, 5);
  assert.equal(pedido.saldo_bcv, 33);
  const anterior = await leer('pedido', 2);
  assert.equal(anterior.total_bcv, null);
  assert.equal(anterior.lineas[0].lista_bcv, null);
  assert.equal(anterior.lineas[0].unitario_bcv, null);
  assert.equal(anterior.saldo_bcv, null);

  await como(admin);
  const revendedor = await leer('revendedor', 1);
  assert.equal(revendedor.destinatario, 'Joyería de ensayo');
  assert.equal(revendedor.subtotal_lista_bcv, 60);
  assert.equal(revendedor.total_bcv, 48);
  assert.equal(revendedor.lineas.length, 1);
  assert.equal(revendedor.lineas[0].unitario_bcv, 16);
  assert.equal(revendedor.abonos[0].monto_bcv, 16);
  assert.equal(revendedor.saldo_bcv, 32);
  await assert.rejects(leer('pedido', 9700), /no está disponible/);

  await db.exec('reset role');
  await db.query('update ventas set pago_parcial=true where id=$1', [ventaPendiente]);
  await db.query('update reservas set venta_id=$1 where id=1', [ventaPendiente]);
  await db.query('update abonos set venta_id=$1 where reserva_id=1', [ventaPendiente]);
  await como(vendedora);
  const entregada = await leer('venta', ventaPendiente);
  assert.deepEqual(entregada.abonos, pedido.abonos);
  assert.equal(entregada.saldo_bcv, pedido.saldo_bcv);
});
