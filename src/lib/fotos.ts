// La misma libreria, como archivo del propio sitio: la compresion la carga
// dentro de un trabajador aparte (ver TRABAJADOR, abajo).
import libCompresion from 'browser-image-compression/dist/browser-image-compression.js?url';
import { supabase } from './supabase';

/**
 * Fotos: la unica restriccion real del plan gratuito (PLAN 7).
 * 1 GB de Storage. Una foto directa del telefono pesa 3-4 MB, asi que 250
 * fotos llenarian el plan. Comprimidas bien, 250 fotos usan ~40 MB.
 *
 * Se comprime SIEMPRE en el navegador antes de subir. Sin excepcion.
 */

const BUCKET = 'fotos';

/*
  TRABAJADOR

  Con `useWebWorker`, la compresion corre aparte y la pantalla no se
  congela. Pero por defecto ese trabajador DESCARGA la libreria de
  cdn.jsdelivr.net en cada subida: codigo de un tercero, cargado en caliente
  en el navegador del administrador, y bloqueado por la politica de
  seguridad del sitio (vite.config.ts). Se le da la copia que sirve el
  propio sitio, con la misma version que el resto del paquete.
*/
const TRABAJADOR = { useWebWorker: true, libURL: new URL(libCompresion, window.location.href).href } as const;

/**
 * La libreria de compresion, solo cuando se sube una foto. Este archivo lo
 * usan todas las pantallas para pintar fotos (`urlPublicaFoto`), y antes la
 * clienta que abria el catalogo se bajaba la compresion entera sin usarla.
 */
const compresor = () => import('browser-image-compression').then((m) => m.default);

/*
 * Los tamanos de antes -1200 px con tope de 200 KB, thumb de 300 px- se
 * fijaron cuidando el gigabyte del plan gratuito, y se pasaron de frugales:
 * en un telefono de hoy la cuadricula se ve borrosa, porque una tarjeta de
 * 160 px son casi 500 pixeles fisicos y el thumb solo tenia 300.
 *
 * Las cuentas dan de sobra. A 350 piezas, grande y thumb suman unos 200 MB
 * de un gigabyte. El limite nunca fue el problema.
 */
export const OBJETIVO_GRANDE = 500 * 1024; // 500 KB, lado mayor 1800 px
const OBJETIVO_THUMB = 70 * 1024;   // 70 KB, lado mayor 600 px
const LIMITE_DURO = 900 * 1024;     // por encima de esto, se rechaza

export interface FotoProcesada {
  grande: File;
  thumb: File;
  pesoOriginal: number;
  pesoGrande: number;
  pesoThumb: number;
}

