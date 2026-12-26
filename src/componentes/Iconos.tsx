/**
 * Iconos de linea, trazo 1,5 y color heredado. Nunca emojis: un emoji se
 * dibuja distinto en cada telefono y aqui la interfaz tiene que verse
 * igual en el Android de la tienda que en la laptop del dueno.
 *
 * Son decorativos: siempre acompanan a un texto, asi que van con
 * aria-hidden y no se anuncian dos veces.
 */

export type NombreIcono =
  | 'inventario' | 'reportes' | 'lotes' | 'grupos' | 'tramos'
  | 'tasas' | 'catalogo' | 'mostrador' | 'dia' | 'cierre'
  | 'conteo' | 'pedidos' | 'verificacion' | 'vitrina' | 'salir' | 'mas'
  | 'clientes' | 'agregar' | 'quitar' | 'mover' | 'revendedores' | 'vendedoras' | 'caja'
  | 'capacitacion' | 'volver' | 'inicio' | 'flujo'
  | 'acero' | 'oro' | 'sello' | 'pausa' | 'reproducir' | 'atras' | 'adelante'
  | 'chevron' | 'flechaDer' | 'descargar';

const TRAZOS: Record<NombreIcono, string> = {
  inventario: 'M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5v-9Z M3.5 7.5 12 12l8.5-4.5 M12 12v9',
  reportes:   'M4 20V10 M10 20V4 M16 20v-7 M22 20H2',
  lotes:      'M2 8h11v9H2z M13 11h4.5L21 14.5V17h-8 M6.5 20a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6Z M17 20a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6Z',
  grupos:     'M3 11V4h7l10 10-7 7L3 11Z M7.5 7.5h.01',
  tramos:     'M18 6 6 18 M7.5 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z M16.5 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  tasas:      'M3 8h13l-3-3 M21 16H8l3 3',
  catalogo:   'M4 4h9a3 3 0 0 1 3 3v13a2.5 2.5 0 0 0-2.5-2.5H4V4Z M20 4h-4v13.5h1.5A2.5 2.5 0 0 1 20 20V4Z',
  mostrador:  'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  dia:        'M22 7l-8.5 8.5-5-5L2 17 M16 7h6v6',
  cierre:     'M9 3h6v3H9z M15 4.5h2.5A1.5 1.5 0 0 1 19 6v14a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20V6a1.5 1.5 0 0 1 1.5-1.5H9 M9 13.5l2 2 4-4',
  conteo:     'M3 6.5 4.5 8 7.5 5 M3 12.5 4.5 14l3-3 M3 18.5 4.5 20l3-3 M11 6.5h10 M11 12.5h10 M11 18.5h10',
  pedidos:    'M21 12h-5l-2 3h-4l-2-3H3 M5.5 5h13l2.5 7v6a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18v-6l2.5-7Z',
  verificacion: 'M12 21s7-3.5 7-9V5.5L12 3 5 5.5V12c0 5.5 7 9 7 9Z M9 12l2 2 4-4',
  vitrina:    'M3 4.5h18v11H3z M8.5 20h7 M12 15.5V20',
  /* Una persona y su hombro: el maestro de clientas. Mismo trazo de 1,5
     y mismo aire que los demas, sin cara ni detalle que a 20 px se
     convierte en una mancha. */
  clientes:   'M12 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5Z M4.5 20.5a7.5 7.5 0 0 1 15 0',
  salir:      'M15 17l5-5-5-5 M20 12H9 M9 3H5.5A1.5 1.5 0 0 0 4 4.5v15A1.5 1.5 0 0 0 5.5 21H9',
  /* Tres renglones, del mismo grosor y con el mismo aire que los de
     `conteo`. Abre la hoja con TODAS las secciones, asi que dice lista, no
     "tres puntos de opciones sueltas". */
  mas:        'M4 7h16 M4 12h16 M4 17h16',
  /* Agregar y quitar una fila: una cruz recta y una cruz girada. */
  agregar:    'M12 5v14 M5 12h14',
  quitar:     'M6.5 6.5l11 11 M17.5 6.5l-11 11',
  /* Mover de ubicacion: una flecha que llega a una pared. */
  mover:      'M3.5 12h12 M11.5 7.5 16 12l-4.5 4.5 M20.5 5v14',
  /* Revendedores: la persona de `clientes` y otra detras, mas chica. Los
     que venden por la tienda sin estar en ella. */
  revendedores: 'M9.5 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z M2.5 20.5a7 7 0 0 1 14 0 M15.5 4.75a3.25 3.25 0 0 1 0 6.5 M18 14.25a7 7 0 0 1 3.5 6.25',
  /* Vendedoras del local: la persona de `clientes` con su gafete de la
     tienda en el pecho. */
  vendedoras: 'M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z M4.5 20.5a7.5 7.5 0 0 1 15 0 M13.5 16.5h3',
  /* La caja: una gaveta, con lo que entra (flecha que baja) y lo que sale
     (flecha que sube). */
  // Un birrete: la guía que se le manda a quien quiere ser revendedor.
  capacitacion: 'M2.5 9 12 4.5 21.5 9 12 13.5 2.5 9Z M6.5 11v4.5c0 1.4 2.5 3 5.5 3s5.5-1.6 5.5-3V11 M21.5 9v5.5',
  caja:       'M3.5 13.5h17v6a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5v-6Z M9.5 17h5 M8 3.5V10 M5.5 7.5 8 10l2.5-2.5 M16 10V3.5 M13.5 6 16 3.5 18.5 6',
  // Volver: un galón a la izquierda, del catálogo de un tipo al de todo.
  volver:     'M14.5 5.5 8 12l6.5 6.5',
  // El Inicio del administrador (fase 9): una casa.
  inicio:     'M3.5 11 12 4l8.5 7v9.5h-17V11Z M9.5 20.5v-6h5v6',
  // El Flujo: lo que sale y lo que entra.
  flujo:      'M7 4v13 M3.5 13.5 7 17l3.5-3.5 M17 20V7 M13.5 10.5 17 7l3.5 3.5',
  // Los materiales de la landing. Acero: una tuerca hexagonal. Oro: un
  // destello de cuatro puntas. Sello: la certificacion, con su visto.
  acero:      'M12 2.8l7.8 4.5v9.4L12 21.2l-7.8-4.5V7.3L12 2.8Z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  oro:        'M12 3c.6 4.4 2.6 6.4 7 7-4.4.6-6.4 2.6-7 7-.6-4.4-2.6-6.4-7-7 4.4-.6 6.4-2.6 7-7Z M19 17.5v3 M17.5 19h3',
  sello:      'M12 3l2.2 1.6 2.7-.2 1 2.5 2.2 1.6-.8 2.6.8 2.6-2.2 1.6-1 2.5-2.7-.2L12 21l-2.2-1.6-2.7.2-1-2.5L3.9 15.5l.8-2.6-.8-2.6L6.1 8.7l1-2.5 2.7.2L12 3Z M9 12l2 2 4-4',
  // Los sliders: pausa, seguir y las dos flechas.
  pausa:      'M9 5.5v13 M15 5.5v13',
  reproducir: 'M8 5.5v13l10.5-6.5L8 5.5Z',
  atras:      'M14.5 5.5 8 12l6.5 6.5',
  adelante:   'M9.5 5.5 16 12l-6.5 6.5',
  chevron:    'M6 9l6 6 6-6',
  flechaDer:  'M5 12h14 M13 6l6 6-6 6',
  descargar:  'M12 4v11 M7.5 11.5 12 16l4.5-4.5 M4 19h16',
};

export function Icono({ nombre, className = 'icono' }: { nombre: NombreIcono; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {TRAZOS[nombre].split(' M').map((d, i) => (
        <path key={i} d={i === 0 ? d : `M${d}`} />
      ))}
    </svg>
  );
}
