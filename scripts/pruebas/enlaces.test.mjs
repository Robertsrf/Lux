import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mensajeDePedido } from '../../src/lib/enlaces.ts';

const base = {
  referencia: 'LX-3F9A2C', nombre: 'María G.', lineas: [{ nombre: 'Collar', cantidad: 1 }],
  totalBs: 'Bs 3.310,44', totalBcv: '$14,00 BCV', entrega: 'retiro en la tienda', enlace: 'https://luxbyemory.com/reserva/x',
};

test('mensajeDePedido: sin pago, avisa del pedido', () => {
  const t = mensajeDePedido(base);
  assert.match(t, /^Hola, este es mi pedido LX-3F9A2C\n/);
  assert.doesNotMatch(t, /pagué/);
});

test('mensajeDePedido: con pago, lo primero que lee la tienda es que ya pagó', () => {
  const lineas = mensajeDePedido({ ...base, pago: 'Bs 3.310,44 · Pago móvil · Ref. ···3456' }).split('\n');
  assert.equal(lineas[0], 'Hola, ya pagué mi pedido LX-3F9A2C');
  assert.ok(lineas.includes('Mi pago: Bs 3.310,44 · Pago móvil · Ref. ···3456'));
  assert.equal(lineas.at(-1), 'Mi pedido: https://luxbyemory.com/reserva/x');
});
