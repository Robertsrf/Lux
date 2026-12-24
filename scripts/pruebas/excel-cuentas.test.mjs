import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hojasDeCuentas } from '../../src/lib/excelCuentas.ts';

// El Excel de Las cuentas (#80): las hojas se arman puras; la librería solo
// las escribe. Las cifras van como números y las fechas como fechas, para
// que en Excel se puedan sumar y filtrar.

const VACIO = { desde: '2026-12-01', hasta: '2026-12-15', libro: [], local: [], meses: [], lineas: [], reinvertido: [] };
const DATOS = {
  ...VACIO,
  libro: [
    { dia: '2026-11-30', momento: null, tipo: 'saldo_anterior', categoria: null, metodo: null, signo: 1, bs: '34200', binance: '285', bcv: '342',
      por_verificar: false, venta_id: null, reserva_id: null, apartado_id: null, lote_id: null, caja_id: null, inversion_id: null, detalle: null },
    { dia: '2026-12-12', momento: '2026-12-12T10:00:00-04:00', tipo: 'venta', categoria: null, metodo: 'pago_movil', signo: 1, bs: '1800', binance: '15', bcv: '18',
      por_verificar: false, venta_id: 9, reserva_id: null, apartado_id: null, lote_id: null, caja_id: null, inversion_id: null, detalle: 'Anillo Luna ×1' },
    { dia: '2026-12-12', momento: '2026-12-12T11:00:00-04:00', tipo: 'gasto', categoria: 'servicios', metodo: 'pago_movil', signo: -1, bs: '2500', binance: '20.83', bcv: '25',
      por_verificar: false, venta_id: null, reserva_id: null, apartado_id: null, lote_id: null, caja_id: 3, inversion_id: null, detalle: 'Luz' },
  ],
  meses: [{ mes: '2026-12-01', concepto: 'entro', bs: '1800', binance: '15', bcv: '18' }, { mes: '2026-12-01', concepto: 'quedo', bs: '-700', binance: '-5.83', bcv: '-7' }],
  lineas: [{ venta_id: 9, dia: '2026-12-12', nombre: 'Anillo Luna', variante: null, categoria: 'anillo', cliente: 'María Gómez', cantidad: 1,
    motivo_rebaja: null, devolucion: false, cobrado_bs: '1800', cobrado_binance: '15', cobrado_bcv: '18', mercancia_bs: '600', mercancia_binance: '5',
    mercancia_bcv: '6', empaque_bs: '10', empaque_binance: '0.08', empaque_bcv: '0.1', te_dejo_bs: '1190', te_dejo_binance: '9.92', te_dejo_bcv: '11.9' }],
  reinvertido: [{ mes: '2026-12-01', devolvieron_binance: '5', devolvieron_bcv: '6', lotes_binance: '0', lotes_bcv: '0' }],
  local: [{ dia: '2026-12-05', momento: null, tipo: 'inversion', categoria: null, metodo: null, signo: -1, bs: '5000', binance: '40', bcv: '50',
    por_verificar: false, venta_id: null, reserva_id: null, apartado_id: null, lote_id: null, caja_id: null, inversion_id: 1, detalle: 'Vitrina' }],
};

test('las hojas, en su orden', () => {
  assert.deepEqual(hojasDeCuentas(DATOS).map((h) => h.nombre),
    ['Resumen', 'Libro diario', 'Inversión del local', 'Meses', 'Piezas', 'Reinvertido', 'Gastos por categoría']);
});

test('la inversión del local va en su hoja, no en el libro', () => {
  const hojas = hojasDeCuentas(DATOS);
  const local = hojas.find((h) => h.nombre === 'Inversión del local');
  assert.equal(local.filas.length, 1);
  assert.equal(local.filas[0][2], 'Vitrina');
  assert.ok(!hojas.find((h) => h.nombre === 'Libro diario').filas.some((f) => f[2] === 'Vitrina'));
});

test('el libro diario: una fila por movimiento, números y fechas de verdad', () => {
  const libro = hojasDeCuentas(DATOS).find((h) => h.nombre === 'Libro diario');
  assert.equal(libro.filas.length, 3);
  assert.equal(libro.columnas.length, libro.filas[0].length);
  assert.ok(libro.filas.every((f) => f[0] instanceof Date));
  assert.equal(libro.filas[0][1], 'Venías con');
  const entraBcv = libro.columnas.findIndex((c) => c.titulo === 'Entra · $ BCV');
  const saleBcv = libro.columnas.findIndex((c) => c.titulo === 'Sale · $ BCV');
  assert.equal(libro.filas[1][entraBcv], 18);
  assert.equal(libro.filas[2][saleBcv], 25);
  assert.equal(libro.filas[2][entraBcv], null);
  assert.ok(libro.columnas.every((c) => !/\$/.test(c.titulo) || c.tipo === 'numero'));
});

test('cada columna de dinero dice su moneda, y van las tres', () => {
  const piezas = hojasDeCuentas(DATOS).find((h) => h.nombre === 'Piezas');
  for (const m of ['Bs', '$ Binance', '$ BCV']) assert.ok(piezas.columnas.some((c) => c.titulo === `Te dejó · ${m}`), m);
  const fila = piezas.filas[0];
  assert.equal(fila[piezas.columnas.findIndex((c) => c.titulo === 'Te dejó · $ BCV')], 11.9);
});

test('gastos por categoría: suma lo que salió por la caja', () => {
  const g = hojasDeCuentas(DATOS).find((h) => h.nombre === 'Gastos por categoría');
  assert.equal(g.filas.length, 1);
  assert.equal(g.filas[0][0], 'Servicios: luz, agua, internet');
  assert.equal(g.filas[0].at(-1), 25);
});

test('sin datos: cada hoja con sus columnas y sin filas (el resumen dice el período)', () => {
  const hojas = hojasDeCuentas(VACIO);
  for (const h of hojas.filter((x) => x.nombre !== 'Resumen')) assert.equal(h.filas.length, 0, h.nombre);
  assert.ok(hojas.every((h) => h.columnas.length > 0));
});

test('el .xlsx se escribe de verdad, con filtros en cada hoja (y vacío también)', async () => {
  const { default: escribir } = await import('write-excel-file/node');
  const { hojasParaExcel } = await import('../../src/lib/excelCuentas.ts');
  for (const d of [DATOS, VACIO]) {
    const buf = await escribir(hojasParaExcel(d)).toBuffer();
    assert.ok(buf.length > 1000);
  }
});

test('el Excel conserva el signo de apertura por moneda y deja sin cifra una conversión pendiente', () => {
  const libro = [
    { ...DATOS.libro[0], bs: -1000, binance: 1, bcv: 5 },
    { ...DATOS.libro[2], bcv: null },
  ];
  const hojas = hojasDeCuentas({ ...DATOS, libro });
  const hoja = hojas.find((h) => h.nombre === 'Libro diario');
  assert.deepEqual(hoja.filas[0].slice(5, 11), [null, 1000, 1, null, 5, null]);
  assert.deepEqual(hoja.filas[1].slice(9, 11), [null, null]);
});
