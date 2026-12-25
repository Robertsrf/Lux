#!/usr/bin/env node
/**
 * Lux by Emory — comprobar que las puertas siguen cerradas.
 *
 *   npm run verificar
 *
 * POR QUÉ EXISTE
 * La regla que manda en este sistema es una sola: la vendedora no puede ver
 * un número de costo, y no basta con esconderlo de la pantalla — no debe
 * poder sacarlo ni consultando la base directamente.
 *
 * Esa regla la sostienen cosas que no se ven al programar: un `revoke` en
 * una función, un `where es_admin()` dentro de una vista, un `having` en vez
 * de un `where`. Nada de eso lo protege el compilador. Se rompen en silencio
 * y no te enteras hasta que ya se enteró otro.
 *
 * Durante la auditoría comprobé todo esto a mano, con scripts que borré. Eso
 * era el error: la comprobación valía más que el hallazgo. Aquí queda.
 *
 * CUÁNDO CORRERLO
 * Después de tocar una vista, un permiso, una función o una política. Y antes
 * de publicar. Tarda unos segundos y no escribe nada: son todo lecturas.
 * Las secciones corren a la vez (no dependen unas de otras) y el informe
 * sale en el orden de siempre.
 *
 * QUÉ NO HACE
 * No registra una venta de prueba. Eso escribiría en producción, y una
 * comprobación que ensucia los datos que vigila no sirve. Lo que sí hace es
 * mirar `precio_minimo_de`, que por dentro llama a una función revocada: si
 * esa responde, la mecánica que necesita `registrar_venta` para cobrar está
 * sana.
 */

import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const RAIZ = path.resolve(import.meta.dirname, '..');

function leerEnv() {
  const f = path.join(RAIZ, '.env');
  if (!fs.existsSync(f)) {
    console.error('No encuentro .env. Copia .env.example y rellenalo.');
    process.exit(1);
  }
  const env = {};
  for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
    const i = l.indexOf('=');
    if (i > 0 && !l.trimStart().startsWith('#')) env[l.slice(0, i).trim()] = l.slice(i + 1).trim();
  }
  return env;
}

/** Sin dibujarlo en pantalla: esto se corre con gente alrededor. */
function pedir(etiqueta) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const alEscribir = (c) => { if (c !== '\r' && c !== '\n') rl.output.write('*'); };
    rl.output.write(etiqueta);
    rl.input.on('data', alEscribir);
    rl.question('', (res) => {
      rl.input.off('data', alEscribir);
      rl.output.write('\n');
      rl.close();
      resolve(res.trim());
    });
  });
}

const env = leerEnv();
const cliente = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY);

let fallos = 0;
/** La fecha de hoy en Venezuela (UTC-4, sin horario de verano). */
const hoyVe = () => new Date(Date.now() - 4 * 3600 * 1000).toISOString().slice(0, 10);
const linea = (bien, etiqueta, detalle) =>
  '  ' + (bien ? '  ok  ' : ' MAL  ') + etiqueta.padEnd(44) + (detalle ?? '');

/** Una clave que habla de costo: ninguna respuesta de la vendedora, la clienta o el revendedor la trae. */
const claveDeCosto = /costo|piso|margen|operativo/i;

async function entrar(correo, clave, quien) {
  const db = cliente();
  const { error } = await db.auth.signInWithPassword({ email: correo, password: clave });
  if (error) {
    console.error('\nNo entro como ' + quien + ': ' + error.message);
    process.exit(1);
  }
  return db;
}

/** Las vistas que llevan costo dentro. Ninguna puede darle una fila a ella. */
const VISTAS_DE_COSTO = [
  'v_catalogo_admin', 'v_valor_inventario', 'v_valor_por_categoria', 'v_recuperacion',
  'v_gastos_desglose', 'v_diagnostico', 'v_margen_ventas', 'v_rotacion_modelo',
  'v_lotes_admin', 'v_capex_lote', 'v_ventas_por_dia', 'v_mezcla_grupo',
  'v_cobertura_mes', 'v_equilibrio', 'v_volumen', 'v_descuentos_mostrador',
  'v_plan_ventas',
  // No lleva costo, pero es del dueno: cuanto se dejo de cobrar y quien.
  'v_rebajas',
];

/**
 * Por dentro de las ofertas (esquema-landing-y-ofertas.sql): el piso, el
 * estado de un codigo, el codigo nuevo y la seleccion. Cerradas a todos.
 */
const FUNCIONES_DE_OFERTAS = [
  ['oferta_de_lineas', { p_items: [], p_codigos: [] }],
  ['aguanta_oferta', { p_modelo: -1, p_pct: 5 }],
  ['codigo_oferta_nuevo', {}],
  ['seleccion_de_hoy', {}],
  ['estado_codigo', { p_id: -1 }],
];

/** Funciones que revelan costo. Tienen que rechazarla. */
const FUNCIONES_CERRADAS = [
  // El descuento de una clienta y su motivo, por dentro (#70).
  ['descuento_de_clienta', { p_cliente_id: 1 }],
  ['motivo_con_clienta', { p_motivo: 'tramo', p_tramo: 0, p_clienta: 20 }],
  // Lo que debe una clienta, por dentro (#71): se lee por credito_de_clienta.
  ['deuda_de_clienta', { p_cliente_id: 1 }],
  ['deuda_comprobada_de', { p_cliente_id: 1 }],
  ['costo_operativo_por_pieza', {}],
  ['costo_total_bcv', { p_costo_puesto_usd: 1 }],
  ['calcular_flete_unitario', { p_lote_id: 1 }],
  ['gastos_fijos_mes_bcv', {}],
  // Las dos fuentes unicas de esquema-cuentas-claras.sql: gastos partida
  // por partida y el plan de ventas. Revocadas a todos.
  ['gastos_fijos_partidas', {}],
  ['plan_ventas', {}],
  // Las tasas de un día, por dentro de la cuenta del flujo (#75).
  ['tasas_del_dia', { p_dia: '2026-01-01' }],
  ...FUNCIONES_DE_OFERTAS,
];

