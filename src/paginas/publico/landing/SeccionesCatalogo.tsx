import { useState, type ReactNode } from 'react';
import { ComoPedir, irA } from '../caras/ComoPedir';
import type { PasoPedido } from '../caras/ComoPedir';
import { Estante, POR_ESTANTE, TiposConFoto } from '../caras/Estante';
import type { TipoVitrina } from '../caras/Estante';
import { Tarjeta } from '../caras/Tarjeta';
import { IcoFlechaDer } from '../caras/iconos';
import { conFoto, nombreDeTipo } from '../../../lib/familias';
import type { Familia } from '../../../lib/familias';
import { fuenteFoto } from '../../../lib/fotos';
import { formatearEntero } from '../../../lib/dinero';
import type { AcordeResumen, Mundo } from '../../../lib/tiposProducto';
import type { ModeloProximo, ModeloPublico } from '../../../lib/tipos';

export interface PropsCatalogo {
  cargando: boolean;
  tipos: TipoVitrina[];
  mundos: Mundo<ModeloPublico>[];
  estantes: { categoria: string; familias: Familia<ModeloPublico>[] }[];
  cuantasJoyas: number;
  traidas: number;
  totalEnBase: number;
  tarjeta: (f: Familia<ModeloPublico>, ancho?: 'estante' | 'rejilla') => ReactNode;
  datosTarjeta: (f: Familia<ModeloPublico | ModeloProximo>) => {
    marca: string | null;
    resumen: string | null;
    acordes: AcordeResumen[] | null;
  };
  irATodas: () => void;
  irATipo: (categoria: string) => void;
  irAMundo: (clave: string) => void;
  pasos: PasoPedido[];
  pieComoPedir: ReactNode;
  proximas: Familia<ModeloProximo>[];
  proximasVisibles: Familia<ModeloProximo>[];
  totalProximos: number;
  cargadosProximos: number;
  todosProximos: boolean;
  alternarProximos: () => void;
  alVerProxima: (f: Familia<ModeloProximo>) => void;
}

/**
 * Mundos del catálogo (Joyas, Relojes, Carteras, Perfumes): grilla simétrica
 * adaptada a la cantidad real de mundos (2, 3 o 4 columnas sin huecos vacíos)
 * + fichas rápidas de subtipos de joyería debajo.
 */
