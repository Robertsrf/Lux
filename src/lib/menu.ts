import type { EnlaceNav } from '../componentes/Armazon';

/**
 * El menú del administrador, por grupos (fase 9, decisión del dueño del
 * 24/11/2026). Antes eran 24 secciones en una sola lista; ahora cada una
 * vive en el grupo de lo que hace. Inicio va solo, arriba. Verificación,
 * que no estaba en la lista del dueño, va al final en "Sistema".
 *
 * Aquí y no en Disposicion para poder probarlo sin React
 * (`scripts/pruebas/menu.test.mjs`): una ruta en un solo sitio y ninguna
 * de las de antes perdida.
 */
export const ENLACES_ADMIN: EnlaceNav[] = [
  { a: '/admin',              texto: 'Inicio',       icono: 'inicio' },

  // El administrador también vende, cierra el día y cuenta.
  { a: '/venta',              texto: 'Mostrador',    icono: 'mostrador',    grupo: 'Ventas y pedidos' },
  { a: '/venta/pedidos',      texto: 'Pedidos',      icono: 'pedidos',      grupo: 'Ventas y pedidos' },
  { a: '/venta/codigo',       texto: 'Código',       icono: 'pedidos',      grupo: 'Ventas y pedidos' },
  { a: '/venta/tablero',     texto: 'Mi día',       icono: 'dia',          grupo: 'Ventas y pedidos' },
  { a: '/venta/cierre',       texto: 'Cierre',       icono: 'cierre',       grupo: 'Ventas y pedidos' },
  { a: '/venta/conteo',       texto: 'Conteo',       icono: 'conteo',       grupo: 'Mercancía' },

  // Todo el dinero en un sitio (#80): reemplaza a Flujo y Caja.
  { a: '/admin/cuentas',      texto: 'Caja y movimientos',  icono: 'flujo',        grupo: 'Dinero' },
  // Quién le debe a la tienda; dice cuántos créditos vencieron.
  { a: '/admin/credito',      texto: 'Crédito',      icono: 'clientes',     grupo: 'Clientes y cobros' },
  { a: '/admin/reportes',     texto: 'Reportes',     icono: 'reportes',     grupo: 'Dinero' },
  { a: '/admin/costos',       texto: 'Costos',       icono: 'reportes',     grupo: 'Plan y precios' },
  { a: '/admin/inversiones',  texto: 'Inversiones',  icono: 'lotes',        grupo: 'Dinero' },

  { a: '/admin/inventario',   texto: 'Inventario',   icono: 'inventario',   grupo: 'Mercancía' },
  { a: '/admin/lotes',        texto: 'Lotes',        icono: 'lotes',        grupo: 'Mercancía' },
  { a: '/admin/grupos',       texto: 'Grupos',       icono: 'grupos',       grupo: 'Plan y precios' },
  { a: '/admin/tramos',       texto: 'Tramos',       icono: 'tramos',       grupo: 'Plan y precios' },
  { a: '/tasas',              texto: 'Tasas',        icono: 'tasas',        grupo: 'Configuración' },
  // Los tipos de producto (#83) y sus características, más la biblioteca de notas (#79).
  { a: '/admin/tipos',        texto: 'Tipos de producto', icono: 'grupos',  grupo: 'Configuración' },
  { a: '/admin/notas',        texto: 'Notas de perfumes', icono: 'grupos',  grupo: 'Configuración' },

  { a: '/clientes',           texto: 'Clientes',     icono: 'clientes',     grupo: 'Clientes y cobros' },
  { a: '/admin/vendedoras',   texto: 'Vendedoras',   icono: 'vendedoras',   grupo: 'Configuración' },
  { a: '/admin/revendedores', texto: 'Revendedores', icono: 'revendedores', grupo: 'Configuración' },
  // La guía pública que se manda a quien quiere ser revendedor.
  { a: '/admin/capacitacion', texto: 'Capacitación revendedores', icono: 'capacitacion', grupo: 'Configuración' },

  { a: '/admin/landing',      texto: 'Landing',      icono: 'catalogo',     grupo: 'Configuración' },
  { a: '/admin/textos',       texto: 'Textos',       icono: 'catalogo',     grupo: 'Configuración' },
  { a: '/catalogo',           texto: 'Catálogo',     icono: 'catalogo',     grupo: 'Configuración' },
  { a: '/vitrina',            texto: 'Vitrina',      icono: 'vitrina',      grupo: 'Configuración' },

  // Enseña el nombre de cada vista y función protegida: solo el dueño.
  { a: '/verificacion',       texto: 'Verificación', icono: 'verificacion', grupo: 'Configuración' },
];

export const DESTINOS_ADMIN: EnlaceNav[] = [
  { a: '/admin', texto: 'Inicio', icono: 'inicio' },
  { a: '/admin/cuentas', texto: 'Dinero', icono: 'flujo' },
  { a: '/venta/pedidos', texto: 'Ventas y pedidos', icono: 'pedidos', movil: 'Ventas' },
  { a: '/admin/inventario', texto: 'Mercancía', icono: 'inventario', movil: 'Stock' },
  { a: '/clientes', texto: 'Clientes y cobros', icono: 'clientes' },
  { a: '/admin/costos', texto: 'Plan y precios', icono: 'reportes' },
  { a: '/admin/configuracion', texto: 'Configuración', icono: 'tasas' },
];

export const PRINCIPALES_ADMIN = DESTINOS_ADMIN.slice(0, 4).map((e) => e.a);

export function grupoAdmin(path: string): string | undefined {
  if (path === '/admin/configuracion') return 'Configuración';
  if (path.startsWith('/admin/modelos/')) return 'Mercancía';
  if (['/admin/flujo', '/admin/caja'].includes(path)) return 'Dinero';
  if (path === '/admin/tasas') return 'Configuración';
  return [...ENLACES_ADMIN].sort((a, b) => b.a.length - a.a.length)
    .find((e) => path === e.a || (e.a !== '/admin' && e.a !== '/venta' && path.startsWith(e.a + '/')))?.grupo;
}

export function destinoTrasEntrar(desde: unknown, admin: boolean): string {
  const inicio = admin ? '/admin' : '/venta';
  if (typeof desde !== 'string' || !desde.startsWith('/') || desde.startsWith('//') || desde.includes('\\')) return inicio;
  const path = desde.split(/[?#]/)[0] ?? '';
  if (path === '/admin' || path.startsWith('/admin/') || path === '/verificacion') {
    return admin && (path === '/admin' || grupoAdmin(path)) ? desde : inicio;
  }
  return grupoAdmin(path) && (path !== '/vitrina') ? desde : inicio;
}

export interface GrupoNav { titulo: string; enlaces: EnlaceNav[] }

/**
 * Los enlaces partidos por su grupo, en el orden en que llegan. Los que no
 * dicen grupo (la vendedora, el panel del revendedor) van todos a uno sin
 * título, así el armazón los pinta como siempre.
 */
export function agruparEnlaces(enlaces: EnlaceNav[]): GrupoNav[] {
  const grupos: GrupoNav[] = [];
  for (const e of enlaces) {
    const titulo = e.grupo ?? '';
    let g = grupos.find((x) => x.titulo === titulo);
    if (!g) { g = { titulo, enlaces: [] }; grupos.push(g); }
    g.enlaces.push(e);
  }
  return grupos;
}
