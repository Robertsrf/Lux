import { formatearBcv, formatearBinance, formatearBs, formatearMonto, restarCifras, sumarCifras } from './dinero.ts';
import { CATEGORIAS_CAJA, METODOS_PAGO } from './tipos.ts';

/**
 * Las cuentas (#80). La base da los renglones ya contados (`admin_libro`,
 * `admin_cuentas_meses`, `admin_reinvertido`); aquí solo se agrupan, se
 * acumulan para enseñarlos y se nombran. Ninguna regla de dinero nueva.
 */
export type Moneda = 'bcv' | 'binance' | 'bs';

/** Una fila de `admin_flujo()` (#75): lo que hay hoy (mercancía, te deben...). */
export interface FilaFlujo { orden: number; grupo: string; concepto: string; bs: number | string | null; binance: number | string | null; bcv: number | string | null }
type Num = number | string | null;
const n = (v: Num | undefined): number => (v === null || v === undefined || v === '' ? 0 : Number(v) || 0);
const r2 = (v: number): number => Math.round(v * 100) / 100;

export interface Movimiento {
  dia: string;
  momento: string | null;
  tipo: string;
  categoria: string | null;
  metodo: string | null;
  signo: number;
  bs: Num;
  binance: Num;
  bcv: Num;
  por_verificar: boolean;
  venta_id: number | null;
  reserva_id: number | null;
  apartado_id: number | null;
  lote_id: number | null;
  caja_id: number | null;
  inversion_id: number | null;
  detalle: string | null;
}

export type FilaLibro = Movimiento & { saldo: number | null };
export interface DiaLibro { dia: string; filas: FilaLibro[]; entra: number; sale: number }

/** El monto de un movimiento en la moneda elegida, siempre positivo. */
export const montoDe = (m: Pick<Movimiento, 'bs' | 'binance' | 'bcv'>, moneda: Moneda): number => n(m[moneda]);

/**
 * El libro partido por día. El renglón `saldo_anterior` (lo de antes del
 * período) sale aparte como `venias`; con `conSaldo`, cada renglón lleva lo
 * que había después de él.
 */
export function librePorDias(movs: Movimiento[], moneda: Moneda, conSaldo: boolean): { venias: number | null; dias: DiaLibro[] } {
  const anterior = movs.find((m) => m.tipo === 'saldo_anterior');
  const venias = conSaldo ? (anterior ? anterior.signo * montoDe(anterior, moneda) : 0) : null;
  let saldo = venias ?? 0;
  const dias: DiaLibro[] = [];
  for (const m of movs) {
    if (m.tipo === 'saldo_anterior') continue;
    const monto = montoDe(m, moneda);
    saldo = m.signo > 0 ? sumarCifras([saldo, monto]) : restarCifras(saldo, monto);
    let d = dias.at(-1);
    if (!d || d.dia !== m.dia) { d = { dia: m.dia, filas: [], entra: 0, sale: 0 }; dias.push(d); }
    d.filas.push({ ...m, saldo: conSaldo ? saldo : null });
    if (m.signo > 0) d.entra = sumarCifras([d.entra, monto]); else d.sale = sumarCifras([d.sale, monto]);
  }
  return { venias, dias };
}

export type FiltroLibro = 'todo' | 'ventas' | 'abonos' | 'gastos' | 'lotes' | 'inversiones' | 'dueno';
const TIPOS_FILTRO: Record<Exclude<FiltroLibro, 'todo'>, string[]> = {
  ventas: ['venta'],
  abonos: ['abono'],
  gastos: ['gasto', 'devolucion', 'otro_ingreso'],
  lotes: ['lote_mercancia', 'lote_exhibidores'],
  inversiones: ['inversion'],
  dueno: ['retiro', 'aporte'],
};

