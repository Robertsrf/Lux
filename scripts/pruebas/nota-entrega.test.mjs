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
  `);
  const { id: venta } = (await db.query(`
    select registrar_venta('detal', 'efectivo_bs',
      '[{"modelo_id":1,"ubicacion_id":1,"cantidad":2}]'::jsonb,
      p_cliente_id => 1, p_extra_bs => 3000, p_extra_nota => 'Cargo de ensayo') as id
  `)).rows[0];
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
    return (await db.query('select nota_de_entrega($1, $2) as nota', [tipo, id])).rows[0].nota;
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
  assert.ok(Object.keys(notaVenta).every((clave) => !/cedula|telefono|costo|pago/.test(clave)));

  const pedido = await leer('pedido', 1);
  assert.match(pedido.referencia, /^Pedido LX-[A-F0-9]{6}$/);
  assert.equal(pedido.subtotal_lista_bcv, 60);
  assert.equal(pedido.total_bcv, 48);
  assert.equal(pedido.total_bs, null);
  assert.equal(pedido.lineas[0].foto, 'ensayo-grande.webp');
  assert.equal(pedido.lineas[0].unitario_bcv, 24);
  const anterior = await leer('pedido', 2);
  assert.equal(anterior.total_bcv, null);
  assert.equal(anterior.lineas[0].lista_bcv, null);
  assert.equal(anterior.lineas[0].unitario_bcv, null);

  await como(admin);
  const revendedor = await leer('revendedor', 1);
  assert.equal(revendedor.destinatario, 'Joyería de ensayo');
  assert.equal(revendedor.subtotal_lista_bcv, 60);
  assert.equal(revendedor.total_bcv, 48);
  assert.equal(revendedor.lineas.length, 1);
  assert.equal(revendedor.lineas[0].unitario_bcv, 16);
  await assert.rejects(leer('pedido', 9700), /no está disponible/);
});
