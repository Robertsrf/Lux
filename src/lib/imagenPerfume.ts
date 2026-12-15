import '@fontsource/fraunces/latin-300.css';
import wordmarkVerde from '../marca/wordmark-verde.webp';
import { urlPublicaFoto } from './fotos';
import { cargarImagen } from './descargar';
import { anchoDeAcorde, cuadriculaNotas, letraSobre, DURACIONES, ESTELAS, ESTACIONES, MOMENTOS } from './perfumes';
import type { FichaPerfume, NivelNota, NotaPerfume } from './tipos';

/*
  LA IMAGEN PARA VENDER UN PERFUME (#79)

  El frasco, su nombre, los acordes en barras, la pirámide con la foto de
  cada nota y el perfil, en una sola imagen, dibujada en el navegador. Sin
  precio (cambia con la tasa y una imagen compartida no se actualiza) y sin
  contacto. La del revendedor lleva su marca y "Lux by Emory" en pequeño.

  Manda el sistema de Lux: fondo papel, Fraunces ligera para el nombre, Jost
  para lo demás, verde profundo y mucho aire; el frasco es el protagonista.
  Lo que no cabe en el alto se resuelve así: primero se achica la foto,
  después las notas, y al final se dejan fuera notas desde la última.
*/

export const FORMATOS = {
  estado: { ancho: 1440, alto: 2560 },
  publicacion: { ancho: 1080, alto: 1350 },
} as const;
export type Formato = keyof typeof FORMATOS;

export type Marca = { tipo: 'lux' } | { tipo: 'revendedor'; nombre: string; logo: string | null };

export interface DatosImagen {
  nombre: string;
  /** La URL de la foto grande del frasco. */
  foto: string | null;
  ficha: FichaPerfume;
  marca: Marca;
}

const PAPEL = '#f4efe4';
const VERDE = '#1f4045';
const TINTA = '#14292c';
const SALVIA = '#506664';
const ORO = '#835d35';
const NEUTRO = '#8c8577';
const JOST = "'Jost', system-ui, sans-serif";
const FRAUNCES = "'Fraunces', Georgia, serif";

interface Medidas {
  margen: number; marca: number; foto: number; fotoMin: number; nombre: number; etiqueta: number;
  barra: number; maxAcordes: number; porFila: number; tope: number; topeMin: number; notaTexto: number; perfil: number;
}

const MEDIDAS: Record<Formato, Medidas> = {
  estado: {
    margen: 110, marca: 76, foto: 960, fotoMin: 520, nombre: 104, etiqueta: 26,
    barra: 54, maxAcordes: 6, porFila: 5, tope: 180, topeMin: 110, notaTexto: 30, perfil: 32,
  },
  publicacion: {
    margen: 60, marca: 44, foto: 400, fotoMin: 200, nombre: 58, etiqueta: 17,
    barra: 32, maxAcordes: 5, porFila: 8, tope: 96, topeMin: 58, notaTexto: 17, perfil: 20,
  },
};

const NIVELES: NivelNota[] = ['salida', 'corazon', 'fondo', 'general'];
const TITULO: Record<NivelNota, string> = { salida: 'NOTAS DE SALIDA', corazon: 'NOTAS DE CORAZÓN', fondo: 'NOTAS DE FONDO', general: 'NOTAS' };

/** Lo que se va cediendo para que todo quepa en el alto. */
interface Ajuste { fotoAlto: number; tope: number; nAcordes: number; porFila: number; notas: NotaPerfume[] }

interface Imagenes { marca: HTMLImageElement | null; foto: HTMLImageElement | null; notas: Map<string, HTMLImageElement> }

