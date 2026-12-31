import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { esquemaEnsayo } from './ensayo-sql.mjs';

const leer = (ruta) => readFile(new URL('../../' + ruta, import.meta.url), 'utf8');

test('mostrador ignora tope del 10 % para clientes con descuento especial (#96)', async (t) => {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(esquemaEnsayo);
  for (const [, ruta] of (await leer('INSTALACION.md')).matchAll(/^\| \d+ \| `(esquema[^`]+)` \|/gm)) {
    await db.exec(await leer(ruta));
  }
  // Idempotencia: correr #96 una segunda vez no rompe nada.
  await db.exec(await leer('esquema-descuento-especial-mostrador.sql'));

  await db.exec(`
    insert into auth.users values ('96000000-0000-4000-8000-000000000001');
    insert into perfiles (id, nombre, rol, activo)
    values ('96000000-0000-4000-8000-000000000001', 'Admin Ensayo', 'admin', true);
    select set_config('request.jwt.claim.sub', '96000000-0000-4000-8000-000000000001', false);
    insert into tasas (tasa_venta, tasa_bcv, vigente) values (40, 25, true);

    -- Cliente 1: descuento especial 20 % asignado en su ficha (ej. Jadu Joyas)
    insert into clientes (cedula, nombre, apellido, telefono) values ('96000001', 'Jadu', 'Joyas', '04120000001');
    select admin_descuento_cliente(1, 20);

    -- Cliente 2: cliente regular sin descuento
    insert into clientes (cedula, nombre, apellido, telefono) values ('96000002', 'Regular', 'Normal', '04120000002');

    -- Pieza con margen ajustado (costo alto -> piso de margen alto) y etiqueta $20 BCV
    insert into modelos (sku, nombre, categoria, costo_unitario_usd, precio_override_usd)
    values ('ESP-96', 'Pieza Especial 20', 'perfume', 10, 20);
    insert into existencias (modelo_id, ubicacion_id, cantidad) values (1, 1, 10);
  `);

  // 1. v_clientes expone descuento_especial_sin_tope para el Mostrador
  const cli = (await db.query('select id, descuento_pct, descuento_especial_sin_tope from v_clientes order by id')).rows;
  assert.equal(Number(cli[0].descuento_pct), 20);
  assert.equal(cli[0].descuento_especial_sin_tope, true);
  assert.equal(cli[1].descuento_pct, null);
  assert.equal(cli[1].descuento_especial_sin_tope, false);

  // 2. Venta automática a cliente con 20 % asignado -> exacto $16 BCV (Bs 400.00), ignorando tope 10 % y piso de margen
  const v1 = (await db.query(`
    select operar_venta_cotizada('registrar_venta', $1, $2::jsonb) as res
  `, [randomUUID(), JSON.stringify({
    p_tipo: 'detal', p_metodo: 'efectivo_bs',
    p_items: [{ modelo_id: 1, ubicacion_id: 1, cantidad: 1, precio_unitario_usd: null }],
    tasa_esperada: 25, total_esperado: 400,
    p_cliente_id: 1, p_cliente_nombre: 'Jadu', p_cliente_apellido: 'Joyas',
    p_cliente_cedula: '96000001', p_cliente_telefono: '04120000001',
    p_notas: null, p_por_verificar: false, p_pago_referencia: null,
  })])).rows[0].res;
  const item1 = (await db.query('select precio_unitario_usd, precio_unitario_bs, motivo_rebaja from venta_items where venta_id = $1', [v1])).rows[0];
  assert.equal(Number(item1.precio_unitario_usd), 16);
  assert.equal(Number(item1.precio_unitario_bs), 400);
  assert.equal(item1.motivo_rebaja, 'cliente');

  // 3. Venta con monto manual (15 % -> $17 BCV) a cliente con 20 % -> permitido sin tope 10 %
  const v2 = (await db.query(`
    select registrar_venta('detal', 'efectivo_bs',
      '[{"modelo_id":1,"ubicacion_id":1,"cantidad":1,"precio_unitario_usd":17}]'::jsonb,
      p_cliente_id => 1) as id
  `)).rows[0].id;
  const item2 = (await db.query('select precio_unitario_usd, motivo_rebaja from venta_items where venta_id = $1', [v2])).rows[0];
  assert.equal(Number(item2.precio_unitario_usd), 17);
  assert.equal(item2.motivo_rebaja, 'cliente');

  // 4. Monto manual por debajo del % asignado ($15 = 25 % para cliente de 20 %) -> rechazado
  await assert.rejects(db.query(`
    select registrar_venta('detal', 'efectivo_bs',
      '[{"modelo_id":1,"ubicacion_id":1,"cantidad":1,"precio_unitario_usd":15}]'::jsonb,
      p_cliente_id => 1)
  `), /minimo/i);

  // 5. Cliente regular sin descuento especial -> sigue respetando el tope del 10 % (no permite $16)
  await assert.rejects(db.query(`
    select registrar_venta('detal', 'efectivo_bs',
      '[{"modelo_id":1,"ubicacion_id":1,"cantidad":1,"precio_unitario_usd":16}]'::jsonb,
      p_cliente_id => 2)
  `), /minimo/i);
});