/** Lo que pide el filtro. El saldo anterior solo se queda sin filtro: con uno, no hay saldo. */
export function filtrarLibro(movs: Movimiento[], filtro: FiltroLibro, metodo: string | null): Movimiento[] {
  const todo = filtro === 'todo' && !metodo;
  return movs.filter((m) => {
    if (m.tipo === 'saldo_anterior') return todo;
    if (filtro !== 'todo' && !TIPOS_FILTRO[filtro].includes(m.tipo)) return false;
    return !metodo || m.metodo === metodo;
  });
}

export const CONCEPTOS = ['entro', 'aportes', 'gastos_tienda', 'empaque_pagado', 'mercancia', 'inversiones', 'retiros',
  'devoluciones', 'quedo', 'vendido', 'mercancia_vendida', 'empaque', 'te_dejo', 'gastos_ganancia', 'ganaste'] as const;
export type Concepto = typeof CONCEPTOS[number];
export type Mes = Record<Concepto, number>;
export interface FilaMes { mes: string; concepto: string; bs: Num; binance: Num; bcv: Num }

/** Las filas de `admin_cuentas_meses`, un registro por mes, en la moneda elegida. */
export function porMes(filas: FilaMes[], moneda: Moneda): Map<string, Mes> {
  const meses = new Map<string, Mes>();
  for (const f of filas) {
    if (!(CONCEPTOS as readonly string[]).includes(f.concepto)) continue;
    let m = meses.get(f.mes);
    if (!m) { m = Object.fromEntries(CONCEPTOS.map((c) => [c, 0])) as Mes; meses.set(f.mes, m); }
    m[f.concepto as Concepto] = n(f[moneda]);
  }
  return meses;
}

export interface Paso { texto: string; valor: number; desde: number; tipo: 'entra' | 'sale' | 'total' }

/** Lo que quedó sin contar lo invertido en el local, que va aparte (15/12/2026). */
export const quedoOperacion = (m: Pick<Mes, 'quedo' | 'inversiones'>): number => sumarCifras([m.quedo, m.inversiones]);

/**
 * "Dónde está el dinero": lo que entró, cada salida desde lo que quedaba, y
 * lo que quedó de la operación. Lo del local (exhibidores e Inversiones) no
 * entra aquí: se enseña aparte.
 */
export function cascada(m: Mes): Paso[] {
  const pasos: Paso[] = [{ texto: 'Entró', valor: m.entro, desde: 0, tipo: 'entra' }];
  let queda = m.entro;
  for (const [texto, valor] of [['Gastos de la tienda', m.gastos_tienda], ['Mercancía nueva', m.mercancia],
    ['Retiros del dueño', m.retiros], ['Devoluciones', m.devoluciones]] as const) {
    queda = restarCifras(queda, valor);
    pasos.push({ texto, valor, desde: queda, tipo: 'sale' });
  }
  const total = quedoOperacion(m);
  pasos.push({ texto: 'Quedó de la operación', valor: total, desde: Math.min(0, total), tipo: 'total' });
  return pasos;
}

/**
 * "De cada $100 que vendiste": la mercancía, el empaque, los gastos de la
 * tienda que se pagaron y la ganancia. Si los gastos pasan lo que dejaron
 * las piezas, la ganancia es 0 y `faltaron` dice cuánto (en dinero).
 */
export function cadaCien(m: Mes): { mercancia: number; empaque: number; gastos: number; ganancia: number; faltaron: number } {
  if (m.vendido <= 0) return { mercancia: 0, empaque: 0, gastos: 0, ganancia: 0, faltaron: 0 };
  const pct = (v: number) => r2((v / m.vendido) * 100);
  const cubre = Math.min(m.gastos_ganancia, Math.max(m.te_dejo, 0));
  return {
    mercancia: pct(m.mercancia_vendida),
    empaque: pct(m.empaque),
    gastos: pct(cubre),
    ganancia: pct(Math.max(restarCifras(m.te_dejo, m.gastos_ganancia), 0)),
    faltaron: Math.max(restarCifras(m.gastos_ganancia, m.te_dejo), 0),
  };
}

