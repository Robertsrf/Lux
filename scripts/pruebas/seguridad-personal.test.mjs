import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const raiz = new URL('../../', import.meta.url);
const leer = (archivo) => readFile(new URL(archivo, raiz), 'utf8');
const roles = {
  anonimo: null,
  sinPerfil: '10000000-0000-4000-8000-000000000001',
  vendedora: '10000000-0000-4000-8000-000000000002',
  pausada: '10000000-0000-4000-8000-000000000003',
  admin: '10000000-0000-4000-8000-000000000004',
};

const esquemaEnsayo = `
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create schema storage;
  create schema extensions;
  create extension pgcrypto with schema extensions;
  set search_path = public, extensions;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  create table storage.buckets (id text primary key, name text not null, public boolean not null);
  create table storage.objects (id uuid default gen_random_uuid() primary key, bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant usage on schema auth, storage, extensions to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

async function como(db, uid, probar) {
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}`);
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid ?? '']);
    await probar();
  } finally {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
  }
}

async function sembrar(db) {
  for (const [nombre, id] of Object.entries(roles)) {
    if (id === null) continue;
    await db.query('insert into auth.users values ($1)', [id]);
    if (nombre !== 'sinPerfil') {
      await db.query('insert into perfiles (id, nombre, rol, activo) values ($1, $2, $3, $4)',
        [id, nombre, nombre === 'admin' ? 'admin' : 'vendedora', nombre !== 'pausada']);
    }
  }
  await db.exec(`
    insert into tasas (tasa_venta, tasa_bcv, vigente) values (30, 25, false), (40, 35, true);
    insert into clientes (cedula, nombre, apellido, telefono) values ('98765431','Clienta','Ensayo','04120000001');
    insert into modelos (sku, nombre, categoria, precio_override_usd, costo_unitario_usd)
    values ('ENSAYO-1', 'Anillo de ensayo', 'anillo', 20, 4);
    insert into existencias (modelo_id, ubicacion_id, cantidad) values (1, 1, 10);
    insert into storage.objects (bucket_id, name) values ('fotos', 'ensayo.webp');
  `);
}

