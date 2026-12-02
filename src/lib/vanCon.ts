/**
 * Las piezas que van juntas (#78): hay juegos que se cargan separados
 * (collar, aretes, pulsera), y el Mostrador, al poner uno, sugiere los
 * otros. Los enlaces son por PRODUCTO (`familia`) y valen en los dos
 * sentidos: `v_enlaces` ya trae una fila por sentido.
 */

export interface Enlace {
  familia: number;
  enlazada: number;
}

/** Los productos que van con `familia`, sin repetir y sin él mismo. */
export function enlazadasDe(familia: number, enlaces: Enlace[]): number[] {
  const vistas = new Set<number>();
  for (const e of enlaces) {
    if (e.familia === familia && e.enlazada !== familia) vistas.add(e.enlazada);
  }
  return [...vistas];
}

/**
 * Las piezas que se ofrecen: solo las que tienen algo libre, y nada de un
 * producto que ya tiene alguna medida en el carrito (ya lo vio). En el
 * orden de `familias`.
 */
export function sugerencias<T extends { familia: number; modelo_id: number; cantidad: number }>(
  familias: number[],
  piezas: T[],
  enCarrito: Set<number>,
): T[] {
  const puestas = new Set(piezas.filter((p) => enCarrito.has(p.modelo_id)).map((p) => p.familia));
  const orden = new Map(familias.map((f, i) => [f, i]));
  return piezas
    .filter((p) => orden.has(p.familia) && p.cantidad > 0 && !puestas.has(p.familia))
    .sort((a, b) => (orden.get(a.familia) ?? 0) - (orden.get(b.familia) ?? 0));
}
