import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  periodoDeRuta, librePorDias, filtrarLibro, porMes, cascada, cadaCien, reinvertidoPorMes, faltaPagar,
} from '../../src/lib/cuentas.ts';
import { formatearBcv } from '../../src/lib/dinero.ts';

// Las cuentas (#80): la pantalla solo agrupa lo que da la base. Las cifras
// de estas pruebas son las de la maqueta aprobada por el dueño.

const mov = (dia, tipo, signo, bcv, extra = {}) => ({
  dia, momento: `${dia}T12:00:00-04:00`, tipo, categoria: null, metodo: 'pago_movil', signo,
  bs: bcv * 100, binance: bcv / 1.2, bcv, por_verificar: false, venta_id: null, reserva_id: null,
  apartado_id: null, lote_id: null, caja_id: null, inversion_id: null, detalle: null, ...extra,
});
const LIBRO = [
  mov('2026-12-11', 'saldo_anterior', 1, 342),
  mov('2026-12-12', 'venta', 1, 18),
  mov('2026-12-12', 'venta', 1, 46, { metodo: 'efectivo_usd' }),
  mov('2026-12-12', 'abono', 1, 10, { metodo: 'transferencia' }),
  mov('2026-12-12', 'gasto', -1, 25, { categoria: 'servicios' }),
  mov('2026-12-13', 'lote_mercancia', -1, 360, { metodo: null }),
];

test('el libro: venías con, el saldo de cada renglón y "El día"', () => {
  const { venias, dias } = librePorDias(LIBRO, 'bcv', true);
  assert.equal(venias, 342);
  assert.deepEqual(dias.map((d) => d.dia), ['2026-12-12', '2026-12-13']);
  assert.deepEqual(dias[0].filas.map((f) => f.saldo), [360, 406, 416, 391]);
  assert.equal(dias[0].entra, 74);
  assert.equal(dias[0].sale, 25);
  assert.equal(dias[1].filas[0].saldo, 31);
});

test('el libro sin saldo: con un filtro no hay saldo', () => {
  const { venias, dias } = librePorDias(LIBRO, 'bcv', false);
  assert.equal(venias, null);
  assert.ok(dias.every((d) => d.filas.every((f) => f.saldo === null)));
});

test('un saldo anterior en contra resta', () => {
  const { venias } = librePorDias([mov('2026-12-11', 'saldo_anterior', -1, 50)], 'bcv', true);
  assert.equal(venias, -50);
});

test('filtrar el libro: por tipo y por forma de pago; el saldo anterior solo con todo', () => {
  assert.equal(filtrarLibro(LIBRO, 'todo', null).length, 6);
  assert.deepEqual(filtrarLibro(LIBRO, 'ventas', null).map((m) => m.tipo), ['venta', 'venta']);
  assert.deepEqual(filtrarLibro(LIBRO, 'lotes', null).map((m) => m.tipo), ['lote_mercancia']);
  assert.deepEqual(filtrarLibro(LIBRO, 'todo', 'efectivo_usd').map((m) => m.bcv), [46]);
  const dueno = [mov('2026-12-12', 'retiro', -1, 5), mov('2026-12-12', 'aporte', 1, 9), mov('2026-12-12', 'gasto', -1, 1)];
  assert.deepEqual(filtrarLibro(dueno, 'dueno', null).map((m) => m.tipo), ['retiro', 'aporte']);
  const gastos = [mov('2026-12-12', 'devolucion', -1, 5), mov('2026-12-12', 'otro_ingreso', 1, 9), mov('2026-12-12', 'gasto', -1, 1)];
  assert.equal(filtrarLibro(gastos, 'gastos', null).length, 3);
});

const MES = { entro: 2140, aportes: 0, gastos_tienda: 420, empaque_pagado: 0, mercancia: 600, inversiones: 0, retiros: 360,
  devoluciones: 0, quedo: 760, vendido: 2370, mercancia_vendida: 1040, empaque: 0, te_dejo: 1330, gastos_ganancia: 450, ganaste: 880 };

test('por mes: un registro por mes, en la moneda elegida', () => {
  const filas = Object.entries(MES).map(([concepto, bcv]) => ({ mes: '2026-12-01', concepto, bs: String(bcv * 100), binance: bcv / 2, bcv: String(bcv) }));
  const m = porMes(filas, 'bcv');
  assert.equal(m.get('2026-12-01').quedo, 760);
  assert.equal(porMes(filas, 'bs').get('2026-12-01').entro, 214000);
});

test('la cascada: entró, cada salida desde lo que quedaba, y lo que quedó de la operación (el local va aparte)', () => {
  const c = cascada(MES);
  assert.deepEqual(c.map((p) => p.texto), ['Entró', 'Gastos de la tienda', 'Mercancía nueva', 'Retiros del dueño', 'Devoluciones', 'Quedó de la operación']);
  assert.deepEqual(c[0], { texto: 'Entró', valor: 2140, desde: 0, tipo: 'entra' });
  assert.equal(c[2].desde, 1120);
  assert.deepEqual(c.at(-1), { texto: 'Quedó de la operación', valor: 760, desde: 0, tipo: 'total' });
  // Con 230 invertidos en el local, quedó en dinero 530; de la operación, 760.
  assert.equal(cascada({ ...MES, inversiones: 230, quedo: 530 }).at(-1).valor, 760);
});

