import { Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso, Vacio } from '../../../componentes/Piezas';
import { useTasa } from '../../../hooks/useTasa';
import {
  NOMBRE_MONEDA, celdaDe, etiquetaDia, filtrarLibro, formatoDe, librePorDias, montoDe, nombreCategoria,
  nombreMetodo, nombreTipo,
} from '../../../lib/cuentas';
import type { FiltroLibro, Moneda, Movimiento } from '../../../lib/cuentas';
import { METODOS_PAGO } from '../../../lib/tipos';
import { AnotarCaja, Gaveta, anularCaja, useConceptosCaja, usePorMetodo } from './CajaPiezas';

const FILTROS: { clave: FiltroLibro; texto: string }[] = [
  { clave: 'todo', texto: 'Todo' },
  { clave: 'ventas', texto: 'Ventas' },
  { clave: 'abonos', texto: 'Abonos' },
  { clave: 'gastos', texto: 'Gastos' },
  { clave: 'lotes', texto: 'Lotes' },
  { clave: 'dueno', texto: 'Retiros y aportes' },
];
const POR_TANDA = 200;

/**
 * Día por día: cada movimiento de dinero en su renglón, con el saldo, y el
 * total de cada día. Aquí también se anota un gasto (lo que antes hacía la
 * Caja), se anula y se cuadra la gaveta.
 */
