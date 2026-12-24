import type { FilaMes, FilaReinv, Movimiento } from './cuentas.ts';
import { CONCEPTOS, nombreCategoria, nombreMetodo, nombreTipo } from './cuentas.ts';
import { sumarCifras } from './dinero.ts';

/**
 * El Excel de Las cuentas (#80). `hojasDeCuentas` arma las hojas, pura y
 * probada; `descargarCuentas` las escribe con write-excel-file, que se carga
 * solo al tocar "Descargar Excel" (así no pesa en ninguna otra pantalla).
 * Las cifras van como números y las fechas como fechas: en Excel se suman y
 * se filtran.
 */
type Num = number | string | null;
const n = (v: Num | undefined): number => (v === null || v === undefined || v === '' ? 0 : Number(v) || 0);
const fecha = (iso: string): Date => new Date(`${iso.slice(0, 10)}T00:00:00Z`);

export interface Linea {
  venta_id: number;
  dia: string;
  nombre: string;
  variante: string | null;
  categoria: string | null;
  cliente: string | null;
  cantidad: number;
  motivo_rebaja: string | null;
  devolucion: boolean;
  cobrado_bs: Num; cobrado_binance: Num; cobrado_bcv: Num;
  mercancia_bs: Num; mercancia_binance: Num; mercancia_bcv: Num;
  empaque_bs: Num; empaque_binance: Num; empaque_bcv: Num;
  te_dejo_bs: Num; te_dejo_binance: Num; te_dejo_bcv: Num;
}

export interface DatosCuentas {
  desde: string | null;
  hasta: string;
  /** El flujo sin lo del local (admin_libro con p_local false). */
  libro: Movimiento[];
  /** Lo invertido en el local, aparte (admin_libro con p_local true). */
  local: Movimiento[];
  meses: FilaMes[];
  lineas: Linea[];
  reinvertido: FilaReinv[];
  contabilidad?: Record<string, number>;
}

export type Celda = string | number | Date | null;
export interface Columna { titulo: string; tipo: 'texto' | 'numero' | 'fecha'; ancho: number }
export interface Hoja { nombre: string; columnas: Columna[]; filas: Celda[][] }

const MONEDAS = [['bs', 'Bs'], ['binance', '$ Binance'], ['bcv', '$ BCV']] as const;
const t = (titulo: string, ancho = 18): Columna => ({ titulo, tipo: 'texto', ancho });
const num = (titulo: string, ancho = 14): Columna => ({ titulo, tipo: 'numero', ancho });
const dia = (titulo: string): Columna => ({ titulo, tipo: 'fecha', ancho: 12 });
/** Tres columnas, una por moneda: "Te dejó · Bs", "Te dejó · $ Binance", "Te dejó · $ BCV". */
const tres = (que: string): Columna[] => MONEDAS.map(([, m]) => num(`${que} · ${m}`));

const NOMBRE_CONCEPTO: Record<string, string> = {
  entro: 'Entró', aportes: 'De eso, aportes del dueño', gastos_tienda: 'Gastos de la tienda',
  empaque_pagado: 'De eso, empaque', mercancia: 'Mercancía (lotes)', inversiones: 'Inversión del local (aparte)',
  retiros: 'Retiros del dueño', devoluciones: 'Devoluciones', quedo: 'Quedó en dinero',
  vendido: 'Vendiste', mercancia_vendida: 'Mercancía de lo vendido', empaque: 'Empaque de lo vendido',
  te_dejo: 'Te dejaron las piezas', gastos_ganancia: 'Gastos que restan a la ganancia', ganaste: 'Ganaste',
};