function lineas(ctx: CanvasRenderingContext2D, texto: string, ancho: number, max: number): string[] {
  const salida: string[] = [];
  let actual = '';
  for (const palabra of texto.split(/\s+/).filter(Boolean)) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (ctx.measureText(prueba).width <= ancho || !actual) actual = prueba;
    else { salida.push(actual); actual = palabra; }
  }
  if (actual) salida.push(actual);
  if (salida.length > max) {
    // Lo que no cabe va en la última línea, acortado con "…" solo si hace falta.
    const cortadas = salida.slice(0, max - 1);
    let ultima = salida.slice(max - 1).join(' ');
    if (ctx.measureText(ultima).width > ancho) {
      while (ultima.length > 1 && ctx.measureText(ultima + '…').width > ancho) ultima = ultima.slice(0, -1).trimEnd();
      ultima += '…';
    }
    return [...cortadas, ultima];
  }
  return salida;
}

function circuloRecortado(ctx: CanvasRenderingContext2D, x: number, y: number, d: number, dibujo: () => void) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2);
  ctx.clip();
  dibujo();
  ctx.restore();
}

function cubrir(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const e = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const iw = img.naturalWidth * e;
  const ih = img.naturalHeight * e;
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

function perfilEnTexto(f: FichaPerfume): string {
  const partes = [
    f.duracion ? `Duración ${DURACIONES[f.duracion].toLowerCase()}` : null,
    f.estela ? `estela ${ESTELAS[f.estela].toLowerCase()}` : null,
    f.estaciones.length ? f.estaciones.map((e) => ESTACIONES[e].toLowerCase()).join(', ') : null,
    f.momento.length ? f.momento.map((m) => MOMENTOS[m].toLowerCase()).join(' y ') : null,
  ].filter(Boolean) as string[];
  const texto = partes.join(' · ');
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/**
 * Compone la imagen. Con `dibujar` en false solo mide: devuelve el alto que
 * necesita. Así el ajuste al alto usa exactamente las mismas cuentas.
 */
function componer(
  ctx: CanvasRenderingContext2D, ancho: number, datos: DatosImagen, imgs: Imagenes,
  m: Medidas, a: Ajuste, dibujar: boolean, desdeY = 0,
): number {
  const { fotoAlto, tope, nAcordes, porFila: maxPorFila, notas } = a;
  const util = ancho - 2 * m.margen;
  const centro = ancho / 2;
  let y = desdeY + m.margen;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  // La marca.
  if (datos.marca.tipo === 'lux') {
    if (imgs.marca) {
      const w = (imgs.marca.naturalWidth / imgs.marca.naturalHeight) * m.marca;
      if (dibujar) ctx.drawImage(imgs.marca, centro - w / 2, y, w, m.marca);
    }
    y += m.marca;
  } else {
    if (imgs.marca) {
      const d = m.marca * 1.8;
      if (dibujar) circuloRecortado(ctx, centro - d / 2, y, d, () => cubrir(ctx, imgs.marca!, centro - d / 2, y, d, d));
      y += d + m.marca * 0.3;
    }
    ctx.font = `300 ${m.marca}px ${FRAUNCES}`;
    for (const l of lineas(ctx, datos.marca.nombre, util, 2)) {
      if (dibujar) { ctx.fillStyle = VERDE; ctx.fillText(l, centro, y); }
      y += m.marca * 1.1;
    }
    ctx.font = `400 ${m.etiqueta}px ${JOST}`;
    if (dibujar) { ctx.fillStyle = SALVIA; ctx.fillText('Lux by Emory', centro, y + m.marca * 0.1); }
    y += m.etiqueta * 1.4;
  }
  y += m.marca * 0.8;

  // El frasco.
  if (imgs.foto && fotoAlto > 0) {
    const e = Math.min(util / imgs.foto.naturalWidth, fotoAlto / imgs.foto.naturalHeight);
    const w = imgs.foto.naturalWidth * e;
    const h = imgs.foto.naturalHeight * e;
    if (dibujar) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(centro - w / 2, y + (fotoAlto - h) / 2, w, h, m.etiqueta);
      ctx.clip();
      ctx.drawImage(imgs.foto, centro - w / 2, y + (fotoAlto - h) / 2, w, h);
      ctx.restore();
    }
    y += fotoAlto + m.marca * 0.8;
  }

  // El nombre.
  ctx.font = `300 ${m.nombre}px ${FRAUNCES}`;
  for (const l of lineas(ctx, datos.nombre, util, 2)) {
    if (dibujar) { ctx.fillStyle = VERDE; ctx.fillText(l, centro, y); }
    y += m.nombre * 1.08;
  }
  y += m.nombre * 0.35;

  const etiqueta = (texto: string) => {
    ctx.font = `500 ${m.etiqueta}px ${JOST}`;
    ctx.letterSpacing = `${m.etiqueta * 0.16}px`;
    if (dibujar) { ctx.fillStyle = ORO; ctx.fillText(texto, centro, y); }
    ctx.letterSpacing = '0px';
    y += m.etiqueta * 1.9;
  };

  // Los acordes: barras de su color, la primera la más larga.
  const acordes = datos.ficha.acordes.slice(0, nAcordes);
  if (acordes.length > 0) {
    etiqueta('ACORDES PRINCIPALES');
    ctx.font = `500 ${m.barra * 0.5}px ${JOST}`;
    acordes.forEach((a, i) => {
      const w = (util * anchoDeAcorde(i, acordes.length)) / 100;
      const x = m.margen;
      const letra = letraSobre(a.color);
      if (dibujar) {
        ctx.fillStyle = a.color;
        ctx.beginPath();
        ctx.roundRect(x, y, w, m.barra, m.barra / 2);
        ctx.fill();
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = letra ?? TINTA;
        ctx.fillText(a.nombre, letra ? x + m.barra * 0.45 : x + w + m.barra * 0.3, y + m.barra / 2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
      }
      y += m.barra * 1.25;
    });
    y += m.barra * 0.6;
  }

  // La pirámide.
  const colorPrimero = datos.ficha.acordes[0]?.color ?? NEUTRO;
  for (const nivel of NIVELES) {
    const deNivel = notas.filter((n) => n.nivel === nivel);
    if (deNivel.length === 0) continue;
    etiqueta(TITULO[nivel]);
    // Filas parejas: 8 notas van 4 y 4, no 7 y 1.
    const parejo = Math.ceil(deNivel.length / Math.ceil(deNivel.length / maxPorFila));
    const { porFila, diametro: d } = cuadriculaNotas(deNivel.length, util, parejo, tope);
    const hueco = d / 3;
    for (let i = 0; i < deNivel.length; i += porFila) {
      const fila = deNivel.slice(i, i + porFila);
      const anchoFila = fila.length * d + (fila.length - 1) * hueco;
      let x = centro - anchoFila / 2;
      let altoTexto = 0;
      for (const n of fila) {
        const img = imgs.notas.get(n.nombre);
        if (dibujar) {
          if (img) circuloRecortado(ctx, x, y, d, () => cubrir(ctx, img, x, y, d, d));
          else {
            const letra = letraSobre(colorPrimero);
            ctx.beginPath();
            ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2);
            ctx.fillStyle = letra ? colorPrimero : PAPEL;
            ctx.fill();
            if (!letra) { ctx.lineWidth = Math.max(2, d * 0.04); ctx.strokeStyle = colorPrimero; ctx.stroke(); }
            ctx.font = `300 ${d * 0.42}px ${FRAUNCES}`;
            ctx.fillStyle = letra ?? VERDE;
            ctx.textBaseline = 'middle';
            ctx.fillText(n.nombre.slice(0, 1).toUpperCase(), x + d / 2, y + d / 2);
            ctx.textBaseline = 'top';
          }
        }
        ctx.font = `400 ${m.notaTexto}px ${JOST}`;
        const ls = lineas(ctx, n.nombre, d + hueco * 0.9, 2);
        if (dibujar) {
          ctx.fillStyle = TINTA;
          ls.forEach((l, j) => ctx.fillText(l, x + d / 2, y + d + m.notaTexto * 0.5 + j * m.notaTexto * 1.2));
        }
        altoTexto = Math.max(altoTexto, ls.length * m.notaTexto * 1.2);
        x += d + hueco;
      }
      y += d + m.notaTexto * 0.5 + altoTexto + m.notaTexto * 0.9;
    }
    y += m.notaTexto * 0.6;
  }

  // El perfil, en una línea.
  const perfil = perfilEnTexto(datos.ficha);
  if (perfil) {
    ctx.font = `400 ${m.perfil}px ${JOST}`;
    for (const l of lineas(ctx, perfil, util, 2)) {
      if (dibujar) { ctx.fillStyle = SALVIA; ctx.fillText(l, centro, y); }
      y += m.perfil * 1.3;
    }
  }
  return y + m.margen - desdeY;
}

async function traer(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return null;
  try { return await cargarImagen(url); } catch { return null; }
}

/** Dibuja la imagen para vender de un perfume en el lienzo, al tamaño del formato. */
export async function dibujarImagenPerfume(lienzo: HTMLCanvasElement, datos: DatosImagen, formato: Formato): Promise<void> {
  const { ancho, alto } = FORMATOS[formato];
  const m = MEDIDAS[formato];
  await Promise.all([
    document.fonts.load(`300 ${m.nombre}px Fraunces`),
    document.fonts.load(`400 ${m.perfil}px Jost`),
    document.fonts.load(`500 ${m.etiqueta}px Jost`),
  ]).catch(() => undefined);

  const notasConFoto = datos.ficha.notas.filter((n) => n.foto_thumb_path ?? n.foto_path);
  const [marca, foto, ...fotosNotas] = await Promise.all([
    traer(datos.marca.tipo === 'lux' ? wordmarkVerde : datos.marca.logo),
    traer(datos.foto),
    ...notasConFoto.map((n) => traer(urlPublicaFoto(n.foto_thumb_path ?? n.foto_path))),
  ]);
  const imgs: Imagenes = { marca, foto, notas: new Map() };
  notasConFoto.forEach((n, i) => { const img = fotosNotas[i]; if (img) imgs.notas.set(n.nombre, img); });

  lienzo.width = ancho;
  lienzo.height = alto;
  const ctx = lienzo.getContext('2d');
  if (!ctx) throw new Error('Este navegador no puede preparar la imagen.');

  // Que quepa: primero se achica la foto, después se enseñan menos acordes
  // (hasta 3), después se achican las notas y caben más por fila, y solo
  // al final se quitan notas desde la última.
  const a: Ajuste = { fotoAlto: foto ? m.foto : 0, tope: m.tope, nAcordes: m.maxAcordes, porFila: m.porFila, notas: datos.ficha.notas };
  const mide = () => componer(ctx, ancho, datos, imgs, m, a, false);
  while (mide() > alto && foto && a.fotoAlto > m.fotoMin) a.fotoAlto = Math.max(m.fotoMin, a.fotoAlto - 20);
  while (mide() > alto && a.nAcordes > 3) a.nAcordes -= 1;
  while (mide() > alto && a.tope > m.topeMin) a.tope = Math.max(m.topeMin, a.tope - 4);
  while (mide() > alto && a.porFila < m.porFila + 3) a.porFila += 1;
  while (mide() > alto && a.notas.length > 0) a.notas = a.notas.slice(0, -1);
  // Lo que sobra de alto se reparte arriba y abajo: la imagen queda centrada.
  const sobra = Math.max(0, alto - mide());

  ctx.fillStyle = PAPEL;
  ctx.fillRect(0, 0, ancho, alto);
  componer(ctx, ancho, datos, imgs, m, a, true, sobra / 2);
}
