/**
 * Los tipos de producto (#83): joya, reloj, cartera, perfume y los que el
 * dueño cree. El tipo lo dice la categoría: si es la `clave` de un tipo, el
 * producto es de ese; si no (anillo, collar...), es una joya.
 *
 * Aquí, sin red ni React, lo que las pantallas comparten: qué tipo es, qué
 * características se enseñan y cómo, y en qué mundos se parte el catálogo.
 */
import { listaCorta } from './familias.ts';
import type { Familia } from './familias.ts';

export type TipoCampo = 'texto' | 'numero' | 'opcion' | 'varias' | 'si_no';

export interface CampoTipo {
  clave: string;
  nombre: string;
  tipo: TipoCampo;
  unidad?: string | null;
  opciones?: string[];
  /** Sale arriba del nombre en la tarjeta del catálogo: la marca ("Poedagar"). */
  destacado?: boolean;
}

export interface TipoProducto {
  clave: string;
  singular: string;
  plural: string;
  orden: number;
  /** Suma y baja con el descuento por cantidad, y entra en las ofertas automáticas. */
  con_descuento: boolean;
  /** De qué está hecho, para la clienta. Null en las joyas: sale de Textos. */
  materiales: string | null;
  campos: CampoTipo[];
}

export interface FotoFicha { foto_path: string; foto_thumb_path: string }

export interface FichaProducto {
  familia: number;
  descripcion: string | null;
  valores: Record<string, string>;
  fotos: FotoFicha[];
}

export interface AcordeResumen {
  nombre: string;
  color: string;
}

export const CAMPOS_RELOJ_ARRANQUE: CampoTipo[] = [
  { clave: 'marca', nombre: 'Marca', tipo: 'texto', destacado: true },
  { clave: 'modelo', nombre: 'Modelo', tipo: 'texto' },
  { clave: 'funciones', nombre: 'Funciones', tipo: 'varias', opciones: ['Cronógrafo', 'Fecha', 'Día de la semana', 'Manecillas luminosas', 'Cronómetro'] },
  { clave: 'movimiento', nombre: 'Movimiento', tipo: 'opcion', opciones: ['Cuarzo', 'Automático', 'Digital', 'Cuerda manual'] },
  { clave: 'caja', nombre: 'Tamaño de la caja', tipo: 'numero', unidad: 'mm' },
  { clave: 'correa', nombre: 'Correa', tipo: 'opcion', opciones: ['Acero', 'Cuero', 'Silicona', 'Malla de acero'] },
  { clave: 'color', nombre: 'Color', tipo: 'texto' },
  { clave: 'agua', nombre: 'Resistencia al agua', tipo: 'opcion', opciones: ['Salpicaduras', '3 ATM', '5 ATM', '10 ATM'] },
  { clave: 'estuche', nombre: 'Trae estuche', tipo: 'si_no' },
];

export const CAMPOS_CARTERA_ARRANQUE: CampoTipo[] = [
  { clave: 'marca', nombre: 'Marca', tipo: 'texto', destacado: true },
  { clave: 'estilo', nombre: 'Estilo', tipo: 'opcion', opciones: ['Bandolera', 'De mano', 'De hombro', 'Mochila', 'Tote', 'Sobre'] },
  { clave: 'material', nombre: 'Material', tipo: 'texto' },
  { clave: 'color', nombre: 'Color', tipo: 'texto' },
  { clave: 'medidas', nombre: 'Medidas', tipo: 'texto', unidad: 'cm' },
  { clave: 'cierre', nombre: 'Cierre', tipo: 'opcion', opciones: ['Cremallera', 'Broche', 'Imán', 'Cordón'] },
  { clave: 'compartimientos', nombre: 'Compartimientos', tipo: 'numero' },
  { clave: 'correa', nombre: 'Trae correa larga', tipo: 'si_no' },
];

export const CAMPOS_PERFUME_ARRANQUE: CampoTipo[] = [
  { clave: 'marca', nombre: 'Marca', tipo: 'texto', destacado: true },
  { clave: 'concentracion', nombre: 'Concentración', tipo: 'opcion', opciones: ['Eau de Parfum', 'Eau de Toilette', 'Parfum', 'Extrait de Parfum', 'Body mist'] },
  { clave: 'tamano', nombre: 'Tamaño', tipo: 'numero', unidad: 'ml' },
];