async function main() {
  const codigoAdmin = process.env.LUX_ADMIN || await pedir('Codigo de administrador: ');
  const pinVend = process.env.LUX_VEND || await pedir('Codigo de la vendedora:  ');

  const V = await entrar('vendedora@lux.local', pinVend, 'vendedora');
  const A = await entrar('admin@lux.local', codigoAdmin, 'administrador');
  const P = cliente();

  /** Cada sección del informe: su título y lo que comprueba. */
  const secciones = [];
  const seccion = (titulo, fn) => secciones.push({ titulo, fn });

  seccion('LA VENDEDORA NO VE COSTOS', async (dice, nota) => {
  for (const [fn, args] of FUNCIONES_CERRADAS) {
    const { data, error } = await V.rpc(fn, args);
    dice(!!error, fn + '()', error ? 'rechazada ' + error.code : 'RESPONDIO ' + JSON.stringify(data));
  }
  const envoltura = await V.rpc('costo_operativo_admin');
  dice(envoltura.data === null, 'costo_operativo_admin() le da null',
    envoltura.error ? 'error ' + envoltura.error.code : JSON.stringify(envoltura.data));
  for (const v of VISTAS_DE_COSTO) {
    const { data, error } = await V.from(v).select('*').limit(1);
    dice(!error && (data?.length ?? 0) === 0, v, error ? 'ERROR ' + error.code : (data?.length ?? 0) + ' filas');
  }
  const tablas = await V.from('modelos').select('costo_unitario_usd').limit(1);
  dice(!!tablas.error, 'la tabla modelos, en crudo', tablas.error ? 'rechazada ' + tablas.error.code : 'RESPONDIO');
  // Los abonos se escriben por sus funciones y se leen por `v_abonos`.
  const abCrudo = await V.from('abonos').select('id').limit(1);
  dice(!!abCrudo.error, 'la tabla abonos, en crudo', abCrudo.error ? 'rechazada ' + abCrudo.error.code : 'RESPONDIO');

  });

  seccion('LA VENDEDORA SI PUEDE TRABAJAR', async (dice, nota) => {
  const cv = await V.from('v_catalogo_venta').select('id, precio_usd, precio_minimo_usd').limit(5);
  const conPiso = (cv.data ?? []).filter((r) => r.precio_minimo_usd !== null).length;
  // Esta es la importante: precio_minimo_de() llama por dentro a
  // costo_total_bcv(), que ella no puede ejecutar. Si responde, una funcion
  // de definidor si puede llamar a otra revocada, que es lo que necesita
  // registrar_venta para cobrar.
  dice(!cv.error && conPiso > 0, 'v_catalogo_venta con su piso de regateo',
    cv.error ? 'ERROR ' + cv.error.code : conPiso + ' de ' + (cv.data?.length ?? 0));
  const vu = await V.from('v_venta_ubicacion').select('modelo_id').limit(1);
  dice(!vu.error && (vu.data?.length ?? 0) > 0, 'v_venta_ubicacion, su mostrador',
    vu.error ? 'ERROR ' + vu.error.code : 'con piezas');
  // Lo que necesita el carrito para ensenar el tramo y las variantes. Sin
  // estas columnas el descuento por cantidad no se veia.
  const vuNuevo = await V.from('v_venta_ubicacion').select('familia, variante, precio_minimo_usd, piso_tramo_usd').limit(1);
  dice(!vuNuevo.error, 'su mostrador trae pisos y variantes',
    vuNuevo.error ? 'ERROR ' + vuNuevo.error.code : 'responde');
  // Fija la tasa del dia. Con ceros la funcion dice que no sin escribir
  // nada; ese "no" prueba que la pudo ejecutar.
  const ft = await V.rpc('fijar_tasa', { p_tasa_venta: 0, p_tasa_bcv: 0 });
  dice(!!ft.error && /mayores que cero/i.test(ft.error.message), 'puede fijar la tasa (fijar_tasa)',
    ft.error ? ft.error.message : 'ACEPTO CEROS');
  const vt = await V.from('v_tasas').select('id, registrado_por_nombre').limit(1);
  dice(!vt.error && (vt.data?.length ?? 0) > 0, 'v_tasas, el historico con quien',
    vt.error ? 'ERROR ' + vt.error.code : (vt.data?.length ?? 0) + ' fila(s)');
  const tab = await V.from('v_tablero_dia').select('*').limit(1);
  dice(!tab.error, 'v_tablero_dia, su dia', tab.error ? 'ERROR ' + tab.error.code : 'responde');

  // El maestro de clientas es de las dos caras: ella lo necesita con la
  // clienta delante. Lo que hay que vigilar no es que lo vea, es que por
  // ahi no se cuele una cifra de costo — `v_cliente_compras` sale de
  // `venta_items`, que guarda el costo congelado de cada linea.
  const cl = await V.from('v_clientes').select('id, nombre_completo, compras, servicio_vigente, descuento_pct, es_revendedor').limit(1);
  dice(!cl.error, 'v_clientes, el maestro', cl.error ? 'ERROR ' + cl.error.code : 'responde');
  // El maestro no se lee sin sesion, y nadie con sesion lo escribe en crudo:
  // ahi esta el descuento fijo de cada clienta (#70).
  const clP = await P.from('v_clientes').select('id').limit(1);
  dice(clP.error?.code === '42501', 'v_clientes: sin sesion, cerrada', clP.error ? 'rechazada ' + clP.error.code : 'LA DEJO LEER');
  const clV = await V.from('clientes').update({ descuento_pct: 50 }).eq('id', -1).select('id');
  dice(clV.error?.code === '42501', 'clientes: ella no la escribe en crudo', clV.error ? 'rechazada ' + clV.error.code : 'LA DEJO ESCRIBIR');
  const hist = await V.from('v_cliente_compras').select('venta_id, nombre, cantidad, servicio_hasta').limit(1);
  dice(!hist.error, 'v_cliente_compras, el historico', hist.error ? 'ERROR ' + hist.error.code : 'responde');
  const fugaCli = await V.from('v_cliente_compras').select('costo_puesto_usd_snap').limit(1);
  dice(!!fugaCli.error, 'ninguna columna de costo en el historico',
    fugaCli.error ? 'no existe la columna' : 'LA COLUMNA ESTA AHI');
  // La ficha cuenta el credito: lo que quedo por verificar, cuando se
  // comprobo y lo que se anulo porque el pago no llego.
  const credito = await V.from('v_cliente_compras')
    .select('por_verificar, verificada_en, anulada_sin_pago, pago_referencia, pago_parcial, falta_bcv').limit(1);
  dice(!credito.error, 'el historico cuenta el credito', credito.error ? 'ERROR ' + credito.error.code : 'responde');
  // Las ventas y los pedidos no se borran, ni con la sesion del
  // administrador. El filtro no toca ninguna fila (no hay id negativo): lo
  // que se mira es que Postgres niegue el permiso de borrar.
  for (const [quien, S] of [['ella', V], ['el administrador', A]]) {
    for (const tabla of ['ventas', 'reservas']) {
      const borrar = await S.from(tabla).delete().eq('id', -1);
      dice(!!borrar.error, `${tabla}: ${quien} no puede borrar`,
        borrar.error ? 'rechazada ' + borrar.error.code : 'LO PERMITIO');
    }
  }
  // Las envolturas del administrador le devuelven nada a ella.
  const envGastos = await V.rpc('gastos_fijos_admin');
  dice(!envGastos.error && envGastos.data === null, 'gastos_fijos_admin() le da null',
    envGastos.error ? 'error ' + envGastos.error.code : JSON.stringify(envGastos.data));
  // Su meta SI es de ella: piezas y fechas. Dos cosas que mirar: que
  // responda, y que entre lo que devuelve no venga ni una cifra de dinero.
  const metaV = await V.rpc('meta_vendedora');
  dice(!metaV.error && Array.isArray(metaV.data), 'meta_vendedora(), su meta de piezas',
    metaV.error ? 'ERROR ' + metaV.error.code : JSON.stringify(metaV.data?.[0] ?? null));
  const columnasMeta = Object.keys(metaV.data?.[0] ?? {});
  const dinero = columnasMeta.filter((c) => /costo|gasto|ganancia|contrib|margen|precio|bcv|usd|bs$/.test(c));
  dice(!metaV.error && dinero.length === 0, 'meta_vendedora() sin cifras de dinero',
    dinero.length ? 'TRAE ' + dinero.join(', ') : columnasMeta.length + ' columnas, todas de piezas o fechas');

  // Lo que puede negociar SI lo ve; los margenes NO. Con el margen minimo y
  // el precio minimo de cada pieza, que ya ve, despejaria el costo.
  const suRebaja = await V.from('configuracion').select('valor').eq('clave', 'descuento_max_mostrador_pct');
  dice(!suRebaja.error && (suRebaja.data?.length ?? 0) === 1, 'lee cuanto puede rebajar',
    suRebaja.error ? 'ERROR ' + suRebaja.error.code : (suRebaja.data?.length ?? 0) + ' fila(s)');
  const margenes = await V.from('configuracion').select('clave')
    .in('clave', ['margen_minimo_pct', 'margen_piso_pct', 'margen_objetivo_pct', 'ganancia_mensual_objetivo_usd']);
  dice(!margenes.error && (margenes.data?.length ?? 0) === 0, 'no lee margenes ni la meta de ganancia',
    margenes.error ? 'ERROR ' + margenes.error.code
      : (margenes.data?.length ?? 0) === 0 ? '0 filas' : 'LEE ' + margenes.data.map((f) => f.clave).join(', '));

  // Mueve piezas entre ubicaciones. Con el mismo origen y destino la
  // funcion dice que no sin tocar nada; ese "no" prueba que la puede usar.
  const mv = await V.rpc('mover_existencia', { p_modelo_id: 1, p_desde_id: 1, p_hacia_id: 1, p_cantidad: 1 });
  dice(!!mv.error && /otra ubicaci/i.test(mv.error.message), 'puede mover piezas (mover_existencia)',
    mv.error ? mv.error.message : 'MOVIO SIN ORIGEN NI DESTINO');
  // Cobra pedidos del catalogo. Con un pedido que no existe dice que no.
  const cp = await V.rpc('cobrar_pedido', { p_reserva_id: -1, p_metodo: 'punto', p_pago_referencia: null });
  dice(!!cp.error && /no existe/i.test(cp.error.message), 'puede cobrar pedidos (cobrar_pedido)',
    cp.error ? cp.error.message : 'COBRO UN PEDIDO QUE NO EXISTE');
  // Las ventas por verificar: las ve, y sin una columna de costo.
  const vv = await V.from('v_ventas_por_verificar').select('venta_id, vendedora, total_bs').limit(1);
  dice(!vv.error, 'v_ventas_por_verificar, sus pendientes', vv.error ? 'ERROR ' + vv.error.code : 'responde');
  const vvCosto = await V.from('v_ventas_por_verificar').select('costo_puesto_usd_snap').limit(1);
  dice(!!vvCosto.error, 'ninguna columna de costo en por verificar', vvCosto.error ? 'no existe la columna' : 'LA COLUMNA ESTA AHI');
  /*
    Cobrar con algo fuera del catalogo (esquema-fuera-de-catalogo.sql). Con
    el carrito vacio la funcion dice "no tiene piezas" sin escribir nada: si
    lo dice, encajo. La primera la llama como un navegador sin actualizar,
    sin los dos parametros nuevos: si quedaron dos registrar_venta, PostgREST
    no sabe cual elegir y ese telefono no podria cobrar.
  */
  const cobroVacio = { p_tipo: 'detal', p_metodo: 'efectivo_bs', p_items: [] };
  const rvViejo = await V.rpc('registrar_venta', { ...cobroVacio, p_por_verificar: false, p_pago_referencia: null });
  dice(!!rvViejo.error && /no tiene piezas/.test(rvViejo.error.message), 'cobra desde un navegador sin actualizar',
    rvViejo.error ? rvViejo.error.message : 'COBRO UN CARRITO VACIO');
  const rvExtra = await V.rpc('registrar_venta', { ...cobroVacio, p_extra_bs: 1, p_extra_nota: 'verificar' });
  dice(!!rvExtra.error && /no tiene piezas/.test(rvExtra.error.message), 'cobra con algo fuera del catalogo',
    rvExtra.error ? rvExtra.error.message : 'COBRO UN CARRITO VACIO');
  const vvExtra = await V.from('v_ventas_por_verificar').select('extra_bs, extra_nota').limit(1);
  dice(!vvExtra.error, 'por verificar dice lo de fuera del catalogo', vvExtra.error ? 'ERROR ' + vvExtra.error.code : 'responde');
  // Su mostrador ve lo libre y lo apartado: sin esas columnas venderia
  // piezas apartadas por pedidos del catalogo.
  const libre = await V.from('v_venta_ubicacion').select('cantidad, existencia, apartadas').limit(1);
  dice(!libre.error, 'su mostrador trae lo libre y lo apartado', libre.error ? 'ERROR ' + libre.error.code : 'responde');

  // Quien movio que es del administrador.
  const movs = await V.from('movimientos').select('id').limit(1);
  dice(!movs.error && (movs.data?.length ?? 0) === 0, 'movimientos: 0 filas para ella',
    movs.error ? 'ERROR ' + movs.error.code : (movs.data?.length ?? 0) + ' filas');

  // Separar variantes cambia el catalogo: tampoco es de mostrador.
  const sep = await V.rpc('admin_separar_variante', { p_id: -1 });
  dice(!!sep.error, 'admin_separar_variante() le dice que no',
    sep.error ? 'rechazada' : 'LA DEJO PASAR');

  // Juntar dos fichas reescribe ventas ya registradas: no es de mostrador.
  const fus = await V.rpc('admin_fusionar_clientes', { p_se_va: -1, p_se_queda: -2 });
  dice(!!fus.error, 'admin_fusionar_clientes() le dice que no',
    fus.error ? 'rechazada' : 'LA DEJO PASAR');

  });

  seccion('EL ADMINISTRADOR SI VE LO SUYO', async (dice, nota) => {
  const oa = await A.rpc('costo_operativo_admin');
  dice(!oa.error && Number(oa.data) > 0, 'costo_operativo_admin() le da el numero',
    oa.error ? 'error ' + oa.error.code : String(oa.data));
  for (const v of ['v_catalogo_admin', 'v_valor_inventario', 'v_recuperacion', 'v_gastos_desglose', 'v_diagnostico', 'v_plan_ventas']) {
    const { data, error } = await A.from(v).select('*').limit(1);
    dice(!error && (data?.length ?? 0) > 0, v, error ? 'ERROR ' + error.code : 'con datos');
  }
  // Puede no haber rebajas todavia: lo que se mira es que responda.
  const rebA = await A.from('v_rebajas').select('venta_id, motivo_rebaja').limit(1);
  dice(!rebA.error, 'v_rebajas', rebA.error ? 'ERROR ' + rebA.error.code : 'responde');

  });

  seccion('LA CLIENTA VE EL CATALOGO Y NADA MAS', async (dice, nota) => {
  const pub = await P.from('v_disponible_publico').select('id, precio_usd').limit(1);
  dice(!pub.error && (pub.data?.length ?? 0) > 0, 'v_disponible_publico sin sesion',
    pub.error ? 'ERROR ' + pub.error.code : 'con piezas');
  const cat = await P.rpc('categorias_publicas');
  dice(!cat.error && (cat.data?.length ?? 0) > 0, 'categorias_publicas() sin sesion',
    cat.error ? 'ERROR ' + cat.error.code : (cat.data?.length ?? 0) + ' categorias');
  // Lo que importa es que no le llegue ni una fila. Hay dos formas de
  // conseguirlo y las dos valen: que el permiso la rechace de entrada, o
  // que la vista la deje pasar y no le de nada. La primera es mas fuerte
  // —ni siquiera llega a ejecutarse la consulta— y es la que hay hoy.
  for (const v of ['v_catalogo_admin', 'v_catalogo_venta', 'v_diagnostico']) {
    const { data, error } = await P.from(v).select('*').limit(1);
    dice(!!error || (data?.length ?? 0) === 0, v + ' sin sesion',
      error ? 'rechazada ' + error.code : (data?.length ?? 0) + ' filas');
  }
  const fuga = await P.from('v_disponible_publico').select('costo_puesto_usd').limit(1);
  dice(!!fuga.error, 'ninguna columna de costo en lo publico',
    fuga.error ? 'no existe la columna' : 'LA COLUMNA ESTA AHI');
  // Los pisos son de mostrador: con ellos y un poco de paciencia se
  // adivina el margen de cada pieza.
  for (const col of ['precio_minimo_usd', 'piso_tramo_usd']) {
    const f = await P.from('v_disponible_publico').select(col).limit(1);
    dice(!!f.error, col + ' no sale en lo publico', f.error ? 'no existe la columna' : 'LA COLUMNA ESTA AHI');
  }
  const fam = await P.from('v_disponible_publico').select('familia, variante').limit(1);
  dice(!fam.error, 'las variantes si salen en lo publico', fam.error ? 'ERROR ' + fam.error.code : 'responde');
  // La busqueda por cedula del catalogo: responde sin sesion, pero NUNCA
  // con el apellido entero ni el telefono completo. Si devolviera mas, se
  // podria sacar la lista de clientas probando cedulas.
  const bc = await P.rpc('buscar_cliente_publico', { p_cedula: '00000001' });
  const clavesBc = Object.keys(bc.data ?? {});
  const permitidas = ['encontrada', 'nombre', 'inicial', 'telefono_final', 'faltan'];
  const deMas = clavesBc.filter((c) => !permitidas.includes(c));
  dice(!bc.error && deMas.length === 0, 'buscar_cliente_publico() enmascarada',
    bc.error ? 'ERROR ' + bc.error.code : deMas.length ? 'DEVUELVE ' + deMas.join(', ') : 'solo ' + clavesBc.join(', '));
  // La vitrina se abre sin sesion: lee sus frases de marca, y nada de las
  // ventas ni de los movimientos.
  const frasesP = await P.from('frases').select('id').limit(1);
  dice(!frasesP.error, 'la vitrina lee sus frases sin sesion', frasesP.error ? 'ERROR ' + frasesP.error.code : (frasesP.data?.length ?? 0) + ' fila(s)');
  const vvP = await P.from('v_ventas_por_verificar').select('venta_id').limit(1);
  dice(!!vvP.error || (vvP.data?.length ?? 0) === 0, 'v_ventas_por_verificar sin sesion',
    vvP.error ? 'rechazada ' + vvP.error.code : (vvP.data?.length ?? 0) + ' filas');
  // La clienta que va a pagar ve a donde: cedula, telefono y banco.
  const pagoP = await P.from('textos').select('clave, valor').like('clave', 'pago_movil_%');
  const camposPago = ['banco', 'cedula', 'telefono', 'titular'];
  dice(!pagoP.error && pagoP.data?.length === camposPago.length &&
    camposPago.every(c => pagoP.data.some(d => d.clave === 'pago_movil_' + c)), 'los datos del pago movil, sin sesion',
    pagoP.error ? 'ERROR ' + pagoP.error.code : (pagoP.data?.length ?? 0) + ' de ' + camposPago.length);
  // Los abonos: ella los lee (son su trabajo en Pedidos); sin sesion, nada.
  const abV = await V.from('v_abonos').select('venta_id, monto_bs, monto_bcv, referencia').limit(1);
  dice(!abV.error, 'v_abonos, los pagos por partes', abV.error ? 'ERROR ' + abV.error.code : 'responde');
  const faltaV = await V.from('v_ventas_por_verificar').select('pago_parcial, falta_bcv').limit(1);
  dice(!faltaV.error, 'por verificar dice cuanto falta', faltaV.error ? 'ERROR ' + faltaV.error.code : 'responde');
  const abP = await P.from('v_abonos').select('venta_id').limit(1);
  dice(!!abP.error || (abP.data?.length ?? 0) === 0, 'v_abonos sin sesion',
    abP.error ? 'rechazada ' + abP.error.code : (abP.data?.length ?? 0) + ' filas');
  const abonoP = await P.rpc('registrar_abono', { p_venta_id: -1, p_metodo: 'pago_movil', p_monto: 1 });
  dice(!!abonoP.error && !/ya no est/i.test(abonoP.error.message), 'registrar_abono() sin sesion, rechazada',
    abonoP.error ? 'rechazada ' + (abonoP.error.code ?? '') : 'LA DEJO PASAR');
  const libreP = await P.from('v_existencia_libre').select('modelo_id').limit(1);
  dice(!!libreP.error || (libreP.data?.length ?? 0) === 0, 'v_existencia_libre sin sesion',
    libreP.error ? 'rechazada ' + libreP.error.code : (libreP.data?.length ?? 0) + ' filas');
  const mvP = await P.rpc('mover_existencia', { p_modelo_id: 1, p_desde_id: 1, p_hacia_id: 2, p_cantidad: 1 });
  dice(!!mvP.error && !/otra ubicaci|hay /i.test(mvP.error.message), 'mover_existencia() sin sesion, rechazada',
    mvP.error ? 'rechazada ' + (mvP.error.code ?? '') : 'LA DEJO PASAR');
  const ftP = await P.rpc('fijar_tasa', { p_tasa_venta: 0, p_tasa_bcv: 0 });
  dice(!!ftP.error && !/mayores que cero/i.test(ftP.error.message), 'fijar_tasa() sin sesion, rechazada',
    ftP.error ? 'rechazada ' + (ftP.error.code ?? '') : 'LA DEJO PASAR');

  /*
    LOS REVENDEDORES (esquema-revendedores.sql)

    Para la base un revendedor es alguien SIN sesión con la llave de su
    cajón: todo lo de arriba sobre la clienta le aplica a él. Aquí se mira
    lo nuevo: que sus tablas no se abran a nadie en crudo, que las fórmulas
    que llevan el piso de margen no respondan fuera de las funciones de
    definidor, que la vendedora cobre sus apartados y no toque lo demás, y
    que su catálogo público no traiga ni lo que él le paga a Lux.
  */
  });

  seccion('LOS REVENDEDORES', async (dice, nota) => {
  for (const [quien, S] of [['sin sesion', P], ['ella', V]]) {
    for (const tabla of ['revendedores', 'revendedor_sesiones', 'apartados', 'apartado_items', 'revendedor_clientes']) {
      const { data, error } = await S.from(tabla).select('*').limit(1);
      dice(!!error || (data?.length ?? 0) === 0, `${tabla} en crudo: ${quien}`,
        error ? 'rechazada ' + error.code : (data?.length ?? 0) + ' filas');
    }
    const lux = await S.rpc('rv_precio_lux', { p_modelo_id: 1, p_descuento_pct: 25 });
    dice(!!lux.error, `rv_precio_lux(): ${quien}, rechazada`, lux.error ? 'rechazada ' + lux.error.code : 'RESPONDIO ' + lux.data);
    const adm = await S.rpc('admin_guardar_revendedor', { p_id: null, p_nombre: 'Prueba', p_usuario: 'prueba-verificar' });
    dice(!!adm.error, `admin_guardar_revendedor(): ${quien}, rechazada`, adm.error ? 'rechazada' : 'LO CREO');
    const lista = await S.from('v_revendedores').select('id').limit(1);
    dice(!!lista.error || (lista.data?.length ?? 0) === 0, `v_revendedores: ${quien}`,
      lista.error ? 'rechazada ' + lista.error.code : (lista.data?.length ?? 0) + ' filas');
  }
  // Ella cobra los apartados que se retiran en la tienda.
  const enTienda = await V.from('v_apartados_revendedor').select('id, total_usd, items').limit(1);
  dice(!enTienda.error, 'v_apartados_revendedor, su trabajo', enTienda.error ? 'ERROR ' + enTienda.error.code : 'responde');
  const cobroRv = await V.rpc('cobrar_apartado', { p_apartado_id: -1, p_metodo: 'punto' });
  dice(!!cobroRv.error && /no existe/i.test(cobroRv.error.message), 'puede cobrar apartados (cobrar_apartado)',
    cobroRv.error ? cobroRv.error.message : 'COBRO UNO QUE NO EXISTE');
  const enTiendaP = await P.from('v_apartados_revendedor').select('id').limit(1);
  dice(!!enTiendaP.error || (enTiendaP.data?.length ?? 0) === 0, 'v_apartados_revendedor sin sesion',
    enTiendaP.error ? 'rechazada ' + enTiendaP.error.code : (enTiendaP.data?.length ?? 0) + ' filas');
  const cobroP = await P.rpc('cobrar_apartado', { p_apartado_id: -1, p_metodo: 'punto' });
  dice(!!cobroP.error && !/no existe/i.test(cobroP.error.message), 'cobrar_apartado() sin sesion, rechazada',
    cobroP.error ? 'rechazada ' + (cobroP.error.code ?? '') : 'LA DEJO PASAR');
  // El dueño ve cómo va cada uno y la escalera del tope.
  const listaA = await A.from('v_revendedores').select('id, nivel, tope_usd').limit(1);
  dice(!listaA.error, 'v_revendedores para el administrador', listaA.error ? 'ERROR ' + listaA.error.code : 'responde');
  const esc = await A.rpc('rv_escalera');
  dice(!esc.error && (esc.data?.length ?? 0) > 0, 'rv_escalera(), los niveles',
    esc.error ? 'ERROR ' + esc.error.code : (esc.data?.length ?? 0) + ' niveles');
  // El usuario es su subdominio (#69): nunca "entrar" ni "www". Solo se
  // pregunta a la regla; nunca se crea un revendedor para probar.
  const entrarA = await A.rpc('usuario_rv_valido', { p_usuario: 'entrar' });
  const jaduA = await A.rpc('usuario_rv_valido', { p_usuario: 'jadujoyas' });
  dice(!entrarA.error && entrarA.data === false && jaduA.data === true, 'usuario_rv_valido(): entrar no, jadujoyas si (#69)',
    entrarA.error ? 'ERROR ' + entrarA.error.code : `${entrarA.data} / ${jaduA.data}`);
  const reservP = await P.rpc('usuario_rv_valido', { p_usuario: 'entrar' });
  dice(!!reservP.error, 'usuario_rv_valido() sin sesion, rechazada', reservP.error ? 'rechazada ' + reservP.error.code : 'RESPONDIO');
  // Su catálogo público: responde sin sesión y no trae lo que él paga a Lux.
  const catRv = await P.rpc('rv_catalogo_publico', { p_usuario: 'nadie-con-este-usuario' }).select('id, precio_usd').limit(1);
  dice(!catRv.error, 'rv_catalogo_publico() sin sesion', catRv.error ? 'ERROR ' + catRv.error.code : 'responde');
  // Dama o caballero en su catálogo (#68): su clienta filtra por aquí.
  const catRvPara = await P.rpc('rv_catalogo_publico', { p_usuario: 'nadie-con-este-usuario' }).select('id, para').limit(1);
  dice(!catRvPara.error, 'rv_catalogo_publico() trae para (#68)', catRvPara.error ? 'ERROR ' + catRvPara.error.code : 'responde');
  for (const col of ['precio_lux_usd', 'costo_puesto_usd', 'piso_tramo_usd']) {
    const f = await P.rpc('rv_catalogo_publico', { p_usuario: 'nadie-con-este-usuario' }).select(col).limit(1);
    dice(!!f.error, col + ' no sale en su catalogo', f.error ? 'no existe la columna' : 'LA COLUMNA ESTA AHI');
  }
  // Sin un testigo de verdad, su panel no abre.
  const panel = await P.rpc('rv_resumen', { p_sesion: 'f'.repeat(64) });
  dice(!!panel.error && panel.error.code === '28000', 'rv_resumen() con un testigo inventado',
    panel.error ? 'rechazada ' + panel.error.code : 'ABRIO UN PANEL');

  /*
    LOS APARTADOS Y LOS ABONOS (esquema-abonos-y-apartados.sql y
    esquema-revendedores-plazos.sql).

    Un pedido guarda ahora su precio congelado: nadie con sesión puede
    reescribir `reservas` ni `reserva_items` en crudo. Un abono se corrige
    solo por sus funciones, que dejan escrito el cambio; sin sesión no se
    toca ninguno. Y las funciones por dentro (la que registra la venta con
    precios congelados, la que anota un abono, la que da el precio de cada
    pieza con su costo) no responden a nadie. Todas las llamadas van con
    datos que la función rechaza antes de escribir.
  */
  });

  seccion('LOS APARTADOS Y LOS ABONOS', async (dice, nota) => {
  for (const [tabla, cambio] of [['reservas', { cliente_nombre: 'x' }], ['reserva_items', { cantidad: 1 }]]) {
    const { error } = await V.from(tabla).update(cambio).eq('id', -1);
    dice(error?.code === '42501', `${tabla}: ella no la reescribe`, error ? 'rechazada ' + error.code : 'LA DEJO ESCRIBIR');
  }
  const detV = await V.from('v_abonos_detalle').select('id, falta_despues_bcv, verificado_en').limit(1);
  dice(!detV.error, 'v_abonos_detalle, su trabajo', detV.error ? 'ERROR ' + detV.error.code : 'responde');
  for (const vista of ['v_abonos_detalle', 'v_abono_cambios']) {
    const { data, error } = await P.from(vista).select('id').limit(1);
    dice(!!error || (data?.length ?? 0) === 0, `${vista} sin sesion`, error ? 'rechazada ' + error.code : (data?.length ?? 0) + ' filas');
  }
  const cambiosV = await V.from('abono_cambios').select('id').limit(1);
  dice(!!cambiosV.error, 'abono_cambios en crudo: ella', cambiosV.error ? 'rechazada ' + cambiosV.error.code : 'RESPONDIO');
  for (const [fn, args] of [
    ['editar_abono', { p_abono_id: -1, p_metodo: 'pago_movil', p_monto: 1, p_referencia: null }],
    ['anular_abono', { p_abono_id: -1 }],
    ['verificar_abono', { p_abono_id: -1 }],
    ['abonar_pedido', { p_reserva_id: -1, p_metodo: 'pago_movil', p_monto: 1 }],
    ['entregar_pedido', { p_reserva_id: -1 }],
    ['apartar_en_tienda', { p_items: [], p_pagos: [] }],
    ['aprobar_apartado', { p_apartado_id: -1 }],
    ['abonar_apartado', { p_apartado_id: -1, p_metodo: 'pago_movil', p_monto: 1 }],
    ['admin_cerrar_pedido', { p_reserva_id: -1, p_devolver: false }],
  ]) {
    const { error } = await P.rpc(fn, args);
    dice(error?.code === '42501', `${fn}() sin sesion, rechazada`,
      error ? 'rechazada ' + (error.code ?? '') : 'LA DEJO PASAR');
  }
  // Ella sí corrige y aprueba: con un id que no existe, la base lo dice.
  const corrigeV = await V.rpc('editar_abono', { p_abono_id: -1, p_metodo: 'pago_movil', p_monto: 1, p_referencia: null });
  dice(!!corrigeV.error && /no existe/i.test(corrigeV.error.message), 'puede corregir abonos (editar_abono)',
    corrigeV.error ? corrigeV.error.message : 'CORRIGIO UNO QUE NO EXISTE');
  const apruebaV = await V.rpc('aprobar_apartado', { p_apartado_id: -1 });
  dice(!!apruebaV.error && /no existe/i.test(apruebaV.error.message), 'puede aprobar pedidos de revendedor',
    apruebaV.error ? apruebaV.error.message : 'APROBO UNO QUE NO EXISTE');
  // Un abono a una venta por verificar (esquema-abonos-ventas-por-verificar.sql):
  // ella sí, sin sesión no.
  const abVentaV = await V.rpc('abonar_venta', { p_venta_id: -1, p_metodo: 'pago_movil', p_monto: 1 });
  dice(!!abVentaV.error && /ya no est/i.test(abVentaV.error.message), 'puede abonar a una venta por verificar',
    abVentaV.error ? abVentaV.error.message : 'ABONO A UNA QUE NO EXISTE');
  const abVentaP = await P.rpc('abonar_venta', { p_venta_id: -1, p_metodo: 'pago_movil', p_monto: 1 });
  dice(abVentaP.error?.code === '42501', 'abonar_venta() sin sesion, rechazada',
    abVentaP.error ? 'rechazada ' + (abVentaP.error.code ?? '') : 'LA DEJO PASAR');
  const cierraV = await V.rpc('admin_cerrar_pedido', { p_reserva_id: -1, p_devolver: false });
  dice(!!cierraV.error && /administrador/i.test(cierraV.error.message), 'admin_cerrar_pedido(): ella no cierra con dinero',
    cierraV.error ? cierraV.error.message : 'LO CERRO');
  for (const [fn, args] of [
    ['precio_de_linea', { p_modelo_id: 1, p_pedido: null, p_desc: 0, p_tasa_bcv: 1 }],
    ['vender_congelado', { p_tipo: 'detal', p_metodo: 'punto', p_lineas: [], p_cliente_id: null, p_cliente_nombre: null, p_cliente_telefono: null, p_notas: null, p_usuario: null, p_revendedor_id: null, p_pago_referencia: null }],
    ['cliente_de_revendedor', { p_apartado_id: -1 }],
  ]) {
    const { error } = await V.rpc(fn, args);
    dice(error?.code === '42501', `${fn}(): cerrada para ella`, error ? 'rechazada ' + (error.code ?? '') : 'RESPONDIO');
  }
  // La clienta reporta su pago desde su enlace, sin sesion.
  const repP = await P.rpc('reportar_abono', {
    p_token: '00000000-0000-0000-0000-000000000000', p_metodo: 'pago_movil', p_monto: 1,
    p_referencia: '1', p_fecha: hoyVe(), p_cedula: null, p_telefono: null,
  });
  dice(!!repP.error && /no existe/i.test(repP.error.message), 'reportar_abono() responde sin sesion',
    repP.error ? repP.error.message : 'ACEPTO UN PEDIDO QUE NO EXISTE');
  // Su panel nuevo tampoco abre sin un testigo de verdad.
  for (const fn of ['rv_confirmar', 'rv_pagar_lux', 'rv_vender']) {
    const args = fn === 'rv_confirmar' ? { p_apartado_id: -1 }
      : fn === 'rv_pagar_lux' ? { p_apartado_id: -1, p_metodo: 'pago_movil', p_monto: 1, p_referencia: '1', p_fecha: hoyVe() }
        : { p_items: [], p_cedula: '0' };
    const { error } = await P.rpc(fn, { p_sesion: 'f'.repeat(64), ...args });
    dice(!!error && error.code === '28000', `${fn}() con un testigo inventado`, error ? 'rechazada ' + error.code : 'LO DEJO PASAR');
  }
  {
    const { error } = await P.rpc('rv_vender_confirmado', {
      p_sesion: 'f'.repeat(64), p_solicitud: '00000000-0000-4000-8000-000000000095', p_datos: {},
    });
    dice(error?.code === '28000', 'rv_vender_confirmado() exige una sesión de revendedor', error?.code ?? 'RESPONDIÓ');
  }
  // #74: una sola rv_vender, la que recibe la clienta de su lista (con dos,
  // PostgREST no sabría cuál llamar y respondería PGRST203).
  {
    const { error } = await P.rpc('rv_vender', { p_sesion: 'f'.repeat(64), p_items: [], p_cedula: null, p_cliente_id: -1 });
    dice(!!error && error.code === '28000', 'rv_vender() con p_cliente_id: una sola firma', error ? 'responde ' + error.code : 'LO DEJO PASAR');
  }
  // El mostrador lee el minimo y los dias del apartado.
  const reglaV = await V.from('configuracion').select('clave, valor').in('clave', ['apartado_inicial_pct', 'apartado_dias']);
  dice(!reglaV.error && (reglaV.data?.length ?? 0) === 2, 'ella lee las cifras del apartado',
    reglaV.error ? 'ERROR ' + reglaV.error.code : (reglaV.data?.length ?? 0) + ' de 2');

  /*
    LAS VISITAS AL CATALOGO (esquema-visitas-catalogo.sql). El catalogo
    publico cuenta sin sesion; la cuenta la leen las dos caras, solo
    cifras. La visita se prueba con un visitante vacio, que la funcion
    ignora: asi verificar no infla la cifra de la tienda.
  */
  });

  seccion('LAS VISITAS AL CATALOGO', async (dice, nota) => {
  const visitaP = await P.rpc('registrar_visita', { p_visitante: null });
  dice(!visitaP.error, 'registrar_visita() abre sin sesion', visitaP.error ? 'ERROR ' + visitaP.error.code : 'responde');
  const cuentaP = await P.rpc('visitas_catalogo', { p_dias: 7 });
  dice(cuentaP.error?.code === '42501', 'visitas_catalogo() cerrada sin sesion',
    cuentaP.error ? 'rechazada ' + (cuentaP.error.code ?? '') : 'RESPONDIO');
  const tablaP = await P.from('catalogo_visitas').select('dia').limit(1);
  dice(tablaP.error?.code === '42501', 'catalogo_visitas cerrada sin sesion',
    tablaP.error ? 'rechazada ' + (tablaP.error.code ?? '') : 'SE LEYO');
  const tablaV = await V.from('catalogo_visitas').select('dia').limit(1);
  dice(tablaV.error?.code === '42501', 'catalogo_visitas cerrada tambien con sesion (solo por su funcion)',
    tablaV.error ? 'rechazada ' + (tablaV.error.code ?? '') : 'SE LEYO');
  const cuentaV = await V.rpc('visitas_catalogo', { p_dias: 7 });
  const clavesVisita = Object.keys(cuentaV.data?.[0] ?? {}).sort().join(',');
  dice(!cuentaV.error && cuentaV.data?.length === 7 && clavesVisita === 'dia,pedidos,veces,visitantes',
    'ella lee siete dias de visitas, solo cifras',
    cuentaV.error ? 'ERROR ' + cuentaV.error.code : `${cuentaV.data?.length} dias · ${clavesVisita}`);

  /*
    LA GUIA DE REVENDEDORES (esquema-guia-revendedores.sql). Publica: cualquiera
    lee las cifras del programa. Solo las de la oferta; una clave de mas podria
    ser un margen o un piso, que con el descuento despejan el costo.
  */
  });

  seccion('LA GUIA DE REVENDEDORES', async (dice, nota) => {
  const progP = await P.rpc('rv_programa');
  dice(!progP.error && !!progP.data, 'rv_programa() abre sin sesion', progP.error ? 'ERROR ' + progP.error.code : 'responde');
  const clavesProg = Object.keys(progP.data ?? {}).sort().join(',');
  dice(clavesProg === 'descuento_pct,dias_ventana,escalera,horas_pago,horas_para_pagar,inicial_pct,sobre_etiqueta_usd,vencidos_para_bajar,vueltas_para_subir',
    'rv_programa() da solo la oferta, ninguna cifra de costo', clavesProg || 'sin claves');

  /*
    LA CAJA (esquema-caja.sql). Enseña cuánto vende la tienda, en qué
    gasta y el sueldo de cada una: solo el dueño. Las llamadas que escriben
    se prueban con datos que la función rechaza antes de escribir (monto
    cero): si responde ese "no", la pudo ejecutar.
  */
  });

  seccion('LA CAJA, SOLO EL DUENO', async (dice, nota) => {
  const hoy = new Date().toISOString().slice(0, 10);
  for (const [quien, S, filas] of [['sin sesion', P, false], ['ella', V, false], ['el administrador', A, true]]) {
    const { data, error } = await S.from('v_caja').select('id, concepto, monto_bcv').limit(1);
    const bien = filas ? !error : (!!error || (data?.length ?? 0) === 0);
    dice(bien, `v_caja: ${quien}`, error ? (filas ? 'ERROR ' : 'rechazada ') + error.code : (data?.length ?? 0) + ' fila(s)');
  }
  for (const [quien, S, abre] of [['sin sesion', P, false], ['ella', V, false], ['el administrador', A, true]]) {
    const { error } = await S.rpc('admin_caja_por_metodo', { p_desde: hoy, p_hasta: hoy });
    dice(abre ? !error : !!error, `admin_caja_por_metodo(): ${quien}`,
      error ? (abre ? 'ERROR ' + error.message : 'rechazada') : 'responde');
  }
  for (const [quien, S] of [['ella', V], ['el administrador', A]]) {
    const crudo = await S.from('caja_movimientos').select('id').limit(1);
    dice(!!crudo.error, `caja_movimientos en crudo: ${quien}`, crudo.error ? 'rechazada ' + crudo.error.code : 'RESPONDIO');
  }
  const flujo = await A.rpc('caja_flujo', { p_desde: hoy, p_hasta: hoy });
  dice(!!flujo.error, 'caja_flujo() cerrada hasta para el dueno', flujo.error ? 'rechazada ' + flujo.error.code : 'RESPONDIO');
  // La cuenta del flujo (#75): la regla, cerrada a todos; la puerta, solo el dueño.
  for (const [quien, S] of [['sin sesion', P], ['ella', V], ['el administrador', A]]) {
    const { error } = await S.rpc('flujo_negocio', {});
    dice(!!error, `flujo_negocio(): cerrada para ${quien}`, error ? 'rechazada ' + error.code : 'RESPONDIO');
  }
  for (const [quien, S, abre] of [['sin sesion', P, false], ['ella', V, false], ['el administrador', A, true]]) {
    const { data, error } = await S.rpc('admin_flujo', {});
    dice(abre ? !error && Array.isArray(data) : !!error, `admin_flujo(): ${quien}`,
      error ? (abre ? 'ERROR ' + error.message : 'rechazada') : (data?.length ?? 0) + ' fila(s)');
  }
  // El Inicio y la mercancía sin rastro por lote (#76): la regla, cerrada a
  // todos; las puertas, solo el dueño. El Inicio solo cuenta: nueve claves.
  for (const [quien, S] of [['sin sesion', P], ['ella', V], ['el administrador', A]]) {
    const { error } = await S.rpc('sin_rastro_por_lote', {});
    dice(!!error, `sin_rastro_por_lote(): cerrada para ${quien}`, error ? 'rechazada ' + error.code : 'RESPONDIO');
  }
  for (const [quien, S, abre] of [['sin sesion', P, false], ['ella', V, false], ['el administrador', A, true]]) {
    const { data, error } = await S.rpc('admin_sin_rastro_lotes', {});
    dice(abre ? !error && Array.isArray(data) : !!error, `admin_sin_rastro_lotes(): ${quien}`,
      error ? (abre ? 'ERROR ' + error.message : 'rechazada') : (data?.length ?? 0) + ' fila(s)');
  }
  const CLAVES_INICIO = ['ventas_por_verificar', 'por_verificar_bs', 'abonos_por_revisar', 'pedidos_por_entregar',
    'pedidos_vencidos', 'apartados_por_aprobar', 'creditos_vencidos', 'vencido_bcv', 'conteos_por_revisar'];
  for (const [quien, S, abre] of [['sin sesion', P, false], ['ella', V, false], ['el administrador', A, true]]) {
    const { data, error } = await S.rpc('admin_inicio', {});
    const claves = data && typeof data === 'object' ? Object.keys(data).sort() : [];
    const justas = claves.length === CLAVES_INICIO.length && CLAVES_INICIO.every((k) => claves.includes(k));
    dice(abre ? !error && justas : !!error, `admin_inicio(): ${quien}`,
      error ? (abre ? 'ERROR ' + error.message : 'rechazada') : claves.join(', '));
  }
  // Las cuentas (#80): las reglas, cerradas a todos; las puertas, solo el
  // dueño. Y lo que quedó, mes por mes, suma lo mismo que el dinero del Flujo.
  const INTERNAS_80 = [['libro_movimientos', { p_desde: hoy, p_hasta: hoy }], ['salidas_capital', { p_desde: hoy, p_hasta: hoy }],
    ['te_dejo_lineas', { p_desde: hoy, p_hasta: hoy }], ['cifra_ve', { p: 1 }], ['nombre_pieza', { p_modelo: 1 }]];
  for (const [f, args] of INTERNAS_80) {
    for (const [quien, S] of [['sin sesion', P], ['ella', V], ['el administrador', A]]) {
      const { error } = await S.rpc(f, args);
      dice(!!error, `${f}(): cerrada para ${quien}`, error ? 'rechazada ' + error.code : 'RESPONDIO');
    }
  }
  const PUERTAS_80 = [['admin_libro', { p_desde: hoy, p_hasta: hoy }], ['admin_cuentas_meses', {}], ['admin_cuentas_piezas', {}],
    ['admin_cuentas_lineas', { p_desde: hoy, p_hasta: hoy }], ['admin_reinvertido', {}]];
  for (const [f, args] of PUERTAS_80) {
    for (const [quien, S, abre] of [['sin sesion', P, false], ['ella', V, false], ['el administrador', A, true]]) {
      const { data, error } = await S.rpc(f, args);
      dice(abre ? !error && Array.isArray(data) : !!error, `${f}(): ${quien}`,
        error ? (abre ? 'ERROR ' + error.message : 'rechazada') : (data?.length ?? 0) + ' fila(s)');
    }
  }
  {
    const meses = await A.rpc('admin_cuentas_meses', {});
    const fl = await A.rpc('admin_flujo', {});
    const quedo = (meses.data ?? []).filter((m) => m.concepto === 'quedo').reduce((s, m) => s + Number(m.bcv), 0);
    const dinero = Number((fl.data ?? []).find((f) => f.concepto === 'dinero')?.bcv ?? 0);
    dice(!meses.error && !fl.error && Math.abs(quedo - dinero) <= 0.05, 'Las cuentas: lo que quedó mes por mes = el dinero del Flujo',
      `${quedo.toFixed(2)} vs ${dinero.toFixed(2)}`);
  }
  const anotar = (S) => S.rpc('admin_anotar_caja', {
    p_tipo: 'salida', p_fecha: null, p_categoria: 'otro_gasto', p_concepto: 'verificar',
    p_metodo: 'efectivo_bs', p_monto: 0, p_referencia: null,
  });
  const anotaElla = await anotar(V);
  dice(!!anotaElla.error && /Solo un administrador/.test(anotaElla.error.message), 'admin_anotar_caja(): ella no anota',
    anotaElla.error ? anotaElla.error.message : 'LO ACEPTO');
  const anotaEl = await anotar(A);
  dice(!!anotaEl.error && /mayor que cero/.test(anotaEl.error.message), 'admin_anotar_caja(): el dueno si (monto cero)',
    anotaEl.error ? anotaEl.error.message : 'ACEPTO UN CERO');

  /*
    EL CONTEO Y EL TOTAL DEL CATALOGO (esquema-conteo-y-cotizar.sql).

    El inventario y los conteos ya no se escriben en crudo con ninguna
    sesion: solo por sus funciones, que dejan rastro. El conteo nuevo lo
    hacen las dos caras; el viejo, que borraba lo apartado, ya no escribe.
    La cotizacion del catalogo abre sin sesion y no suelta una clave de
    mas: por dentro llama a precio_de_linea, que conoce el costo.
    Todo con datos que la base rechaza antes de escribir (id -1).
  */
  });

  seccion('EL CONTEO Y EL TOTAL DEL CATALOGO', async (dice, nota) => {
  for (const [tabla, cambio] of [['existencias', { cantidad: 0 }], ['conteos', { notas: 'x' }], ['conteo_detalle', { cantidad_contada: 0 }]]) {
    for (const [quien, S] of [['ella', V], ['el administrador', A]]) {
      const { error } = await S.from(tabla).update(cambio).eq('id', -1);
      dice(error?.code === '42501', `${tabla}: ${quien} no la escribe en crudo`, error ? 'rechazada ' + error.code : 'LA DEJO ESCRIBIR');
    }
  }
  const contV = await V.rpc('registrar_conteo', { p_ubicacion_id: -1, p_detalle: [], p_notas: null });
  dice(!!contV.error && /ubicaci/i.test(contV.error.message), 'puede contar (registrar_conteo)',
    contV.error ? contV.error.message : 'RESPONDIO');
  const contP = await P.rpc('registrar_conteo', { p_ubicacion_id: -1, p_detalle: [], p_notas: null });
  dice(contP.error?.code === '42501', 'registrar_conteo() sin sesion, rechazada', contP.error ? 'rechazada ' + contP.error.code : 'RESPONDIO');
  const viejo = await V.rpc('registrar_conteo_semanal', { p_ubicacion_id: -1, p_detalle: [], p_notas: null });
  dice(!!viejo.error && /qued/i.test(viejo.error.message), 'el conteo viejo ya no escribe',
    viejo.error ? 'avisa que recargue' : 'RESPONDIO');
  // Desde esquema-conteo-autorizado.sql el conteo no ajusta el inventario:
  // lo ajusta o lo deshace el dueño, y nadie más.
  for (const [fn, args] of [
    ['admin_resolver_conteo', { p_conteo_id: -1, p_lineas: null, p_aplicar: true, p_nota: null }],
    ['admin_deshacer_conteo', { p_conteo_id: -1, p_nota: null }],
  ]) {
    const v = await V.rpc(fn, args);
    dice(!!v.error && /administrador/i.test(v.error.message), `${fn}(): ella no ajusta el inventario`, v.error ? 'rechazada' : 'RESPONDIO');
    const p = await P.rpc(fn, args);
    dice(p.error?.code === '42501', `${fn}() sin sesion, rechazada`, p.error ? 'rechazada ' + p.error.code : 'RESPONDIO');
    const a = await A.rpc(fn, args);
    dice(!!a.error && /no existe/i.test(a.error.message), `${fn}(): el dueno si (conteo -1)`, a.error ? a.error.message : 'RESPONDIO');
  }
  const histV = await V.from('v_conteos').select('id, quien, piezas_faltaron').limit(1);
  dice(!histV.error, 'v_conteos, los conteos anteriores', histV.error ? 'ERROR ' + histV.error.code : 'responde');
  const histP = await P.from('v_conteos').select('id').limit(1);
  dice(!!histP.error || (histP.data?.length ?? 0) === 0, 'v_conteos sin sesion', histP.error ? 'rechazada ' + histP.error.code : (histP.data?.length ?? 0) + ' filas');
  const detCosto = await V.from('v_conteo_detalle').select('costo_puesto_usd').limit(1);
  dice(!!detCosto.error, 'ninguna columna de costo en el detalle del conteo', detCosto.error ? 'no existe la columna' : 'LA COLUMNA ESTA AHI');
  const retiraV = await V.rpc('admin_desactivar_modelo', { p_id: -1 });
  dice(!!retiraV.error && /administrador/i.test(retiraV.error.message), 'admin_desactivar_modelo(): ella no retira piezas',
    retiraV.error ? 'rechazada' : 'RESPONDIO');
  const unaP = await P.from('v_disponible_publico').select('id').limit(1);
  const cot = await P.rpc('cotizar_pedido', { p_items: unaP.data?.length ? [{ modelo_id: unaP.data[0].id, cantidad: 1 }] : [] });
  const clavesCot = Object.keys(cot.data ?? {}).sort().join(',');
  const clavesLinea = Object.keys(cot.data?.lineas?.[0] ?? {}).sort().join(',');
  dice(!cot.error && clavesCot === 'codigos,descuento_pct,lineas,piezas,sin_precio,subtotal_usd,total_usd',
    'cotizar_pedido() abre sin sesion, sus claves', cot.error ? 'ERROR ' + cot.error.code : clavesCot);
  dice(!cot.error && (clavesLinea === '' || clavesLinea === 'cantidad,modelo_id,motivo,oferta_codigo,precio_lista_usd,precio_sin_oferta_usd,precio_usd'),
    'cotizar_pedido(): cada linea sin costo', clavesLinea || 'sin lineas');

  /*
    LAS DEVOLUCIONES (esquema-devoluciones.sql).

    Quitar una pieza de un pedido sin entregar es de las dos caras; devolver
    una ya entregada (la nota de credito, que mueve existencia y caja) es
    solo del administrador. La historia de los pedidos se lee por su vista,
    nunca en crudo, y nada de esto abre sin sesion. Todo con id -1: la base
    rechaza antes de escribir.
  */
  });

  seccion('LAS DEVOLUCIONES', async (dice, nota) => {
  for (const [quien, S] of [['ella', V], ['el administrador', A]]) {
    const { error } = await S.from('pedido_cambios').select('id').limit(1);
    dice(error?.code === '42501', `pedido_cambios: ${quien} no la lee en crudo`, error ? 'rechazada ' + error.code : 'LA DEJO LEER');
  }
  const camV = await V.from('v_pedido_cambios').select('reserva_id, antes, despues, quien').limit(1);
  dice(!camV.error, 'v_pedido_cambios, la historia de los pedidos', camV.error ? 'ERROR ' + camV.error.code : 'responde');
  const camP = await P.from('v_pedido_cambios').select('reserva_id').limit(1);
  dice(!!camP.error || (camP.data?.length ?? 0) === 0, 'v_pedido_cambios sin sesion', camP.error ? 'rechazada ' + camP.error.code : (camP.data?.length ?? 0) + ' filas');
  const quitarArgs = { p_reserva_id: -1, p_modelo_id: -1, p_cantidad: 1, p_motivo: 'verificar' };
  const quitaV = await V.rpc('quitar_de_pedido', quitarArgs);
  dice(!!quitaV.error && /no existe/i.test(quitaV.error.message), 'puede quitar una pieza de un pedido (quitar_de_pedido)',
    quitaV.error ? quitaV.error.message : 'RESPONDIO');
  const quitaP = await P.rpc('quitar_de_pedido', quitarArgs);
  dice(quitaP.error?.code === '42501', 'quitar_de_pedido() sin sesion, rechazada', quitaP.error ? 'rechazada ' + quitaP.error.code : 'RESPONDIO');
  const devArgs = { p_venta_id: -1, p_modelo_id: -1, p_cantidad: 1, p_ubicacion_id: null, p_devolver: false, p_motivo: 'verificar' };
  const devV = await V.rpc('admin_devolver_pieza', devArgs);
  dice(!!devV.error && /administrador/i.test(devV.error.message), 'admin_devolver_pieza(): ella no devuelve piezas entregadas',
    devV.error ? 'rechazada' : 'RESPONDIO');
  const devP = await P.rpc('admin_devolver_pieza', devArgs);
  dice(devP.error?.code === '42501', 'admin_devolver_pieza() sin sesion, rechazada', devP.error ? 'rechazada ' + devP.error.code : 'RESPONDIO');
  const devA = await A.rpc('admin_devolver_pieza', devArgs);
  dice(!!devA.error && /no existe/i.test(devA.error.message), 'admin_devolver_pieza(): el dueno si (venta -1)',
    devA.error ? devA.error.message : 'RESPONDIO');
  const comprasV = await V.from('v_cliente_compras').select('devueltas, foto_path').limit(1);
  dice(!comprasV.error, 'v_cliente_compras dice cuantas se devolvieron', comprasV.error ? 'ERROR ' + comprasV.error.code : 'responde');

  // Quitar una pieza de una venta por verificar (esquema-quitar-por-verificar.sql):
  // de las dos caras, con su historia por la vista y cerrado sin sesion.
  const qvArgs = { p_venta_id: -1, p_modelo_id: -1, p_cantidad: 1, p_motivo: 'verificar' };
  const qvV = await V.rpc('quitar_de_venta', qvArgs);
  dice(!!qvV.error && /no existe/i.test(qvV.error.message), 'puede quitar una pieza de una venta por verificar (quitar_de_venta)',
    qvV.error ? qvV.error.message : 'RESPONDIO');
  const qvP = await P.rpc('quitar_de_venta', qvArgs);
  dice(qvP.error?.code === '42501', 'quitar_de_venta() sin sesion, rechazada', qvP.error ? 'rechazada ' + qvP.error.code : 'RESPONDIO');
  const vcV = await V.from('venta_cambios').select('id').limit(1);
  dice(vcV.error?.code === '42501', 'venta_cambios: ella no la lee en crudo', vcV.error ? 'rechazada ' + vcV.error.code : 'LA DEJO LEER');
  const vcP = await P.from('v_venta_cambios').select('venta_id').limit(1);
  dice(!!vcP.error || (vcP.data?.length ?? 0) === 0, 'v_venta_cambios sin sesion', vcP.error ? 'rechazada ' + vcP.error.code : (vcP.data?.length ?? 0) + ' filas');

  // Agregar y cambiar piezas (esquema-enlaces-y-editar.sql, #78): de las dos
  // caras, cerradas sin sesion. Con id -1, "no existe" prueba que la pudo
  // ejecutar sin tocar nada.
  const editar = [
    ['agregar_a_pedido', { p_reserva_id: -1, p_modelo_id: -1, p_cantidad: 1, p_motivo: 'verificar' }],
    ['agregar_a_venta', { p_venta_id: -1, p_modelo_id: -1, p_ubicacion_id: -1, p_cantidad: 1, p_motivo: 'verificar' }],
    ['cambiar_en_pedido', { p_reserva_id: -1, p_quitar_modelo: -1, p_quitar_cantidad: 1, p_agregar_modelo: -2, p_agregar_cantidad: 1, p_motivo: 'verificar' }],
    ['cambiar_en_venta', { p_venta_id: -1, p_quitar_modelo: -1, p_quitar_cantidad: 1, p_agregar_modelo: -2, p_ubicacion_id: -1, p_agregar_cantidad: 1, p_motivo: 'verificar' }],
  ];
  for (const [fn, args] of editar) {
    const rV = await V.rpc(fn, args);
    dice(!!rV.error && /no existe|no est/i.test(rV.error.message), `puede editar un pedido o una venta (${fn})`, rV.error ? rV.error.message : 'RESPONDIO');
    const rP = await P.rpc(fn, args);
    dice(rP.error?.code === '42501', `${fn}() sin sesion, rechazada`, rP.error ? 'rechazada ' + rP.error.code : 'RESPONDIO');
  }

  // Las piezas que van juntas (#78): ella lee los enlaces (solo ids), no los cambia.
  const enV = await V.from('v_enlaces').select('*').limit(1);
  dice(!enV.error && Object.keys(enV.data?.[0] ?? { familia: 0, enlazada: 0 }).every((k) => k === 'familia' || k === 'enlazada'),
    'v_enlaces: ella la lee, solo ids', enV.error ? 'ERROR ' + enV.error.code : 'responde');
  const enP = await P.from('v_enlaces').select('familia').limit(1);
  dice(!!enP.error || (enP.data?.length ?? 0) === 0, 'v_enlaces sin sesion', enP.error ? 'rechazada ' + enP.error.code : (enP.data?.length ?? 0) + ' filas');
  const peV = await V.from('producto_enlaces').select('familia_a').limit(1);
  dice(peV.error?.code === '42501', 'producto_enlaces: ella no la lee en crudo', peV.error ? 'rechazada ' + peV.error.code : 'LA DEJO LEER');
  const aeV = await V.rpc('admin_enlaces_de', { p_familia: -1, p_familias: [] });
  dice(!!aeV.error && /administrador/i.test(aeV.error.message), 'admin_enlaces_de(): ella no enlaza', aeV.error ? 'rechazada' : 'RESPONDIO');
  const aeP = await P.rpc('admin_enlaces_de', { p_familia: -1, p_familias: [] });
  dice(aeP.error?.code === '42501', 'admin_enlaces_de() sin sesion, rechazada', aeP.error ? 'rechazada ' + aeP.error.code : 'RESPONDIO');
  const aeA = await A.rpc('admin_enlaces_de', { p_familia: -1, p_familias: [] });
  dice(!!aeA.error && /no existe/i.test(aeA.error.message), 'admin_enlaces_de(): el dueno si (producto -1)', aeA.error ? aeA.error.message : 'RESPONDIO');

  /*
    EL LOTE EN CAMINO (esquema-lote-en-camino.sql).

    Lo que viene en un lote que no ha llegado vive en `por_llegar`, que no
    se lee en crudo con ninguna sesión; el dueño lo ve por `v_por_llegar`.
    `v_catalogo_base` lleva lo próximo dentro y no se abre a nadie: la venta
    lee `v_catalogo_venta`, que lo deja fuera. La clienta ve lo nuevo en
    `v_proximamente`, sin cantidad, ubicación ni pisos. Anotar y liberar
    son del dueño. Todo con id -1: la base rechaza antes de escribir.
  */
  });

  seccion('EL LOTE EN CAMINO', async (dice, nota) => {
  for (const [quien, S] of [['sin sesion', P], ['ella', V], ['el administrador', A]]) {
    const { error } = await S.from('por_llegar').select('id').limit(1);
    dice(error?.code === '42501', `por_llegar: ${quien} no la lee en crudo`, error ? 'rechazada ' + error.code : 'LA DEJO LEER');
  }
  for (const [quien, S] of [['sin sesion', P], ['ella', V]]) {
    const { error } = await S.from('v_catalogo_base').select('id').limit(1);
    dice(error?.code === '42501', `v_catalogo_base: ${quien}, cerrada`, error ? 'rechazada ' + error.code : 'LA DEJO LEER');
  }
  const plV = await V.from('v_por_llegar').select('id').limit(1);
  dice(!!plV.error || (plV.data?.length ?? 0) === 0, 'v_por_llegar: ella, nada', plV.error ? 'rechazada ' + plV.error.code : (plV.data?.length ?? 0) + ' filas');
  const plP = await P.from('v_por_llegar').select('id').limit(1);
  dice(!!plP.error || (plP.data?.length ?? 0) === 0, 'v_por_llegar sin sesion', plP.error ? 'rechazada ' + plP.error.code : (plP.data?.length ?? 0) + ' filas');
  const plA = await A.from('v_por_llegar').select('id, cantidad, recibida, es_nueva, hay').limit(1);
  dice(!plA.error, 'v_por_llegar: el dueno, lo que viene', plA.error ? 'ERROR ' + plA.error.code : 'responde');
  const proxP = await P.from('v_proximamente').select('*').limit(20);
  const clavesProx = [...new Set((proxP.data ?? []).flatMap((f) => Object.keys(f)))].sort().join(',');
  dice(!proxP.error && (clavesProx === '' || clavesProx === 'categoria,familia,foto_path,foto_thumb_path,id,nombre,para,precio_bs,precio_usd,sku,variante,variantes_nota'),
    'v_proximamente sin sesion, sus claves', proxP.error ? 'ERROR ' + proxP.error.code : clavesProx || 'sin piezas en camino');
  // Ni costo, ni pisos, ni cuántas vienen ni a dónde: eso es de la tienda.
  for (const col of ['costo_puesto_usd', 'precio_minimo_usd', 'piso_tramo_usd', 'por_llegar', 'ubicaciones_codigo']) {
    const f = await P.from('v_proximamente').select(col).limit(1);
    dice(!!f.error, col + ' no sale en Proximamente', f.error ? 'no existe la columna' : 'LA COLUMNA ESTA AHI');
  }
  // Lo próximo no se vende: ni en el catálogo de ella ni en el público.
  const proxA = await A.from('v_catalogo_admin').select('id').eq('proximamente', true).limit(500);
  const idsProx = (proxA.data ?? []).map((f) => f.id);
  for (const [donde, S, vista] of [['el catalogo de venta', V, 'v_catalogo_venta'], ['el catalogo publico', P, 'v_disponible_publico']]) {
    const r = idsProx.length ? await S.from(vista).select('id').in('id', idsProx) : { data: [], error: null };
    dice(!proxA.error && !r.error && (r.data?.length ?? 0) === 0, `lo proximo no esta en ${donde}`,
      proxA.error || r.error ? 'ERROR ' + (proxA.error ?? r.error).code
        : idsProx.length ? `${idsProx.length} en camino, ${r.data?.length ?? 0} a la venta` : 'ningun lote en camino');
  }
  const libArgs = { p_lote_id: -1, p_llegaron: [] };
  const libV = await V.rpc('admin_liberar_lote', libArgs);
  dice(!!libV.error && /administrador/i.test(libV.error.message), 'admin_liberar_lote(): ella no libera', libV.error ? 'rechazada' : 'RESPONDIO');
  const libP = await P.rpc('admin_liberar_lote', libArgs);
  dice(libP.error?.code === '42501', 'admin_liberar_lote() sin sesion, rechazada', libP.error ? 'rechazada ' + libP.error.code : 'RESPONDIO');
  const libA = await A.rpc('admin_liberar_lote', libArgs);
  dice(!!libA.error && /no existe/i.test(libA.error.message), 'admin_liberar_lote(): el dueno si (lote -1)', libA.error ? libA.error.message : 'RESPONDIO');
  const anoArgs = { p_lote_id: -1, p_modelo_id: -1, p_cantidades: [] };
  const anoV = await V.rpc('admin_guardar_por_llegar', anoArgs);
  dice(!!anoV.error && /administrador/i.test(anoV.error.message), 'admin_guardar_por_llegar(): ella no anota', anoV.error ? 'rechazada' : 'RESPONDIO');
  const anoP = await P.rpc('admin_guardar_por_llegar', anoArgs);
  dice(anoP.error?.code === '42501', 'admin_guardar_por_llegar() sin sesion, rechazada', anoP.error ? 'rechazada ' + anoP.error.code : 'RESPONDIO');

  /*
    LOS DIJES (esquema-dijes.sql).

    El dije va sin lo de tienda y en su propia escalera. Las cuentas que
    lo deciden (`tramo_de_carrito`, `costo_bcv_pieza`) son internas: no se
    ejecutan con ninguna sesión. Qué dije va en qué base vive en
    `reserva_armados`, que no se lee en crudo; la tienda lo ve por
    `v_pedido_armado`. La marca `armado` sale en el catálogo público: dice
    dije o base, ningún costo.
  */
  });

  seccion('LOS DIJES', async (dice, nota) => {
  for (const [quien, S] of [['sin sesion', P], ['ella', V], ['el administrador', A]]) {
    const { error } = await S.rpc('tramo_de_carrito', { p_items: [] });
    dice(error?.code === '42501', `tramo_de_carrito(): ${quien}, cerrada`, error ? 'rechazada ' + error.code : 'RESPONDIO');
  }
  for (const [quien, S] of [['sin sesion', P], ['ella', V]]) {
    const { error } = await S.rpc('costo_bcv_pieza', { p_costo_puesto_usd: 1, p_es_dije: true });
    dice(error?.code === '42501', `costo_bcv_pieza(): ${quien}, cerrada`, error ? 'rechazada ' + error.code : 'RESPONDIO');
  }
  const gaP = await P.rpc('guardar_armados', { p_reserva_id: -1, p_armados: [] });
  dice(gaP.error?.code === '42501', 'guardar_armados() sin sesion, cerrada', gaP.error ? 'rechazada ' + gaP.error.code : 'RESPONDIO');
  for (const [quien, S] of [['sin sesion', P], ['ella', V], ['el administrador', A]]) {
    const { error } = await S.from('reserva_armados').select('id').limit(1);
    dice(error?.code === '42501', `reserva_armados: ${quien} no la lee en crudo`, error ? 'rechazada ' + error.code : 'LA DEJO LEER');
  }
  // Rechazada por permiso, no por cualquier cosa: "no existe" sería otra falla.
  const paP = await P.from('v_pedido_armado').select('reserva_id').limit(1);
  dice(paP.error?.code === '42501', 'v_pedido_armado sin sesion, cerrada', paP.error ? 'rechazada ' + paP.error.code : (paP.data?.length ?? 0) + ' filas');
  const paV = await V.from('v_pedido_armado').select('reserva_id, dije_nombre, base_nombre, cantidad').limit(1);
  dice(!paV.error, 'v_pedido_armado: ella, para armar los pedidos', paV.error ? 'ERROR ' + paV.error.code : 'responde');
  const arP = await P.from('v_disponible_publico').select('id, armado').limit(1);
  dice(!arP.error, 'v_disponible_publico dice si es dije o base, sin sesion', arP.error ? 'ERROR ' + arP.error.code : 'responde');
  const sdV = await V.rpc('admin_sugerir_precio', { p_lote_id: null, p_costo_usd: 1, p_margen_pct: null, p_es_dije: true });
  // Que ella no obtenga la cuenta es lo que importa; si dejara de ser del
  // dueño, la comprobación de abajo lo dice.
  dice(!!sdV.error, 'admin_sugerir_precio(dije): ella no', sdV.error ? 'rechazada' : 'RESPONDIO');
  const sdA = await A.rpc('admin_sugerir_precio', { p_lote_id: null, p_costo_usd: 1, p_margen_pct: null, p_es_dije: true });
  dice(!sdA.error && sdA.data?.escalera === 'dije' && Number(sdA.data?.costo_operativo_usd) === 0,
    'admin_sugerir_precio(dije): sin lo de tienda y en su escalera',
    sdA.error ? 'ERROR ' + sdA.error.code : `escalera ${sdA.data?.escalera}, tienda ${sdA.data?.costo_operativo_usd}`);
  const esA = await A.from('grupos_precio').select('id, escalera').limit(1);
  dice(!esA.error, 'grupos_precio dice su escalera', esA.error ? 'ERROR ' + esA.error.code : 'responde');

  /*
    EL CATALOGO CLARO (esquema-catalogo-claro.sql).

    El catalogo le dice a la clienta, sin sesion, cuanto paga para apartar,
    cuantos dias tiene y cuantos minutos se guardan sus piezas:
    `reglas_pedido()` da esas tres y ninguna mas. Viven en `configuracion`,
    junto al margen minimo, que con el minimo de cada pieza despeja el
    costo: una clave de mas seria una fuga. Por lo mismo `configuracion`
    sigue cerrada a quien no tiene sesion.

    El tope de pedidos sin pagar es un disparador y `pedido_al_dia` (que
    ahora tambien suelta un apartado cuyo pago no llego) es interna: ninguna
    de las dos se llama a mano. La del disparador puede responder "no
    existe" en vez de "permiso": cualquier rechazo vale.
  */
  });

  seccion('EL CATALOGO CLARO', async (dice, nota) => {
  const reglasP = await P.rpc('reglas_pedido');
  dice(!reglasP.error && !!reglasP.data, 'reglas_pedido() abre sin sesion', reglasP.error ? 'ERROR ' + reglasP.error.code : 'responde');
  const clavesReglas = Object.keys(reglasP.data ?? {}).sort().join(',');
  dice(clavesReglas === 'apartado_dias,apartado_inicial_pct,reserva_minutos',
    'reglas_pedido() da solo las tres cifras del pedido', clavesReglas || 'sin claves');
  const confP = await P.from('configuracion').select('clave').limit(1);
  dice(!!confP.error || (confP.data?.length ?? 0) === 0, 'configuracion sin sesion, cerrada',
    confP.error ? 'rechazada ' + confP.error.code : (confP.data?.length ?? 0) + ' filas');
  for (const [quien, S] of [['sin sesion', P], ['ella', V]]) {
    const tope = await S.rpc('reserva_tope_sin_pagar');
    dice(!!tope.error, `reserva_tope_sin_pagar(): ${quien}, no se llama a mano`,
      tope.error ? 'rechazada ' + (tope.error.code ?? '') : 'RESPONDIO');
    const alDia = await S.rpc('pedido_al_dia', { p_reserva_id: -1 });
    dice(alDia.error?.code === '42501', `pedido_al_dia(): ${quien}, cerrada`,
      alDia.error ? 'rechazada ' + (alDia.error.code ?? '') : 'RESPONDIO');
  }

  /*
    BORRAR DE UN LOTE Y REACOMODAR (esquema-lote-y-grupos.sql). La fórmula
    del costo sola (`costo_bcv_con`) no la ejecuta nadie: es el costo, y la
    llaman las funciones de definidor. Borrar de un lote en camino y poner
    cada pieza en su grupo son del dueño. Reacomodar no se corre aquí con
    el dueño: movería sus precios.
  */
  });

  seccion('BORRAR DE UN LOTE Y REACOMODAR', async (dice, nota) => {
  for (const [quien, S] of [['sin sesion', P], ['ella', V], ['el administrador', A]]) {
    const { error } = await S.rpc('costo_bcv_con', { p_costo_puesto_usd: 1, p_es_dije: false, p_brecha: 1, p_merma: 1, p_tienda: 1 });
    dice(error?.code === '42501', `costo_bcv_con(): ${quien}, cerrada`, error ? 'rechazada ' + error.code : 'RESPONDIO');
  }
  const elV = await V.rpc('admin_eliminar_de_lote', { p_modelo_id: -1 });
  dice(!!elV.error && /administrador/i.test(elV.error.message), 'admin_eliminar_de_lote(): ella no borra', elV.error ? 'rechazada' : 'RESPONDIO');
  const elP = await P.rpc('admin_eliminar_de_lote', { p_modelo_id: -1 });
  dice(elP.error?.code === '42501', 'admin_eliminar_de_lote() sin sesion, rechazada', elP.error ? 'rechazada ' + elP.error.code : 'RESPONDIO');
  const elA = await A.rpc('admin_eliminar_de_lote', { p_modelo_id: -1 });
  dice(!!elA.error && /ya no existe/i.test(elA.error.message), 'admin_eliminar_de_lote(): el dueno si (pieza -1)', elA.error ? elA.error.message : 'RESPONDIO');
  const reV = await V.rpc('admin_reasignar_grupos');
  dice(!!reV.error && /administrador/i.test(reV.error.message), 'admin_reasignar_grupos(): ella no reacomoda', reV.error ? 'rechazada' : 'RESPONDIO');
  const reP = await P.rpc('admin_reasignar_grupos');
  dice(reP.error?.code === '42501', 'admin_reasignar_grupos() sin sesion, rechazada', reP.error ? 'rechazada ' + reP.error.code : 'RESPONDIO');

  /*
    LAS VENDEDORAS DEL LOCAL (esquema-vendedoras.sql y la función de
    servidor `vendedoras`). La vista es del dueño; la función crea cuentas
    con la llave maestra, así que tiene que decirle que no a todos menos a
    él. 'listar' no toca nada: solo responde si el permiso deja pasar.
  */
  });

  seccion('LAS VENDEDORAS DEL LOCAL', async (dice, nota) => {
  for (const [quien, S, filas] of [['sin sesion', P, false], ['ella', V, false], ['el administrador', A, true]]) {
    const { data, error } = await S.from('v_vendedoras').select('id, numero_vendedora').limit(1);
    const bien = filas ? !error : (!!error || (data?.length ?? 0) === 0);
    dice(bien, `v_vendedoras: ${quien}`, error ? (filas ? 'ERROR ' : 'rechazada ') + error.code : (data?.length ?? 0) + ' fila(s)');
  }
  const estadoFn = async (S) => {
    const { error } = await S.functions.invoke('vendedoras', { body: { accion: 'listar' } });
    return error ? (error.context?.status ?? 0) : 200;
  };
  for (const [quien, S, esperado] of [['sin sesion', P, 401], ['ella', V, 403], ['el administrador', A, 200]]) {
    const estado = await estadoFn(S);
    dice(estado === esperado, `funcion vendedoras: ${quien} (${esperado})`,
      estado === 404 ? 'NO ESTA PUBLICADA: ver INSTALACION.md' : 'responde ' + estado);
  }

  /*
    LA LANDING Y LAS OFERTAS (esquema-landing-y-ofertas.sql, #65, y
    esquema-ofertas-en-pantallas.sql, #66).

    La landing es de todos y no lleva una cifra. Las ofertas y sus códigos
    las ve la tienda y las maneja el dueño: las tablas no las lee nadie en
    crudo, las vistas del dueño salen vacías para ella, y lo que se le da a
    quien no tiene sesión (`ofertas_publicas`, `emitir_oferta`, `cotizar_pedido`)
    no trae ni una clave de costo, piso o margen, ni dice qué códigos existen.
    Todo con id -1 o con datos que no escriben nada: la base rechaza antes.
  */
  });

  seccion('LA LANDING Y LAS OFERTAS', async (dice, nota) => {
  const TABLAS_OFERTAS = [
    'landing_secciones', 'catalogo_miradas', 'ofertas_casa', 'oferta_casa_items',
    'seleccion_manual', 'combos_rearmados', 'combos_semana', 'combo_semana_items',
    'ofertas_codigos', 'ofertas_codigo_items',
  ];
  for (const tabla of TABLAS_OFERTAS) {
    for (const [quien, S] of [['sin sesion', P], ['ella', V], ['el administrador', A]]) {
      const { error } = await S.from(tabla).select('*').limit(1);
      dice(error?.code === '42501', `${tabla}: ${quien} no la lee en crudo`, error ? 'rechazada ' + error.code : 'LA DEJO LEER');
    }
  }
  /** Las claves de un jsonb, en cualquier nivel. */
  const clavesDe = (x) => (x && typeof x === 'object')
    ? Object.entries(x).flatMap(([k, v]) => [k, ...clavesDe(v)])
    : [];

  const landP = await P.from('v_landing').select('*');
  const clavesLanding = [...new Set((landP.data ?? []).flatMap((s) => [...Object.keys(s), ...clavesDe(s.datos)]))];
  dice(!landP.error && (landP.data?.length ?? 0) > 0, 'v_landing abre sin sesion', landP.error ? 'ERROR ' + landP.error.code : (landP.data?.length ?? 0) + ' secciones');
  dice(clavesLanding.every((c) => !/costo|piso|margen|operativo|precio|usd|bs/i.test(c)),
    'v_landing: ninguna columna de dinero', clavesLanding.join(',') || 'sin filas');
  const landEsc = await P.from('v_landing').update({ titulo: 'x' }).eq('id', -1);
  dice(landEsc.error?.code === '42501', 'v_landing: sin sesion no la reescribe', landEsc.error ? 'rechazada ' + landEsc.error.code : 'LA DEJO ESCRIBIR');

  const ofP = await P.rpc('ofertas_publicas');
  const clavesOf = [...new Set(clavesDe(ofP.data))].filter((c) => claveDeCosto.test(c));
  dice(!ofP.error && clavesOf.length === 0, 'ofertas_publicas() sin costo, piso ni margen',
    ofP.error ? 'ERROR ' + ofP.error.code : clavesOf.length ? 'TRAE ' + clavesOf.join(', ') : 'limpio, en todos los niveles');
  dice(!ofP.error && typeof ofP.data?.encendidas === 'boolean', 'ofertas_publicas() dice si estan encendidas',
    ofP.error ? 'ERROR ' + ofP.error.code : String(ofP.data?.encendidas));
  // Sin piezas no se emite nada: el error es de negocio, no de permiso. Una
  // emision buena escribiria un codigo, y esta comprobacion no escribe.
  const emiP = await P.rpc('emitir_oferta', { p_origen: 'dos_vistas', p_modelos: [], p_ref: null, p_visitante: crypto.randomUUID() });
  dice(!!emiP.error && emiP.error.code !== '42501' && !emiP.data, 'emitir_oferta() abre sin sesion y pide las piezas',
    emiP.error ? emiP.error.message : 'EMITIO CON CERO PIEZAS');

  // El total del carrito con un codigo que no existe: dice solo "no vale".
  const piezaP = await P.from('v_disponible_publico').select('id').limit(1);
  if (piezaP.data?.length) {
    const cotC = await P.rpc('cotizar_pedido', { p_items: [{ modelo_id: piezaP.data[0].id, cantidad: 1 }], p_codigos: ['LUX-222222'] });
    const c0 = cotC.data?.codigos?.[0];
    dice(!cotC.error && c0?.motivo === 'no_vale', 'cotizar_pedido(): un codigo inventado "no vale"',
      cotC.error ? 'ERROR ' + cotC.error.code : JSON.stringify(c0 ?? null));
    dice(!cotC.error && !!c0 && (c0.pct ?? null) === null, 'cotizar_pedido(): sin porcentaje para un codigo que no vale',
      cotC.error ? 'ERROR ' + cotC.error.code : 'pct ' + String(c0?.pct ?? null));
  } else {
    dice(false, 'cotizar_pedido() con codigo: hace falta una pieza libre', 'v_disponible_publico vacia');
    dice(false, 'cotizar_pedido(): sin porcentaje para un codigo que no vale', 'sin pieza');
  }

  // La tienda revisa un codigo; quien no tiene sesion no.
  const verP = await P.rpc('ver_oferta', { p_codigo: 'LUX-222222' });
  dice(verP.error?.code === '42501', 'ver_oferta() sin sesion, rechazada', verP.error ? 'rechazada ' + verP.error.code : 'RESPONDIO');
  const verV = await V.rpc('ver_oferta', { p_codigo: 'LUX-222222' });
  dice(!verV.error && verV.data?.estado === 'no_existe', 'ver_oferta(): ella revisa un codigo', verV.error ? 'ERROR ' + verV.error.code : String(verV.data?.estado));

  // Las admin_* nuevas: ella recibe "solo un administrador", sin sesion 42501.
  const ADMIN_OFERTAS = [
    ['admin_guardar_seccion', { p_id: -1, p_tipo: 'portada', p_titulo: null, p_texto: null, p_datos: {}, p_visible: null }],
    ['admin_ordenar_secciones', { p_ids: [] }],
    ['admin_borrar_seccion', { p_id: -1 }],
    ['admin_guardar_oferta_casa', { p_id: -1, p_nombre: 'x', p_texto: null, p_foto: null, p_pct: 5, p_desde: null, p_hasta: null, p_modelos: [], p_activa: false }],
    ['admin_seleccion', { p_modelo_id: -1, p_accion: 'auto' }],
    ['admin_rearmar_combos', { p_combos: [] }],
    ['admin_anular_codigo', { p_codigo: 'LUX-222222', p_motivo: 'prueba' }],
    ['admin_anular_codigos_de', { p_origen: 'combo', p_ref: -1, p_motivo: 'prueba' }],
    ['admin_cifras_ofertas', {}],
    ['admin_guardar_cifra_oferta', { p_clave: 'seleccion_pct', p_valor: 5 }],
    // Dama, caballero o unisex (#67).
    ['admin_fijar_para', { p_modelos: [], p_para: 'dama' }],
    // El descuento fijo de una clienta y el revendedor enlazado a su ficha (#70).
    ['admin_descuento_cliente', { p_cliente_id: -1, p_pct: 20 }],
    ['admin_enlazar_cliente_revendedor', { p_revendedor_id: -1, p_cliente_id: null }],
    // El crédito de una clienta (#71).
    ['admin_fijar_credito', { p_cliente_id: -1, p_dias: 10, p_tope_usd: null }],
    ['admin_anular_credito', { p_venta_id: -1, p_devolver: false }],
  ];
  for (const [fn, args] of ADMIN_OFERTAS) {
    const v = await V.rpc(fn, args);
    dice(!!v.error && /administrador/i.test(v.error.message), `${fn}(): ella no`, v.error ? 'rechazada' : 'RESPONDIO');
    const p = await P.rpc(fn, args);
    dice(p.error?.code === '42501', `${fn}() sin sesion, rechazada`, p.error ? 'rechazada ' + p.error.code : 'RESPONDIO');
  }
  const cifrasA = await A.rpc('admin_cifras_ofertas');
  dice(!cifrasA.error && !!cifrasA.data, 'admin_cifras_ofertas(): el dueno las lee', cifrasA.error ? cifrasA.error.message : 'responde');

  // Las vistas del dueño: vacias para ella, cerradas sin sesion.
  const VISTAS_OFERTAS = [
    'v_ofertas', 'v_ofertas_mes', 'v_miradas', 'v_landing_admin', 'v_seleccion_admin',
    'v_ofertas_casa_admin', 'v_combos_admin',
    // Quién le debe a la tienda (#71).
    'v_credito',
  ];
  for (const vista of VISTAS_OFERTAS) {
    const v = await V.from(vista).select('*').limit(1);
    dice(!v.error && (v.data?.length ?? 0) === 0, `${vista}: ella la ve vacia`, v.error ? 'ERROR ' + v.error.code : (v.data?.length ?? 0) + ' filas');
    const p = await P.from(vista).select('*').limit(1);
    dice(p.error?.code === '42501', `${vista}: sin sesion, cerrada`, p.error ? 'rechazada ' + p.error.code : 'LA DEJO LEER');
    const a = await A.from(vista).select('*').limit(1);
    dice(!a.error, `${vista}: el dueno la lee`, a.error ? 'ERROR ' + a.error.code : 'responde');
  }

  // El crédito (#71). El número de vencidos es del dueño: ella recibe 0.
  const vencV = await V.rpc('creditos_vencidos');
  dice(!vencV.error && Number(vencV.data) === 0, 'creditos_vencidos(): a ella, 0', vencV.error ? 'ERROR ' + vencV.error.code : String(vencV.data));
  const vencP = await P.rpc('creditos_vencidos');
  dice(vencP.error?.code === '42501', 'creditos_vencidos() sin sesion, rechazada', vencP.error ? 'rechazada ' + vencP.error.code : 'RESPONDIO');
  const vencA = await A.rpc('creditos_vencidos');
  dice(!vencA.error && Number.isFinite(Number(vencA.data)), 'creditos_vencidos(): el dueno lo lee', vencA.error ? 'ERROR ' + vencA.error.code : String(vencA.data));
  // Lo que el mostrador enseña de una clienta: ella sí, sin sesión no.
  const credV = await V.rpc('credito_de_clienta', { p_cliente_id: -1 });
  dice(!credV.error, 'credito_de_clienta(): ella la lee', credV.error ? 'ERROR ' + credV.error.code : 'responde');
  const credP = await P.rpc('credito_de_clienta', { p_cliente_id: -1 });
  dice(credP.error?.code === '42501', 'credito_de_clienta() sin sesion, rechazada', credP.error ? 'rechazada ' + credP.error.code : 'RESPONDIO');
  // Vender a crédito: sin sesión, nunca. Ella sí (con una ficha que no
  // existe, para no vender nada de verdad).
  const aCredP = await P.rpc('vender_a_credito', { p_items: [], p_cliente_id: -1, p_metodo: 'pago_movil' });
  dice(aCredP.error?.code === '42501', 'vender_a_credito() sin sesion, rechazada', aCredP.error ? 'rechazada ' + aCredP.error.code : 'RESPONDIO');
  const aCredV = await V.rpc('vender_a_credito', { p_items: [], p_cliente_id: -1, p_metodo: 'pago_movil' });
  dice(!!aCredV.error && /ficha/i.test(aCredV.error.message), 'vender_a_credito(): ella llega, sin vender nada', aCredV.error ? aCredV.error.message : 'VENDIO');
  const cliCred = await V.from('v_clientes').select('credito_dias, credito_tope_usd').limit(1);
  dice(!cliCred.error, 'v_clientes: ella ve el crédito de la clienta', cliCred.error ? 'ERROR ' + cliCred.error.code : 'responde');

  // Las funciones de adentro de las ofertas no las llama nadie a mano (a
  // ella ya la rechaza FUNCIONES_CERRADAS).
  for (const [fn, args] of FUNCIONES_DE_OFERTAS) {
    for (const [quien, S] of [['sin sesion', P], ['el administrador', A]]) {
      const { error } = await S.rpc(fn, args);
      dice(error?.code === '42501', `${fn}(): ${quien}, cerrada`, error ? 'rechazada ' + (error.code ?? '') : 'RESPONDIO');
    }
  }

  // El codigo, en las lineas de Pedidos, de las ventas por verificar y de
  // la ficha de la clienta (#66): las columnas estan y ninguna es de costo.
  const CON_CODIGO = [
    ['v_pedido_vendedora', 'oferta_codigo, oferta_pct, precio_sin_oferta_usd'],
    ['v_ventas_por_verificar', 'oferta_codigo, oferta_pct, precio_sin_oferta_bs'],
    ['v_cliente_compras', 'oferta_codigo, oferta_pct, precio_sin_oferta_bs'],
  ];
  for (const [vista, cols] of CON_CODIGO) {
    const r = await V.from(vista).select(cols).limit(1);
    dice(!r.error, `${vista}: trae el codigo de cada linea`, r.error ? 'ERROR ' + r.error.code : 'responde');
    const t = await V.from(vista).select('*').limit(50);
    const deCosto = [...new Set((t.data ?? []).flatMap((f) => Object.keys(f)).filter((c) => claveDeCosto.test(c)))];
    dice(!t.error && deCosto.length === 0, `${vista}: sin costo, piso ni margen`,
      t.error ? 'ERROR ' + t.error.code : deCosto.length ? 'TRAE ' + deCosto.join(', ') : 'limpio');
  }

  /*
    EL INVENTARIO DEL REVENDEDOR (#72, esquema-inventario-revendedor.sql).
    Su inventario se calcula por dentro (`rv_inventario`, revocada a todos);
    sus ajustes no se leen en crudo; el dueño lo ve por su vista y él por
    `rv_mi_inventario`, con su testigo. Vender para su inventario es de la
    tienda, nunca sin sesión.
  */
  });

  seccion('EL INVENTARIO DEL REVENDEDOR', async (dice, nota) => {
  for (const [quien, S] of [['sin sesion', P], ['ella', V], ['el administrador', A]]) {
    const { error } = await S.from('revendedor_ajustes').select('*').limit(1);
    dice(error?.code === '42501', `revendedor_ajustes: ${quien} no la lee en crudo`, error ? 'rechazada ' + error.code : 'LA DEJO LEER');
  }
  const INVENTARIO_CERRADAS = [
    ['rv_inventario', { p_revendedor_id: -1 }],
    ['rv_libre_de', { p_revendedor_id: -1, p_modelo_id: -1 }],
    ['rv_inventario_alcanza', { p_revendedor_id: -1, p_modelo_id: -1, p_salen: 0 }],
  ];
  for (const [fn, args] of INVENTARIO_CERRADAS) {
    for (const [quien, S] of [['sin sesion', P], ['ella', V], ['el administrador', A]]) {
      const { error } = await S.rpc(fn, args);
      dice(error?.code === '42501', `${fn}(): ${quien}, cerrada`, error ? 'rechazada ' + (error.code ?? '') : 'RESPONDIO');
    }
  }
  {
    const v = await V.from('v_inventario_revendedores').select('*').limit(1);
    dice(!v.error && (v.data?.length ?? 0) === 0, 'v_inventario_revendedores: ella la ve vacia', v.error ? 'ERROR ' + v.error.code : (v.data?.length ?? 0) + ' filas');
    const p = await P.from('v_inventario_revendedores').select('*').limit(1);
    dice(p.error?.code === '42501', 'v_inventario_revendedores: sin sesion, cerrada', p.error ? 'rechazada ' + p.error.code : 'LA DEJO LEER');
    const a = await A.from('v_inventario_revendedores').select('*').limit(50);
    const deCosto = [...new Set((a.data ?? []).flatMap((f) => Object.keys(f)).filter((c) => claveDeCosto.test(c)))];
    dice(!a.error && deCosto.length === 0, 'v_inventario_revendedores: el dueno la lee, sin costo',
      a.error ? 'ERROR ' + a.error.code : deCosto.length ? 'TRAE ' + deCosto.join(', ') : 'limpio');
    const vpP = await P.rpc('vender_para_inventario', { p_tipo: 'detal', p_metodo: 'efectivo_bs', p_items: [] });
    dice(vpP.error?.code === '42501', 'vender_para_inventario() sin sesion, rechazada', vpP.error ? 'rechazada ' + vpP.error.code : 'RESPONDIO');
    const vpV = await V.rpc('vender_para_inventario', { p_tipo: 'detal', p_metodo: 'efectivo_bs', p_items: [], p_cliente_id: -1 });
    dice(!!vpV.error && /revendedor/i.test(vpV.error.message), 'vender_para_inventario(): ella llega, sin vender nada', vpV.error ? vpV.error.message : 'VENDIO');
    for (const [fn, args] of [
      ['rv_mi_inventario', { p_sesion: 'x'.repeat(40) }],
      ['rv_ajustar_inventario', { p_sesion: 'x'.repeat(40), p_modelo_id: -1, p_cantidad: 1, p_motivo: 'prueba' }],
    ]) {
      const { error } = await P.rpc(fn, args);
      dice(error?.code === '28000', `${fn}() con un testigo falso, rechazada`, error ? 'rechazada ' + error.code : 'RESPONDIO');
    }
  }

  /*
    EL CATÁLOGO DEL REVENDEDOR (#73, esquema-catalogo-revendedor.sql).
    Su tema lo guarda él con su testigo; las dos funciones del logo solo
    las ejecuta la función de servidor, con la llave maestra: ni sin
    sesión ni con la de la tienda.
  */
  {
    const perfilP = await P.rpc('rv_perfil_publico', { p_usuario: 'nadie-con-este-usuario' });
    dice(!perfilP.error, 'rv_perfil_publico() sin sesion (#73)', perfilP.error ? 'ERROR ' + perfilP.error.code : 'responde');
    const temaP = await P.rpc('rv_guardar_tema', { p_sesion: 'x'.repeat(40), p_tema: {} });
    dice(temaP.error?.code === '28000', 'rv_guardar_tema() con un testigo falso, rechazada', temaP.error ? 'rechazada ' + temaP.error.code : 'RESPONDIO');
    const temaV = await V.rpc('admin_tema_revendedor', { p_revendedor: -1, p_tema: {} });
    dice(!!temaV.error, 'admin_tema_revendedor(): cerrada para ella', temaV.error ? 'rechazada ' + (temaV.error.code ?? '') : 'RESPONDIO');
    for (const [quien, cliente] of [['sin sesion', P], ['ella', V], ['el dueno', A]]) {
      for (const [fn, args] of [
        ['rv_tema_valido', { p: {} }],
        ['rv_usuario_para_logo', { p_sesion: 'x'.repeat(40) }],
        ['rv_poner_logo', { p_sesion: 'x'.repeat(40), p_ruta: 'revendedores/x/1763900000000.webp' }],
      ]) {
        const { error } = await cliente.rpc(fn, args);
        dice(error?.code === '42501', `${fn}(): ${quien}, cerrada`, error ? 'rechazada ' + error.code : 'RESPONDIO');
      }
    }
  }

  // Con el código de un revendedor de prueba (LUX_REVENDEDOR en el entorno),
  // se entra como él y se mira lo que ve. Sin la variable, se salta.
  if (process.env.LUX_REVENDEDOR) {
    const R = cliente();
    const ent = await R.rpc('rv_entrar', { p_codigo: process.env.LUX_REVENDEDOR });
    dice(!ent.error, 'el revendedor entra con su codigo', ent.error ? ent.error.message : ent.data?.nombre);
    if (!ent.error) {
      const s = ent.data.sesion;
      const piezas = await R.rpc('rv_piezas', { p_sesion: s }).limit(1);
      const claves = Object.keys(piezas.data?.[0] ?? {});
      const deCosto = claves.filter((c) => /costo|piso|margen|operativo/.test(c));
      dice(!piezas.error && deCosto.length === 0, 'rv_piezas() sin costo, piso ni margen',
        piezas.error ? 'ERROR ' + piezas.error.code : deCosto.length ? 'TRAE ' + deCosto.join(', ') : claves.length + ' columnas');
      const res = await R.rpc('rv_resumen', { p_sesion: s });
      dice(!res.error && res.data?.tope, 'rv_resumen(), su panel', res.error ? 'ERROR ' + res.error.code : 'responde');
      // #74: trae su tema y cuándo vence lo que debe a Lux; nada de costo.
      const clavesRes = Object.keys(res.data ?? {});
      const deCostoRes = clavesRes.filter((c) => /costo|piso|margen|operativo/.test(c));
      dice(!res.error && 'tema' in (res.data ?? {}) && 'vence_lux_en' in (res.data ?? {}) && deCostoRes.length === 0,
        'rv_resumen() con tema y vence_lux_en, sin costo',
        res.error ? 'ERROR ' + res.error.code : deCostoRes.length ? 'TRAE ' + deCostoRes.join(', ') : clavesRes.length + ' claves');
      // Sus pedidos traen lo que le paga a Lux (es suyo), pero nada de costo.
      const ped = await R.rpc('rv_apartados', { p_sesion: s });
      const clavesPed = (ped.data ?? []).flatMap((a) => Object.keys(a));
      const deCostoPed = [...new Set(clavesPed.filter((c) => /costo|piso|margen|operativo/.test(c)))];
      dice(!ped.error && deCostoPed.length === 0, 'rv_apartados() sin costo, piso ni margen',
        ped.error ? 'ERROR ' + ped.error.code : deCostoPed.length ? 'TRAE ' + deCostoPed.join(', ') : 'limpio');
      // Su inventario (#72): lo suyo, sin costo ni lo que paga a Lux.
      const mi = await R.rpc('rv_mi_inventario', { p_sesion: s });
      const clavesMi = [...new Set((mi.data ?? []).flatMap((x) => Object.keys(x)))];
      const deCostoMi = clavesMi.filter((c) => /costo|piso|margen|operativo|lux/.test(c));
      dice(!mi.error && deCostoMi.length === 0, 'rv_mi_inventario() sin costo ni lo de Lux',
        mi.error ? 'ERROR ' + mi.error.code : deCostoMi.length ? 'TRAE ' + deCostoMi.join(', ') : 'limpio');
      const ajeno = await R.from('v_catalogo_venta').select('id').limit(1);
      dice(!!ajeno.error || (ajeno.data?.length ?? 0) === 0, 'el revendedor no lee el catalogo de venta',
        ajeno.error ? 'rechazada ' + ajeno.error.code : (ajeno.data?.length ?? 0) + ' filas');
      await R.rpc('rv_salir', { p_sesion: s });
    }
  } else {
    nota('  (sin LUX_REVENDEDOR: se saltan las que entran como revendedor)');
  }

  });

  seccion('LOS PERFUMES', async (dice) => {
    // La ficha es pública (el catálogo la lee sin sesión) y no trae costos.
    const fp = await P.from('v_perfume_ficha').select('*').limit(1);
    const deCosto = Object.keys(fp.data?.[0] ?? {}).filter((k) => /costo|margen|piso/.test(k));
    dice(!fp.error && deCosto.length === 0, 'v_perfume_ficha: sin sesion, sin costos',
      fp.error ? 'ERROR ' + fp.error.code : deCosto.length ? 'TRAE ' + deCosto.join(', ') : 'responde');
    for (const t of ['perfume_notas', 'perfume_acordes', 'perfume_fichas', 'perfume_ficha_acordes', 'perfume_ficha_notas']) {
      const r = await V.from(t).select('*').limit(1);
      dice(r.error?.code === '42501', `${t}: ella no la lee en crudo`, r.error ? 'rechazada ' + r.error.code : 'LA DEJO LEER');
    }
    const bib = await V.from('v_perfume_notas').select('id').limit(1);
    dice(!bib.error, 'v_perfume_notas: ella la lee', bib.error ? 'ERROR ' + bib.error.code : 'responde');
    const LLAMADAS = [
      ['admin_guardar_nota', { p_id: null, p_nombre: 'X', p_foto_path: null, p_foto_thumb_path: null }],
      ['admin_guardar_acorde', { p_id: null, p_nombre: 'X', p_color: null }],
      ['admin_guardar_ficha_perfume', { p_familia: -1, p_descripcion: null, p_perfil: {}, p_acordes: [], p_notas: [] }],
    ];
    for (const [fn, args] of LLAMADAS) {
      const v = await V.rpc(fn, args);
      dice(!!v.error && /administrador/i.test(v.error.message), `${fn}(): ella no`, v.error ? 'rechazada' : 'RESPONDIO');
      const p = await P.rpc(fn, args);
      dice(p.error?.code === '42501', `${fn}() sin sesion, rechazada`, p.error ? 'rechazada ' + p.error.code : 'RESPONDIO');
    }
    const fa = await A.rpc('admin_guardar_ficha_perfume', LLAMADAS[2][1]);
    dice(!!fa.error && /no existe/i.test(fa.error.message), 'admin_guardar_ficha_perfume(): el dueno si (producto -1)', fa.error ? fa.error.message : 'RESPONDIO');
  });

  seccion('TIPOS DE PRODUCTO (#83 Y #84)', async (dice) => {
    const tp = await P.from('v_tipos_producto').select('*').order('orden');
    const claves = (tp.data ?? []).map((t) => t.clave);
    dice(!tp.error && claves.includes('joya'), 'v_tipos_producto: sin sesion, legible',
      tp.error ? 'ERROR ' + tp.error.code : claves.join(', '));
    const fp = await P.from('v_producto_ficha').select('*').limit(1);
    const deCosto = Object.keys(fp.data?.[0] ?? {}).filter((k) => /costo|margen|piso/.test(k));
    dice(!fp.error && deCosto.length === 0, 'v_producto_ficha: sin sesion, sin costos',
      fp.error ? 'ERROR ' + fp.error.code : deCosto.length ? 'TRAE ' + deCosto.join(', ') : 'responde');
    for (const t of ['tipos_producto', 'producto_fichas']) {
      const r = await V.from(t).select('*').limit(1);
      dice(r.error?.code === '42501', `${t}: ella no la lee en crudo`, r.error ? 'rechazada ' + r.error.code : 'LA DEJO LEER');
    }
    const LLAMADAS = [
      ['admin_guardar_tipo', { p_clave: 'prueba', p_singular: 'Prueba', p_plural: 'Pruebas', p_con_descuento: false, p_materiales: null, p_campos: [] }],
      ['admin_borrar_tipo', { p_clave: 'prueba' }],
      ['admin_guardar_ficha_producto', { p_familia: -1, p_descripcion: null, p_valores: {}, p_fotos: [] }],
    ];
    for (const [fn, args] of LLAMADAS) {
      const v = await V.rpc(fn, args);
      dice(!!v.error && /administrador/i.test(v.error.message), `${fn}(): ella no`, v.error ? 'rechazada' : 'RESPONDIO');
      const p = await P.rpc(fn, args);
      dice(p.error?.code === '42501', `${fn}() sin sesion, rechazada`, p.error ? 'rechazada ' + p.error.code : 'RESPONDIO');
    }
    // #84: un producto de un tipo sin descuento (p.ej. perfume) no recibe descuento por cantidad.
    const noJoya = await P.from('v_disponible_publico').select('id, categoria').eq('categoria', 'perfume').limit(1).maybeSingle();
    if (noJoya.data) {
      const cot = await P.rpc('cotizar_pedido', { p_items: [{ modelo_id: noJoya.data.id, cantidad: 6 }] });
      const desc = Number(cot.data?.descuento_pct ?? -1);
      dice(!cot.error && desc === 0, '#84 cotizar_pedido: 6 perfumes -> 0 %',
        cot.error ? 'ERROR ' + cot.error.code : `descuento_pct=${desc}`);
    }
  });

  // Todas las secciones a la vez: son independientes y casi todo es leer.
  // Cada una escribe en su búfer y el informe sale en el orden de siempre.
  // Una sección que se cae cuenta como fallo y no tumba a las demás.
  const informes = await Promise.all(secciones.map(async ({ titulo, fn }) => {
    const lineas = [];
    const suya = (bien, etiqueta, detalle) => {
      if (!bien) fallos++;
      lineas.push(linea(bien, etiqueta, detalle));
    };
    try {
      await fn(suya, (texto) => lineas.push(texto));
    } catch (e) {
      fallos++;
      lineas.push(linea(false, 'la seccion se cayo', e instanceof Error ? e.message : String(e)));
    }
    return '\n' + titulo + '\n' + lineas.join('\n');
  }));
  for (const informe of informes) console.log(informe);

  console.log('');
  if (fallos) {
    console.log(fallos + ' COMPROBACION(ES) MAL. No publiques hasta entender por que.');
    process.exit(1);
  }
  console.log('Todo cerrado. ' + 0 + ' fallos.');
}

main().catch((e) => { console.error('\n' + e.message); process.exit(1); });
