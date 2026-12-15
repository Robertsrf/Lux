import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../../lib/supabase';
import { Aviso, Cargando } from '../../../componentes/Piezas';
import { Progreso } from '../../../componentes/Progreso';
import { NOMBRE_MONEDA, celdaDe, etiquetaDia, formatoDe, montoDe, nombreTipo, porMes } from '../../../lib/cuentas';
import type { FilaMes, Moneda, Movimiento } from '../../../lib/cuentas';
import { sumarCifras } from '../../../lib/dinero';
import { mensajeCuentas } from './comun';

/**
 * El local, aparte del flujo (pedido del dueño del 15/12/2026): lo invertido
 * en muebles y exhibidores en el período, y desde el principio cuánto de eso
 * ya volvió con la ganancia. La ganancia es la misma "Ganaste" de Las
 * cuentas (lo que dejaron las piezas menos los gastos pagados), no la de
 * Inversiones, que sale del plan de Costos: una cifra, un sitio.
 */
export function Local({ desde, hasta, moneda }: { desde: string | null; hasta: string; moneda: Moneda }) {
  const [movs, setMovs] = useState<Movimiento[] | null>(null);
  const [todo, setTodo] = useState<FilaMes[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    setMovs(null);
    void (async () => {
      const [l, m] = await Promise.all([
        supabase.rpc('admin_libro', { p_desde: desde, p_hasta: hasta, p_local: true }),
        supabase.rpc('admin_cuentas_meses', { p_desde: null, p_hasta: null }),
      ]);
      if (!vigente) return;
      const fallo = l.error ?? m.error;
      setError(fallo ? mensajeCuentas(fallo) : null);
      setMovs(((l.data as Movimiento[] | null) ?? []).filter((x) => x.tipo !== 'saldo_anterior'));
      setTodo((m.data as FilaMes[] | null) ?? []);
    })();
    return () => { vigente = false; };
  }, [desde, hasta]);

  const cifras = useMemo(() => {
    const meses = [...porMes(todo ?? [], moneda).values()];
    const invertido = sumarCifras(meses.map((x) => x.inversiones));
    const ganancia = sumarCifras(meses.map((x) => x.ganaste));
    return {
      periodo: sumarCifras((movs ?? []).map((x) => montoDe(x, moneda))),
      invertido,
      ganancia,
      volvio: Math.min(Math.max(ganancia, 0), invertido),
      pct: invertido > 0 ? (Math.max(ganancia, 0) / invertido) * 100 : null,
    };
  }, [todo, movs, moneda]);

  if (error && !movs) return <Aviso tono="error">{error}</Aviso>;
  if (!movs || !todo) return <Cargando texto="Sumando lo del local" />;

  const fmt = formatoDe(moneda);
  const celda = celdaDe(moneda);

  return (
    <section className="cuentas__parte" aria-label="El local">
      {error ? <Aviso tono="error">{error}</Aviso> : null}
      <p className="campo__pista">
        Lo que se compra para el local (muebles, vitrinas, los exhibidores de los lotes) va aparte del flujo: no es un
        gasto del mes, es una inversión que la ganancia va pagando. Se anota en Inversiones y en Lotes.
      </p>

      <div className="tarjeta cuentas__frase-grande">
        <h2>Desde el principio</h2>
        {cifras.invertido > 0 ? (
          <>
            <p>
              Invertiste <strong>{fmt(cifras.invertido)}</strong> en el local. La ganancia de todos los meses es{' '}
              <strong>{fmt(cifras.ganancia)}</strong>
              {cifras.ganancia >= cifras.invertido ? ': ya lo pagó entero.'
                : cifras.ganancia > 0 ? <>: ya volvieron <strong>{fmt(cifras.volvio)}</strong> y faltan {fmt(cifras.invertido - cifras.volvio)}.</>
                : ': todavía no ha vuelto nada.'}
            </p>
            <Progreso titulo="Lo invertido en el local que ya volvió" pct={cifras.pct}
              pie={`${fmt(cifras.volvio)} de ${fmt(cifras.invertido)}`} />
          </>
        ) : <p>Todavía no hay nada invertido en el local.</p>}
      </div>

      <h2>En este período: {fmt(cifras.periodo)}</h2>
      {movs.length === 0 ? <p className="secundario">Nada invertido en el local en estas fechas.</p> : (
        <div className="cuentas__tabla">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Día</th>
                <th scope="col">Qué</th>
                <th scope="col">Detalle</th>
                <th scope="col" className="num">Monto · {NOMBRE_MONEDA[moneda]}</th>
              </tr>
            </thead>
            <tbody>
              {movs.map((m, i) => (
                <tr key={i}>
                  <td>{etiquetaDia(m.dia)}</td>
                  <td>{nombreTipo(m.tipo)}</td>
                  <td>
                    <span className="cuentas__detalle">{m.detalle ?? ''}</span>
                    {m.lote_id ? <Link className="cuentas__enlace" to={`/admin/lotes/${m.lote_id}`}>Ver el lote</Link> : null}
                    {m.inversion_id ? <Link className="cuentas__enlace" to="/admin/inversiones">Ver inversiones</Link> : null}
                  </td>
                  <td className="num">{celda(montoDe(m, moneda))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