/**
 * Los de arranque, para cuando la lectura falla o todavía está llegando: sin
 * ellos el carrito diría que un reloj baja con la cantidad, y la base no lo baja.
 */
export const TIPOS_DE_ARRANQUE: TipoProducto[] = [
  { clave: 'joya', singular: 'Joya', plural: 'Joyas', orden: 10, con_descuento: true, materiales: null, campos: [] },
  { clave: 'reloj', singular: 'Reloj', plural: 'Relojes', orden: 20, con_descuento: false, materiales: null, campos: CAMPOS_RELOJ_ARRANQUE },
  { clave: 'cartera', singular: 'Cartera', plural: 'Carteras', orden: 30, con_descuento: false, materiales: null, campos: CAMPOS_CARTERA_ARRANQUE },
  { clave: 'perfume', singular: 'Perfume', plural: 'Perfumes', orden: 40, con_descuento: false, materiales: null, campos: CAMPOS_PERFUME_ARRANQUE },
];

/** Sugerencias rápidas de marcas de relojería al cargar en el administrador (además de escritura libre y las ya cargadas). */
export const MARCAS_RELOJ_SUGERIDAS = ['Poedagar', 'Pagani Design', 'Curren', 'Naviforce', 'Lige', 'Casio'];

const limpia = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function tipoDe(categoria: string | null | undefined, tipos: TipoProducto[]): TipoProducto {
  const c = limpia(categoria);
  return tipos.find((t) => t.clave === c) ?? tipos.find((t) => t.clave === 'joya') ?? TIPOS_DE_ARRANQUE[0]!;
}

export const esJoya = (categoria: string | null | undefined, tipos: TipoProducto[]) => tipoDe(categoria, tipos).clave === 'joya';

export const categoriaConDescuento = (categoria: string | null | undefined, tipos: TipoProducto[]) =>
  tipoDe(categoria, tipos).con_descuento;

/** Cómo se nombra una cantidad de productos según lo que haya ("1 joya", "3 relojes", "4 productos"). */
export function contarProductos(
  lineas: { categoria?: string | null; cantidad: number }[],
  tipos: TipoProducto[],
): string {
  const total = lineas.reduce((n, l) => n + Math.max(0, l.cantidad), 0);
  const claves = new Set(lineas.filter((l) => l.cantidad > 0).map((l) => tipoDe(l.categoria, tipos).clave));
  if (claves.size === 1) {
    const unico = tipos.find((t) => claves.has(t.clave)) ?? TIPOS_DE_ARRANQUE[0]!;
    return `${total} ${(total === 1 ? unico.singular : unico.plural).toLowerCase()}`;
  }
  return `${total} ${total === 1 ? 'producto' : 'productos'}`;
}

/** Las opciones elegidas de un campo `varias`, que se guardan en un solo texto. */
const SEPARA = ' · ';
export const partesDe = (valor: string | undefined) => (valor ?? '').split(SEPARA).map((x) => x.trim()).filter(Boolean);
export const juntar = (partes: string[]) => partes.join(SEPARA);

/** Un valor como lo lee la clienta: "42 mm", "Sí", "Cronógrafo · Fecha". Null si está vacío. */
export function valorLegible(campo: CampoTipo, valor: string | undefined): string | null {
  const v = (valor ?? '').trim();
  if (!v) return null;
  if (campo.tipo === 'si_no') return v === 'si' ? 'Sí' : v === 'no' ? 'No' : null;
  const u = campo.unidad?.trim();
  return u && !v.toLowerCase().endsWith(u.toLowerCase()) ? `${v} ${u}` : v;
}

/** Las características llenas, en el orden del tipo. */
export function caracteristicas(tipo: TipoProducto, valores: Record<string, string> | null | undefined): { clave: string; nombre: string; valor: string }[] {
  if (!valores) return [];
  return tipo.campos.flatMap((c) => {
    const valor = valorLegible(c, valores[c.clave]);
    return valor ? [{ clave: c.clave, nombre: c.nombre, valor }] : [];
  });
}

