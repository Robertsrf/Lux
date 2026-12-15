import { urlPublicaFoto } from '../lib/fotos';
import { anchoDeAcorde, letraSobre, DURACIONES, ESTELAS, ESTACIONES, MOMENTOS } from '../lib/perfumes';
import type { FichaPerfume, NivelNota } from '../lib/tipos';

/**
 * Cómo huele un perfume (#79), a la vista: los acordes en barras de su
 * color, la pirámide con la foto de cada nota, el perfil y la descripción.
 * La usa la página de la pieza del catálogo; vive aparte para que otros
 * catálogos la usen después.
 */

const TITULO_NIVEL: Record<NivelNota, string> = {
  salida: 'Notas de salida', corazon: 'Notas de corazón', fondo: 'Notas de fondo', general: 'Notas',
};
const NIVELES: NivelNota[] = ['salida', 'corazon', 'fondo', 'general'];
const OSCURO = '#1f4045';

/** El círculo de una nota sin foto: su inicial, legible sobre el color que sea. */
export function estiloInicial(color: string) {
  const letra = letraSobre(color);
  return letra ? { background: color, color: letra } : { background: 'var(--papel)', color: OSCURO, boxShadow: `inset 0 0 0 3px ${color}` };
}

const trazo = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const IcoReloj = () => <svg viewBox="0 0 24 24" className="pub-perfume__ico" aria-hidden="true"><circle cx="12" cy="12" r="8.5" {...trazo} /><path d="M12 7.5V12l3 2" {...trazo} /></svg>;
const IcoEstela = () => <svg viewBox="0 0 24 24" className="pub-perfume__ico" aria-hidden="true"><path d="M4 9c3-2 5 2 8 0s5-2 8 0 M4 15c3-2 5 2 8 0s5-2 8 0" {...trazo} /></svg>;
const IcoHoja = () => <svg viewBox="0 0 24 24" className="pub-perfume__ico" aria-hidden="true"><path d="M5 19C5 10 10 5 19 5c0 9-5 14-14 14Z M5 19l8-8" {...trazo} /></svg>;
const IcoSolLuna = () => <svg viewBox="0 0 24 24" className="pub-perfume__ico" aria-hidden="true"><path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5Z" {...trazo} /></svg>;

export function FichaOlfativa({ ficha }: { ficha: FichaPerfume }) {
  const colorPrimero = ficha.acordes[0]?.color ?? '#8c8577';
  const perfil = [
    ficha.duracion ? { ico: <IcoReloj />, dt: 'Duración', dd: DURACIONES[ficha.duracion] } : null,
    ficha.estela ? { ico: <IcoEstela />, dt: 'Estela', dd: ESTELAS[ficha.estela] } : null,
    ficha.estaciones.length ? { ico: <IcoHoja />, dt: 'Estaciones', dd: ficha.estaciones.map((e) => ESTACIONES[e]).join(' · ') } : null,
    ficha.momento.length ? { ico: <IcoSolLuna />, dt: 'Momento', dd: ficha.momento.map((m, i) => (i === 0 ? MOMENTOS[m] : MOMENTOS[m].toLowerCase())).join(' y ') } : null,
  ].filter((x) => x !== null);

  return (
    <section className="pub-perfume" aria-labelledby="pub-perfume-titulo">
      <h2 id="pub-perfume-titulo" className="pub-perfume__titulo">Cómo huele</h2>
      {ficha.descripcion ? <p className="pub-prosa pub-perfume__descripcion">{ficha.descripcion}</p> : null}

      {ficha.acordes.length > 0 ? (
        <>
          <h3 className="pub-perfume__sub">Acordes principales</h3>
          <ul className="pub-perfume__acordes">
            {/* El nombre en su columna y la barra en la suya: ningún nombre se
                sale ni depende del color de la barra para leerse. */}
            {ficha.acordes.map((a, i) => (
              <li key={a.nombre} className="pub-perfume__acorde">
                <span className="pub-perfume__acorde-nombre">{a.nombre}</span>
                <span className="pub-perfume__pista">
                  <span className="pub-perfume__barra" style={{ width: `${anchoDeAcorde(i, ficha.acordes.length)}%`, background: a.color }} />
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {NIVELES.map((nivel) => {
        const notas = ficha.notas.filter((n) => n.nivel === nivel);
        if (notas.length === 0) return null;
        return (
          <div key={nivel} className="pub-perfume__nivel">
            <h3 className="pub-perfume__sub">{TITULO_NIVEL[nivel]}</h3>
            <ul className="pub-perfume__notas">
              {notas.map((n) => {
                const url = urlPublicaFoto(n.foto_thumb_path ?? n.foto_path);
                return (
                  <li key={n.nombre} className="pub-perfume__nota">
                    {url ? <img src={url} alt="" loading="lazy" className="pub-perfume__circulo" />
                      : <span className="pub-perfume__circulo pub-perfume__inicial" style={estiloInicial(colorPrimero)} aria-hidden="true">{n.nombre.slice(0, 1).toUpperCase()}</span>}
                    <span className="pub-perfume__nombre">{n.nombre}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}

      {perfil.length > 0 ? (
        <dl className="pub-perfume__perfil">
          {perfil.map((p) => (
            <div key={p.dt} className="pub-perfume__dato">
              {p.ico}
              <dt>{p.dt}</dt>
              <dd>{p.dd}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}
