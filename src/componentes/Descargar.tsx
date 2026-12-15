import { useState } from 'react';
import { urlPublicaFoto } from '../lib/fotos';
import { descargarFoto, nombreDeArchivo } from '../lib/descargar';

/**
 * "Descargar foto" (#79): la foto de la pieza en HD, como JPG. Lo llevan la
 * administración, el Mostrador y el panel del revendedor; nunca el catálogo
 * público (decisión del dueño).
 */
export function Descargar({ path, nombre, variante, clase = 'boton boton--secundario' }: {
  /** La ruta de la foto grande. Sin foto, no sale. */
  path: string | null;
  nombre: string;
  variante: string | null;
  clase?: string;
}) {
  const [bajando, setBajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = urlPublicaFoto(path);
  if (!url) return null;

  async function bajar() {
    setBajando(true);
    setError(null);
    try {
      await descargarFoto(url!, nombreDeArchivo(nombre, variante));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo descargar.');
    } finally {
      setBajando(false);
    }
  }

  return (
    <>
      <button type="button" className={clase} disabled={bajando} onClick={() => void bajar()}>
        {bajando ? 'Preparando' : 'Descargar foto'}
      </button>
      {error ? <span className="campo__error" role="alert">{error}</span> : null}
    </>
  );
}
