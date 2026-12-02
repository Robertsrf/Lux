import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enlazadasDe, sugerencias } from '../../src/lib/vanCon.ts';
import { precioParaAgregar } from '../../src/lib/dinero.ts';

// Las piezas que van juntas (#78): lo que el Mostrador sugiere al poner una.
test('lo enlazado a un producto, sin repetir ni él mismo', () => {
  const enlaces = [
    { familia: 1, enlazada: 2 }, { familia: 1, enlazada: 3 }, { familia: 2, enlazada: 1 },
    { familia: 1, enlazada: 2 }, { familia: 1, enlazada: 1 },
  ];
  assert.deepEqual(enlazadasDe(1, enlaces), [2, 3]);
  assert.deepEqual(enlazadasDe(9, enlaces), []);
});

test('solo lo libre, sin lo que ya va en el carrito, en el orden de los enlaces', () => {
  const piezas = [
    { familia: 3, modelo_id: 30, cantidad: 2 },
    { familia: 2, modelo_id: 20, cantidad: 1 },
    { familia: 2, modelo_id: 21, cantidad: 4 },
    { familia: 4, modelo_id: 40, cantidad: 0 },
    { familia: 5, modelo_id: 50, cantidad: 1 },
  ];
  const r = sugerencias([2, 3, 4, 5], piezas, new Set([50]));
  assert.deepEqual(r.map((p) => p.modelo_id), [20, 21, 30]);
});

// El precio de una pieza que se agrega a un pedido o a una venta: su
// etiqueta de hoy con el descuento de la clienta, nunca bajo su piso, en
// bolívares a la tasa que se le pase (la de la venta).
test('con el descuento de la clienta', () => {
  assert.deepEqual(precioParaAgregar(20, 15, 20, 100), { usd: 16, bs: 1600 });
});

test('el piso manda', () => {
  assert.deepEqual(precioParaAgregar(20, 18, 20, 100), { usd: 18, bs: 1800 });
});

test('sin descuento, la etiqueta a la tasa de la venta', () => {
  assert.deepEqual(precioParaAgregar(20, null, null, 120.5), { usd: 20, bs: 2410 });
});
