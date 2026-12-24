import { test } from 'node:test';
import assert from 'node:assert/strict';
import { portadaLux, tarjetaDe, tarjetaDePieza, tarjetaPrivada, urlLogo } from '../../cloudflare/tarjeta.mjs';

const SB = 'https://abc.supabase.co';

test('tarjetaDe con perfil: su nombre manda y Lux va en pequeño', () => {
  const t = tarjetaDe({ catalogo_nombre: 'JaduJoyas', logo_path: 'revendedores/jadujoyas/1.webp' }, SB);
  assert.equal(t.titulo, 'JaduJoyas');
  assert.match(t.descripcion, /JaduJoyas/);
  assert.match(t.descripcion, /Joyas Lux by Emory/);
  assert.equal(t.imagen, 'https://abc.supabase.co/storage/v1/object/public/fotos/revendedores/jadujoyas/1.webp');
});

test('tarjetaDe sin logo no pone ninguna imagen (nunca la de Lux)', () => {
  const t = tarjetaDe({ catalogo_nombre: 'Pedro', logo_path: null }, SB);
  assert.equal(t.imagen, null);
});

test('tarjetaDe sin perfil es neutra: no nombra a Lux', () => {
  const t = tarjetaDe(null, SB);
  assert.equal(t.titulo, 'Catálogo de joyas');
  assert.doesNotMatch(`${t.titulo} ${t.descripcion}`, /Lux/);
  assert.equal(t.imagen, null);
});

test('urlLogo codifica la ruta y no deja salir del bucket', () => {
  assert.equal(urlLogo(SB, 'revendedores/a b/1.webp'), 'https://abc.supabase.co/storage/v1/object/public/fotos/revendedores/a%20b/1.webp');
  assert.equal(urlLogo(SB, '../otro/x.webp'), null);
  assert.equal(urlLogo(SB, null), null);
});

test('la tarjeta de producto conserva la marca, usa su foto y el respaldo mantiene sus dimensiones', () => {
  const pieza = { nombre: 'Cadena', variante: '45 cm', foto_path: 'joyas/cadena.webp' };
  const ficha = tarjetaDePieza(portadaLux, pieza, SB);
  assert.equal(ficha.titulo, 'Cadena · 45 cm | Lux by Emory');
  assert.equal(ficha.imagen, SB + '/storage/v1/object/public/fotos/joyas/cadena.webp');
  assert.equal(ficha.ancho, null);
  assert.equal(tarjetaDePieza(portadaLux, { ...pieza, foto_path: '../privado' }, SB).imagen, portadaLux.imagen);
  const rv = tarjetaDe({ catalogo_nombre: 'Otra marca', logo_path: 'revendedores/otra/logo.webp' }, SB);
  assert.match(tarjetaDePieza(rv, pieza, SB).titulo, /Otra marca$/);
  assert.equal(tarjetaDePieza(rv, { nombre: 'Cadena' }, SB).imagen, rv.imagen);
  assert.equal(tarjetaPrivada('Tu pedido').imagen, null);
});
