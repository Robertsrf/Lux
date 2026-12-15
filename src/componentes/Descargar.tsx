import { useState } from 'react';
import { urlPublicaFoto } from '../lib/fotos';
import { descargarFoto, descargarJpg, nombreDeArchivo } from '../lib/descargar';
import { useFichaPerfume } from '../hooks/useFichaPerfume';
import type { Formato, Marca } from '../lib/imagenPerfume';

/**
 * "Descargar foto" (#79): la foto de la pieza en HD, como JPG. Un perfume
 * con su ficha suma la imagen para vender, en dos formatos. Lo llevan la
 * administración, el Mostrador y el panel del revendedor; nunca el catálogo
 * público (decisión del dueño).
 */
export function Descargar({ path, nombre, variante, familia = null, categoria = null, marca = { tipo: 'lux' }, clase = 'boton boton--secundario' }: {
  /** La ruta de la foto grande. */
  path: string | null;
  nombre: string;
  variante: string | null;
  /** El producto: con la categoría 'perfume', busca su ficha. */
  familia?: number | null;
  categoria?: string | null;
  /** De quién es la imagen para vender: Lux, o el revendedor con su marca. */
  marca?: Marca;
  clase?: string;
}) {
  const [bajando, setBajando] = useState<'foto' | Formato | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ficha = useFichaPerfume(categoria === 'perfume' ? familia : null);
  const url = urlPublicaFoto(path);
  if (!url && !ficha) return null;

  async function bajar(que: 'foto' | Formato) {
    setBajando(que);
    setError(null);
    try {
      if (que === 'foto') await descargarFoto(url!, nombreDeArchivo(nombre, variante));
      else {
        const { dibujarImagenPerfume } = await import('../lib/imagenPerfume');
        const lienzo = document.createElement('canvas');
        await dibujarImagenPerfume(lienzo, { nombre, foto: url, ficha: ficha!, marca }, que);
        await descargarJpg(lienzo, nombreDeArchivo(nombre, null, que));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo descargar.');
    } finally {
      setBajando(null);
    }
  }

  return (
    <>
      {url ? (
        <button type="button" className={clase} disabled={bajando !== null} onClick={() => void bajar('foto')}>
          {bajando === 'foto' ? 'Preparando' : 'Descargar foto'}
        </button>
      ) : null}
      {ficha ? (
        <>
          <button type="button" className={clase} disabled={bajando !== null} onClick={() => void bajar('estado')}>
            {bajando === 'estado' ? 'Preparando' : 'Imagen para estado'}
          </button>
          <button type="button" className={clase} disabled={bajando !== null} onClick={() => void bajar('publicacion')}>
            {bajando === 'publicacion' ? 'Preparando' : 'Imagen para publicación'}
          </button>
        </>
      ) : null}
      {error ? <span className="campo__error" role="alert">{error}</span> : null}
    </>
  );
}
