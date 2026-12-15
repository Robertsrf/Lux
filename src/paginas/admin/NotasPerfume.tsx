import { useEffect, useMemo, useState } from 'react';
import { supabase, mensajeDeError } from '../../lib/supabase';
import { guardarFotoNota, urlPublicaFoto } from '../../lib/fotos';
import { claveNota } from '../../lib/perfumes';
import type { NotaBiblioteca } from '../../lib/tipos';
import { Aviso, Campo, Cargando, Vacio } from '../../componentes/Piezas';

/**
 * La biblioteca de notas de perfumes (#79), en su propia pantalla (pedido del
 * dueño del 15/12/2026): cada nota con su foto, para completarla de una vez y
 * no perfume por perfume. Las que no tienen foto van primero. Cada foto la
 * comparten todos los perfumes que llevan esa nota.
 */
export function NotasPerfume() {
  const [notas, setNotas] = useState<NotaBiblioteca[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buscar, setBuscar] = useState('');
  const [soloSinFoto, setSoloSinFoto] = useState(false);
  const [subiendo, setSubiendo] = useState<number | null>(null);
  const [nueva, setNueva] = useState('');

  useEffect(() => {
    void (async () => {
      const { data, error: err } = await supabase.from('v_perfume_notas').select('*').order('nombre');
      if (err) setError(err.code === '42P01' ? 'Falta instalar el SQL #79 (esquema-perfumes.sql).' : mensajeDeError(err));
      setNotas((data as NotaBiblioteca[] | null) ?? []);
    })();
  }, []);

  const sinFoto = useMemo(() => (notas ?? []).filter((n) => !n.foto_thumb_path).length, [notas]);
  const vistas = useMemo(() => {
    const q = claveNota(buscar);
    return (notas ?? [])
      .filter((n) => (!q || n.clave.includes(q)) && (!soloSinFoto || !n.foto_thumb_path))
      .sort((a, b) => Number(!!a.foto_thumb_path) - Number(!!b.foto_thumb_path) || a.nombre.localeCompare(b.nombre, 'es'));
  }, [notas, buscar, soloSinFoto]);

  async function ponerFoto(n: NotaBiblioteca, archivo: File | undefined) {
    if (!archivo) return;
    setSubiendo(n.id);
    setError(null);
    try {
      const r = await guardarFotoNota(n, archivo);
      setNotas((l) => (l ?? []).map((x) => (x.id === n.id ? { ...x, foto_path: r.foto_path, foto_thumb_path: r.foto_thumb_path } : x)));
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setSubiendo(null);
    }
  }

  async function agregar(ev: React.FormEvent) {
    ev.preventDefault();
    const nombre = nueva.trim();
    if (nombre.length < 2) return;
    setError(null);
    const { data, error: err } = await supabase.rpc('admin_guardar_nota', { p_id: null, p_nombre: nombre, p_foto_path: null, p_foto_thumb_path: null });
    if (err) { setError(mensajeDeError(err)); return; }
    const id = data as number;
    setNotas((l) => [...(l ?? []).filter((x) => x.id !== id), { id, nombre, clave: claveNota(nombre), foto_path: null, foto_thumb_path: null }]);
    setNueva('');
  }

  return (
    <div className="pagina">
      <header className="encabezado-pagina">
        <div>
          <h1>Notas de perfumes</h1>
          <p>Cada nota con su foto. La foto sale en todos los perfumes que la llevan: se pone una vez.</p>
        </div>
      </header>

      {error ? <Aviso tono="error">{error}</Aviso> : null}
      {!notas ? <Cargando texto="Trayendo las notas" /> : (
        <section className="tarjeta perfume-editor">
          <div className="notas-bib__filtros">
            <Campo etiqueta="Buscar" htmlFor="notas-buscar">
              <input id="notas-buscar" type="search" value={buscar} autoComplete="off" onChange={(e) => setBuscar(e.target.value)} />
            </Campo>
            <label className="casilla">
              <input type="checkbox" checked={soloSinFoto} onChange={(e) => setSoloSinFoto(e.target.checked)} />
              <span>Solo las que no tienen foto ({sinFoto})</span>
            </label>
          </div>

          {vistas.length === 0 ? (
            <Vacio titulo={notas.length === 0 ? 'Todavía no hay notas' : 'Ninguna nota con eso'}>
              <p>{notas.length === 0 ? 'Se crean al guardar la ficha de un perfume, o aquí abajo.' : 'Prueba con otro nombre.'}</p>
            </Vacio>
          ) : (
            <ul className="perfume-editor__lista notas-bib__lista">
              {vistas.map((n) => {
                const url = urlPublicaFoto(n.foto_thumb_path);
                const idArchivo = `nota-bib-${n.id}`;
                return (
                  <li key={n.id} className="perfume-editor__fila">
                    {url ? <img src={url} alt="" className="perfume-editor__foto" />
                      : <span className="perfume-editor__inicial" aria-hidden="true">{n.nombre.slice(0, 1).toUpperCase()}</span>}
                    <span className="perfume-editor__nombre">
                      {n.nombre}{!url ? <span className="perfume-editor__nueva"> · sin foto</span> : null}
                    </span>
                    <span className="perfume-editor__botones">
                      <label className="boton boton--secundario boton--pequeno" htmlFor={idArchivo}>
                        {subiendo === n.id ? 'Subiendo' : url ? 'Cambiar foto' : 'Poner foto'}
                      </label>
                      <input id={idArchivo} type="file" accept="image/*" className="visualmente-oculto"
                        disabled={subiendo !== null} onChange={(e) => void ponerFoto(n, e.target.files?.[0])} />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          <form className="notas-bib__agregar" onSubmit={(e) => void agregar(e)}>
            <Campo etiqueta="Agregar una nota" htmlFor="notas-nueva" pista="Para tenerla lista con su foto antes de cargar el perfume.">
              <input id="notas-nueva" value={nueva} maxLength={40} autoComplete="off" onChange={(e) => setNueva(e.target.value)} />
            </Campo>
            <button type="submit" className="boton boton--secundario" disabled={nueva.trim().length < 2}>Agregar</button>
          </form>
        </section>
      )}
    </div>
  );
}
