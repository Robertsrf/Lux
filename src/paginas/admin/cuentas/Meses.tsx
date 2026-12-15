import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { Aviso, Vacio } from '../../../componentes/Piezas';
import {
  NOMBRE_MONEDA, cadaCien, cascada, celdaDe, faltaPagar, formatoDe, montoDe, nombreMes, porMes, quedoOperacion,
} from '../../../lib/cuentas';
import type { FilaMes, Mes, Moneda, Movimiento } from '../../../lib/cuentas';
import { sumarCifras } from '../../../lib/dinero';

/**
 * Mes a mes: la tabla de cada mes, "Dónde está el dinero" (la cascada de lo
 * que entró hasta lo que quedó) y "De cada $100 que vendiste". Si en el mes
 * en curso falta anotar algo que Costos dice que se paga, lo avisa.
 */
export function Meses({ filas, libro, moneda, hoy }: { filas: FilaMes[]; libro: Movimiento[]; moneda: Moneda; hoy: string }) {
  const mapa = useMemo(() => porMes(filas, moneda), [filas, moneda]);
  const lista = useMemo(() => [...mapa.keys()].sort(), [mapa]);
  const [elegido, setElegido] = useState<string | null>(null);
  const mes = elegido && mapa.has(elegido) ? elegido : lista.at(-1) ?? null;
  const datos: Mes | undefined = mes ? mapa.get(mes) : undefined;
  const [partidas, setPartidas] = useState<{ partida: string; monto_usd: number | string }[]>([]);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from('v_gastos_desglose').select('partida, monto_usd');
      setPartidas((data as { partida: string; monto_usd: number }[] | null) ?? []);
    })();
  }, []);

  const conDevoluciones = useMemo(() => [...mapa.values()].some((m) => m.devoluciones !== 0), [mapa]);
  const total = useMemo(() => {
    const todos = [...mapa.values()];
    const s = (k: keyof Mes) => sumarCifras(todos.map((m) => m[k]));
    return { entro: s('entro'), gastos_tienda: s('gastos_tienda'), mercancia: s('mercancia'), inversiones: s('inversiones'),
      retiros: s('retiros'), devoluciones: s('devoluciones'), quedo: sumarCifras([...mapa.values()].map(quedoOperacion)), ganaste: s('ganaste') };
  }, [mapa]);
  const avisos = useMemo(() => {
    if (!mes || mes.slice(0, 7) !== hoy.slice(0, 7)) return [];
    const anotado = new Map<string, number>();
    for (const m of libro) {
      if (m.tipo === 'gasto' && m.categoria && m.dia.startsWith(hoy.slice(0, 7))) {
        anotado.set(m.categoria, (anotado.get(m.categoria) ?? 0) + montoDe(m, 'bcv'));
      }
    }
    return faltaPagar(partidas, anotado);
  }, [mes, hoy, libro, partidas]);

  if (lista.length === 0 || !datos || !mes) {
    return <Vacio titulo="Nada en este período"><p>No entró ni salió dinero, ni se vendió nada, en estas fechas.</p></Vacio>;
  }

  const celda = celdaDe(moneda);
  const fmt = formatoDe(moneda);
  const pasos = cascada(datos);
  const min = Math.min(0, ...pasos.map((p) => p.desde));
  const max = Math.max(datos.entro, ...pasos.map((p) => p.desde + p.valor), 1);
  const ancho = max - min;
  const cien = cadaCien(datos);

  return (
    <section className="cuentas__parte" aria-label="Mes a mes">
      <div className="cuentas__tabla">
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">Mes · {NOMBRE_MONEDA[moneda]}</th>
              <th scope="col" className="num">Entró</th>
              <th scope="col" className="num">Gastos de la tienda</th>
              <th scope="col" className="num">Mercancía (lotes)</th>
              <th scope="col" className="num">Retiros</th>
              {conDevoluciones ? <th scope="col" className="num">Devoluciones</th> : null}
              <th scope="col" className="num">Quedó de la operación</th>
              <th scope="col" className="num">Ganaste</th>
              <th scope="col" className="num">El local, aparte</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((k) => {
              const m = mapa.get(k);
              if (!m) return null;
              return (
                <tr key={k} className={k === mes ? 'cuentas__fila-elegida' : undefined}>
                  <th scope="row">
                    <button type="button" className="cuentas__mes" aria-pressed={k === mes} onClick={() => setElegido(k)}>
                      {nombreMes(k)}
                    </button>
                  </th>
                  <td className="num">{celda(m.entro)}</td>
                  <td className="num">{celda(m.gastos_tienda)}</td>
                  <td className="num">{celda(m.mercancia)}</td>
                  <td className="num">{celda(m.retiros)}</td>
                  {conDevoluciones ? <td className="num">{celda(m.devoluciones)}</td> : null}
                  <td className={quedoOperacion(m) < 0 ? 'num cuentas__fuerte cuentas__rojo' : 'num cuentas__fuerte'}>{celda(quedoOperacion(m))}</td>
                  <td className={m.ganaste < 0 ? 'num cuentas__rojo' : 'num'}>{celda(m.ganaste)}</td>
                  <td className="num">{celda(m.inversiones)}</td>
                </tr>
              );
            })}
          </tbody>
          {lista.length > 1 ? (
            <tfoot>
              <tr>
                <th scope="row">Todo el período</th>
                <td className="num">{celda(total.entro)}</td>
                <td className="num">{celda(total.gastos_tienda)}</td>
                <td className="num">{celda(total.mercancia)}</td>
                <td className="num">{celda(total.retiros)}</td>
                {conDevoluciones ? <td className="num">{celda(total.devoluciones)}</td> : null}
                <td className="num">{celda(total.quedo)}</td>
                <td className="num">{celda(total.ganaste)}</td>
                <td className="num">{celda(total.inversiones)}</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      <p className="campo__pista">
        Toca un mes para verlo abajo. "Ganaste" es lo que te dejaron las piezas vendidas menos los gastos de la tienda
        que anotaste ese mes (el empaque ya va en cada pieza). No es lo mismo que "Quedó": una venta a crédito ya es
        ganancia, pero todavía no es dinero; un lote nuevo es dinero que se fue, pero no es un gasto. Lo invertido en el
        local (muebles, exhibidores) va aparte, en su columna y en "El local".
      </p>

      {avisos.length > 0 ? (
        <Aviso tono="alerta" titulo="Quizás falta anotar un pago">
          {avisos.map((a) => <p key={a}>{a}</p>)}
        </Aviso>
      ) : null}

      <div className="cuentas__dos">
        <div className="tarjeta cuentas__cascada">
          <h2>Dónde está el dinero de {nombreMes(mes).toLowerCase()}</h2>
          <p className="secundario">Lo que entró, menos cada cosa que salió, es lo que quedó.</p>
          <ul>
            {pasos.map((p) => (
              <li key={p.texto} className={`cuentas__paso cuentas__paso--${p.tipo}`}>
                <span>{p.tipo === 'sale' ? `− ${p.texto}` : p.tipo === 'total' ? `= ${p.texto}` : p.texto}</span>
                <span className="cuentas__barra" aria-hidden="true">
                  <span style={{ left: `${((p.desde - min) / ancho) * 100}%`, width: `${Math.max((Math.abs(p.valor) / ancho) * 100, 0.5)}%` }} />
                </span>
                <span className="num">{fmt(p.valor)}</span>
              </li>
            ))}
          </ul>
          {datos.inversiones > 0 ? (
            <p className="secundario">Aparte, invertiste {fmt(datos.inversiones)} en el local: en dinero quedaron {fmt(datos.quedo)}.</p>
          ) : null}
        </div>

        <div className="tarjeta cuentas__cien">
          <h2>De cada $100 que vendiste</h2>
          {datos.vendido > 0 ? (
            <>
              <p className="secundario">En {nombreMes(mes).toLowerCase()} vendiste {fmt(datos.vendido)} en piezas, con lo que falta cobrar.</p>
              <div className="cuentas__pila" role="img"
                aria-label={`${cien.mercancia} reponen la mercancía, ${cien.empaque} el empaque, ${cien.gastos} pagan la tienda, ${cien.ganancia} son ganancia`}>
                <span className="cuentas__p-mercancia" style={{ width: `${cien.mercancia}%` }} />
                <span className="cuentas__p-empaque" style={{ width: `${cien.empaque}%` }} />
                <span className="cuentas__p-gastos" style={{ width: `${cien.gastos}%` }} />
                <span className="cuentas__p-ganancia" style={{ width: `${cien.ganancia}%` }} />
              </div>
              <dl className="cuentas__leyenda">
                <div><dt><i className="cuentas__p-mercancia" />Reponen la mercancía y su flete</dt><dd>${cien.mercancia.toFixed(0)}</dd></div>
                <div><dt><i className="cuentas__p-empaque" />El empaque</dt><dd>${cien.empaque.toFixed(0)}</dd></div>
                <div><dt><i className="cuentas__p-gastos" />Pagan la tienda: alquiler, sueldos, servicios</dt><dd>${cien.gastos.toFixed(0)}</dd></div>
                <div><dt><i className="cuentas__p-ganancia" />Son tu ganancia</dt><dd>${cien.ganancia.toFixed(0)}</dd></div>
              </dl>
              {cien.faltaron > 0 ? (
                <p className="cuentas__rojo">Faltaron {fmt(cien.faltaron)} para cubrir los gastos de la tienda.</p>
              ) : null}
            </>
          ) : <p className="secundario">Este mes no se vendió ninguna pieza.</p>}
        </div>
      </div>
    </section>
  );
}