export interface FilaReinv { mes: string; devolvieron_binance: Num; devolvieron_bcv: Num; lotes_binance: Num; lotes_bcv: Num }
export interface MesReinv { mes: string | null; devolvieron: number; lotes: number; quePaso: string }

/**
 * Lo reinvertido mes por mes. Los meses antes de la primera venta van
 * juntos ("Antes de vender", `mes: null`): esos lotes salieron del bolsillo.
 */
export function reinvertidoPorMes(filas: FilaReinv[], moneda: 'binance' | 'bcv'): { filas: MesReinv[]; total: { devolvieron: number; lotes: number } } {
  const dev = (f: FilaReinv) => n(moneda === 'binance' ? f.devolvieron_binance : f.devolvieron_bcv);
  const lot = (f: FilaReinv) => n(moneda === 'binance' ? f.lotes_binance : f.lotes_bcv);
  const primera = filas.findIndex((f) => dev(f) > 0);
  const antes = primera === -1 ? filas : filas.slice(0, primera);
  const despues = primera === -1 ? [] : filas.slice(primera);
  const salida: MesReinv[] = [];
  if (antes.length > 0) {
    salida.push({ mes: null, devolvieron: 0, lotes: sumarCifras(antes.map(lot)), quePaso: 'Los primeros lotes: de tu bolsillo' });
  }
  for (const f of despues) {
    const d = dev(f), l = lot(f), dif = restarCifras(d, l);
    const quePaso = dif > 0 ? `Quedaron ${formatearMonto(dif)} para reponer`
      : dif < 0 ? `Pusiste ${formatearMonto(-dif)} de la ganancia o de tu bolsillo`
      : 'Lo mismo que devolvieron';
    salida.push({ mes: f.mes, devolvieron: d, lotes: l, quePaso });
  }
  return {
    filas: salida,
    total: { devolvieron: sumarCifras(filas.map(dev)), lotes: sumarCifras(filas.map(lot)) },
  };
}

const ARTICULO: Record<string, [string, string, string]> = {
  alquiler: ['el alquiler', 'es', 'ninguno'],
  sueldos: ['los sueldos', 'son', 'ninguno'],
  servicios: ['los servicios', 'son', 'ninguno'],
};

/**
 * Lo que Costos dice que se paga cada mes y este mes no está anotado en la
 * caja. Un aviso, nunca una cifra que se suma.
 */
export function faltaPagar(partidas: { partida: string; monto_usd: Num }[], anotado: Map<string, number>): string[] {
  return partidas.flatMap((p) => {
    const clave = p.partida.toLowerCase();
    const art = ARTICULO[clave];
    if (!art || n(p.monto_usd) <= 0 || (anotado.get(clave) ?? 0) > 0) return [];
    return [`En Costos ${art[0]} ${art[1]} ${formatearBcv(n(p.monto_usd))} y este mes no has anotado ${art[2]}.`];
  });
}

