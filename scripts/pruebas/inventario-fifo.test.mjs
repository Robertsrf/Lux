import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { esquemaEnsayo } from './ensayo-sql.mjs';

const leer = (archivo) => readFile(new URL('../../' + archivo, import.meta.url), 'utf8');

test('FIFO por variante y ubicación conserva el costo de la reposición y devolución', async (t) => {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(esquemaEnsayo);
  const orden = [...(await leer('INSTALACION.md')).matchAll(/^\| (\d+) \| `(esquema[^`]+)` \|/gm)];
  for (const [, nro, archivo] of orden.filter(([, nro]) => Number(nro) <= 86)) await db.exec(await leer(archivo));
  await db.exec(`
    insert into auth.users values ('45000000-0000-4000-8000-000000000001');
    insert into perfiles (id,nombre,rol,activo) values ('45000000-0000-4000-8000-000000000001','Ensayo','admin',true);
    insert into tasas (tasa_venta,tasa_bcv,vigente) values (40,25,true);
    insert into lotes (codigo, fecha_llegada, tasa_binance_compra, en_camino, costo_mercancia_usd)
    values ('ENS-A',hoy_ve(),40,true,20), ('ENS-B',hoy_ve(),40,true,60);
    insert into modelos (sku,nombre,categoria,precio_override_usd,costo_unitario_usd,lote_id)
    select 'FIFO-1','Collar','collar',60,10,id from lotes where codigo='ENS-A';
    insert into modelos (sku,nombre,categoria,precio_override_usd,costo_unitario_usd)
    values ('APERTURA','Anillo anterior','anillo',60,50);
    insert into existencias(modelo_id,ubicacion_id,cantidad) values (2,1,2),(2,2,1);
    insert into configuracion(clave,valor) values ('empaque_por_pieza_usd',1)
    on conflict(clave) do update set valor=1;
    select set_config('request.jwt.claim.sub','45000000-0000-4000-8000-000000000001',false);
  `);
  const fila = async (sql, params) => (await db.query(sql, params)).rows[0];
  const recibir = async (codigo, unidades, costo) => {
    const { id } = await fila('select id from v_lotes_admin where codigo=$1',[codigo]);
    const lineas = [{ ubicacion_id: 1, cantidad: unidades, costo_compra_usd: costo, comprobante: codigo }];
    await fila('select admin_guardar_por_llegar($1,1,$2)', [id,JSON.stringify(lineas)]);
    const recibidas = JSON.stringify([{ modelo_id: 1, ubicacion_id: 1, cantidad: unidades }]);
    const resultado = await fila('select admin_liberar_lote($1,$2) as recepcion', [id, recibidas]);
    assert.deepEqual(await fila('select admin_liberar_lote($1,$2) as recepcion', [id, recibidas]), resultado);
    return resultado;
  };
  const comprobar = async () => {
    await recibir('ENS-A',2,10);
    await recibir('ENS-B',3,20);
    const { id: venta } = await fila(`select registrar_venta('detal','efectivo_bs',
      '[{"modelo_id":1,"ubicacion_id":1,"cantidad":3}]') as id`);
    const { costo } = await fila('select costo_fifo_usd_snap as costo from venta_items where venta_id=$1',[venta]);
    assert.equal(Number(costo),40);
    const { empaque_bcv_snap: empaque } = await fila('select empaque_bcv_snap from venta_items where venta_id=$1',[venta]);
    assert.equal(Number(empaque),1);
    const { contribucion_usd: contribucion } = await fila('select contribucion_usd from v_ventas_por_dia where dia=hoy_ve()');
    assert.equal(Number(contribucion),113);
    await db.exec("update configuracion set valor=2 where clave='empaque_por_pieza_usd'");
    assert.equal(Number((await fila('select contribucion_usd from v_ventas_por_dia where dia=hoy_ve()')).contribucion_usd),113);
    await fila('select admin_guardar_modelo(1,$1,$2,null,1,10,p_existencias=>$3,p_precio_override_usd=>60)',
      ['Collar con ficha nueva','collar',JSON.stringify([{ ubicacion_id: 1, cantidad: 5 }])]);
    assert.equal(Number((await fila('select cantidad from existencias where modelo_id=1 and ubicacion_id=1')).cantidad),2);
    await assert.rejects(() => fila('select admin_guardar_modelo(1,$1,$2,null,1,10,p_existencias=>$3,p_precio_override_usd=>60)',
      ['Collar','collar',JSON.stringify([{ ubicacion_id: 1, cantidad: 4, cantidad_anterior: 5 }])]), /cambiaron/);
    const { id: nota } = await fila("select operar_venta('admin_devolver_pieza',$1,$2) as id",[randomUUID(),
      JSON.stringify({ p_venta_id: venta, p_modelo_id: 1, p_cantidad: 1, p_ubicacion_id: 1, p_devolver: false,
        p_motivo: 'Ensayo', p_empaque_reutilizable: true })]);
    const { costo: devuelto } = await fila('select costo_fifo_usd_snap as costo from venta_items where venta_id=$1',[nota]);
    assert.equal(Number(devuelto),20);
    const saldo = await fila('select fisico, costo_fisico_binance from v_stock_fifo_admin where modelo_id=1');
    assert.deepEqual(Object.values(saldo).map(Number),[3,60]);
    const acumulado = await fila('select contribucion_usd from v_ventas_por_dia where dia=hoy_ve()');
    assert.equal(Number(acumulado.contribucion_usd),86);
    const piezas = await fila('select sum(te_dejo_bcv) as bcv from admin_cuentas_lineas(hoy_ve(),hoy_ve())');
    const mes = await fila("select bcv from admin_cuentas_meses(hoy_ve(),hoy_ve()) where concepto='te_dejo'");
    assert.equal(Number(piezas.bcv),86);
    assert.equal(Number(mes.bcv),86);
    await fila('select mover_existencia(1,1,2,1)');
    assert.equal(Number((await fila('select cantidad from existencias where modelo_id=1 and ubicacion_id=2')).cantidad),1);
    assert.equal(Number((await fila('select costo_fisico_binance from v_stock_fifo_admin where modelo_id=1')).costo_fisico_binance),60);
    const apertura = await fila('select fisico, fisico_sin_costo, valor_legado_binance from v_stock_fifo_admin where modelo_id=2');
    assert.deepEqual(Object.values(apertura).map(Number),[3,3,150]);
  };

  const sql = await leer('esquema-inventario-fifo.sql');
  await db.exec(sql);
  await db.exec(sql);
  const cuentas = await leer("esquema-cuentas-historicas.sql");
  try { await db.exec(cuentas); } catch (error) {
    const i = Number(error.position ?? 1) - 1;
    throw new Error(error.message + "\n" + cuentas.slice(Math.max(0, i - 100), i + 100));
  }
  await db.exec(cuentas);
  await comprobar();

  await t.test('el saldo anterior tiene signo propio y caja redondea por hecho', async () => {
    await db.exec(`
      insert into caja_movimientos(tipo,fecha,categoria,concepto,metodo,monto_bs,monto_bcv,tasa_bcv,tasa_venta,registrado_por)
      values ('entrada',hoy_ve()-1,'aporte','Aporte de prueba','efectivo_bs',1000,10,100,100,auth.uid()),
             ('salida',hoy_ve()-1,'otro_gasto','Salida de prueba','efectivo_bs',2000,5,400,2000/9.0,auth.uid()),
             ('entrada',hoy_ve(),'aporte','Centavo de prueba','efectivo_bs',0.01,0.005,2,2,auth.uid()),
             ('entrada',hoy_ve(),'aporte','Centavo de prueba','efectivo_bs',0.01,0.005,2,2,auth.uid());
    `);
    const anterior = await fila("select signo,bs,binance,bcv from admin_libro(hoy_ve(),hoy_ve(),false) where tipo='saldo_anterior'");
    assert.deepEqual(Object.values(anterior).map(Number),[1,-1000,1,5]);
    const centavos = await fila("select sum(bcv) as total from admin_libro(hoy_ve(),hoy_ve(),false) where tipo='aporte'");
    assert.equal(Number(centavos.total),0.02);
    const { resultado } = await fila("select admin_resumen_cuentas(hoy_ve(),hoy_ve()) as resultado");
    assert.equal(resultado.aportado_bcv,0.02);
    const pendiente = await fila(`select registrar_venta('detal','efectivo_bs',
      '[{"modelo_id":2,"ubicacion_id":1,"cantidad":1}]',p_por_verificar=>true) as id`);
    const { resultado: conPendiente } = await fila('select admin_resumen_cuentas(hoy_ve(),hoy_ve()) as resultado');
    assert.equal(conPendiente.pendiente_bcv,60);
    assert.equal(conPendiente.caja_registrada_bcv,resultado.caja_registrada_bcv);
    assert.equal(Number((await fila('select count(*) as n from admin_libro(hoy_ve(),hoy_ve()) where venta_id=$1',[pendiente.id])).n),0);
    const saldo = await fila("select sum(signo*bcv) as bcv from admin_libro(null,hoy_ve(),null)");
    const flujo = await fila("select bcv from admin_flujo() where concepto='dinero'");
    assert.equal(Number(flujo.bcv),Number(saldo.bcv));
  });
  await t.test('una compra para el revendedor y su devolución mantienen la misma capa de Lux', async () => {
    await db.exec(`
      insert into clientes(cedula,nombre,apellido,telefono) values ('97654321','Ensayo','Revendedor','04120000003');
      insert into revendedores(nombre,usuario,clave_hash,cliente_id)
      select 'Ensayo Revendedor','ensayo-rv','fixture-sin-sesion',id from clientes where cedula='97654321';
    `);
    const { id: transferida } = await fila("select vender_para_inventario('detal','efectivo_bs',$1,p_cliente_id=>1) as id",
      [JSON.stringify([{ modelo_id:1, ubicacion_id:2, cantidad:1 }])]);
    const salida = await fila('select cantidad,adquisicion_unitaria_bcv,costo_lux_unitario_binance,lote_id from v_traspasos_fifo_revendedor where venta_id=$1',
      [transferida]);
    assert.deepEqual(Object.values(salida).map(Number),[1,60,20,2]);
    assert.equal(Number((await fila('select tiene from rv_inventario(1) where modelo_id=1')).tiene),1);
    const { id: nota } = await fila("select admin_devolver_pieza($1,1,1,2,false,null,null,'Ensayo de traslado') as id",[transferida]);
    const devuelta = await fila('select cantidad,costo_lux_unitario_binance,lote_id from v_traspasos_fifo_revendedor where venta_id=$1',[nota]);
    assert.deepEqual(Object.values(devuelta).map(Number),[-1,20,2]);
    assert.equal(Number((await fila('select tiene from rv_inventario(1) where modelo_id=1')).tiene),0);
  });

  await t.test('las equivalencias documentadas sobreviven cambios de tasa y el rol de venta no ve costos', async () => {
    await fila("select admin_documentar_compra_lote(1,hoy_ve(),25,'Compra A')");
    await db.exec('update tasas set vigente=false; insert into tasas(tasa_venta,tasa_bcv,vigente) values(50,200,true)');
    const { bcv } = await fila("select bcv from admin_libro(null,hoy_ve()) where tipo='lote_mercancia' and lote_id=1");
    assert.equal(Number(bcv),32);
    const sinTasa = await fila("select bcv,binance from admin_libro(null,hoy_ve()) where tipo='lote_mercancia' and lote_id=2");
    assert.equal(sinTasa.bcv,null);
    assert.equal(Number(sinTasa.binance),60);
    assert.equal(Number((await fila('select lotes_bcv from admin_reinvertido_periodo(hoy_ve(),hoy_ve())')).lotes_bcv),32);
    assert.equal(await fila('select mes from admin_reinvertido_periodo(hoy_ve()-1,hoy_ve()-1)'), undefined);
    const inventario = await fila('select piezas_sin_costo from v_valor_inventario');
    assert.equal(Number(inventario.piezas_sin_costo),2);
    await db.exec(`
      insert into auth.users values ('45000000-0000-4000-8000-000000000002');
      insert into perfiles(id,nombre,rol,activo) values ('45000000-0000-4000-8000-000000000002','Mostrador','vendedora',true);
      select set_config('request.jwt.claim.sub','45000000-0000-4000-8000-000000000002',false);
      set role authenticated;
    `);
    assert.equal(await fila('select * from v_stock_fifo_admin limit 1'),undefined);
    await assert.rejects(() => fila('select admin_resumen_cuentas()'),/solo un administrador/i);
    assert.ok(await fila('select * from v_venta_ubicacion limit 1'));
    await db.exec('reset role');
  });
});