export function SeccionTipos({ c, id }: { c: PropsCatalogo; id?: string }) {
  if (c.cargando || c.estantes.length === 0) return null;
  const variosMundos = c.mundos.length > 1;
  if (!variosMundos) {
    return <TiposConFoto id={id ?? 'tipos'} tipos={c.tipos} alElegir={c.irATipo} todas={{ cuantas: c.cuantasJoyas, alVer: c.irATodas }} />;
  }
  const mundoJoyas = c.mundos.find((m) => m.tipo.clave === 'joya');
  return (
    <section className="pub-contenedor pub-mundos" id={id ?? 'tipos'} aria-labelledby="titulo-mundos">
      <div className="pub-seccion-cabeza">
        <div>
          <p className="pub-etiqueta">Colecciones</p>
          <h2 className="pub-titulo pub-titulo--medio" id="titulo-mundos">Explora el catálogo</h2>
        </div>
        <button type="button" className="pub-boton-sutil" onClick={c.irATodas}>
          <span>Ver todo ({formatearEntero(c.cuantasJoyas)})</span>
          <IcoFlechaDer />
        </button>
      </div>
      <ul className={`pub-mundos__rejilla pub-mundos__rejilla--n${Math.min(c.mundos.length, 4)}`}>
        {c.mundos.map((m) => {
          const muestra = m.familias.map((f) => conFoto(f.variantes)).find((v) => v && (v.foto_path || v.foto_thumb_path));
          const foto = muestra ? fuenteFoto(muestra.foto_path, muestra.foto_thumb_path, '(max-width: 640px) 46vw, 380px') : null;
          const unidad = m.familias.length === 1 ? m.tipo.singular.toLowerCase() : m.tipo.plural.toLowerCase();
          return (
            <li key={m.tipo.clave} className="pub-mundos__item">
              <button type="button" className="pub-mundo" onClick={() => c.irAMundo(m.tipo.clave)}>
                <span className="pub-mundo__caja">
                  {foto ? <img className="pub-mundo__foto" {...foto} alt="" loading="lazy" decoding="async" /> : <span className="pub-mundo__foto" />}
                </span>
                <span className="pub-mundo__cuerpo">
                  <span>
                    <span className="pub-mundo__nombre">{m.tipo.plural}</span>
                    <span className="pub-mundo__cuenta">{formatearEntero(m.familias.length)} {unidad}</span>
                  </span>
                  <span className="pub-mundo__flecha" aria-hidden="true"><IcoFlechaDer /></span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {mundoJoyas && mundoJoyas.categorias.length > 1 ? (
        <div className="pub-mundos__subtipos" aria-label="Tipos de joyas">
          <span className="pub-mundos__etiqueta">Joyería por tipo:</span>
          {mundoJoyas.categorias.map((cat) => (
            <button key={cat.categoria} type="button" className="pub-ficha pub-ficha--chica" onClick={() => c.irATipo(cat.categoria)}>
              {nombreDeTipo(cat.categoria)} · {formatearEntero(cat.familias.length)}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/**
 * Vitrina curada por categorías: en lugar de apilar 14 estantes infinitos
 * (9.300 px de scroll), muestra una vitrina interactiva con pestañas de
 * categoría + estantes destacados de los otros mundos (Relojes, Perfumes,
 * Carteras) y un llamado editorial al catálogo completo.
 */
export function SeccionEstantes({ c }: { c: PropsCatalogo }) {
  const otrosMundos = c.mundos.filter((m) => m.tipo.clave !== 'joya');
  const joyasCats = c.mundos.find((m) => m.tipo.clave === 'joya')?.categorias ?? c.estantes;
  const [catActiva, setCatActiva] = useState<string>('');

  if (c.cargando || c.estantes.length === 0) return null;

  const categoriaElegida = joyasCats.find((e) => e.categoria === catActiva) ?? joyasCats[0];

  return (
    <div className="pub-vitrina-curada">
      {categoriaElegida ? (
        <section className="pub-vitrina-tabs" aria-labelledby="titulo-vitrina-joyas">
          <div className="pub-contenedor pub-vitrina-tabs__cabeza">
            <div>
              <p className="pub-etiqueta">Vitrina de joyería</p>
              <h2 className="pub-titulo pub-titulo--medio" id="titulo-vitrina-joyas">Descubre por categoría</h2>
            </div>
            <button
              type="button"
              className="pub-boton-sutil"
              onClick={() => c.irATipo(categoriaElegida.categoria)}
            >
              <span>Ver {formatearEntero(categoriaElegida.familias.length)} en {nombreDeTipo(categoriaElegida.categoria)}</span>
              <IcoFlechaDer />
            </button>
          </div>

          {joyasCats.length > 1 ? (
            <div className="pub-contenedor">
              <div className="pub-vitrina-tabs__pista" role="tablist" aria-label="Categorías de joyería">
                {joyasCats.map((cat) => {
                  const activa = cat.categoria === categoriaElegida.categoria;
                  return (
                    <button
                      key={cat.categoria}
                      type="button"
                      role="tab"
                      aria-selected={activa}
                      className={activa ? 'pub-tab pub-tab--activa' : 'pub-tab'}
                      onClick={() => setCatActiva(cat.categoria)}
                    >
                      <span>{nombreDeTipo(cat.categoria)}</span>
                      <span className="pub-tab__n">{formatearEntero(cat.familias.length)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="pub-contenedor pub-vitrina-tabs__panel" key={categoriaElegida.categoria}>
            <div className="pub-rejilla">
              {categoriaElegida.familias.slice(0, 8).map((f) => c.tarjeta(f, 'rejilla'))}
            </div>
          </div>
        </section>
      ) : null}

      {otrosMundos.map((m) => (
        <Estante
          key={`mundo-${m.tipo.clave}`}
          etiqueta="Colección especial"
          titulo={m.tipo.plural}
          cuantas={m.familias.length}
          alVerTodas={m.familias.length > 0 ? () => c.irAMundo(m.tipo.clave) : undefined}
        >
          {m.familias.slice(0, POR_ESTANTE).map((f) => c.tarjeta(f, 'estante'))}
          {m.familias.length > POR_ESTANTE ? (
            <button type="button" className="pub-estante__final" onClick={() => c.irAMundo(m.tipo.clave)}>
              <span className="pub-etiqueta">Explorar todo</span>
              <span className="pub-titulo pub-titulo--medio">Ver {formatearEntero(m.familias.length)}</span>
              <span className="pub-secundario">{m.tipo.plural}</span>
              <span className="pub-estante__final-flecha" aria-hidden="true"><IcoFlechaDer /></span>
            </button>
          ) : null}
        </Estante>
      ))}

      <div className="pub-contenedor pub-ver-todas">
        <div className="pub-ver-todas__caja">
          <div>
            <p className="pub-etiqueta">Catálogo completo</p>
            <p className="pub-titulo pub-titulo--medio">
              {formatearEntero(c.cuantasJoyas)} piezas listas para ti
            </p>
            <p className="pub-prosa pub-ver-todas__sub">
              Filtra por categoría, presupuesto o para quién compras y arma tu pedido en minutos.
            </p>
          </div>
          <button type="button" className="pub-boton pub-boton--oro" onClick={c.irATodas}>
            <span>Ver todo el catálogo</span>
            <IcoFlechaDer />
          </button>
        </div>
      </div>
    </div>
  );
}

/** "Cómo pedir", con las cifras de la base. */
export function SeccionComoPedir({ c, id }: { c: PropsCatalogo; id?: string }) {
  return <ComoPedir id={id ?? 'como-pedir'} pasos={c.pasos} pie={c.pieComoPedir ?? undefined} />;
}

export function SeccionProximamente({ c, id }: { c: PropsCatalogo; id?: string }) {
  if (c.cargando || c.proximas.length === 0) return null;
  const nota = 'Vienen en camino. Todavía no se pueden pedir: cuando lleguen, salen arriba con su botón para agregar.';
  const tarjeta = (f: Familia<ModeloProximo>, ancho: 'estante' | 'rejilla') => (
    <Tarjeta key={f.clave} familia={f} alVer={() => c.alVerProxima(f)} proxima ancho={ancho} {...c.datosTarjeta(f)} />
  );
  if (c.todosProximos) {
    return (
      <section className="pub-contenedor pub-proximas" id={id ?? 'proximas'} aria-labelledby="titulo-proximas">
        <p className="pub-etiqueta">En camino</p>
        <h2 className="pub-titulo pub-titulo--medio" id="titulo-proximas">Próximamente · {formatearEntero(c.proximas.length)}</h2>
        <p className="pub-estante__nota pub-secundario">{nota}</p>
        <div className="pub-rejilla">{c.proximasVisibles.map((f) => tarjeta(f, 'rejilla'))}</div>
        {c.totalProximos > c.cargadosProximos
          ? <p className="pub-secundario">Y {formatearEntero(c.totalProximos - c.cargadosProximos)} más que vienen en camino.</p>
          : null}
        <div className="pub-estante__pie">
          <button type="button" className="pub-boton pub-boton--claro" aria-expanded="true"
            onClick={() => { c.alternarProximos(); requestAnimationFrame(() => irA(id ?? 'proximas')); }}>
            Ver menos
          </button>
        </div>
      </section>
    );
  }
  return (
    <Estante
      id={id ?? 'proximas'}
      etiqueta="En camino"
      titulo="Próximamente"
      nota={nota}
      pie={c.proximas.length > POR_ESTANTE ? (
        <button type="button" className="pub-boton pub-boton--claro" aria-expanded="false" onClick={c.alternarProximos}>
          <span>Ver todos los que vienen ({formatearEntero(c.proximas.length)})</span>
          <IcoFlechaDer />
        </button>
      ) : null}
    >
      {c.proximasVisibles.map((f) => tarjeta(f, 'estante'))}
    </Estante>
  );
}
