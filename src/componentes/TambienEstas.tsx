import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { urlPublicaFoto } from '../lib/fotos';
import { formatearBcv, formatearBs } from '../lib/dinero';
import { agruparPorFamilia, conFoto, rangoDe } from '../lib/familias';
import type { Familia } from '../lib/familias';
import { enlazadasDe, sugerencias } from '../lib/vanCon';
import type { Enlace } from '../lib/vanCon';
import type { ModeloEnUbicacion } from '../lib/tipos';
import { Icono } from './Iconos';

/**
 * "¿Te interesan también estas?" (#78): al poner una pieza en el Mostrador,
 * las del mismo juego que hay LIBRES en esta ubicación, para enseñárselas
 * a la clienta. Un toque las agrega; con varias medidas abre la hoja de
 * elegir. No tapa nada importante: se cierra con un toque y no sale en el
 * cobro. Hasta cuatro productos.
 */

const CABEN = 4;

export function TambienEstas({ familia, nombre, enlaces, ubicacionId, columnas, enCarrito, alAgregar, alElegir, alCerrar }: {
  familia: number;
  nombre: string;
  enlaces: Enlace[];
  ubicacionId: number;
  columnas: string;
  /** Los modelos que ya van en el carrito. */
  enCarrito: Set<number>;
  alAgregar: (m: ModeloEnUbicacion) => void;
  alElegir: (f: Familia<ModeloEnUbicacion>) => void;
  alCerrar: () => void;
}) {
  const familias = useMemo(() => enlazadasDe(familia, enlaces), [familia, enlaces]);
  const [piezas, setPiezas] = useState<ModeloEnUbicacion[]>([]);

  useEffect(() => {
    setPiezas([]);
    if (familias.length === 0) return;
    let vigente = true;
    void (async () => {
      const { data, error } = await supabase
        .from('v_venta_ubicacion')
        .select(columnas)
        .eq('ubicacion_id', ubicacionId)
        .in('familia', familias)
        .gt('cantidad', 0)
        .limit(200);
      // Es una sugerencia: si falla, no sale, y la venta sigue igual.
      if (!vigente || error) return;
      setPiezas((data as unknown as ModeloEnUbicacion[] | null) ?? []);
    })();
    return () => { vigente = false; };
  }, [familias, ubicacionId, columnas]);

  const grupos = useMemo(
    () => agruparPorFamilia(sugerencias(familias, piezas, enCarrito)).slice(0, CABEN),
    [familias, piezas, enCarrito],
  );

  if (grupos.length === 0) return null;

  return (
    <aside className="tambien-estas" aria-label={`Van con ${nombre}`}>
      <div className="tambien-estas__cabeza">
        <p className="tambien-estas__titulo">¿Te interesan también estas?</p>
        <button
          type="button"
          className="boton boton--secundario boton--pequeno boton--icono"
          aria-label="Cerrar las sugerencias"
          title="Cerrar"
          onClick={alCerrar}
        >
          <Icono nombre="quitar" className="icono icono--sm" />
        </button>
      </div>
      <ul className="tambien-estas__lista">
        {grupos.map((f) => {
          const foto = conFoto(f.variantes);
          const bs = rangoDe(f.variantes, (v) => v.precio_bs);
          const bcv = rangoDe(f.variantes, (v) => v.precio_usd);
          const varias = f.variantes.length > 1;
          const desde = varias && bs.min !== bs.max;
          return (
            <li key={f.clave}>
              <button
                type="button"
                className="tambien-estas__pieza"
                onClick={() => (varias ? alElegir(f) : alAgregar(f.cabeza))}
              >
                {foto ? (
                  <img src={urlPublicaFoto(foto.foto_thumb_path ?? foto.foto_path) ?? undefined} alt="" className="miniatura" />
                ) : (
                  <span className="miniatura" aria-hidden="true" />
                )}
                <span className="tambien-estas__nombre">{f.cabeza.nombre}</span>
                <span className="tambien-estas__precios">
                  {desde ? <span className="tambien-estas__desde">desde</span> : null}
                  <span>{formatearBs(bs.min)}</span>
                  <span>{formatearBcv(bcv.min)}</span>
                </span>
                <Icono nombre="agregar" className="icono" />
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
