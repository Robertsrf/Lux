import { test } from 'node:test';
import assert from 'node:assert/strict';
import { piezaDeRuta, rutaDePieza, textoParaCompartir, enlaceCompartirPieza } from '../../src/lib/pieza.ts';

test('piezaDeRuta: solo un entero positivo escrito como entero', () => {
  assert.equal(piezaDeRuta('12'), 12);
  for (const malo of ['0', '-3', '1.5', '12abc', '', null, '1e3', ' 12', '012x', '99999999999999999999']) {
    assert.equal(piezaDeRuta(malo), null, String(malo));
  }
});

test('rutaDePieza: en la tienda, en desarrollo y con para quién', () => {
  assert.equal(rutaDePieza('/', 12, null), '/?pieza=12');
  assert.equal(rutaDePieza('/publico', 7, 'caballero'), '/publico?pieza=7&para=caballero');
  assert.equal(rutaDePieza('/', 3, 'dama'), '/?pieza=3&para=dama');
});

test('textoParaCompartir: tipo, nombre, marca y enlace, sin precio', () => {
  const t = textoParaCompartir('Collar Cubana', 'https://luxbyemory.com/?pieza=1');
  assert.equal(t, 'Joya · Collar Cubana | Lux by Emory\nhttps://luxbyemory.com/?pieza=1');
  assert.ok(!t.includes('Bs') && !t.includes('$'));
  const perfume = textoParaCompartir('Lavanda', 'https://ensayo.luxbyemory.com/?pieza=2', 'Perfume', 'Marca de ensayo');
  assert.equal(perfume, 'Perfume · Lavanda | Marca de ensayo\nhttps://ensayo.luxbyemory.com/?pieza=2');
});

test('enlaceCompartirPieza: wa.me con el texto codificado', () => {
  const url = 'https://luxbyemory.com/?pieza=1';
  const e = enlaceCompartirPieza('Collar & co', url);
  assert.ok(e.startsWith('https://wa.me/?text='));
  assert.equal(decodeURIComponent(e.slice('https://wa.me/?text='.length)), textoParaCompartir('Collar & co', url));
});
