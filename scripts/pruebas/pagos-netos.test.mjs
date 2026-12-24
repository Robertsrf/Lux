import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { esquemaEnsayo } from './ensayo-sql.mjs';

const leer = (archivo) => readFile(new URL('../../' + archivo, import.meta.url), 'utf8');
const admin = '20000000-0000-4000-8000-000000000001';
const vendedora = '20000000-0000-4000-8000-000000000002';
const carrito = (modelo, cantidad) => JSON.stringify([{ modelo_id: modelo, ubicacion_id: 1, cantidad }]);

test('pagos netos, devoluciones y reintentos sobre las migraciones de Lux', async (t) => {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(esquemaEnsayo);
  const orden = [...(await leer('INSTALACION.md')).matchAll(/^\| (\d+) \| `(esquema[^`]+)` \|/gm)];
  assert.equal(orden.filter(([, n]) => Number(n) <= 85).length, 85);
  for (const [, , archivo] of orden.filter(([, n]) => Number(n) <= 85)) await db.exec(await leer(archivo));

  const fila = async (sql, params) => (await db.query(sql, params)).rows[0];
  const valor = async (sql, params) => (await fila(sql, params)).valor;
  const como = async (uid) => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid ?? '']);
    await db.exec(uid ? 'set role authenticated' : 'set role anon');
  };
  const operar = (nombre, params, id = randomUUID()) => valor(
    'select operar_venta($1,$2,$3) as valor', [nombre, id, JSON.stringify(params)]);
  const reservar = async (items) => valor(
    "select crear_reserva($1,'Clienta','Ensayo','98765431','04120000001') as valor", [items]);
  const venta = async (items, pendiente = true) => valor(
    "select registrar_venta('detal','efectivo_bs',$1, p_cliente_id => 1, p_por_verificar => $2) as valor",
    [items, pendiente]);

  await db.exec("insert into auth.users values ('" + admin + "'), ('" + vendedora + "');");
  await db.query("insert into perfiles (id,nombre,rol,activo) values ($1,'Ensayo admin','admin',true), ($2,'Ensayo venta','vendedora',true)", [admin, vendedora]);
  await db.exec(`
    insert into tasas (tasa_venta, tasa_bcv, vigente) values (40, 25, true);
    insert into clientes (cedula,nombre,apellido,telefono,credito_dias,credito_tope_usd)
    values ('98765431','Clienta','Ensayo','04120000001',5,60);
    insert into modelos (sku,nombre,categoria,precio_override_usd,costo_unitario_usd)
    values ('ENS-1','Anillo', 'anillo',10,1),
           ('ENS-2','Collar', 'collar',10,1),
           ('ENS-3','Pulsera','pulsera',100,2);
    insert into existencias (modelo_id, ubicacion_id, cantidad) values (1,1,40),(2,1,20),(3,1,10);
  `);
  const migracion = await leer('esquema-pagos-netos.sql');
  await db.exec(migracion);
  await db.exec(migracion);
  await como(admin);

  await t.test('un pedido con dos retiros, reintento, rechazo de exceso, nueva pieza y entrega', async () => {
    const token = await reservar(carrito(1, 3));
    const { reserva_id: id } = await fila('select reserva_id from v_pedido_vendedora where token = $1', [token]);
    const abono = { p_reserva_id: id, p_metodo: 'efectivo_bs', p_monto: 625 };
    const primerId = randomUUID();
    assert.equal(Number(await operar('abonar_pedido', abono, primerId)), 5);
    assert.equal(Number(await operar('abonar_pedido', abono, primerId)), 5);
    await assert.rejects(() => operar('abonar_pedido', { ...abono,p_monto: 100 }, primerId), /otros datos/i);

    const retiro = { p_reserva_id: id, p_modelo_id: 1, p_cantidad: 1, p_motivo: 'Retiro de ensayo',
      p_devolver: true, p_metodo: 'efectivo_bs', p_monto: 125 };
    const operacion = randomUUID();
    assert.equal((await operar('quitar_de_pedido', retiro, operacion)).sobraba_bcv, 5);
    assert.equal((await operar('quitar_de_pedido', retiro, operacion)).total_usd, 20);
    await assert.rejects(() => operar('quitar_de_pedido', { ...retiro, p_monto: 375 }), /máximo disponible/i);
    assert.equal((await operar('quitar_de_pedido', { ...retiro, p_monto: 250 })).sobraba_bcv, 10);
    const despues = await fila('select pagado_bcv,verificado_bcv,falta_bcv from v_pedido_vendedora where reserva_id=$1', [id]);
    assert.deepEqual(Object.values(despues).map(Number), [10, 10, 0]);
    const pago = await fila('select id,saldo_sin_abono_bcv from v_abonos_detalle where reserva_id=$1', [id]);
    assert.equal(Number(pago.saldo_sin_abono_bcv), 25);
    await operar('editar_abono', { p_abono_id: pago.id, p_metodo: 'efectivo_bs', p_monto: 625, p_referencia: 'ENSAYO' });
    await assert.rejects(() => operar('anular_abono', { p_abono_id: pago.id }), /más dinero del que se comprobó/i);
    const { falta_bcv } = await operar('agregar_a_pedido', { p_reserva_id: id, p_modelo_id: 2, p_cantidad: 1, p_motivo: 'Agregado en ensayo' });
    assert.equal(falta_bcv, 10);
    await assert.rejects(() => operar('entregar_pedido', { p_reserva_id: id }), /todavía faltan/i);
    await operar('abonar_pedido', { ...abono, p_monto: 250 });
    assert.ok(Number(await operar('entregar_pedido', { p_reserva_id: id })) > 0);
    await db.exec('reset role');
    const caja = await fila("select count(*) as n, sum(monto_bcv) as bcv from caja_movimientos where devolucion_reserva_id=$1", [id]);
    assert.deepEqual(Object.values(caja).map(Number), [2, 15]);
    await como(admin);
  });

  await t.test('la venta por partes conserva saldo, crédito, Caja y cuadre', async () => {
    const id = await venta(carrito(1, 3));
    await operar('abonar_venta', { p_venta_id: id, p_metodo: 'efectivo_bs', p_monto: 625 });
    const retiro = (monto) => operar('quitar_de_venta', { p_venta_id: id, p_modelo_id: 1, p_cantidad: 1,
      p_motivo: 'Retiro en venta', p_devolver: true, p_metodo: 'efectivo_bs', p_monto: monto });
    assert.equal((await retiro(125)).sobraba_bcv, 5);
    assert.equal((await retiro(250)).sobraba_bcv, 10);
    const leerVenta = () => fila('select pagado_neto_bcv, verificado_neto_bcv, falta_bcv from v_ventas_por_verificar where venta_id=$1', [id]);
    assert.deepEqual(Object.values(await leerVenta()).map(Number), [10, 10, 0]);
    const cierre = (monto) => operar('admin_anular_credito', { p_venta_id: id, p_devolver: true, p_metodo: 'efectivo_bs', p_monto: monto });
    await assert.rejects(() => cierre(0), /cuánto se le devuelve/i);
    await assert.rejects(() => cierre(250.01), /máximo disponible/i);
    const stockAntes = Number(await valor('select esperado as valor from v_cuadre_dia where ubicacion_id=1'));
    await cierre(250);
    const stockDespues = Number(await valor('select esperado as valor from v_cuadre_dia where ubicacion_id=1'));
    assert.equal(stockDespues, stockAntes+1);
    await cierre(250);
    assert.equal(Number(await valor('select esperado as valor from v_cuadre_dia where ubicacion_id=1')), stockDespues);
    assert.equal(Number(await valor("select sum(bcv) as valor from admin_libro(hoy_ve(),hoy_ve()) where venta_id=$1 and signo=-1", [id])), 25);
  });

  await t.test('contado, nota de crédito, tasas y saldos después de una devolución', async () => {
    const id = await venta(carrito(1, 3), false);
    const devolver = { p_venta_id: id, p_modelo_id: 1, p_cantidad: 1, p_ubicacion_id: 1,
      p_motivo: 'Prueba de nota', p_devolver: true, p_metodo: 'efectivo_usd', p_monto: 6.25 };
    const operacion = randomUUID();
    const nota = await operar('admin_devolver_pieza', devolver, operacion);
    assert.equal(await operar('admin_devolver_pieza', devolver, operacion), nota);
    await db.exec('reset role');
    const caja = await fila('select monto_bcv,monto_usd,tasa_bcv,tasa_venta from caja_movimientos where nota_credito_id=$1', [nota]);
    assert.deepEqual(Object.values(caja).map(Number), [10, 6.25, 25, 40]);
    await como(admin);
    const saldo = await fila('select verificado_neto_bcv,falta_comprobada_bcv from v_cliente_compras where venta_id=$1', [id]);
    assert.deepEqual(Object.values(saldo).map(Number), [20, 0]);
    await assert.rejects(() => operar('admin_anular_venta', { p_venta_id: id }), /tiene piezas devueltas/i);
  });

  await t.test('abono público repetido, pago pendiente y vencimiento', async () => {
    const token = await reservar(carrito(2, 2));
    const { reserva_id: id } = await fila('select reserva_id from v_pedido_vendedora where token=$1', [token]);
    const solicitud = randomUUID();
    const datos = JSON.stringify({ p_token: token, p_metodo: 'pago_movil', p_monto: 500,
      p_referencia: 'ENSAYO-ABONO', p_fecha: await valor('select hoy_ve()::text as valor'), p_cedula: '98765431', p_telefono: '04120000001' });
    await como(null);
    await assert.rejects(() => operar('admin_anular_venta', { p_venta_id: 1 }), /permission denied/i);
    const enviar = () => valor("select reportar_pago_una_vez('reportar_abono',$1,$2) as valor", [solicitud,datos]);
    assert.deepEqual(await enviar(), await enviar());
    await como(admin);
    const verificar = await fila('select id from v_abonos_detalle where reserva_id=$1', [id]);
    assert.equal(Number(await valor('select count(*) as valor from v_abonos_detalle where reserva_id=$1', [id])), 1);
    await assert.rejects(() => operar('entregar_pedido', { p_reserva_id: id }), /sin verificar/i);
    const operacion = randomUUID();
    await operar('verificar_abono', { p_abono_id: verificar.id }, operacion);
    await operar('verificar_abono', { p_abono_id: verificar.id }, operacion);
    assert.ok(Number(await operar('entregar_pedido', { p_reserva_id: id })) > 0);

    const otro = await reservar(carrito(2, 1));
    await db.exec('reset role');
    await db.query("update reservas set expira_en = now() - interval '1 minute' where token=$1", [otro]);
    await como(null);
    assert.equal((await valor('select ver_reserva($1) as valor',[otro])).fase, 'vencido');
    await como(admin);
  });

  await t.test('cierre del pedido con pago parcial y máximo comprobado', async () => {
    const token = await reservar(carrito(2, 2));
    const { reserva_id: id } = await fila('select reserva_id from v_pedido_vendedora where token=$1', [token]);
    await operar('abonar_pedido', { p_reserva_id: id, p_metodo: 'efectivo_bs', p_monto: 250 });
    await assert.rejects(() => operar('admin_cerrar_pedido',
      { p_reserva_id: id, p_devolver: true, p_metodo: 'pago_movil', p_monto: 250.01 }), /máximo disponible/i);
    await como(vendedora);
    await assert.rejects(() => operar('admin_cerrar_pedido', { p_reserva_id: id, p_devolver: false }), /administrador/i);
    await como(admin);
    await operar('admin_cerrar_pedido', { p_reserva_id: id, p_devolver: true, p_metodo: 'pago_movil', p_monto: 250 });
    assert.equal((await valor('select ver_reserva($1) as valor', [token])).fase, 'cancelado');
  });

  await t.test('crédito con oferta rota revalida el tope y revierte la edición', async () => {
    const id = await valor("select (vender_a_credito($1, 1, 'pago_movil', p_dias => 5)->>'venta_id')::bigint as valor",
      [JSON.stringify([{ modelo_id: 1, ubicacion_id: 1, cantidad: 1 }])]);
    assert.ok(id);
    await db.exec('reset role');
    // Se congelan las dos líneas de la oferta tal como saldrían de caja.
    const codigo = await valor(`
      insert into ofertas_codigos (codigo, origen, pct, vence_en, estado, venta_id)
      values ('LUX-234567','combo',50,now()+interval '1 day','usado',$1) returning id as valor
    `, [id]);
    await db.query(`
      update venta_items set precio_unitario_usd=5, precio_unitario_bs=125,
        precio_sin_oferta_usd=10, precio_sin_oferta_bs=250,
        oferta_codigo_id=$2, motivo_sin_oferta=null
      where venta_id=$1
    `, [id,codigo]);
    await db.query(`
      insert into venta_items (venta_id,modelo_id,ubicacion_id,cantidad,precio_unitario_usd,precio_unitario_bs,
          precio_sin_oferta_usd,precio_sin_oferta_bs,oferta_codigo_id,motivo_sin_oferta,
          costo_puesto_usd_snap,costo_operativo_usd_snap)
      select $1,3,1,1,50,1250,100,2500,$2,null,2,0
    `, [id,codigo]);
    await db.query('update existencias set cantidad=cantidad-1 where modelo_id=3 and ubicacion_id=1');
    await db.query('update ventas set total_bs=1375,total_usd=34.375 where id=$1', [id]);
    await como(admin);
    await assert.rejects(() => operar('quitar_de_venta', { p_venta_id:id, p_modelo_id:1,
      p_cantidad:1, p_motivo:'Ruptura de oferta' }), /su tope es/i);
    assert.equal(Number(await valor('select falta_bcv as valor from v_credito where venta_id=$1', [id])),55);
    await operar('abonar_venta',{p_venta_id:id,p_metodo:'efectivo_bs',p_monto:1250});
    assert.equal((await operar('quitar_de_venta', { p_venta_id:id, p_modelo_id:1,
      p_cantidad:1, p_motivo:'Ruptura con pago comprobado' })).falta_bcv,50);
  });

  await t.test('apartado de revendedor limita el reembolso y anula una salida registrada', async () => {
    await db.exec('reset role');
    await db.exec(`
      insert into revendedores (nombre,usuario,clave_hash) values ('Revendedor de ensayo','rev-ensayo','huella-sintetica');
      insert into revendedor_clientes (revendedor_id,nombre) values (1,'Clienta ensayo');
      insert into apartados (revendedor_id,cliente_id,expira_en,confirmado_en,plazo_lux_en)
      values (1,1,now()+interval '1 day',now(),now()+interval '1 day');
      insert into apartado_items (apartado_id,modelo_id,cantidad,precio_lista_usd,precio_lux_usd,precio_clienta_usd)
      values (1,2,2,10,8,11);
    `);
    await como(admin);
    await operar('abonar_apartado',{p_apartado_id:1,p_metodo:'efectivo_bs',p_monto:200});
    const cerrar = {p_apartado_id:1,p_devolver:true,p_metodo:'efectivo_bs',p_monto:200};
    await assert.rejects(() => operar('admin_cerrar_apartado',{...cerrar,p_monto:201}), /máximo disponible/i);
    const operacion=randomUUID();
    await operar('admin_cerrar_apartado',cerrar,operacion);
    await operar('admin_cerrar_apartado',cerrar,operacion);
    await db.exec('reset role');
    const caja = await fila('select id,monto_bcv from caja_movimientos where devolucion_apartado_id=1');
    assert.equal(Number(caja.monto_bcv),8);
    await como(admin);
    await valor("select admin_anular_caja($1, 'Se registró por error') as valor",[caja.id]);
    assert.equal(Number(await valor('select count(*) as valor from admin_libro(hoy_ve(),hoy_ve()) where caja_id=$1',[caja.id])),0);
  });

});