test('de cada $100: suman 100 y la ganancia es lo que sobra', () => {
  assert.deepEqual(cadaCien(MES), { mercancia: 43.88, empaque: 0, gastos: 18.99, ganancia: 37.13, faltaron: 0 });
});

test('de cada $100: si los gastos pasan lo que dejaron, faltaron', () => {
  const r = cadaCien({ ...MES, te_dejo: 300, gastos_ganancia: 450 });
  assert.equal(r.ganancia, 0);
  assert.equal(r.faltaron, 150);
});

test('de cada $100: sin ventas, todo en cero', () => {
  assert.deepEqual(cadaCien({ ...MES, vendido: 0 }), { mercancia: 0, empaque: 0, gastos: 0, ganancia: 0, faltaron: 0 });
});

test('reinvertido: lo de antes de vender va junto, y qué pasó cada mes', () => {
  const r = reinvertidoPorMes([
    { mes: '2026-07-01', devolvieron_binance: 0, devolvieron_bcv: 0, lotes_binance: 1000, lotes_bcv: 1200 },
    { mes: '2026-08-01', devolvieron_binance: '0', devolvieron_bcv: 0, lotes_binance: '1400', lotes_bcv: 1680 },
    { mes: '2026-09-01', devolvieron_binance: 610, devolvieron_bcv: 732, lotes_binance: 0, lotes_bcv: 0 },
    { mes: '2026-10-01', devolvieron_binance: 890, devolvieron_bcv: 1068, lotes_binance: 1000, lotes_bcv: 1200 },
  ], 'binance');
  assert.equal(r.filas[0].mes, null);
  assert.equal(r.filas[0].lotes, 2400);
  assert.equal(r.filas[0].quePaso, 'Los primeros lotes: de tu bolsillo');
  assert.equal(r.filas[1].quePaso, 'Quedaron $610,00 para reponer');
  assert.equal(r.filas[2].quePaso, 'Pusiste $110,00 de la ganancia o de tu bolsillo');
  assert.deepEqual(r.total, { devolvieron: 1500, lotes: 3400 });
});

test('reinvertido: sin nada, vacío', () => {
  assert.deepEqual(reinvertidoPorMes([], 'binance'), { filas: [], total: { devolvieron: 0, lotes: 0 } });
});

test('falta pagar: lo de Costos que este mes no se anotó', () => {
  const partidas = [{ partida: 'Alquiler', monto_usd: '320' }, { partida: 'Sueldos', monto_usd: 400 }, { partida: 'Otros fijos', monto_usd: 20 }];
  const avisos = faltaPagar(partidas, new Map([['sueldos', 400]]));
  assert.deepEqual(avisos, [`En Costos el alquiler es ${formatearBcv(320)} y este mes no has anotado ninguno.`]);
});

test('el período: de la ruta, y una fecha mal escrita vuelve a este mes', () => {
  const p = (s) => periodoDeRuta(new URLSearchParams(s), '2026-12-15');
  assert.deepEqual(p(''), { clave: 'mes', desde: '2026-12-01', hasta: '2026-12-15' });
  assert.deepEqual(p('periodo=mes_pasado'), { clave: 'mes_pasado', desde: '2026-11-01', hasta: '2026-11-30' });
  assert.deepEqual(p('periodo=anio'), { clave: 'anio', desde: '2026-01-01', hasta: '2026-12-15' });
  assert.deepEqual(p('periodo=todo'), { clave: 'todo', desde: null, hasta: '2026-12-15' });
  assert.deepEqual(p('desde=2026-10-02&hasta=2026-10-20'), { clave: 'fechas', desde: '2026-10-02', hasta: '2026-10-20' });
  assert.equal(p('desde=2026-13-01&hasta=2026-12-01').clave, 'mes');
  assert.equal(p('desde=2026-11-20&hasta=2026-11-01').clave, 'mes');
  assert.deepEqual(periodoDeRuta(new URLSearchParams('periodo=mes_pasado'), '2026-01-10'), { clave: 'mes_pasado', desde: '2025-12-01', hasta: '2025-12-31' });
});

test('el gráfico: entró arriba, salió abajo (negativo), por día o por mes', async () => {
  const { entroSalioPorDia, etiquetaDia } = await import('../../src/lib/cuentas.ts');
  assert.deepEqual(entroSalioPorDia(LIBRO, 'bcv', false), [
    { dia: '12 dic', entro: 74, salio: -25 },
    { dia: '13 dic', entro: 0, salio: -360 },
  ]);
  assert.deepEqual(entroSalioPorDia(LIBRO, 'bcv', true), [{ dia: 'dic 2026', entro: 74, salio: -385 }]);
  assert.equal(etiquetaDia('2026-01-05'), '5 ene');
});
