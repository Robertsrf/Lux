import { useState } from 'react';
import { mensajeDeError, supabase } from '../lib/supabase';
import type { NotaEntrega, TipoNotaEntrega } from '../lib/notaEntregaPdf';

export function DescargarNotaEntrega({ tipo, id }: { tipo: TipoNotaEntrega; id: number }) {
  const [descargando, setDescargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function descargar() {
    setDescargando(true);
    setError(null);
    try {
      const { data, error: fallo } = await supabase.rpc('nota_de_entrega_con_abonos', { p_tipo: tipo, p_id: id });
      if (fallo) throw fallo;
      const { descargarNotaEntrega } = await import('../lib/notaEntregaPdf');
      await descargarNotaEntrega(data as NotaEntrega);
    } catch (fallo) {
      setError(`No se pudo descargar la nota. ${mensajeDeError(fallo)}`);
    } finally {
      setDescargando(false);
    }
  }

  return (
    <>
      <button className="boton boton--secundario" type="button" disabled={descargando}
        onClick={() => void descargar()}>
        {descargando ? 'Preparando PDF…' : 'Descargar nota en PDF'}
      </button>
      {error ? <p className="campo__error" role="alert">{error}</p> : null}
    </>
  );
}
