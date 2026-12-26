import { useCallback, useId, useRef } from 'react';
import { useAparecer } from '../../../hooks/useAparecer';
import type { ReactNode } from 'react';
import type { fuenteFoto } from '../../../lib/fotos';
import { nombreDeTipo } from '../../../lib/familias';
import { formatearEntero } from '../../../lib/dinero';
import { IcoAdelante, IcoFlechaDer, IcoVolver } from './iconos';

/** Cuántas piezas lleva un estante del inicio antes de "Ver los N". */
export const POR_ESTANTE = 8;

/**
 * Un estante editorial: título en Fraunces, botón pill sutil con flecha,
 * controles de desplazamiento lateral visibles en escritorio y fila con
 * scroll-snap suave.
 */
export function Estante({ titulo, etiqueta, id, cuantas, alVerTodas, nota, pie, children }: {
  titulo: string;
  etiqueta?: string;
  id?: string;
  cuantas?: number;
  alVerTodas?: () => void;
  nota?: ReactNode;
  pie?: ReactNode;
  children: ReactNode;
}) {
  const idTitulo = useId();
  const [ref, visible] = useAparecer<HTMLElement>();
  const filaRef = useRef<HTMLDivElement>(null);

  const desplazar = useCallback((dir: 1 | -1) => {
    const el = filaRef.current;
    if (!el) return;
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: dir * Math.min(el.clientWidth * 0.8, 620), behavior: quieto ? 'auto' : 'smooth' });
  }, []);

  return (
    <section ref={ref} className={visible ? 'pub-estante pub-estante--visto' : 'pub-estante pub-estante--espera'} id={id} aria-labelledby={idTitulo}>
      <div className="pub-contenedor pub-estante__cabeza">
        <div>
          {etiqueta ? <p className="pub-etiqueta">{etiqueta}</p> : null}
          <h2 className="pub-titulo pub-titulo--medio" id={idTitulo}>{titulo}</h2>
        </div>
        <div className="pub-estante__controles">
          <div className="pub-estante__flechas" aria-label={`Desplazar ${titulo}`}>
            <button type="button" className="pub-flecha-circulo" aria-label={`Ver piezas anteriores de ${titulo}`} onClick={() => desplazar(-1)}>
              <IcoVolver />
            </button>
            <button type="button" className="pub-flecha-circulo" aria-label={`Ver más piezas de ${titulo}`} onClick={() => desplazar(1)}>
              <IcoAdelante />
            </button>
          </div>
          {alVerTodas ? (
            <button type="button" className="pub-boton-sutil" onClick={alVerTodas}>
              <span>{cuantas ? `Ver los ${formatearEntero(cuantas)}` : 'Ver todas'}</span>
              <IcoFlechaDer />
              <span className="visualmente-oculto"> de {titulo}</span>
            </button>
          ) : null}
        </div>
      </div>
      {nota ? <p className="pub-contenedor pub-estante__nota pub-secundario">{nota}</p> : null}
      <div className="pub-estante__fila" ref={filaRef}>{children}</div>
      {pie ? <div className="pub-contenedor pub-estante__pie">{pie}</div> : null}
    </section>
  );
}

/** Un cuadro de "Elige por tipo": la foto de una de sus piezas, su nombre y cuántas hay. */
export interface TipoVitrina {
  nombre: string;
  cuantas: number;
  foto: ReturnType<typeof fuenteFoto>;
}

/**
 * "Elige por tipo": rejilla equilibrada con foto limpia y contador.
 */
export function TiposConFoto({ tipos, alElegir, id: idSeccion, todas, titulo = 'Elige por tipo' }: {
  tipos: TipoVitrina[];
  alElegir: (tipo: string) => void;
  id?: string;
  todas?: { cuantas: number; alVer: () => void };
  titulo?: string;
}) {
  const id = useId();
  if (tipos.length < 2) return null;
  return (
    <section className="pub-contenedor pub-tipos" id={idSeccion} aria-labelledby={id}>
      <div className="pub-seccion-cabeza">
        <div>
          <p className="pub-etiqueta">Categorías</p>
          <h2 className="pub-titulo pub-titulo--medio" id={id}>{titulo}</h2>
        </div>
        {todas ? (
          <button type="button" className="pub-boton-sutil" onClick={todas.alVer}>
            <span>Ver todo ({formatearEntero(todas.cuantas)})</span>
            <IcoFlechaDer />
          </button>
        ) : null}
      </div>
      <ul className="pub-tipos__lista">
        {tipos.map((t) => (
          <li key={t.nombre}>
            <button type="button" className="pub-tipo" onClick={() => alElegir(t.nombre)}>
              <span className="pub-tipo__marco">
                {t.foto ? <img className="pub-tipo__foto" {...t.foto} alt="" loading="lazy" decoding="async" /> : <span className="pub-tipo__foto" />}
              </span>
              <span className="pub-tipo__nombre">{nombreDeTipo(t.nombre)}</span>
              <span className="pub-tipo__cuantas">{t.cuantas === 1 ? '1 pieza' : `${formatearEntero(t.cuantas)} piezas`}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
