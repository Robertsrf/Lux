import { fuenteFoto } from '../../../lib/fotos';
import { conFoto, nombreConVariante, rangoDe } from '../../../lib/familias';
import type { Familia } from '../../../lib/familias';
import { formatearBcv, formatearBs } from '../../../lib/dinero';
import type { AcordeResumen } from '../../../lib/tiposProducto';
import { IcoMas, IcoMenos } from './iconos';

/** Lo que la tarjeta necesita de una pieza: sin costo. */
export interface PiezaTarjeta {
  id: number;
  familia: number;
  nombre: string;
  categoria?: string | null;
  variante: string | null;
  variantes_nota: string | null;
  foto_path: string | null;
  foto_thumb_path: string | null;
  precio_bs: number | null;
  precio_usd: number | null;
}

/** Lo que la tarjeta hace con el pedido. Sin esto es de Próximamente: se mira, no se pide. */
export interface PedidoTarjeta {
  llevas: (id: number) => number;
  disponible: (id: number) => number;
  alAgregar: (id: number) => void;
  alCambiar: (id: number, cantidad: number) => void;
  /** Una pieza con medidas: abre la hoja de elegir. */
  alElegir: () => void;
}

/**
 * Tarjeta editorial moderna de Lux by Emory:
 * - Foto limpia 1:1 protagonista (sin barras beige ni botones tapando la joya).
 * - Título interactivo limpio (sin "Ver detalles" subrayado estilo 2000).
 * - Precios en display serif del mismo tamaño y botón píldora alineado al pie.
 */