/** Lo destacado, para el antetítulo de la tarjeta: "Poedagar". */
export function destacadoDe(tipo: TipoProducto, valores: Record<string, string> | null | undefined): string | null {
  const partes = tipo.campos.filter((c) => c.destacado).map((c) => valorLegible(c, valores?.[c.clave])).filter(Boolean);
  return partes.length > 0 ? partes.join(SEPARA) : null;
}

/**
 * Un renglón corto con las características principales (sin repetir la marca
 * destacada ni los "No"), para que en la tarjeta del catálogo se entienda de
 * un vistazo qué reloj, cartera o perfume es ("Cronógrafo · Cuarzo · 3 ATM").
 */
export function resumenCortoDe(
  tipo: TipoProducto,
  valores: Record<string, string> | null | undefined,
  caben = 34,
): string | null {
  if (!valores) return null;
  const piezas: string[] = [];
  for (const c of tipo.campos) {
    if (c.destacado) continue;
    if (c.tipo === 'si_no') {
      if (valores[c.clave] === 'si') piezas.push(c.nombre.replace(/^Trae\s+/i, 'Con '));
      continue;
    }
    const v = valorLegible(c, valores[c.clave]);
    if (!v) continue;
    for (const parte of v.split(SEPARA)) {
      const limpiaParte = parte.trim();
      if (limpiaParte && !piezas.includes(limpiaParte)) piezas.push(limpiaParte);
    }
  }
  if (piezas.length === 0) return null;
  return listaCorta(piezas.slice(0, 3), caben);
}

/** Si una búsqueda coincide con las características o acordes de una familia. */
export function fichaCoincide(
  busqueda: string,
  valores: Record<string, string> | undefined,
  acordes?: AcordeResumen[] | undefined,
): boolean {
  const q = sinTildes(busqueda.trim());
  if (!q) return false;
  if (valores) {
    for (const v of Object.values(valores)) {
      if (sinTildes(v).includes(q)) return true;
    }
  }
  if (acordes) {
    for (const a of acordes) {
      if (sinTildes(a.nombre).includes(q)) return true;
    }
  }
  return false;
}

/** La clave de una característica nueva, sin repetir: "Resistencia al agua" → "resistencia_al_agua". */
export function claveDeCampo(nombre: string, usadas: string[]): string {
  const b = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 36) || 'campo';
  let clave = b;
  for (let n = 2; usadas.includes(clave); n++) clave = `${b}_${n}`;
  return clave;
}

export interface Mundo<T> {
  tipo: TipoProducto;
  familias: Familia<T>[];
  /** Las categorías que tiene dentro, en su orden. En un reloj, solo la suya. */
  categorias: { categoria: string; familias: Familia<T>[] }[];
}

/** El catálogo partido en mundos (Joyas, Relojes, Carteras, Perfumes): el orden lo da el tipo; un mundo vacío no sale. */
export function mundosDe<T extends { categoria: string | null }>(
  estantes: { categoria: string; familias: Familia<T>[] }[], tipos: TipoProducto[],
): Mundo<T>[] {
  const porClave = new Map<string, Mundo<T>>();
  for (const e of estantes) {
    if (e.familias.length === 0) continue;
    const tipo = tipoDe(e.categoria, tipos);
    const m = porClave.get(tipo.clave) ?? { tipo, familias: [], categorias: [] };
    m.categorias.push(e);
    porClave.set(tipo.clave, m);
  }
  return [...porClave.values()]
    .map((m) => ({ ...m, familias: variado(m.categorias) }))
    .sort((a, b) => a.tipo.orden - b.tipo.orden);
}

/**
 * Uno de cada tipo por vuelta: un anillo, un arete, un collar... Por nombre,
 * "Todas las joyas" abría con ocho alianzas casi iguales, y quien miraba la
 * primera pantalla creía que solo había alianzas (22/12/2026).
 */
export function variado<T>(grupos: { familias: Familia<T>[] }[]): Familia<T>[] {
  const salida: Familia<T>[] = [];
  const mayor = Math.max(0, ...grupos.map((g) => g.familias.length));
  for (let i = 0; i < mayor; i++) for (const g of grupos) if (g.familias[i]) salida.push(g.familias[i]!);
  return salida;
}