export function formatearPeso(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

/**
 * Redimensiona a 1800 px el lado mayor y genera ademas un thumb de 600 px.
 * La cuadricula no carga siempre el thumb: declara las dos y deja que el
 * navegador elija segun la pantalla. Ver fuenteFoto().
 */
export async function procesarFoto(archivo: File): Promise<FotoProcesada> {
  if (!archivo.type.startsWith('image/')) {
    throw new Error('Ese archivo no es una imagen. Sube una foto en JPG, PNG o WebP.');
  }

  const comunes = { fileType: 'image/webp', initialQuality: 0.8, ...TRABAJADOR } as const;

  const imageCompression = await compresor();
  const grande = await imageCompression(archivo, {
    ...comunes,
    maxWidthOrHeight: 1800,
    maxSizeMB: OBJETIVO_GRANDE / (1024 * 1024),
  });

  const thumb = await imageCompression(archivo, {
    ...comunes,
    maxWidthOrHeight: 600,
    maxSizeMB: OBJETIVO_THUMB / (1024 * 1024),
  });

  if (grande.size > LIMITE_DURO) {
    throw new Error(
      `La foto quedo en ${formatearPeso(grande.size)} despues de comprimir y el limite son ` +
      `${formatearPeso(LIMITE_DURO)}. Toma la foto con menos fondo o con menos resolucion.`,
    );
  }

  return {
    grande,
    thumb,
    pesoOriginal: archivo.size,
    pesoGrande: grande.size,
    pesoThumb: thumb.size,
  };
}

interface RutasFoto {
  foto_path: string;
  foto_thumb_path: string;
}

/** Sube las dos versiones. Solo el admin tiene permiso de escritura al bucket. */
export async function subirFoto(sku: string, foto: FotoProcesada): Promise<RutasFoto> {
  const carpeta = `modelos/${sku.replace(/[^A-Za-z0-9._-]/g, '_')}`;
  const marca = Date.now();
  const rutaGrande = `${carpeta}/${marca}.webp`;
  const rutaThumb = `${carpeta}/${marca}-thumb.webp`;

  const opciones = { contentType: 'image/webp', upsert: false, cacheControl: '31536000' };

  const subidaGrande = await supabase.storage.from(BUCKET).upload(rutaGrande, foto.grande, opciones);
  if (subidaGrande.error) throw subidaGrande.error;

  const subidaThumb = await supabase.storage.from(BUCKET).upload(rutaThumb, foto.thumb, opciones);
  if (subidaThumb.error) throw subidaThumb.error;

  return { foto_path: rutaGrande, foto_thumb_path: rutaThumb };
}

/**
 * Pone la foto a una nota de la biblioteca (#79): la procesa, la sube a
 * `notas/<clave>/` y la guarda con `admin_guardar_nota`. Con `id` null crea la
 * nota con su nombre. La usan el editor del perfume y la biblioteca de notas.
 */
export async function guardarFotoNota(nota: { id: number | null; nombre: string; clave: string }, archivo: File) {
  const procesada = await procesarFoto(archivo);
  const rutas = await subirFotoNota(nota.clave, procesada);
  const { data, error } = await supabase.rpc('admin_guardar_nota', {
    p_id: nota.id, p_nombre: nota.id === null ? nota.nombre : null,
    p_foto_path: rutas.foto_path, p_foto_thumb_path: rutas.foto_thumb_path,
  });
  if (error) throw error;
  return { id: data as number, ...rutas };
}

/**
 * La foto de una nota de perfume (#79), en `notas/<clave>/`: la base solo
 * acepta fotos de notas ahí. Se ve pequeña, pero se guardan las dos como
 * cualquier foto.
 */
export async function subirFotoNota(clave: string, foto: FotoProcesada): Promise<RutasFoto> {
  const carpeta = `notas/${clave.replace(/[^a-z0-9._-]/g, '_')}`;
  const marca = Date.now();
  const opciones = { contentType: 'image/webp', upsert: false, cacheControl: '31536000' };
  const rutaGrande = `${carpeta}/${marca}.webp`;
  const rutaThumb = `${carpeta}/${marca}-thumb.webp`;
  const g = await supabase.storage.from(BUCKET).upload(rutaGrande, foto.grande, opciones);
  if (g.error) throw g.error;
  const t = await supabase.storage.from(BUCKET).upload(rutaThumb, foto.thumb, opciones);
  if (t.error) throw t.error;
  return { foto_path: rutaGrande, foto_thumb_path: rutaThumb };
}

/**
 * El logo de un revendedor, para la cabecera de su catálogo. Se dibuja a
 * 56 px en un círculo: con 400 px de lado sobra para cualquier pantalla, y
 * pesa menos que una sola miniatura del catálogo.
 */
export async function subirLogoRevendedor(usuario: string, archivo: File): Promise<string> {
  const logo = await achicarLogo(archivo);
  const ruta = `revendedores/${usuario.replace(/[^a-z0-9-]/g, '_')}/${Date.now()}.webp`;
  const subida = await supabase.storage.from(BUCKET).upload(ruta, logo, {
    contentType: 'image/webp', upsert: false, cacheControl: '31536000',
  });
  if (subida.error) throw subida.error;
  return ruta;
}

/**
 * Un logo achicado: WebP de 400 px de lado y unos 60 KB. Lo usan el dueño
 * (Revendedores) y el revendedor desde su panel (función logo-revendedor).
 */
export async function achicarLogo(archivo: File): Promise<Blob> {
  if (!archivo.type.startsWith('image/')) {
    throw new Error('Ese archivo no es una imagen. Sube el logo en JPG, PNG o WebP.');
  }
  const imageCompression = await compresor();
  return imageCompression(archivo, {
    fileType: 'image/webp', initialQuality: 0.85, ...TRABAJADOR,
    maxWidthOrHeight: 400, maxSizeMB: 0.06,
  });
}

/** El bucket es publico de lectura: las fotos van al catalogo (Fase 3). */
export function urlPublicaFoto(ruta: string | null | undefined): string | null {
  if (!ruta) return null;
  // Solo en desarrollo: los logos de muestra del catálogo del revendedor
  // (catalogo/demo.ts) vienen dibujados. En el sitio publicado no existe.
  if (import.meta.env.DEV && ruta.startsWith('data:image/svg+xml')) return ruta;
  return supabase.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl;
}

/**
 * Las dos versiones de una foto, para que el navegador elija.
 *
 * Un telefono de gama media dibuja tres pixeles fisicos por cada pixel CSS:
 * una tarjeta de 160 px necesita casi 500 de verdad. Servirle el thumb de
 * 300 es lo que la hacia verse borrosa. Servirle siempre la grande arreglaba
 * el borron y rompia la conexion de la tienda.
 *
 * Con `srcset` cada quien recibe lo suyo: la pantalla buena pide la grande,
 * la modesta se queda con el thumb, y nadie decide por ellos.
 *
 * OJO CON LOS NUMEROS: se declaran 300w y 1200w, que son los tamanos VIEJOS,
 * no los nuevos. Las fotos ya subidas tienen esos, y no hay como saber por la
 * ruta cual generacion es cada una. Quedarse corto solo hace que el navegador
 * pida la grande antes de tiempo; pasarse la haria verse borrosa otra vez.
 * Cuando todas las fotos esten resubidas, aqui se suben a 600w y 1800w.
 */
export function fuenteFoto(
  path: string | null | undefined,
  thumbPath: string | null | undefined,
  sizes: string,
): { src: string; srcSet?: string; sizes: string } | null {
  const grande = urlPublicaFoto(path ?? null);
  const thumb = urlPublicaFoto(thumbPath ?? null);
  if (!grande && !thumb) return null;

  const partes: string[] = [];
  // Los thumbs actuales son de 600 px (OBJETIVO_THUMB); declararlos como 600w
  // evita que en móviles DPR 3x una tarjeta de 170 px CSS descargue la foto
  // completa de 1800 px (~500 KB) en vez de la miniatura (~40-60 KB).
  if (thumb) partes.push(`${thumb} 600w`);
  if (grande) partes.push(`${grande} 1600w`);

  return {
    src: thumb ?? grande!,
    srcSet: partes.length > 1 ? partes.join(', ') : undefined,
    sizes,
  };
}

/**
 * La direccion de una foto o un video de la landing, venga de donde venga:
 * una ruta del sitio (`landing/portada-1.webp`, la de las fotos de partida),
 * un enlace https o una ruta del bucket (lo que sube el dueno desde el
 * panel). Null sin ruta.
 */
export function rutaDeLanding(ruta: string | null | undefined): string | null {
  const r = (ruta ?? '').trim();
  if (!r) return null;
  if (/^https:\/\//i.test(r)) return r;
  if (r.startsWith('landing/')) return `${import.meta.env.BASE_URL}${r}`;
  return urlPublicaFoto(r);
}

/**
 * Una foto de la landing con su `srcset`. Las de partida (`landing/x.webp`)
 * tienen una hermana de 800 px (`landing/x-800.webp`, scripts/preparar-landing.mjs):
 * la pantalla modesta pide esa. Las que sube el dueno al bucket solo tienen
 * un tamano, y van sin `srcset`.
 */
export function fotoDeLanding(
  ruta: string | null | undefined,
  sizes: string,
): { src: string; srcSet?: string; sizes: string } | null {
  const src = rutaDeLanding(ruta);
  if (!src) return null;
  const r = (ruta ?? '').trim();
  if (r.startsWith('landing/') && r.endsWith('.webp')) {
    const chica = `${import.meta.env.BASE_URL}${r.slice(0, -'.webp'.length)}-800.webp`;
    return { src, srcSet: `${chica} 800w, ${src} 1600w`, sizes };
  }
  return { src, sizes };
}

/**
 * Una foto o un video para la landing (panel Landing). La foto se comprime
 * como siempre (WebP, lado mayor 1600 px, unos 300 KB); el video es un mp4 de
 * hasta 20 MB y se sube tal cual. Van a `landing/` del bucket `fotos`.
 *
 * Devuelve la DIRECCION PUBLICA completa y no la ruta del bucket: una ruta
 * `landing/x.webp` es justo la forma de las fotos de partida del sitio
 * (`rutaDeLanding` la buscaria en la pagina y no en el bucket), y la base
 * acepta la direccion del bucket tal cual (`landing_ruta_valida`).
 */
export const LIMITE_VIDEO_LANDING = 20 * 1024 * 1024;

export async function subirArchivoLanding(archivo: File, tipo: 'foto' | 'video'): Promise<string> {
  const marca = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  let cuerpo: File | Blob = archivo;
  let ruta: string;
  let contentType: string;

  if (tipo === 'foto') {
    if (!archivo.type.startsWith('image/')) {
      throw new Error('Ese archivo no es una imagen. Sube una foto en JPG, PNG o WebP.');
    }
    const imageCompression = await compresor();
    cuerpo = await imageCompression(archivo, {
      fileType: 'image/webp', initialQuality: 0.8, ...TRABAJADOR,
      maxWidthOrHeight: 1600, maxSizeMB: 0.3,
    });
    ruta = `landing/${marca}.webp`;
    contentType = 'image/webp';
  } else {
    if (archivo.type !== 'video/mp4') {
      throw new Error('El video tiene que ser un archivo mp4.');
    }
    if (archivo.size > LIMITE_VIDEO_LANDING) {
      throw new Error(`El video pesa ${formatearPeso(archivo.size)} y el límite son ${formatearPeso(LIMITE_VIDEO_LANDING)}. Acórtalo o bájale la calidad.`);
    }
    ruta = `landing/${marca}.mp4`;
    contentType = 'video/mp4';
  }

  const subida = await supabase.storage.from(BUCKET).upload(ruta, cuerpo, {
    contentType, upsert: false, cacheControl: '31536000',
  });
  if (subida.error) throw subida.error;
  const url = urlPublicaFoto(ruta);
  if (!url) throw new Error('La foto se subió, pero no se pudo armar su dirección. Inténtalo otra vez.');
  return url;
}
