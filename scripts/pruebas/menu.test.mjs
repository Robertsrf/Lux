import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DESTINOS_ADMIN, ENLACES_ADMIN, PRINCIPALES_ADMIN, agruparEnlaces, destinoTrasEntrar, grupoAdmin } from '../../src/lib/menu.ts';

// El menú del administrador, por grupos (fase 9, decisión del dueño del
// 24/11/2026). Una ruta en un solo sitio, y ninguna de las de antes se pierde.

const DE_ANTES = [
  '/admin/inventario', '/venta', '/venta/pedidos', '/admin/credito', '/venta/cierre',
  '/venta/conteo', '/venta/codigo', '/admin/reportes', '/clientes', '/admin/vendedoras',
  '/admin/revendedores', '/admin/capacitacion', '/admin/lotes', '/admin/grupos', '/admin/tramos',
  '/admin/costos', '/admin/inversiones', '/tasas', '/admin/landing', '/admin/textos', '/catalogo',
  '/vitrina', '/verificacion',
];

test('cada ruta del administrador aparece una sola vez', () => {
  const rutas = ENLACES_ADMIN.map((e) => e.a);
  assert.equal(new Set(rutas).size, rutas.length);
});

test('están todas las de antes, más Inicio, Las cuentas, Notas y Tipos de producto', () => {
  const rutas = new Set(ENLACES_ADMIN.map((e) => e.a));
  for (const r of [...DE_ANTES, '/admin', '/admin/cuentas', '/admin/notas', '/admin/tipos']) assert.ok(rutas.has(r), `falta ${r}`);
  for (const r of ['/admin/flujo', '/admin/caja']) assert.ok(!rutas.has(r), `sobra ${r}`);
  assert.ok(rutas.has('/venta/tablero'));
});

test('siete destinos en escritorio y cuatro accesos en la barra móvil', () => {
  assert.deepEqual(DESTINOS_ADMIN.map((d) => d.texto), [
    'Inicio', 'Dinero', 'Ventas y pedidos', 'Mercancía', 'Clientes y cobros', 'Plan y precios', 'Configuración',
  ]);
  assert.deepEqual(PRINCIPALES_ADMIN, ['/admin', '/admin/cuentas', '/venta/pedidos', '/admin/inventario']);
  assert.equal(grupoAdmin('/admin/modelos/1'), 'Mercancía');
  assert.equal(grupoAdmin('/clientes/2'), 'Clientes y cobros');
  assert.equal(grupoAdmin('/admin/grupos'), 'Plan y precios');
  assert.equal(grupoAdmin('/venta/conteo'), 'Mercancía');
});

test('al entrar, el destino respeta la ruta solicitada y el rol', () => {
  assert.equal(destinoTrasEntrar(null, true), '/admin');
  assert.equal(destinoTrasEntrar('/admin/cuentas?parte=conciliacion', true), '/admin/cuentas?parte=conciliacion');
  assert.equal(destinoTrasEntrar('/admin/cuentas?parte=conciliacion', false), '/venta');
  assert.equal(destinoTrasEntrar('/venta/pedidos', false), '/venta/pedidos');
  assert.equal(destinoTrasEntrar('//otro.example/admin', true), '/admin');
});

test('sin grupos (el panel del revendedor, la vendedora): un solo grupo con todo', () => {
  const enlaces = [
    { a: '/rv', texto: 'Inicio', icono: 'inicio' },
    { a: '/rv/vender', texto: 'Vender', icono: 'mostrador' },
  ];
  const g = agruparEnlaces(enlaces);
  assert.equal(g.length, 1);
  assert.equal(g[0].titulo, '');
  assert.deepEqual(g[0].enlaces, enlaces);
});

test('un grupo vacío no sale, y el orden de llegada se respeta', () => {
  assert.deepEqual(agruparEnlaces([]), []);
  const g = agruparEnlaces([
    { a: '/b', texto: 'B', icono: 'mas', grupo: 'Dos' },
    { a: '/a', texto: 'A', icono: 'mas', grupo: 'Uno' },
    { a: '/c', texto: 'C', icono: 'mas', grupo: 'Dos' },
  ]);
  assert.deepEqual(g.map((x) => [x.titulo, x.enlaces.map((e) => e.a)]), [['Dos', ['/b', '/c']], ['Uno', ['/a']]]);
});