export function Libro({ movs, moneda, hoy, desde, hasta, alCambiar, vuelta }: {
  movs: Movimiento[];
  moneda: Moneda;
  hoy: string;
  desde: string | null;
  hasta: string;
  alCambiar: () => void;
  vuelta: number;
}) {
  const { tasa } = useTasa();
  const [conceptos, recargarConceptos] = useConceptosCaja();
  const [filtro, setFiltro] = useState<FiltroLibro>('todo');
  const [metodo, setMetodo] = useState<string | null>(null);
  const [cuantos, setCuantos] = useState(POR_TANDA);
  const [error, setError] = useState<string | null>(null);
  // La gaveta cuadra hasta un año (admin_caja_por_metodo no da más).
  const gavetaDesde = desde && (Date.parse(hasta) - Date.parse(desde)) / 864e5 <= 370 ? desde : null;
  const gaveta = usePorMetodo(gavetaDesde ?? hasta, hasta, vuelta);

  const conSaldo = filtro === 'todo' && !metodo;
  const { venias, dias } = useMemo(
    () => librePorDias(filtrarLibro(movs, filtro, metodo), moneda, conSaldo),
    [movs, filtro, metodo, moneda, conSaldo],
  );
  const total = useMemo(() => dias.reduce((s, d) => s + d.filas.length, 0), [dias]);
  const enRojo = useMemo(() => conSaldo && dias.some((d) => d.filas.some((f) => (f.saldo ?? 0) < 0)), [dias, conSaldo]);

  const celda = celdaDe(moneda);
  const fmt = formatoDe(moneda);
  const columnas = conSaldo ? 7 : 6;

  async function anular(m: Movimiento) {
    const r = await anularCaja(m.caja_id ?? 0, m.detalle ?? nombreTipo(m.tipo), fmt(montoDe(m, moneda)));
    if (r === false) return;
    setError(r);
    if (r === null) alCambiar();
  }

  // Lo que se pinta: de a POR_TANDA renglones.
  let quedan = cuantos;
  const visibles = dias.map((d) => {
    const filas = d.filas.slice(0, Math.max(quedan, 0));
    quedan -= filas.length;
    return { ...d, filas, completo: filas.length === d.filas.length };
  }).filter((d) => d.filas.length > 0);

  return (
    <section className="cuentas__parte" aria-label="Día por día">
      <div className="cuentas__filtros">
        <div className="selector-periodo" role="group" aria-label="Qué ver">
          {FILTROS.map((f) => (
            <button key={f.clave} type="button" aria-pressed={filtro === f.clave} onClick={() => { setFiltro(f.clave); setCuantos(POR_TANDA); }}>
              {f.texto}
            </button>
          ))}
        </div>
        <label className="cuentas__metodo">
          Forma de pago
          <select value={metodo ?? ''} onChange={(e) => { setMetodo(e.target.value || null); setCuantos(POR_TANDA); }}>
            <option value="">Todas</option>
            {METODOS_PAGO.map((m) => <option key={m.valor} value={m.valor}>{m.texto}</option>)}
          </select>
        </label>
      </div>

      {error ? <Aviso tono="error">{error}</Aviso> : null}
      {enRojo ? (
        <Aviso tono="alerta">
          Salió más de lo que entró: falta anotar un aporte del dueño o una venta. Los primeros lotes,
          pagados de tu bolsillo, se anotan como "Aporte del dueño" el día que los pagaste.
        </Aviso>
      ) : null}
      {!conSaldo ? <p className="campo__pista">Con un filtro puesto no hay saldo: solo tiene sentido con todo.</p> : null}

      {total === 0 ? (
        <Vacio titulo="Nada en este período">
          <p>{filtro === 'todo' && !metodo ? 'No entró ni salió dinero en estas fechas.' : 'Nada con este filtro. Prueba con "Todo".'}</p>
        </Vacio>
      ) : (
        <div className="cuentas__tabla">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Día</th>
                <th scope="col">Qué</th>
                <th scope="col">Detalle</th>
                <th scope="col">Forma de pago</th>
                <th scope="col" className="num">Entra · {NOMBRE_MONEDA[moneda]}</th>
                <th scope="col" className="num">Sale · {NOMBRE_MONEDA[moneda]}</th>
                {conSaldo ? <th scope="col" className="num">Saldo</th> : null}
              </tr>
            </thead>
            <tbody>
              {venias !== null && desde ? (
                <tr className="cuentas__venias">
                  <td>{etiquetaDia(desde)}</td>
                  <td>Venías con</td>
                  <td colSpan={columnas - 3} />
                  <td className={venias < 0 ? 'num cuentas__rojo' : 'num'}>{celda(venias)}</td>
                </tr>
              ) : null}
              {visibles.map((d) => (
                <Fragment key={d.dia}>
                  {d.filas.map((m, i) => (
                    <tr key={`${d.dia}-${i}`}>
                      <td>{etiquetaDia(m.dia)}</td>
                      <td>
                        {nombreTipo(m.tipo)}
                        {m.por_verificar ? <span className="etiqueta cuentas__sin-comprobar">Sin comprobar</span> : null}
                      </td>
                      <td>
                        <span className="cuentas__detalle">
                          {m.detalle ?? ''}
                          {m.categoria && m.tipo === 'gasto' ? <span className="cuentas__nota">{nombreCategoria(m.categoria)}</span> : null}
                        </span>
                        {m.lote_id ? <Link className="cuentas__enlace" to={`/admin/lotes/${m.lote_id}`}>Ver el lote</Link> : null}
                        {m.inversion_id ? <Link className="cuentas__enlace" to="/admin/inversiones">Ver inversiones</Link> : null}
                        {m.caja_id ? (
                          <button type="button" className="boton boton--peligro boton--pequeno cuentas__anular" onClick={() => void anular(m)}>Anular</button>
                        ) : null}
                      </td>
                      <td>{nombreMetodo(m.metodo) || '—'}</td>
                      <td className="num cuentas__entra">{m.signo > 0 ? (m[moneda] === null ? "Por conciliar" : "+" + celda(montoDe(m, moneda))) : ""}</td>
                      <td className="num cuentas__sale">{m.signo < 0 ? (m[moneda] === null ? "Por conciliar" : "−" + celda(montoDe(m, moneda))) : ""}</td>
                      {conSaldo ? <td className={(m.saldo ?? 0) < 0 ? 'num cuentas__rojo' : 'num'}>{celda(m.saldo ?? 0)}</td> : null}
                    </tr>
                  ))}
                  {d.completo ? (
                    <tr className="cuentas__dia">
                      <th scope="row">{etiquetaDia(d.dia)}</th>
                      <td>El día</td>
                      <td className="secundario">{d.filas.length} {d.filas.length === 1 ? 'movimiento' : 'movimientos'}</td>
                      <td />
                      <td className="num">{celda(d.entra)}</td>
                      <td className="num">{celda(d.sale)}</td>
                      {conSaldo ? <td className="num">{celda(d.filas.at(-1)?.saldo ?? 0)}</td> : null}
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > cuantos ? (
        <button type="button" className="boton boton--secundario" onClick={() => setCuantos((c) => c + POR_TANDA)}>
          Ver más ({total - cuantos} {total - cuantos === 1 ? 'falta' : 'faltan'})
        </button>
      ) : null}

      <div className="cuentas__caja">
        <AnotarCaja
          hoy={hoy}
          tasa={tasa}
          conceptos={conceptos}
          alAnotar={async () => { alCambiar(); await recargarConceptos(); }}
        />
        <details className="tarjeta cuentas__gaveta">
          <summary>Cuadrar la gaveta: lo de cada forma de pago, en su moneda</summary>
          {!gavetaDesde ? (
            <p className="campo__pista">Elige un período de un año o menos para cuadrar la gaveta.</p>
          ) : gaveta.error ? <Aviso tono="error">{gaveta.error}</Aviso> : gaveta.filas && gaveta.filas.length > 0 ? (
            <Gaveta porMetodo={gaveta.filas} />
          ) : <p className="campo__pista">Nada entró ni salió en estas fechas.</p>}
        </details>
      </div>
    </section>
  );
}
