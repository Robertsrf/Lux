import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { esquemaEnsayo } from './ensayo-sql.mjs';

const leer = (p) => readFile(new URL('../../' + p, import.meta.url), 'utf8');
const admin = '90000000-0000-4000-8000-000000000001';
const vendedora = '90000000-0000-4000-8000-000000000002';
const sesion = 'sesion-sintetica-test-90-' + 'a'.repeat(20);
const ajena = 'sesion-sintetica-test-90-' + 'b'.repeat(20);

test('devoluciones propias y conciliación de tesorería sobre las 90 migraciones', async (t) => {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(esquemaEnsayo);
  const orden = [...(await leer('INSTALACION.md')).matchAll(/^\| (\d+) \| `(esquema[^`]+)` \|/gm)];
  assert.equal(orden.filter(([, n]) => Number(n) <= 90).length, 90);
  for (const [, n, p] of orden) {
    if (Number(n) > 88) break;
    await db.exec(await leer(p));
  }
  const fila = async (sql, args) => (await db.query(sql, args)).rows[0];
  const valor = async (sql, args) => (await fila(sql, args)).valor;
  const como = async (id, rol) => {
    await db.exec('reset role');
    await fila("select set_config('request.jwt.claim.sub',$1,false)", [id]);
    if (rol) await db.exec('set role ' + rol);
  };

  await db.query("insert into auth.users values($1),($2)", [admin, vendedora]);
  await db.query("insert into perfiles(id,nombre,rol,activo) values($1,'Ensayo admin','admin',true),($2,'Ensayo mostrador','vendedora',true)", [admin, vendedora]);
  await db.exec(`
    insert into tasas(tasa_venta,tasa_bcv,vigente,creado_en) values(40,25,true,now()-interval '3 days');
    insert into modelos(sku,nombre,categoria,costo_unitario_usd,precio_override_usd)
    values ('ENS-NUEVO','Collar','collar',5,30),('ENS-ANTIGUO','Anillo','anillo',3,20);
    insert into existencias(modelo_id,ubicacion_id,cantidad) values(1,1,10),(2,1,3);
    insert into clientes(cedula,nombre,apellido,telefono) values('95034517','Ensayo','Revendedor','04120000003');
    insert into revendedores(nombre,usuario,clave_hash,cliente_id)
    select 'Ensayo Revendedor','ensayo-cuentas','fixture-sin-clave',id from clientes where cedula='95034517';
    insert into revendedores(nombre,usuario,clave_hash)
    values ('Otro revendedor','ensayo-otro','fixture-otra-clave');
    insert into lotes(codigo,fecha_llegada,tasa_binance_compra,costo_mercancia_usd)
    values('ENS-CAPITAL',hoy_ve()-2,40,100);
  `);
  await db.query(`insert into revendedor_sesiones(token_hash,revendedor_id,expira_en)
    values (encode(sha256(convert_to($1,'UTF8')),'hex'),1,now()+interval '1 day'),
           (encode(sha256(convert_to($2,'UTF8')),'hex'),2,now()+interval '1 day')`, [sesion,ajena]);
  await como(admin);
  const compra = (modelo, cantidad) => valor("select vender_para_inventario('detal','efectivo_bs',$1,p_cliente_id=>1) as valor",
    [JSON.stringify([{ modelo_id: modelo, ubicacion_id: 1, cantidad }])]);
  await compra(2,1);
  for (const n of [89,90,89,90]) await db.exec(await leer(orden.find(([, i]) => Number(i)===n)[2]));

  await t.test('devuelve la última capa propia sin tocar Lux ni registrar dinero dos veces', async () => {
    const apertura = await fila('select cantidad,costo_unitario_bcv from lux_interno.capas_rv where apertura and modelo_id=2');
    assert.deepEqual(apertura,{ cantidad:1,costo_unitario_bcv:null });
    await compra(1,2);
    await db.exec("update modelos set precio_override_usd=40 where id=1; insert into revendedor_precios(revendedor_id,modelo_id,precio_usd) values(1,1,50)");
    await compra(1,3);
    await como('', 'anon');
    const pedido = await valor("select rv_vender($1,$2,'95034518','Ensayo','Clienta','04120000004',$3) as valor",
      [sesion,JSON.stringify([{ modelo_id:1,cantidad:3 }]),JSON.stringify({ metodo:'efectivo_bs',monto:3750 })]);
    assert.equal(pedido.fase,'entregado');
    let pedidos = await valor('select rv_apartados($1) as valor',[sesion]);
    const pedidoOriginal = pedidos.find((p) => p.id===pedido.id);
    const item = pedidoOriginal.items[0].item_id;
    assert.equal(pedidoOriginal.total_usd,150);
    const devolver = (s,c,n) => valor("select rv_devolver_de_su_inventario($1,$2,$3,$4,'Ensayo devolución',$5) as valor",
      [s,pedido.id,item,c,n]);
    await assert.rejects(() => devolver(ajena,1,randomUUID()),/No encuentro ese pedido/);
    const solicitud = randomUUID();
    const respuesta = await devolver(sesion,1,solicitud);
    assert.deepEqual(await devolver(sesion,1,solicitud),respuesta);
    await assert.rejects(() => devolver(sesion,2,solicitud),/otros datos/);
    await assert.rejects(() => devolver(sesion,3,randomUUID()),/Quedan 2/);
    pedidos = await valor('select rv_apartados($1) as valor',[sesion]);
    const pedidoNeto = pedidos.find((p) => p.id===pedido.id);
    assert.equal(pedidoNeto.items[0].devueltas,1);
    assert.equal(pedidoNeto.total_usd,100);
    assert.equal(pedidoNeto.saldo_a_favor_usd,50);
    const publico = await valor('select rv_ver_apartado($1) as valor',[pedidoNeto.token]);
    assert.equal(publico.total_usd,100);
    const reembolsoId = randomUUID();
    const reembolsar = (monto,solicitud) => valor("select rv_registrar_reembolso_propio($1,$2,'efectivo_bs',$3,'Comprobante de prueba',$4) as valor",
      [sesion,pedido.id,monto,solicitud]);
    await assert.rejects(() => reembolsar(1260,randomUUID()),/supera/);
    assert.equal(await reembolsar(1250,reembolsoId),await reembolsar(1250,reembolsoId));
    await assert.rejects(() => reembolsar(5,randomUUID()),/no tiene saldo/);
    const pagado = (await valor('select rv_apartados($1) as valor',[sesion])).find((p) => p.id===pedido.id);
    assert.equal(pagado.saldo_a_favor_usd,0);
    assert.equal(pagado.reembolsado_usd,50);
    assert.equal(pagado.falta_usd,0);

    await assert.rejects(() => fila('select * from lux_interno.capas_rv'), /permission denied/i);
    await como(admin);
    assert.equal(await valor('select cantidad as valor from existencias where modelo_id=1 and ubicacion_id=1'),5);
    assert.equal(await valor('select tiene as valor from rv_inventario(1) where modelo_id=1'),3);
    const rastro = await fila(`select c.costo_unitario_bcv,c.cantidad
      from lux_interno.asignaciones_stock_rv a join lux_interno.capas_rv c on c.id=a.capa_id
      where a.devolucion_id=$1`,[respuesta.id]);
    assert.deepEqual(Object.values(rastro).map(Number),[40,3]);
    assert.equal(await valor('select count(*)::integer as valor from apartado_abonos where apartado_id=$1',[pedido.id]),1);
  });

  await t.test('dos desembolsos se cruzan con una partida una vez y el corte conserva su diferencia', async () => {
    await como(admin);
    const { id: lote } = await fila("select id from lotes where codigo='ENS-CAPITAL'");
    const id1 = await valor("select admin_anotar_caja('salida',hoy_ve()-1,'mercancia','Cuota uno','efectivo_bs',2000,'Cuota 1') as valor");
    const id2 = await valor("select admin_anotar_caja('salida',hoy_ve(),'mercancia','Cuota dos','efectivo_bs',2000,'Cuota 2') as valor");
    const aplicar = (id,importe,ref) => fila("select admin_aplicar_pago_capital($1,$2,null,'mercancia',$3,$4)",[id,lote,importe,ref]);
    await aplicar(id1,50,'Factura 1');
    await aplicar(id1,50,'Factura 1');
    assert.equal(Number(await valor('select por_aplicar as valor from lux_interno.capital_por_pagar where lote_id=$1',[lote])),50);
    await assert.rejects(() => aplicar(id2,51,'Factura 1'), /supera/);
    await aplicar(id2,50,'Factura 1');
    assert.equal(Number(await valor('select por_aplicar as valor from lux_interno.capital_por_pagar where lote_id=$1',[lote])),0);
    const libro = await fila("select count(*)::integer as pagos,sum(bs) as bs,sum(bcv) as bcv from admin_libro(null,hoy_ve(),null) where tipo='lote_mercancia' and lote_id=$1",[lote]);
    assert.deepEqual(Object.values(libro).map(Number),[2,4000,160]);
    const mes = await valor('select sum(lotes_bcv) as valor from admin_reinvertido_periodo(hoy_ve()-2,hoy_ve())');
    assert.equal(Number(mes),160);

    const bs = await valor("select admin_abrir_cuenta_tesoreria('Gaveta Bs','bs') as valor");
    const usd = await valor("select admin_abrir_cuenta_tesoreria('Gaveta dólares','binance') as valor");
    await fila("select admin_anotar_corte_tesoreria($1,hoy_ve()-2,8000,'Corte inicial')",[bs]);
    await fila("select admin_anotar_corte_tesoreria($1,hoy_ve()-1,5900,'Extracto día anterior')",[bs]);
    await fila("select admin_asignar_movimiento_tesoreria($1,'anotado',$2)",[bs,id1]);
    await fila("select admin_asignar_movimiento_tesoreria($1,'anotado',$2)",[bs,id1]);
    await assert.rejects(() => fila("select admin_asignar_movimiento_tesoreria($1,'anotado',$2)",[usd,id2]), /moneda de la cuenta/);
    await fila("select admin_asignar_movimiento_tesoreria($1,'anotado',$2)",[bs,id2]);
    const resumen = await valor('select admin_conciliacion_tesoreria(hoy_ve()-2,hoy_ve()) as valor');
    const gaveta = resumen.cuentas.find((c) => c.id===Number(bs));
    assert.equal(gaveta.saldo_corte,5900);
    assert.equal(gaveta.neto,-2000);
    assert.equal(gaveta.saldo_segun_registro,3900);
    assert.equal(gaveta.diferencia_corte,-100);
    assert.equal(resumen.cuentas.find((c) => c.id===Number(usd)).saldo_segun_registro,null);

    await assert.rejects(() => fila('update lotes set costo_mercancia_usd=90 where id=$1',[lote]), /debajo/);
    await fila("update lotes set notas='Revisión de comprobantes' where id=$1",[lote]);
    await fila("select admin_desvincular_tesoreria('capital','anotado',$1,'Corregir comprobante')",[id2]);
    await fila("select admin_desvincular_tesoreria('cuenta','anotado',$1,'Reasignar a esta cuenta')",[id2]);
    assert.equal(await valor('select count(*)::integer as valor from lux_interno.correcciones_tesoreria'),2);
    assert.equal(Number(await valor('select por_aplicar as valor from lux_interno.capital_por_pagar where lote_id=$1',[lote])),50);
    await aplicar(id2,50,'Factura 2');
    await fila("select admin_asignar_movimiento_tesoreria($1,'anotado',$2)",[bs,id2]);

    await como(admin,'authenticated');
    assert.ok(await fila('select * from v_recuperacion'));
    await como(vendedora,'authenticated');
    assert.equal(await fila('select * from v_recuperacion'), undefined);
    await fila('select * from v_abonos_detalle limit 1');
    await assert.rejects(() => fila('select * from lux_interno.recuperacion'), /permission denied/);
    await assert.rejects(() => fila('select admin_conciliacion_tesoreria(null,null)'), /administrador/);
    await assert.rejects(() => aplicar(id1,50,'Factura 1'), /administrador/);
  });
});
