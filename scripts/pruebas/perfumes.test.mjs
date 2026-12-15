import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claveNota, leerFragrantica, anchoDeAcorde, letraSobre } from '../../src/lib/perfumes.ts';

test('claveNota iguala mayúsculas, acentos y espacios', () => {
  assert.equal(claveNota('  Pimienta  Rosa '), 'pimienta rosa');
  assert.equal(claveNota('Piña'), 'pina');
  assert.equal(claveNota('Cítrico Ámbar'), 'citrico ambar');
  assert.equal(claveNota('Azahar del Naranjo'), claveNota('azahar del naranjo'));
});

test('leerFragrantica separa acordes y niveles', () => {
  const r = leerFragrantica('Acordes principales\ncítrico\namaderado\nNotas de Salida\nBergamota\nLimón\nNotas de Corazón\nJazmín\nNotas de Fondo\nVainilla\nAlmizcle');
  assert.deepEqual(r.acordes, ['cítrico', 'amaderado']);
  assert.deepEqual(r.notas.map((n) => [n.nivel, n.nombre]), [
    ['salida', 'Bergamota'], ['salida', 'Limón'], ['corazon', 'Jazmín'],
    ['fondo', 'Vainilla'], ['fondo', 'Almizcle']]);
});

test('leerFragrantica lee los títulos sin importar mayúsculas, acentos ni espacios', () => {
  const r = leerFragrantica('  ACORDES PRINCIPALES  \r\n frutal \r\nnotas de corazon\r\nRosa\r\n');
  assert.deepEqual(r.acordes, ['frutal']);
  assert.deepEqual(r.notas, [{ nivel: 'corazon', nombre: 'Rosa' }]);
});

test('leerFragrantica ignora votos y cifras', () => {
  const r = leerFragrantica('Notas de Salida\nBergamota\n1.234 votos\nDuración: moderada\nLimón');
  assert.deepEqual(r.notas.map((n) => n.nombre), ['Bergamota', 'Limón']);
});

test('leerFragrantica cierra la sección en un título que no conoce', () => {
  const r = leerFragrantica('Notas de Fondo\nVainilla\nPerfumes similares\nOtro Perfume de Marca\nUno Más');
  assert.deepEqual(r.notas.map((n) => n.nombre), ['Vainilla']);
});

test('leerFragrantica sin pirámide da general', () => {
  assert.deepEqual(leerFragrantica('Notas\nRosa\nOud').notas.map((n) => n.nivel), ['general', 'general']);
});

test('leerFragrantica: nombres sueltos sin títulos son notas generales', () => {
  assert.deepEqual(leerFragrantica('Rosa\nOud').notas, [{ nivel: 'general', nombre: 'Rosa' }, { nivel: 'general', nombre: 'Oud' }]);
});

test('leerFragrantica rechaza el inglés', () => {
  assert.match(leerFragrantica('Top Notes\nBergamot').error, /fragrantica\.es/);
  assert.match(leerFragrantica('main accords\ncitrus').error, /fragrantica\.es/);
});

test('leerFragrantica sin nada útil lo dice', () => {
  assert.match(leerFragrantica('   \n12345\n').error, /No encontré/);
});

test('leerFragrantica no repite una nota en su nivel ni un acorde', () => {
  assert.equal(leerFragrantica('Notas de Fondo\nVainilla\nvainilla').notas.length, 1);
  assert.equal(leerFragrantica('Acordes principales\nDulce\ndulce\nNotas\nRosa').acordes.length, 1);
});

test('anchoDeAcorde va de 100 a 40', () => {
  assert.equal(anchoDeAcorde(0, 5), 100);
  assert.equal(anchoDeAcorde(4, 5), 40);
  assert.equal(anchoDeAcorde(2, 5), 70);
  assert.equal(anchoDeAcorde(0, 1), 100);
});

test('letraSobre mide 4,5:1', () => {
  assert.equal(letraSobre('#1f4d3a'), '#ffffff');
  assert.equal(letraSobre('#f3e7b3'), '#1f4045');
  assert.equal(letraSobre('#8c8577'), null);
});
