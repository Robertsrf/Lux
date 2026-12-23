import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TIPOS_DE_ARRANQUE, caracteristicas, categoriaConDescuento, claveDeCampo, contarProductos,
  destacadoDe, esJoya, fichaCoincide, juntar, mundosDe, partesDe, resumenCortoDe, tipoDe,
  valorLegible, variado,
} from '../../src/lib/tiposProducto.ts';
import { agruparPorFamilia } from '../../src/lib/familias.ts';
import { descuentosDeCarrito } from '../../src/lib/dinero.ts';

const TRAMOS = [
  { min_piezas: 6, descuento_pct: 5, activo: true },
  { min_piezas: 12, descuento_pct: 10, activo: true },
];

test('tipoDe y categoriaConDescuento: anillo o collar son joyas con descuento; reloj, cartera y perfume no', () => {
  assert.equal(tipoDe('anillo', TIPOS_DE_ARRANQUE).clave, 'joya');
  assert.equal(tipoDe('Collar', TIPOS_DE_ARRANQUE).clave, 'joya');
  assert.equal(esJoya('pulsera', TIPOS_DE_ARRANQUE), true);
  assert.equal(esJoya('reloj', TIPOS_DE_ARRANQUE), false);
  assert.equal(tipoDe('RELOJ', TIPOS_DE_ARRANQUE).clave, 'reloj');
  assert.equal(categoriaConDescuento('anillo', TIPOS_DE_ARRANQUE), true);
  assert.equal(categoriaConDescuento('reloj', TIPOS_DE_ARRANQUE), false);
  assert.equal(categoriaConDescuento('cartera', TIPOS_DE_ARRANQUE), false);
  assert.equal(categoriaConDescuento('perfume', TIPOS_DE_ARRANQUE), false);
});

test('descuentosDeCarrito: relojes, carteras y perfumes ni suman al tramo ni reciben descuento', () => {
  // 5 relojes + 1 anillo = solo 1 joya → sin descuento
  const sinTramo = descuentosDeCarrito(TRAMOS, [
    { modelo_id: 1, cantidad: 5, conDescuento: false },
    { modelo_id: 2, cantidad: 1, conDescuento: true },
  ]);
  assert.equal(sinTramo.piezas, 1);
  assert.equal(sinTramo.descuento, null);
  assert.equal(sinTramo.porModelo.get(1), null);
  assert.equal(sinTramo.porModelo.get(2), null);

  // 6 joyas + 2 relojes + 1 perfume = 6 piezas de tramo → 5 % solo en las joyas
  const mixto = descuentosDeCarrito(TRAMOS, [
    { modelo_id: 10, cantidad: 4, conDescuento: true },
    { modelo_id: 11, cantidad: 2, armado: 'base', conDescuento: true },
    { modelo_id: 12, cantidad: 2, armado: 'dije', conDescuento: true },
    { modelo_id: 20, cantidad: 2, conDescuento: false },
    { modelo_id: 30, cantidad: 1, conDescuento: false },
  ]);
  assert.equal(mixto.piezas, 6);
  assert.equal(mixto.descuento, 5);
  assert.equal(mixto.porModelo.get(10), 5);
  assert.equal(mixto.porModelo.get(11), 5);
  assert.equal(mixto.porModelo.get(12), 5); // 2 dijes caben en las 2 bases
  assert.equal(mixto.porModelo.get(20), null); // reloj queda a su etiqueta
  assert.equal(mixto.porModelo.get(30), null); // perfume queda a su etiqueta
});

test('destacadoDe, resumenCortoDe y caracteristicas formatean unidades, opciones múltiples y sí/no', () => {
  const reloj = tipoDe('reloj', TIPOS_DE_ARRANQUE);
  const valores = {
    marca: 'Poedagar',
    modelo: 'Datejust',
    funciones: juntar(['Cronógrafo', 'Fecha']),
    movimiento: 'Cuarzo',
    caja: '41',
    agua: '3 ATM',
    estuche: 'si',
  };
  assert.deepEqual(partesDe(valores.funciones), ['Cronógrafo', 'Fecha']);
  assert.equal(destacadoDe(reloj, valores), 'Poedagar');
  assert.equal(resumenCortoDe(reloj, valores), 'Datejust · Cronógrafo · Fecha');
  const lista = caracteristicas(reloj, valores);
  assert.equal(lista.find((c) => c.clave === 'caja')?.valor, '41 mm');
  assert.equal(lista.find((c) => c.clave === 'estuche')?.valor, 'Sí');
  assert.equal(valorLegible({ clave: 'caja', nombre: 'Caja', tipo: 'numero', unidad: 'mm' }, '41 mm'), '41 mm');
});

test('mundosDe separa Joyas, Relojes, Carteras y Perfumes, omite los vacíos e intercala con variado', () => {
  const filas = [
    { id: 1, familia: 1, variante: null, categoria: 'anillo' },
    { id: 2, familia: 2, variante: null, categoria: 'anillo' },
    { id: 3, familia: 3, variante: null, categoria: 'collar' },
    { id: 4, familia: 4, variante: null, categoria: 'perfume' },
    { id: 5, familia: 5, variante: null, categoria: 'reloj' },
  ];
  const fams = agruparPorFamilia(filas);
  const estantes = [
    { categoria: 'anillo', familias: fams.filter((f) => f.cabeza.categoria === 'anillo') },
    { categoria: 'collar', familias: fams.filter((f) => f.cabeza.categoria === 'collar') },
    { categoria: 'perfume', familias: fams.filter((f) => f.cabeza.categoria === 'perfume') },
    { categoria: 'reloj', familias: fams.filter((f) => f.cabeza.categoria === 'reloj') },
  ];
  const mundos = mundosDe(estantes, TIPOS_DE_ARRANQUE);
  // Cartera está vacía: no sale. Orden: joya (10), reloj (20), perfume (40).
  assert.deepEqual(mundos.map((m) => m.tipo.clave), ['joya', 'reloj', 'perfume']);
  // Dentro de Joyas, variado intercala anillo #1, collar #3, anillo #2 (no dos anillos seguidos al abrir).
  assert.deepEqual(mundos[0].familias.map((f) => f.clave), [1, 3, 2]);
  assert.deepEqual(variado([]), []);
});

test('claveDeCampo normaliza acentos y evita duplicados; contarProductos y fichaCoincide funcionan por rubro', () => {
  assert.equal(claveDeCampo('Resistencia al agua', []), 'resistencia_al_agua');
  assert.equal(claveDeCampo('Marca', ['marca', 'marca_2']), 'marca_3');
  assert.equal(contarProductos([{ categoria: 'anillo', cantidad: 2 }, { categoria: 'collar', cantidad: 1 }], TIPOS_DE_ARRANQUE), '3 joyas');
  assert.equal(contarProductos([{ categoria: 'reloj', cantidad: 1 }], TIPOS_DE_ARRANQUE), '1 reloj');
  assert.equal(contarProductos([{ categoria: 'anillo', cantidad: 1 }, { categoria: 'perfume', cantidad: 1 }], TIPOS_DE_ARRANQUE), '2 productos');
  assert.equal(fichaCoincide('poedagar', { marca: 'Poedagar', funciones: 'Cronógrafo' }), true);
  assert.equal(fichaCoincide('cronografo', { marca: 'Poedagar', funciones: 'Cronógrafo' }), true);
  assert.equal(fichaCoincide('dulce', undefined, [{ nombre: 'afrutados', color: '#e0663d' }, { nombre: 'dulce', color: '#c2416b' }]), true);
  assert.equal(fichaCoincide('cuero', { marca: 'Poedagar' }), false);
});