export function hojasDeCuentas(d: DatosCuentas): Hoja[] {
  // Resumen: el período y la suma de cada concepto de los meses.
  const totales = CONCEPTOS.map((c) => {
    const filas = d.meses.filter((m) => m.concepto === c);
    return [NOMBRE_CONCEPTO[c], ...MONEDAS.map(([k]) => sumarCifras(filas.map((f) => n(f[k]))))] as Celda[];
  });
  const resumen: Hoja = {
    nombre: 'Resumen',
    columnas: [t('Concepto', 34), ...MONEDAS.map(([, m]) => num(m))],
    filas: [
      ['Desde', d.desde ? fecha(d.desde) : 'El principio', null, null],
      ['Hasta', fecha(d.hasta), null, null],
      ...(d.meses.length > 0 ? totales : []),
      ...(d.contabilidad ? [
        ['Pagos por verificar', ...MONEDAS.map(([k]) => d.contabilidad?.['pendiente_' + k] ?? null)],
        ['Unidades con costo pendiente', d.contabilidad.unidades_sin_costo ?? null, null, null],
        ['Unidades con empaque pendiente', d.contabilidad.unidades_sin_empaque ?? null, null, null],
        ['Conversiones pendientes', d.contabilidad.equivalencias_pendientes ?? null, null, null],
        ['Extras por conciliar', null, null, d.contabilidad.extras_sin_costo_bcv ?? null],
      ] : []),
    ],
  };

  const columnasLibro = [dia('Día'), t('Qué', 20), t('Detalle', 44), t('Forma de pago'), t('Categoría', 26),
    ...MONEDAS.flatMap(([, m]) => [num(`Entra · ${m}`), num(`Sale · ${m}`)]), t('Por comprobar', 14)];
  const filaLibro = (m: Movimiento): Celda[] => [
    fecha(m.dia), nombreTipo(m.tipo), m.detalle ?? '', nombreMetodo(m.metodo), nombreCategoria(m.categoria),
    ...MONEDAS.flatMap(([k]) => {
      if (m[k] === null) return [null, null];
      const firmado = m.signo * n(m[k]);
      return firmado < 0 ? [null, Math.abs(firmado)] : [firmado, null];
    }),
    m.por_verificar ? 'Sí' : '',
  ];
  const libro: Hoja = { nombre: 'Libro diario', columnas: columnasLibro, filas: d.libro.map(filaLibro) };
  const local: Hoja = { nombre: 'Inversión del local', columnas: columnasLibro, filas: d.local.map(filaLibro) };
  const meses: Hoja = {
    nombre: 'Meses',
    columnas: [dia('Mes'), t('Concepto', 34), ...MONEDAS.map(([, m]) => num(m))],
    filas: d.meses.map((m) => [fecha(m.mes), NOMBRE_CONCEPTO[m.concepto] ?? m.concepto, ...MONEDAS.map(([k]) => n(m[k]))]),
  };

  const piezas: Hoja = {
    nombre: 'Piezas',
    columnas: [dia('Día'), num('Venta', 8), t('Pieza', 28), t('Medida', 12), t('Tipo', 12), t('Clienta', 24),
      num('Cantidad', 9), t('Rebaja', 12), t('Devolución', 11),
      ...tres('Facturado'), ...tres('Mercancía y flete'), ...tres('Empaque'), ...tres('Te dejó')],
    filas: d.lineas.map((l) => [
      fecha(l.dia), l.venta_id, l.nombre, l.variante ?? '', l.categoria ?? '', l.cliente ?? '', l.cantidad,
      l.motivo_rebaja ?? '', l.devolucion ? 'Sí' : '',
      n(l.cobrado_bs), n(l.cobrado_binance), n(l.cobrado_bcv),
      n(l.mercancia_bs), n(l.mercancia_binance), n(l.mercancia_bcv),
      l.empaque_bs == null ? null : n(l.empaque_bs), l.empaque_binance == null ? null : n(l.empaque_binance), l.empaque_bcv == null ? null : n(l.empaque_bcv),
      n(l.te_dejo_bs), n(l.te_dejo_binance), n(l.te_dejo_bcv),
    ]),
  };

  const reinvertido: Hoja = {
    nombre: 'Reinvertido',
    columnas: [dia('Mes'), num('Devolvieron · $ Binance', 22), num('Pagaste en lotes · $ Binance', 26),
      num('Devolvieron · $ BCV', 20), num('Pagaste en lotes · $ BCV', 24)],
    filas: d.reinvertido.map((r) => [fecha(r.mes), n(r.devolvieron_binance), n(r.lotes_binance), n(r.devolvieron_bcv), n(r.lotes_bcv)]),
  };

  // Lo anotado en la caja, por categoría (lo que salió en negativo).
  const porCat = new Map<string, { veces: number; montos: number[] }>();
  for (const m of d.libro) {
    if (m.caja_id === null || !m.categoria) continue;
    const g = porCat.get(m.categoria) ?? { veces: 0, montos: [0, 0, 0] };
    g.veces += 1;
    g.montos = g.montos.map((x, i) => x + m.signo * n(m[MONEDAS[i]?.[0] ?? 'bcv']));
    porCat.set(m.categoria, g);
  }
  const gastos: Hoja = {
    nombre: 'Gastos por categoría',
    columnas: [t('Categoría', 34), num('Movimientos', 12), ...MONEDAS.map(([, m]) => num(m))],
    filas: [...porCat.entries()].map(([c, g]) => [nombreCategoria(c), g.veces, ...g.montos.map((x) => Math.round(Math.abs(x) * 100) / 100)]),
  };

  return [resumen, libro, local, meses, piezas, reinvertido, gastos];
}

/**
 * Las hojas en el formato de write-excel-file. El filtro lleva su rango: con
 * `autoFilter: true` y filas sueltas la librería no sabe cuántas columnas hay
 * y falla ("Column count unknown", reportado por el dueño el 15/12/2026).
 */
export function hojasParaExcel(d: DatosCuentas) {
  return hojasDeCuentas(d).map((h) => ({
    sheet: h.nombre,
    columns: h.columnas.map((c) => ({ width: c.ancho })),
    stickyRowsCount: 1,
    autoFilter: { from: { row: 1, column: 1 }, to: { row: h.filas.length + 1, column: h.columnas.length } },
    data: [
      h.columnas.map((c) => ({ value: c.titulo, fontWeight: 'bold' as const })),
      ...h.filas.map((f) => f.map((v, i) => {
        if (v === null || v === '') return null;
        const tipo = h.columnas[i]?.tipo;
        if (v instanceof Date) return { value: v, type: Date, format: 'dd/mm/yyyy' };
        if (typeof v === 'number') return { value: v, type: Number, format: tipo === 'numero' && !Number.isInteger(v) ? '#,##0.00' : '#,##0.##' };
        return { value: v, type: String };
      })),
    ],
  }));
}

/** Baja el .xlsx. La librería se carga aquí y no antes. */
export async function descargarCuentas(d: DatosCuentas): Promise<void> {
  const { default: escribir } = await import('write-excel-file/browser');
  await escribir(hojasParaExcel(d)).toFile(`lux-cuentas-${d.desde ?? 'inicio'}-a-${d.hasta}.xlsx`);
}
