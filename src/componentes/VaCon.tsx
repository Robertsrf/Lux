import { useEffect, useState } from 'react';
import { supabase, mensajeDeError } from '../lib/supabase';
import { urlPublicaFoto } from '../lib/fotos';
import { Aviso, Campo } from './Piezas';
import { Icono } from './Iconos';

/**
 * "Va con": los productos que forman juego con este (#78). Hay sets que se
 * cargan separados (collar, aretes, pulsera); el Mostrador, al poner uno,
 * sugiere los otros. Por producto, no por medida, y en los dos sentidos.
 * Se guarda aparte del formulario, con su botón: no hace falta tocar el
 * producto para enlazarlo. Sin el #78 no sale.
 */

interface Producto {
  familia: number;
  nombre: string;
  foto: string | null;
}

interface FilaCatalogo {
  familia: number;
  nombre: string;
  foto_thumb_path: string | null;
  foto_path: string | null;
}

const COLUMNAS = 'familia, nombre, foto_thumb_path, foto_path';

function unaPorFamilia(filas: FilaCatalogo[]): Producto[] {
  const vistas = new Map<number, Producto>();
  for (const f of filas) {
    const ya = vistas.get(f.familia);
    const foto = urlPublicaFoto(f.foto_thumb_path ?? f.foto_path);
    if (!ya) vistas.set(f.familia, { familia: f.familia, nombre: f.nombre, foto });
    else if (!ya.foto && foto) ya.foto = foto;
  }
  return [...vistas.values()];
}

export function VaCon({ familia }: { familia: number }) {
  const [disponible, setDisponible] = useState(true);
  const [lista, setLista] = useState<Producto[]>([]);
  const [guardada, setGuardada] = useState<number[]>([]);
  const [texto, setTexto] = useState('');
  const [hallados, setHallados] = useState<Producto[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    void (async () => {
      const { data, error: err } = await supabase.from('v_enlaces').select('enlazada').eq('familia', familia);
      if (!vigente) return;
      if (err) { setDisponible(false); return; }
      const ids = ((data as { enlazada: number }[] | null) ?? []).map((x) => x.enlazada);
      setGuardada(ids);
      if (ids.length === 0) return;
      const { data: cat, error: errCat } = await supabase.from('v_catalogo_admin').select(COLUMNAS).in('familia', ids);
      if (!vigente) return;
      if (errCat) { setError(mensajeDeError(errCat)); return; }
      setLista(unaPorFamilia((cat as FilaCatalogo[] | null) ?? []));
    })();
    return () => { vigente = false; };
  }, [familia]);

  useEffect(() => {
    const t = texto.trim().replace(/[%,()"\\:]/g, ' ');
    if (t.length < 2) { setHallados([]); return; }
    let vigente = true;
    const espera = setTimeout(() => void (async () => {
      setBuscando(true);
      const { data, error: err } = await supabase
        .from('v_catalogo_admin').select(COLUMNAS)
        .or(`nombre.ilike.%${t}%,sku.ilike.%${t}%`)
        .order('nombre').limit(60);
      if (!vigente) return;
      setBuscando(false);
      if (err) { setError(mensajeDeError(err)); return; }
      setHallados(unaPorFamilia((data as FilaCatalogo[] | null) ?? []).slice(0, 8));
    })(), 300);
    return () => { vigente = false; clearTimeout(espera); };
  }, [texto]);

  if (!disponible) return null;

  const puestas = new Set(lista.map((p) => p.familia));
  const sinGuardar = lista.length !== guardada.length || lista.some((p) => !guardada.includes(p.familia));
  const ofrecidos = hallados.filter((p) => p.familia !== familia && !puestas.has(p.familia));

  function agregar(p: Producto) {
    setLista((l) => [...l, p]);
    setTexto('');
    setAviso(null);
  }

  function quitar(f: number) {
    setLista((l) => l.filter((p) => p.familia !== f));
    setAviso(null);
  }

  async function guardar() {
    setGuardando(true);
    setError(null);
    const ids = lista.map((p) => p.familia);
    const { error: err } = await supabase.rpc('admin_enlaces_de', { p_familia: familia, p_familias: ids });
    setGuardando(false);
    if (err) { setError(mensajeDeError(err)); return; }
    setGuardada(ids);
    setAviso(ids.length === 0 ? 'Ya no va con ninguna.' : `Guardado: va con ${ids.length === 1 ? '1 pieza' : `${ids.length} piezas`}.`);
  }

  return (
    <section className="tarjeta va-con" aria-labelledby="va-con-titulo">
      <h2 id="va-con-titulo">Va con</h2>
      <hr className="divisor" />
      <p className="campo__pista">
        Las piezas del mismo juego. Cuando la vendedora ponga esta en el Mostrador, le dirá
        «¿Te interesan también estas?».
      </p>

      {lista.length > 0 ? (
        <ul className="va-con__lista">
          {lista.map((p) => (
            <li key={p.familia} className="va-con__fila">
              {p.foto ? <img src={p.foto} alt="" className="miniatura" /> : <span className="miniatura" aria-hidden="true" />}
              <span className="va-con__nombre">{p.nombre}</span>
              <button
                type="button"
                className="boton boton--secundario boton--pequeno boton--icono"
                aria-label={`Quitar ${p.nombre}`}
                title={`Quitar ${p.nombre}`}
                onClick={() => quitar(p.familia)}
              >
                <Icono nombre="quitar" className="icono icono--sm" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <Campo etiqueta="Busca la pieza que va con esta" htmlFor="va-con-buscar" pista="Por nombre o código.">
        <input
          id="va-con-buscar"
          value={texto}
          maxLength={60}
          autoComplete="off"
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
        />
      </Campo>
      {buscando ? <p className="campo__pista">Buscando</p> : null}
      {ofrecidos.length > 0 ? (
        <ul className="va-con__lista">
          {ofrecidos.map((p) => (
            <li key={p.familia} className="va-con__fila">
              {p.foto ? <img src={p.foto} alt="" className="miniatura" /> : <span className="miniatura" aria-hidden="true" />}
              <span className="va-con__nombre">{p.nombre}</span>
              <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => agregar(p)}>
                <Icono nombre="agregar" className="icono icono--sm" />
                Va con esta
              </button>
            </li>
          ))}
        </ul>
      ) : texto.trim().length >= 2 && !buscando ? (
        <p className="campo__pista">No hay otra pieza con ese nombre.</p>
      ) : null}

      {error ? <Aviso tono="error" titulo="No se pudo guardar">{error}</Aviso> : null}
      {aviso && !sinGuardar ? <Aviso tono="exito">{aviso}</Aviso> : null}

      <div className="acciones acciones--sueltas">
        <button type="button" className="boton" disabled={guardando || !sinGuardar} onClick={() => void guardar()}>
          {guardando ? 'Guardando' : 'Guardar lo que va con esta'}
        </button>
        {sinGuardar ? <span className="campo__pista">Sin guardar</span> : null}
      </div>
    </section>
  );
}
