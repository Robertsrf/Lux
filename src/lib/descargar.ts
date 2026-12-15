/*
  DESCARGAR UNA FOTO (#79)

  La foto de una pieza, al tamaño guardado (1800 px de lado mayor), o la
  imagen para vender de un perfume, como JPG: cualquier teléfono y WhatsApp
  la abren. Solo desde la tienda, el Mostrador y el panel del revendedor;
  nunca en el catálogo público (decisión del dueño).
*/

/** "Collar Luna", "45 cm" → collar-luna-45-cm.jpg */
export function nombreDeArchivo(nombre: string, variante: string | null, sufijo?: string): string {
  const base = [nombre, variante, sufijo].filter(Boolean).join(' ')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${base || 'lux'}.jpg`;
}

/** Baja lo dibujado en un lienzo como JPG. */
export function descargarJpg(lienzo: HTMLCanvasElement, archivo: string): Promise<void> {
  return new Promise((listo, falla) => {
    lienzo.toBlob((blob) => {
      // Sin blob (algunos navegadores de teléfono con lienzos grandes), el
      // mismo JPG como dirección de datos.
      let url: string;
      try {
        url = blob ? URL.createObjectURL(blob) : lienzo.toDataURL('image/jpeg', 0.95);
      } catch {
        falla(new Error('No se pudo preparar la imagen: el navegador no dejó leer la foto.'));
        return;
      }
      const a = document.createElement('a');
      a.href = url;
      a.download = archivo;
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (blob) setTimeout(() => URL.revokeObjectURL(url), 10_000);
      listo();
    }, 'image/jpeg', 0.95);
  });
}

/** Trae una imagen de otro origen para pintarla en un lienzo sin ensuciarlo. */
export function cargarImagen(url: string): Promise<HTMLImageElement> {
  return new Promise((listo, falla) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => listo(img);
    img.onerror = () => falla(new Error('No se pudo traer la foto.'));
    img.src = url;
  });
}

/** La foto guardada, entera, como JPG (con fondo blanco donde fuera transparente). */
export async function descargarFoto(url: string, archivo: string): Promise<void> {
  const img = await cargarImagen(url);
  const lienzo = document.createElement('canvas');
  lienzo.width = img.naturalWidth;
  lienzo.height = img.naturalHeight;
  const ctx = lienzo.getContext('2d');
  if (!ctx) throw new Error('Este navegador no puede preparar la foto.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.drawImage(img, 0, 0);
  await descargarJpg(lienzo, archivo);
}