test('seguridad #85 sobre la instalación completa de Lux', async (t) => {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(esquemaEnsayo);
  const orden = [...(await leer('INSTALACION.md')).matchAll(/^\| (\d+) \| `(esquema[^\x60]+)` \|/gm)];
  const antes = orden.filter(([, numero]) => Number(numero) < 85);
  assert.equal(antes.length, 84);
  for (const [, , archivo] of antes) await db.exec(await leer(archivo));
  await sembrar(db);

  const fila = async (sql, parametros) => (await db.query(sql, parametros)).rows[0];
  const contar = async (relacion) => Number((await fila(`select count(*) from ${relacion}`)).count);
  const sinFilas = async (relacion) => {
    try {
      assert.equal(await contar(relacion), 0, relacion);
    } catch (error) {
      assert.equal(error.code, '42501', relacion + ': ' + error.message);
    }
  };

  const ventaDirecta = `select has_table_privilege(current_user, 'public.ventas', 'INSERT') as inserta`;
  await t.test('permiso efectivo #84 antes de migrar', async () => {
    await como(db, roles.sinPerfil, async () => {
      assert.equal((await fila(ventaDirecta)).inserta, true);
      assert.equal(await contar('clientes'), 1);
      assert.equal(await contar('v_clientes'), 1);
    });
  });

  const migracion = await leer('esquema-personal-activo.sql');
  await db.exec(migracion);
  await db.exec(migracion);

  const items = JSON.stringify([{ modelo_id: 1, cantidad: 1 }]);
  const presupuesto = 'select cotizar_pedido($1::jsonb) as cotizacion';
  let token;
  await t.test('compra pública con cotización, reserva y consulta por token', async () => {
    await como(db, null, async () => {
      assert.equal(await contar('v_disponible_publico'), 1);
      assert.equal(await contar('v_tipos_producto'), 4);
      assert.equal(await contar('tasas'), 1);
      const { cotizacion } = await fila(presupuesto, [items]);
      assert.equal(Number(cotizacion.total_usd), 20);
      ({ token } = await fila(`
        select crear_reserva($1::jsonb,'Clienta','Ensayo','98765431','04120000001') as token
      `, [items]));
      const { pedido } = await fila('select ver_reserva($1) as pedido', [token]);
      assert.equal(pedido.items.length, 1);
      assert.equal(pedido.items[0].nombre, 'Anillo de ensayo');
      await assert.rejects(() => fila('select ver_reserva(gen_random_uuid()) as pedido'), /esa reserva no existe/i);
      assert.equal(Number((await fila('select disponible from v_disponible_publico')).disponible), 9);
      await fila(`
        select reportar_abono($1, 'pago_movil', 350, 'ENSAYO', current_date, '98765431', '04120000001')
      `, [token]);
      assert.ok((await fila('select rv_programa() as programa')).programa.escalera.length > 0);
    });
  });

  const registrarVenta = `select registrar_venta('detal', 'efectivo_bs', $1::jsonb) as venta`;
  const lineaMostrador = JSON.stringify([{ modelo_id: 1, ubicacion_id: 1, cantidad: 1 }]);
  for (const [nombre, uid] of Object.entries(roles)) {
    const personal = nombre === 'vendedora' || nombre === 'admin';
    await t.test(`permisos efectivos de ${nombre}`, async () => {
      await como(db, uid, async () => {
        if (uid) assert.equal((await fila('select es_personal() as personal')).personal, personal);
        for (const privilegio of ['INSERT', 'UPDATE', 'DELETE']) {
          const { tabla, columnas } = await fila(`
            select has_table_privilege(current_user, 'public.ventas', $1) as tabla,
                   case when $1 <> 'DELETE' then has_any_column_privilege(current_user,'public.ventas',$1) else false end as columnas
          `, [privilegio]);
          assert.equal(tabla, false, privilegio);
          assert.equal(columnas, false, privilegio + ' por columna');
        }
        assert.equal((await fila("select has_table_privilege(current_user,'clientes','TRUNCATE') as permitido")).permitido, false);
        assert.equal((await fila("select has_schema_privilege(current_user,'lux_interno','USAGE') as permitido")).permitido, false);

        assert.equal(await contar('v_disponible_publico'), 1);
        assert.equal(await contar('storage.objects'), 1);
        assert.equal((await fila('select ver_reserva($1) as pedido', [token])).pedido.items.length, 1);
        const internas = ['clientes', 'reservas', 'reserva_items', 'v_clientes', 'v_pedido_vendedora', 'v_catalogo_venta',
          'v_venta_ubicacion', 'v_cuadre_dia', 'v_cliente_compras', 'v_tasas', 'v_abonos', 'v_abonos_detalle'];
        if (personal) {
          for (const relacion of internas.filter((v) => v !== 'v_cliente_compras' && v !== 'v_abonos')) {
            assert.ok(await contar(relacion) > 0, relacion);
          }
          assert.ok(Number((await fila('select precio_minimo_usd from v_catalogo_venta')).precio_minimo_usd) > 0);
          const { venta } = await fila(registrarVenta, [lineaMostrador]);
          assert.ok(Number(venta) > 0);
          assert.ok(Number((await fila('select cerrar_dia(1, 8) as id')).id) > 0);
          assert.equal(await contar('v_catalogo_admin'), nombre === 'admin' ? 1 : 0);
          assert.equal(await contar('v_credito'), 0);
          assert.equal((await fila('select count(*) from meta_vendedora()')).count, 1);
          if (nombre === 'vendedora') await fila('select verificar_abono(1)');
        } else {
          for (const relacion of [...internas, 'v_catalogo_admin', 'v_venta_items_venta', 'v_credito', 'v_tablero_dia']) {
            await sinFilas(relacion);
          }
          assert.equal(await contar('tasas'), 1);
          if (nombre === 'pausada') {
            assert.equal((await fila('select activo from perfiles')).activo, false);
            assert.equal((await db.query('update perfiles set activo = true returning id')).rows.length, 0);
          }
          await assert.rejects(() => fila(registrarVenta, [lineaMostrador]), /permission denied|perfil|iniciar sesi/i);
          await assert.rejects(() => fila('select cerrar_dia(1, 8)'), /permission denied|iniciar sesi/i);
          await assert.rejects(() => fila('select verificar_abono(1)'), /permission denied|perfil activo/i);
          if (uid) assert.equal((await fila('select count(*) from meta_vendedora()')).count, 0);
        }
        if (nombre === 'admin') {
          await fila("select vender_a_credito($1::jsonb, 1, 'efectivo_bs', p_dias => 5)", [lineaMostrador]);
          assert.equal(await contar('v_credito'), 1);
          await db.exec("insert into storage.objects (bucket_id, name) values ('fotos','subida.webp')");
          await db.exec("update storage.objects set name='editada.webp' where name='subida.webp'");
          await db.exec("delete from storage.objects where name='editada.webp'");
        } else {
          await assert.rejects(() => db.exec("insert into storage.objects (bucket_id,name) values ('fotos','subida.webp')"),
            { code: '42501' });
          assert.equal((await db.query("update storage.objects set name='otro.webp' returning id")).rows.length, 0);
          assert.equal((await db.query('delete from storage.objects returning id')).rows.length, 0);
        }
      });
    });
  }

  await t.test('una venta a crédito existe y solo administración la ve en v_credito', async () => {
    for (const uid of [roles.sinPerfil, roles.vendedora, roles.pausada, roles.anonimo]) {
      await como(db, uid, () => sinFilas('v_credito'));
    }
  });

  const estado = await fila('select count(*) as ventas, (select cantidad from existencias) as stock from ventas');
  assert.equal(estado.ventas, 3);
  assert.equal(estado.stock, 7);
});
