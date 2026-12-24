import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { esquemaEnsayo } from './ensayo-sql.mjs';

const leer = (p) => readFile(new URL('../../' + p, import.meta.url), 'utf8');

test('cotizar y confirmar en el mismo contrato de precios, piezas y plazos', async (t) => {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  t.after(() => db.close());
  const valor = async (sql, params) => (await db.query(sql, params)).rows[0]?.valor;
  await db.exec(esquemaEnsayo);
  const orden = [...(await leer('INSTALACION.md')).matchAll(/^\| (\d+) \| \x60(esquema[^\x60]+)\x60 \|/gm)];
  for (const [, , archivo] of orden) await db.exec(await leer(archivo));
  await db.exec(await leer('esquema-cotizacion-confirmada.sql'));
  await db.exec(
    "insert into tasas(tasa_venta,tasa_bcv,vigente) values(40,25,true);" +
    "insert into tramos_mayoreo(min_piezas,descuento_pct,activo) values(6,5,true) on conflict(min_piezas) do update set descuento_pct=5,activo=true;" +
    "insert into modelos(sku,nombre,categoria,armado,variante,costo_unitario_usd,precio_override_usd) values" +
    "('ENS-1','Collar','collar',null,'45 cm',1,50),('ENS-2','Base excluida','reloj','base',null,1,50)," +
    "('ENS-3','Dije','dije','dije',null,1,25),('ENS-4','Base','cadena','base',null,1,50)," +
    "('ENS-5','Última','anillo',null,'7',1,50);" +
    "insert into existencias(modelo_id,ubicacion_id,cantidad) values(1,1,15),(2,1,4),(3,1,4),(4,1,4),(5,1,1);" +
    "insert into revendedores(nombre,usuario,clave_hash,dias_credito) values ('Ensayo','ensayo-91','fixture-sin-clave',5);"
  );
  const items = (...pares) => pares.map(([modelo_id, cantidad]) => ({ modelo_id, cantidad }));
  const quote = (i) => valor('select cotizacion_reserva($1) valor', [JSON.stringify(i)]);
  const apartar = (solicitud, d) => valor('select confirmar_pedido_cotizado($1,$2) valor', [solicitud, JSON.stringify(d)]);
  const cliente = { nombre: 'Ensayo', apellido: 'Lux', cedula: '91000001', telefono: '04120000001', entrega: 'tienda' };

  await t.test('una base de reloj no habilita descuento para un dije', async () => {
    const i = items([1, 6], [2, 1], [3, 1]);
    const q = await quote(i);
    assert.equal(q.piezas, 6);
    assert.equal(q.lineas.find((x) => x.modelo_id === 3).precio_usd, 25);
    assert.ok((await quote(items([1, 5], [4, 1], [3, 1]))).lineas.find((x) => x.modelo_id === 3).precio_usd < 25);
    const id = randomUUID();
    const token = await apartar(id, { ...cliente, items: i, cotizacion: q });
    assert.equal(await apartar(id, { ...cliente, items: i, cotizacion: q }), token);
    assert.equal(await valor('select total_usd::float valor from reservas where token=$1', [token]), q.total_usd);
  });

  await t.test('rechaza cambio de tasa, precio, condiciones y falta de stock', async () => {
    const i = items([5, 1]);
    const q = await quote(i);
    const reservar = (cotizacion) => apartar(randomUUID(), { ...cliente, items: i, cotizacion });
    await db.exec('update tasas set tasa_bcv=26 where vigente');
    await assert.rejects(reservar(q), { code: 'LUX01' });
    const q2 = await quote(i);
    await db.exec("update modelos set variante='8' where id=5");
    await assert.rejects(reservar(q2), { code: 'LUX01' });
    const q3 = await quote(i);
    await db.exec("update configuracion set valor=41 where clave='apartado_inicial_pct'");
    await assert.rejects(reservar(q3), { code: 'LUX01' });
    await reservar(await quote(i));
    await assert.rejects(quote(i), /disponible/);
    await db.exec("update reservas set expira_en=now()-interval '1 minute' where id=(select max(id) from reservas)");
    assert.equal((await quote(i)).lineas[0].cantidad, 1);
  });


  await t.test('el código compite con el tramo, congela el descuento y rechaza una cotización vencida', async () => {
    await db.exec(`
      update configuracion set valor=1 where clave='ofertas_encendidas';
      update configuracion set valor=3 where clave='oferta_dias_validez';
      update configuracion set valor=20 where clave='oferta_codigos_dia_max';
      insert into ofertas_codigos(codigo,origen,pct,vence_en)
      values ('LUX-234567','casa',12,now()+interval '1 day');
      insert into ofertas_codigo_items(codigo_id,modelo_id,cantidad,precio_lista_usd,precio_oferta_usd)
      values (1,1,1,50,44);
    `);
    const i = items([1, 6], [2, 1]);
    const codigos = ['LUX-234567'];
    const cotizar = () => valor('select cotizacion_reserva($1,$2) valor', [JSON.stringify(i),codigos]);
    const q = await cotizar();
    assert.equal(q.lineas.find((l) => l.oferta_codigo).precio_usd, 44);
    assert.equal(q.lineas.find((l) => l.oferta_codigo).precio_sin_oferta_usd, 47.5);
    const nueva = { ...cliente, cedula: '91000003', telefono: '04120000003', items: i, codigos, cotizacion: q };
    await db.exec("update ofertas_codigos set vence_en=now()-interval '1 minute' where id=1");
    await assert.rejects(apartar(randomUUID(), nueva), { code: 'LUX01' });
    await db.exec("update ofertas_codigos set vence_en=now()+interval '1 day' where id=1");
    const token = await apartar(randomUUID(), nueva);
    assert.equal(await valor('select total_usd::float valor from reservas where token=$1', [token]), q.total_usd);
    assert.equal(await valor("select estado valor from ofertas_codigos where id=1"), 'tomado');
  });

  await t.test('revendedor congela su oferta y no publica su precio interno', async () => {
    const i = items([5, 1]);
    const cotizar = () => valor("select rv_cotizar_apartado('ensayo-91',$1) valor", [JSON.stringify(i)]);
    const q = await cotizar();
    assert.equal(q.inicial_pct, 41);
    assert.equal(q.dias_credito, 5);
    assert.deepEqual(Object.keys(q.lineas[0]).sort(), ['cantidad', 'modelo_id', 'precio', 'variante']);
    const datos = { ...cliente, usuario: 'ensayo-91', items: i, cotizacion: q };
    const confirmar = (solicitud, d) => valor('select rv_confirmar_apartado_cotizado($1,$2) valor', [solicitud, JSON.stringify(d)]);
    await db.exec('update revendedores set dias_credito=null where id=1');
    await assert.rejects(confirmar(randomUUID(), datos), { code: 'LUX01' });
    assert.equal(await valor('select count(*)::int valor from apartados'), 0);
    assert.equal(await valor('select count(*)::int valor from revendedor_clientes'), 0);
    const id = randomUUID();
    datos.cotizacion = await cotizar();
    assert.equal(datos.cotizacion.inicial_pct, 100);
    const token = await confirmar(id, datos);
    assert.equal(await confirmar(id, datos), token);
    await assert.rejects(cotizar(), /disponibles/);
  });
  await t.test('mostrador: rechaza una diferencia de precio y mantiene una sola venta al reintentar', async () => {
    const id = '91000000-0000-4000-8000-000000000001';
    await db.query('insert into auth.users values($1)', [id]);
    await db.query("insert into perfiles(id,nombre,rol,activo) values($1,'Admin de ensayo','admin',true)",[id]);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    const d = { p_tipo: 'detal', p_metodo: 'efectivo_bs', p_items: [{ modelo_id: 1, ubicacion_id: 1, cantidad: 1 }],
      total_esperado: 1299, tasa_esperada: 26 };
    const cobrar = (sol, datos) => valor("select operar_venta_cotizada('registrar_venta',$1,$2) valor", [sol, datos]);
    const solicitud = randomUUID();
    await assert.rejects(cobrar(solicitud, d), { code: 'LUX01' });
    assert.equal(await valor('select count(*)::int valor from ventas'), 0);
    d.total_esperado = 1300;
    const venta = await cobrar(solicitud, d);
    assert.equal(await cobrar(solicitud, d), venta);
    assert.equal(await valor('select count(*)::int valor from ventas'), 1);
    const cuentas = await valor('select admin_dinero_periodo(hoy_ve(),hoy_ve(),true) valor');
    assert.ok(cuentas.lineas.some((l) => l.venta_id === venta));
    assert.equal(cuentas.contabilidad.facturado_bcv, 50);
    await db.query(`
      insert into caja_movimientos(tipo,fecha,categoria,concepto,metodo,monto_bs,monto_bcv,tasa_bcv,tasa_venta,registrado_por)
      select 'salida',hoy_ve(),'alquiler','Gasto de ensayo ' || g,'efectivo_bs',26,1,26,40,$1
        from generate_series(1,1001) g
    `, [id]);
    const volumen = await valor('select admin_dinero_periodo(hoy_ve(),hoy_ve(),true) valor');
    assert.equal(volumen.libro.filter((l) => l.caja_id !== null).length, 1001);
    assert.equal(volumen.contabilidad.gastos_registrados_bcv, 1001);
  });

});