export function Tarjeta<T extends PiezaTarjeta>({
  familia, alVer, pedido, proxima = false, oferta, ancho = 'rejilla', marca, resumen, acordes,
}: {
  familia: Familia<T>;
  alVer: () => void;
  pedido?: PedidoTarjeta;
  proxima?: boolean;
  /** La cinta de oferta ("Oferta"). */
  oferta?: string;
  /** En un estante la tarjeta tiene ancho fijo; en la rejilla, el de su columna. */
  ancho?: 'estante' | 'rejilla';
  /** Lo destacado del tipo: la marca ("Poedagar"). */
  marca?: string | null;
  /** Características clave en una línea ("Cronógrafo · Cuarzo · 3 ATM"). */
  resumen?: string | null;
  /** En perfumes: hasta 3 acordes principales con su punto de color. */
  acordes?: AcordeResumen[] | null;
}) {
  const m = familia.cabeza;
  const unica = familia.variantes.length === 1;
  const portada = conFoto(familia.variantes) ?? m;
  // Unificamos sizes para que la misma foto en distintos bloques no dispare descargas dobles.
  const foto = fuenteFoto(portada.foto_path, portada.foto_thumb_path, '(max-width: 640px) 46vw, 280px');
  const bs = rangoDe(familia.variantes, (v) => v.precio_bs);
  const bcv = rangoDe(familia.variantes, (v) => v.precio_usd);
  const etiquetas = unica ? null : `${familia.variantes.length} opciones`;
  const nombre = unica ? nombreConVariante(m.nombre, m.variante) : m.nombre;
  const quedan = pedido ? familia.variantes.reduce((n, v) => n + pedido.disponible(v.id), 0) : 0;
  const puestas = pedido ? familia.variantes.reduce((n, v) => n + pedido.llevas(v.id), 0) : 0;
  const agotado = pedido ? familia.variantes.every((v) => pedido.llevas(v.id) >= pedido.disponible(v.id)) : true;

  return (
    <article className={`pub-tarjeta pub-tarjeta--${ancho}${proxima ? ' pub-tarjeta--proxima' : ''}`}>
      <div className="pub-tarjeta__caja">
        <button
          type="button"
          className="pub-tarjeta__ver"
          onClick={alVer}
          aria-label={`Ver ${marca ? `${marca} ` : ''}${nombre}${proxima ? ', próximamente' : ''}`}
        >
          {foto ? (
            <img
              className="pub-tarjeta__foto"
              data-familia={familia.clave}
              {...foto}
              alt=""
              loading="lazy"
              decoding="async"
            />
          ) : (
            <span className="pub-tarjeta__foto pub-tarjeta__foto--vacia" />
          )}
        </button>
        {oferta ? <span className="pub-tarjeta__cinta pub-tarjeta__cinta--oferta">{oferta}</span> : null}
        {proxima ? <span className="pub-tarjeta__cinta pub-tarjeta__cinta--proxima">Próximamente</span> : null}
        {!unica && !proxima ? <span className="pub-tarjeta__opciones-tag">{etiquetas}</span> : null}
      </div>

      <div className="pub-tarjeta__cuerpo">
        {marca ? <p className="pub-tarjeta__marca">{marca}</p> : null}
        <h3 className="pub-tarjeta__nombre">
          <button type="button" className="pub-tarjeta__titulo-btn" onClick={alVer}>
            {nombre}
          </button>
        </h3>
        {resumen ? <p className="pub-tarjeta__medidas">{resumen}</p> : null}
        {acordes && acordes.length > 0 ? (
          <ul className="pub-tarjeta__acordes" aria-label="Acordes principales">
            {acordes.slice(0, 3).map((a) => (
              <li key={a.nombre} className="pub-tarjeta__acorde">
                <span className="pub-tarjeta__punto" style={{ background: a.color }} aria-hidden="true" />
                <span>{a.nombre}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {unica && m.variantes_nota && !resumen ? <p className="pub-tarjeta__medidas">{m.variantes_nota}</p> : null}

        <div className="pub-tarjeta__pie">
          <div className="pub-tarjeta__precio-bloque">
            <p className="pub-tarjeta__precio">
              {bs.min !== bs.max ? <span className="pub-tarjeta__desde">desde </span> : null}
              <span className="pub-precio">{formatearBs(bs.min)}</span>
              <span className="pub-precio pub-tarjeta__bcv">{formatearBcv(bcv.min)}</span>
            </p>
            {pedido && !proxima ? (
              <p className="pub-tarjeta__quedan">{quedan === 1 ? 'Última disponible' : `Quedan ${quedan}`}</p>
            ) : null}
          </div>

          {pedido && unica && puestas > 0 ? (
            <div className="pub-contador pub-tarjeta__ctrl" key="contador">
              <button type="button" className="pub-icono" aria-label={`Quitar una de ${nombre}`} onClick={() => pedido.alCambiar(m.id, puestas - 1)}>
                <IcoMenos />
              </button>
              <span className="pub-contador__n" aria-live="polite">
                <span className="pub-rebota" key={puestas}>{puestas}</span>
              </span>
              <button type="button" className="pub-icono" aria-label={`Agregar otra de ${nombre}`} disabled={agotado} onClick={() => pedido.alCambiar(m.id, puestas + 1)}>
                <IcoMas />
              </button>
            </div>
          ) : pedido ? (
            <button
              type="button"
              key="mas"
              className={puestas > 0 ? 'pub-tarjeta__btn pub-tarjeta__btn--activo' : 'pub-tarjeta__btn'}
              disabled={agotado}
              onClick={unica ? () => pedido.alAgregar(m.id) : pedido.alElegir}
              {...(unica ? {} : { 'aria-haspopup': 'dialog' as const })}
              aria-label={unica ? `Agregar ${nombre} a mi pedido` : `Elegir opción de ${m.nombre}${puestas > 0 ? `, llevas ${puestas}` : ''}`}
            >
              <IcoMas />
              <span>{unica ? 'Agregar' : puestas > 0 ? `Elegir (${puestas})` : 'Elegir'}</span>
            </button>
          ) : (
            <button type="button" className="pub-tarjeta__btn pub-tarjeta__btn--claro" onClick={alVer}>
              Ver pieza
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
