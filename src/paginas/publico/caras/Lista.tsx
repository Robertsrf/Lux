import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { nombreDeTipo } from '../../../lib/familias';
import type { Familia } from '../../../lib/familias';
import { formatearBcv, formatearEntero } from '../../../lib/dinero';
import type { ModeloPublico } from '../../../lib/tipos';
import type { CatalogoLux, Orden } from '../useCatalogoLux';
import { PRESUPUESTOS } from '../landing/PrimeraVisita';
import { IcoCheck, IcoFlechaDer, IcoVolver } from './iconos';

/** Cuántas tarjetas se pintan por tanda en la lista para mantener el DOM liviano y rápido. */
const POR_PAGINA_DOM = 28;

/**
 * La lista de un tipo, de "Todo el catálogo" o de una búsqueda:
 * - Botón volver en píldora moderna.
 * - Barra de filtros unificada y alineada (sin selects solitarios de 560 px ni checkboxes rotos).
 * - Render progresivo por bloques de 28 tarjetas para velocidad instantánea en móvil.
 */
export function Lista({ c, tarjeta, aviso, listas }: {
  c: CatalogoLux;
  tarjeta: (f: Familia<ModeloPublico>) => ReactNode;
  aviso: ReactNode;
  listas: boolean;
}) {
  const { categoria, mundo, texto, para, categorias, orden } = c;
  const buscando = texto.trim();
  const [visiblesDom, setVisiblesDom] = useState(POR_PAGINA_DOM);

  // Al cambiar de filtro/búsqueda/orden, volvemos al primer bloque liviano.
  useEffect(() => {
    setVisiblesDom(POR_PAGINA_DOM);
  }, [c.consultaActual]);

  const familiasVisibles = c.familias.slice(0, visiblesDom);
  const faltanEnMemoria = Math.max(0, c.familias.length - familiasVisibles.length);
  const faltanEnBase = Math.max(0, c.total - c.modelos.length);
  const hayMas = faltanEnMemoria > 0 || faltanEnBase > 0;
  const mundoObj = mundo ? c.tiposProducto.find((t) => t.clave === mundo) : null;
  const titulo = c.intencion === 'regalo' && !categoria && !buscando ? 'Para regalar'
    : c.intencion === 'personal' && !categoria && !buscando ? 'Para mí'
    : categoria
    ? nombreDeTipo(categoria)
    : buscando
      ? `Buscaste “${buscando}”`
      : mundoObj
        ? mundoObj.plural
        : para
          ? `Productos para ${para}`
          : 'Todo el catálogo';
  const conTipos = categorias.length > 1 && !buscando;

  const presupuestosLista = c.limite > 0 && !PRESUPUESTOS.includes(c.limite)
    ? [...PRESUPUESTOS, c.limite].sort((a, b) => a - b)
    : PRESUPUESTOS;

  function verMas() {
    if (faltanEnMemoria > 0) {
      setVisiblesDom((n) => n + POR_PAGINA_DOM);
    } else if (faltanEnBase > 0) {
      void c.cargarMas().then(() => setVisiblesDom((n) => n + POR_PAGINA_DOM));
    }
  }

  return (
    <div className="pub-contenedor pub-lista">
      <div className="pub-lista__top">
        <button type="button" className="pub-boton-volver" onClick={c.alInicio}>
          <IcoVolver />
          <span>Volver al inicio</span>
        </button>
        <button type="button" className="pub-boton-sutil" onClick={c.irAProximas}>
          <span>Ver lo que viene</span>
          <IcoFlechaDer />
        </button>
      </div>

      <div className="pub-lista__cabeza">
        <h1 className="pub-titulo pub-titulo--grande pub-lista__titulo" ref={c.tituloLista} tabIndex={-1}>{titulo}</h1>
        {listas ? (
          <p className="pub-secundario pub-lista__cuenta">
            {formatearEntero(c.familias.length)} {c.familias.length === 1 ? 'producto disponible' : 'productos disponibles'}
          </p>
        ) : null}
      </div>

      {conTipos ? (
        <nav className="pub-fichas" aria-label="Filtrar por categoría">
          <button type="button" className="pub-ficha" aria-pressed={!categoria && !mundo} onClick={c.irATodas}>Todas</button>
          {categorias.map((t) => (
            <button key={t} type="button" className="pub-ficha" aria-pressed={categoria === t} onClick={() => c.setCategoria(t)}>
              {nombreDeTipo(t)}
            </button>
          ))}
        </nav>
      ) : null}

      <div className="pub-lista__barra">
        {conTipos ? (
          <div className="pub-filtro-campo pub-selector--tipo">
            <label htmlFor="lista-categoria" className="pub-filtro-campo__label">Categoría</label>
            <select
              id="lista-categoria"
              name="categoria"
              className="pub-select-pill"
              value={categoria ?? ''}
              onChange={(e) => (e.target.value ? c.setCategoria(e.target.value) : c.irATodas())}
            >
              <option value="">Todo el catálogo</option>
              {categorias.map((t) => <option key={t} value={t}>{nombreDeTipo(t)}</option>)}
            </select>
          </div>
        ) : null}

        <div className="pub-filtro-campo">
          <label htmlFor="lista-orden" className="pub-filtro-campo__label">Ordenar</label>
          <select
            id="lista-orden"
            name="orden"
            className="pub-select-pill"
            value={orden}
            onChange={(e) => c.setOrden(e.target.value as Orden)}
          >
            <option value="nombre">Recomendado</option>
            <option value="menor">Menor precio</option>
            <option value="mayor">Mayor precio</option>
          </select>
        </div>

        <div className="pub-filtro-campo">
          <label htmlFor="lista-presupuesto" className="pub-filtro-campo__label">Presupuesto</label>
          <select
            id="lista-presupuesto"
            name="presupuesto"
            className="pub-select-pill"
            value={c.limite}
            onChange={(e) => c.cambiarFiltro('hasta', Number(e.target.value) > 0 ? e.target.value : null)}
          >
            <option value={0}>Cualquier precio</option>
            {presupuestosLista.map((monto) => (
              <option key={monto} value={monto}>Hasta {formatearBcv(monto)}</option>
            ))}
          </select>
        </div>

        <button
          type="button"
          className="pub-ficha pub-ficha--toggle"
          aria-pressed={c.conVariante}
          onClick={() => c.cambiarFiltro('variante', c.conVariante ? null : 'si')}
        >
          <span className="pub-ficha__check" aria-hidden="true">{c.conVariante ? <IcoCheck /> : null}</span>
          <span>Con medidas o variantes</span>
        </button>
      </div>

      {aviso}

      {listas ? (
        <>
          <div className="pub-rejilla">{familiasVisibles.map((f) => tarjeta(f))}</div>
          {hayMas ? (
            <div className="pub-mas">
              <p className="pub-secundario">
                Mostrando {formatearEntero(familiasVisibles.length)} de {formatearEntero(faltanEnBase > 0 ? c.total : c.familias.length)}
              </p>
              <button type="button" className="pub-boton pub-boton--claro" disabled={c.cargandoMas} onClick={verMas}>
                {c.cargandoMas
                  ? 'Trayendo más…'
                  : `Ver más productos (${formatearEntero(faltanEnMemoria > 0 ? faltanEnMemoria : faltanEnBase)} restantes)`}
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
