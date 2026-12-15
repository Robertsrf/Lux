import { contraste } from '../paginas/revendedor/catalogo/tema.ts';
import type { Duracion, Estacion, Estela, Momento, NivelNota } from './tipos.ts';

/*
  LA FICHA DE UN PERFUME (#79), lo puro.

  El dueño copia de fragrantica.es los acordes principales y la pirámide y
  los pega en el formulario: `leerFragrantica` los separa. Solo nombres: ni
  fotos ni textos de ellos (diseño en
  docs/superpowers/specs/2026-12-15-perfumes-design.md).

  Lo prueba scripts/pruebas/perfumes.test.mjs.
*/

/**
 * La clave de un nombre: sin acentos, sin mayúsculas, sin espacios de más.
 * La misma regla que `clave_perfume` en esquema-perfumes.sql: si cambia una,
 * cambia la otra.
 */
export function claveNota(nombre: string): string {
  return nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

export interface LeidoFragrantica {
  acordes: string[];
  notas: { nivel: NivelNota; nombre: string }[];
}

type Seccion = 'acordes' | NivelNota;

const TITULOS: Record<string, Seccion> = {
  'acordes principales': 'acordes',
  'notas de salida': 'salida',
  'notas de corazon': 'corazon',
  'notas de fondo': 'fondo',
  notas: 'general',
};

// Un título de la pirámide, como venga: "Notas de Corazón:", "Notas de Base",
// "Notas medias", "Notas de cabeza"... y a veces pegado a la primera nota.
const TITULO_NIVEL = /^notas? (?:de |del )?(?:la )?(salida|cabeza|altas?|corazon|medias?|fondo|base)(.*)$/;
const NIVEL_DE: Record<string, NivelNota> = {
  salida: 'salida', cabeza: 'salida', alta: 'salida', altas: 'salida',
  corazon: 'corazon', media: 'corazon', medias: 'corazon', fondo: 'fondo', base: 'fondo',
};

const EN_INGLES = ['top notes', 'middle notes', 'heart notes', 'base notes', 'main accords'];

// Títulos de fragrantica.es que no son notas: cierran la sección en curso.
const FIN_DE_SECCION = [
  'piramide olfativa', 'perfumes similares', 'tambien te puede gustar', 'recomendaciones',
  'votos', 'duracion', 'estela', 'me gusta', 'resenas', 'opiniones', 'descripcion',
  'imagenes', 'nariz', 'perfumista', 'calificacion', 'genero', 'estacion',
];

const NOMBRE = /^\p{L}[\p{L}\s'’.&-]*$/u;
const limpio = (l: string) => l.trim().replace(/\s+/g, ' ');

/** De lo que se pegó de fragrantica.es a acordes y notas por nivel. */
export function leerFragrantica(texto: string): LeidoFragrantica | { error: string } {
  const lineas = texto.split(/\r?\n/).map(limpio).filter(Boolean);
  const acordes: string[] = [];
  const notas: { nivel: NivelNota; nombre: string }[] = [];
  const sueltas: string[] = [];
  const vistos = new Set<string>();
  let seccion: Seccion | null | 'antes' = 'antes';
  let hayTitulos = false;

  for (const original of lineas) {
    let linea = original;
    let clave = claveNota(linea.replace(/:$/, ''));
    if (EN_INGLES.includes(clave)) return { error: 'Cópialo de fragrantica.es, en español.' };
    const titulo = TITULOS[clave];
    if (titulo) { seccion = titulo; hayTitulos = true; continue; }
    const nivel = TITULO_NIVEL.exec(clave);
    if (nivel) {
      seccion = NIVEL_DE[nivel[1] ?? ''] ?? seccion;
      hayTitulos = true;
      // Lo que venía pegado al título es la primera nota.
      const resto = linea.slice(linea.length - (nivel[2] ?? '').length).replace(/^[:\s]+/, '');
      if (!resto) continue;
      linea = resto;
      clave = claveNota(resto);
    }
    if (/:./.test(linea)) continue; // "Duración: moderada" es un dato, no un título
    if (FIN_DE_SECCION.some((f) => clave.startsWith(f))) { seccion = null; continue; }
    if (linea.length < 2 || linea.length > 40 || !NOMBRE.test(linea)) continue;

    if (seccion === 'antes') { sueltas.push(linea); continue; }
    if (seccion === null) continue;
    const llave = `${seccion}:${clave}`;
    if (vistos.has(llave)) continue;
    vistos.add(llave);
    if (seccion === 'acordes') acordes.push(linea);
    else notas.push({ nivel: seccion, nombre: linea });
  }

  if (!hayTitulos) {
    for (const nombre of sueltas) {
      const llave = `general:${claveNota(nombre)}`;
      if (vistos.has(llave)) continue;
      vistos.add(llave);
      notas.push({ nivel: 'general', nombre });
    }
  }
  if (acordes.length === 0 && notas.length === 0) return { error: 'No encontré notas en lo que pegaste.' };
  return { acordes, notas };
}

/** El ancho de la barra de un acorde, en %: de 100 la primera a 40 la última. */
export function anchoDeAcorde(orden: number, total: number): number {
  if (total <= 1) return 100;
  return Math.round(100 - (60 * orden) / (total - 1));
}

const BLANCO = '#ffffff';
const OSCURO = '#1f4045'; // --verde-profundo

/** La letra que se lee a 4,5:1 sobre ese color, o null: el nombre va fuera de la barra. */
export function letraSobre(color: string): '#ffffff' | '#1f4045' | null {
  if (contraste(BLANCO, color) >= 4.5) return BLANCO;
  if (contraste(OSCURO, color) >= 4.5) return OSCURO;
  return null;
}

/** Cómo se dice cada cosa en pantalla, en el formulario, la ficha y la imagen. */
export const NIVELES: { valor: NivelNota; texto: string }[] = [
  { valor: 'salida', texto: 'Salida' }, { valor: 'corazon', texto: 'Corazón' },
  { valor: 'fondo', texto: 'Fondo' }, { valor: 'general', texto: 'Notas' },
];
export const DURACIONES: Record<Duracion, string> = { suave: 'Suave', moderada: 'Moderada', duradera: 'Duradera', muy_duradera: 'Muy duradera' };
export const ESTELAS: Record<Estela, string> = { suave: 'Suave', moderada: 'Moderada', fuerte: 'Fuerte', enorme: 'Enorme' };
export const ESTACIONES: Record<Estacion, string> = { primavera: 'Primavera', verano: 'Verano', otono: 'Otoño', invierno: 'Invierno' };
export const MOMENTOS: Record<Momento, string> = { dia: 'Día', noche: 'Noche' };

/**
 * Cuántas notas por fila y de qué tamaño, para la imagen para vender: el
 * círculo más grande (hasta `tope`) con el que caben en `ancho`, con un
 * hueco de un tercio del círculo entre ellas y no más de `maxPorFila`.
 */
export function cuadriculaNotas(cantidad: number, ancho: number, maxPorFila: number, tope = 180): { porFila: number; diametro: number } {
  const porFila = Math.max(1, Math.min(cantidad, maxPorFila));
  return { porFila, diametro: Math.min(tope, Math.floor(ancho / (porFila + (porFila - 1) / 3))) };
}
