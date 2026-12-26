import { Link } from 'react-router-dom';
import { rutaDelCatalogo } from '../../../lib/direccion';
import { useLetraGrande } from '../../../hooks/useLetraGrande';
import { ElegirPara } from '../../../componentes/ElegirPara';
import type { CatalogoLux } from '../useCatalogoLux';
import { IcoBolsa, IcoCerrar, IcoLupa, IcoWhatsapp } from './iconos';

/** "Letra grande": píldora siempre legible con borde en móvil y escritorio. */
export function BotonLetra() {
  const { grande, alternar } = useLetraGrande();
  return (
    <button
      type="button"
      className="pub-letra-btn"
      aria-pressed={grande}
      aria-label={grande ? 'Volver a tamaño normal de letra' : 'Activar letra grande'}
      onClick={alternar}
    >
      <span className="pub-letra-btn__icono" aria-hidden="true">A<small>A</small></span>
      <span className="pub-letra-btn__texto">Letra grande</span>
    </button>
  );
}

/**
 * Cabecera editorial sticky de Lux by Emory: marca limpia, acciones en
 * píldoras consistentes (sin icono de lupa redundante cuando el buscador ya
 * está visible), y barra de búsqueda con filtro "Todas · Dama · Caballero"
 * estable en el mismo nodo para no cerrar el teclado en móvil.
 */
export function Cabecera({ c, conBuscador }: { c: CatalogoLux; conBuscador: boolean }) {
  const piezas = c.resumen.piezas;
  return (
    <>
      <header className="pub-cabecera">
        <div className="pub-contenedor pub-cabecera__fila">
          <Link to={rutaDelCatalogo()} className="pub-cabecera__marca" aria-label="Lux by Emory, ir al inicio del catálogo">
            <span className="pub-cabecera__lux" aria-hidden="true">LUX</span>
            <span className="pub-cabecera__by" aria-hidden="true">by Emory</span>
          </Link>
          <div className="pub-cabecera__acciones">
            {c.whatsappTienda ? (
              <a
                className="pub-cabecera__wa"
                href={c.whatsappTienda}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Escríbenos por WhatsApp"
              >
                <IcoWhatsapp />
                <span className="pub-cabecera__wa-texto">WhatsApp</span>
              </a>
            ) : null}
            <BotonLetra />
            {piezas > 0 && c.paso !== 'pedido' ? (
              <button
                type="button"
                className="pub-cabecera__bolsa"
                aria-label={`Ver mi pedido: ${c.resumen.textoCantidad}`}
                onClick={() => c.setPaso('pedido')}
              >
                <IcoBolsa />
                <span className="pub-bolsa__n" key={piezas} aria-hidden="true">{piezas}</span>
              </button>
            ) : null}
          </div>
        </div>
      </header>
      {conBuscador ? (
        <div className="pub-busca-banda">
          <div className="pub-contenedor pub-busca">
            <div className="pub-busca__campo">
              <label htmlFor="buscar-publico" className="visualmente-oculto">Buscar en el catálogo</label>
              <span className="pub-busca__ico" aria-hidden="true"><IcoLupa /></span>
              <input
                id="buscar-publico"
                name="buscar"
                type="search"
                value={c.texto}
                autoComplete="off"
                onChange={(e) => c.setTexto(e.target.value)}
                placeholder="Busca joyas, relojes o perfumes…"
              />
              {c.texto ? (
                <button
                  type="button"
                  className="pub-busca__limpiar"
                  aria-label="Limpiar búsqueda"
                  onClick={() => c.setTexto('')}
                >
                  <IcoCerrar />
                </button>
              ) : null}
            </div>
            <ElegirPara para={c.para} alElegir={c.elegirPara} />
          </div>
        </div>
      ) : null}
    </>
  );
}
