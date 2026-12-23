import { irA } from '../caras/ComoPedir';
import { idSeccion, useContextoLanding } from './contexto';

/**
 * Las puertas fijas debajo de la cabecera: "Ver catálogo" de primero y relleno,
 * cada mundo con existencias hoy (Joyas, Relojes, Carteras, Perfumes), Ofertas
 * y Lo que viene. Quien entra por primera vez encuentra el catálogo en un toque.
 */
export function Puertas() {
  const c = useContextoLanding();
  return (
    <nav className="lp-puertas" aria-label="Por dónde seguir">
      <button type="button" className="lp-puerta lp-puerta--principal" onClick={c.irATodas}>Ver catálogo</button>
      {c.mundos.map((m) => (
        <button key={m.clave} type="button" className="lp-puerta" onClick={() => c.irAMundo(m.clave)}>
          {m.plural}
        </button>
      ))}
      {c.idOfertas ? (
        <button type="button" className="lp-puerta" onClick={() => irA(c.idOfertas!)}>Ofertas</button>
      ) : null}
      {c.hayProximas ? (
        <button type="button" className="lp-puerta" onClick={() => irA(idSeccion('proximamente'))}>Lo que viene</button>
      ) : null}
    </nav>
  );
}