export type ClavePeriodo = 'mes' | 'mes_pasado' | 'anio' | 'todo' | 'fechas';
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const esFecha = (s: string | null): s is string => {
  if (!s || !FECHA.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/** El período de la ruta (`?periodo=` o `?desde=&hasta=`), con el día de hoy de Venezuela. */
export function periodoDeRuta(params: URLSearchParams, hoy: string): { clave: ClavePeriodo; desde: string | null; hasta: string } {
  const desde = params.get('desde'), hasta = params.get('hasta');
  if (esFecha(desde) && esFecha(hasta) && desde <= hasta) return { clave: 'fechas', desde, hasta };
  const p = params.get('periodo');
  if (p === 'mes_pasado') {
    const ini = new Date(`${hoy.slice(0, 8)}01T00:00:00Z`);
    ini.setUTCMonth(ini.getUTCMonth() - 1);
    const fin = new Date(`${hoy.slice(0, 8)}01T00:00:00Z`);
    fin.setUTCDate(0);
    return { clave: 'mes_pasado', desde: ini.toISOString().slice(0, 10), hasta: fin.toISOString().slice(0, 10) };
  }
  if (p === 'anio') return { clave: 'anio', desde: `${hoy.slice(0, 5)}01-01`, hasta: hoy };
  if (p === 'todo') return { clave: 'todo', desde: null, hasta: hoy };
  return { clave: 'mes', desde: `${hoy.slice(0, 8)}01`, hasta: hoy };
}

const NOMBRE_TIPO: Record<string, string> = {
  saldo_anterior: 'Venías con',
  venta: 'Venta',
  abono: 'Abono',
  gasto: 'Gasto',
  retiro: 'Retiro del dueño',
  aporte: 'Aporte del dueño',
  devolucion: 'Devolución',
  otro_ingreso: 'Otro ingreso',
  lote_mercancia: 'Lote · mercancía',
  lote_exhibidores: 'Lote · exhibidores',
  inversion: 'Inversión',
};

/** "Qué" fue un movimiento, como se dice en la pantalla y en el Excel. */
export const nombreTipo = (tipo: string): string => NOMBRE_TIPO[tipo] ?? tipo;

/** La categoría de la caja con su nombre de siempre ("Servicios: luz, agua, internet"). */
export const nombreCategoria = (c: string | null): string =>
  c ? CATEGORIAS_CAJA.find((x) => x.valor === c)?.texto ?? c : '';

/** La forma de pago con su nombre ("Pago móvil"). */
export const nombreMetodo = (m: string | null): string =>
  m ? METODOS_PAGO.find((x) => x.valor === m)?.texto ?? m : '';

export const NOMBRE_MONEDA: Record<Moneda, string> = { bcv: '$ BCV', binance: '$ Binance', bs: 'Bs' };

/** La cifra con su moneda, para leer suelta: "$20,00 BCV", "$14,50 Binance", "Bs 1.200,00". */
export function formatoDe(moneda: Moneda): (v: number) => string {
  return moneda === 'bcv' ? (v) => formatearBcv(v) : moneda === 'binance' ? (v) => formatearBinance(v) : (v) => formatearBs(v);
}

/** La cifra sola, para una celda cuya cabecera ya dice la moneda. */
export function celdaDe(moneda: Moneda): (v: number) => string {
  return moneda === 'bs' ? (v) => formatearBs(v) : (v) => formatearMonto(v);
}

/** Lo que entró y salió por día (o por mes, si el período pasa de 62 días), para el gráfico. */
export function entroSalioPorDia(movs: Movimiento[], moneda: Moneda, porMesSi: boolean): { dia: string; entro: number; salio: number }[] {
  const grupos = new Map<string, { entro: number; salio: number }>();
  for (const m of movs) {
    if (m.tipo === 'saldo_anterior') continue;
    const clave = porMesSi ? m.dia.slice(0, 7) : m.dia;
    const g = grupos.get(clave) ?? { entro: 0, salio: 0 };
    if (m.signo > 0) g.entro = sumarCifras([g.entro, montoDe(m, moneda)]);
    else g.salio = restarCifras(g.salio, montoDe(m, moneda));
    grupos.set(clave, g);
  }
  return [...grupos.entries()].map(([dia, g]) => ({ dia: etiquetaDia(dia), ...g }));
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** "12 dic" para un día, "dic 2026" para un mes. */
export function etiquetaDia(clave: string): string {
  const mes = MESES_CORTOS[Number(clave.slice(5, 7)) - 1] ?? '';
  return clave.length === 7 ? `${mes} ${clave.slice(0, 4)}` : `${Number(clave.slice(8, 10))} ${mes}`;
}

const MESES_LARGOS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
/** "Diciembre de 2026" para "2026-12-01". */
export const nombreMes = (mes: string): string => `${MESES_LARGOS[Number(mes.slice(5, 7)) - 1] ?? mes} de ${mes.slice(0, 4)}`;
