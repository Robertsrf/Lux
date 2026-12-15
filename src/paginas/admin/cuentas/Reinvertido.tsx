import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { Aviso, Cargando, Vacio } from '../../../componentes/Piezas';
import { celdaDe, formatoDe, nombreMes, reinvertidoPorMes } from '../../../lib/cuentas';
import type { FilaReinv, Moneda } from '../../../lib/cuentas';
import type { FilaFlujo } from '../../../lib/flujo';
import { formatearMonto, restarCifras } from '../../../lib/dinero';
import { mensajeCuentas } from './comun';

interface LoteSinRastro {
  lote_id: number | null;
  codigo: string | null;
  comprado: number;
  vendido: number;
  en_tienda: number;
  en_camino: number;
  sin_rastro: number;
}

/**
 * Reinvertido: lo que devolvieron las piezas vendidas (lo que costaron, para
 * reponerlas) contra lo que se pagó en lotes, mes por mes y desde el
 * principio. En $ Binance primero, porque así se paga la mercancía; se puede
 * ver en $ BCV. Siempre desde el principio: el período de arriba no lo corta.
 */
export function Reinvertido({ flujo, moneda: monedaArriba }: { flujo: FilaFlujo[]; moneda: Moneda }) {
  const [moneda, setMoneda] = useState<'binance' | 'bcv'>(monedaArriba === 'bcv' ? 'bcv' : 'binance');
  const [filas, setFilas] = useState<FilaReinv[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lotes, setLotes] = useState<LoteSinRastro[] | null>(null);
  const [verLotes, setVerLotes] = useState(false);

  useEffect(() => {
    void (async () => {
      const { data, error: err } = await supabase.rpc('admin_reinvertido');
      setError(err ? mensajeCuentas(err) : null);
      setFilas((data as FilaReinv[] | null) ?? []);
    })();
  }, []);

  useEffect(() => {
    if (!verLotes || lotes !== null) return;
    void (async () => {
      const { data, error: err } = await supabase.rpc('admin_sin_rastro_lotes');
      if (err) setError(mensajeCuentas(err));
      setLotes(((data as LoteSinRastro[] | null) ?? []).map((l) => ({
        ...l, comprado: Number(l.comprado) || 0, vendido: Number(l.vendido) || 0, en_tienda: Number(l.en_tienda) || 0,
        en_camino: Number(l.en_camino) || 0, sin_rastro: Number(l.sin_rastro) || 0,
      })));
    })();
  }, [verLotes, lotes]);

  const r = useMemo(() => reinvertidoPorMes(filas ?? [], moneda), [filas, moneda]);
  const hoy = useMemo(() => {
    const de = (c: string) => Number(flujo.find((f) => f.concepto === c)?.[moneda]) || 0;
    return { tienda: de('mercancia_costo'), camino: de('mercancia_en_camino'), sinRastro: de('mercancia_sin_rastro') };
  }, [flujo, moneda]);

  if (error && !filas) return <Aviso tono="error">{error}</Aviso>;
  if (!filas) return <Cargando texto="Sumando lo reinvertido" />;
  if (r.filas.length === 0) return <Vacio titulo="Todavía no hay lotes ni ventas"><p>Cuando registres un lote o vendas una pieza, sale aquí.</p></Vacio>;

  const fmt = formatoDe(moneda);
  const celda = celdaDe(moneda);
  const falta = restarCifras(r.total.lotes, r.total.devolvieron);

  return (
    <section className="cuentas__parte" aria-label="Reinvertido">
      {error ? <Aviso tono="error">{error}</Aviso> : null}
      <div className="selector-periodo" role="group" aria-label="Moneda de lo reinvertido">
        <button type="button" aria-pressed={moneda === 'binance'} onClick={() => setMoneda('binance')}>$ Binance</button>
        <button type="button" aria-pressed={moneda === 'bcv'} onClick={() => setMoneda('bcv')}>$ BCV</button>
      </div>

      <div className="tarjeta cuentas__frase-grande">
        <h2>Desde el principio</h2>
        <p>
          Pagaste <strong>{fmt(r.total.lotes)}</strong> en mercancía. Las piezas que vendiste devolvieron{' '}
          <strong>{fmt(r.total.devolvieron)}</strong> de eso.{' '}
          {falta > 0 ? (
            <>Los <strong>{fmt(falta)}</strong> que faltan están hoy en la tienda ({fmt(hoy.tienda)}, a lo que costaron),
              en camino ({fmt(hoy.camino)}) y en piezas que no aparecen ({fmt(hoy.sinRastro)}).</>
          ) : <>Ya devolvieron todo lo que pagaste en mercancía.</>}
        </p>
      </div>

      <div className="cuentas__tabla">
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">Mes</th>
              <th scope="col" className="num">Las ventas devolvieron · {moneda === 'binance' ? '$ Binance' : '$ BCV'}</th>
              <th scope="col" className="num">Pagaste en lotes</th>
              <th scope="col">Qué pasó</th>
            </tr>
          </thead>
          <tbody>
            {r.filas.map((f) => (
              <tr key={f.mes ?? 'antes'}>
                <th scope="row">{f.mes ? nombreMes(f.mes) : 'Antes de vender'}</th>
                <td className="num">{celda(f.devolvieron)}</td>
                <td className="num">{celda(f.lotes)}</td>
                <td className={f.devolvieron > f.lotes ? 'cuentas__verde' : undefined}>{f.quePaso}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className="num">{celda(r.total.devolvieron)}</td>
              <td className="num">{celda(r.total.lotes)}</td>
              <td>{falta > 0 ? `Pusiste ${formatearMonto(falta)} más de lo que devolvieron` : falta < 0 ? `Quedaron ${formatearMonto(-falta)} para reponer` : 'Lo mismo que devolvieron'}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="campo__pista">
        "Devolvieron" es lo que costó (mercancía y flete) cada pieza vendida: ese dinero es para reponerla. Si pagas un
        lote por encima, la diferencia salió de la ganancia o de tu bolsillo. Los exhibidores no cuentan aquí: van en
        Inversiones.
      </p>

      <button type="button" className="boton boton--secundario" aria-expanded={verLotes} onClick={() => setVerLotes((v) => !v)}>
        {verLotes ? 'Cerrar las piezas que no aparecen' : 'Piezas que no aparecen, lote por lote'}
      </button>
      {verLotes ? (
        <section className="tarjeta" aria-labelledby="cuentas-lotes">
          <h2 id="cuentas-lotes">Piezas que no aparecen, lote por lote · $ Binance</h2>
          <p className="secundario">
            Lo que se compró y no está ni vendido, ni en la tienda, ni en camino: piezas perdidas, dañadas, regaladas o
            ajustadas en un conteo, o un lote cuyo total no cuadra con lo que se cargó.
          </p>
          {lotes === null ? <Cargando texto="Buscando lote por lote" /> : lotes.length === 0 ? (
            <p className="campo__pista">No hay lotes con piezas que falten.</p>
          ) : (
            <div className="cuentas__tabla">
              <table className="tabla">
                <thead>
                  <tr>
                    <th scope="col">Lote</th><th scope="col" className="num">Comprado</th><th scope="col" className="num">Vendido</th>
                    <th scope="col" className="num">En la tienda</th><th scope="col" className="num">En camino</th>
                    <th scope="col" className="num">No aparecen</th>
                  </tr>
                </thead>
                <tbody>
                  {lotes.map((l) => (
                    <tr key={l.lote_id ?? 'sin-lote'}>
                      <td>{l.codigo ?? 'Piezas sin lote'}</td>
                      <td className="num">{formatearMonto(l.comprado)}</td>
                      <td className="num">{formatearMonto(l.vendido)}</td>
                      <td className="num">{formatearMonto(l.en_tienda)}</td>
                      <td className="num">{formatearMonto(l.en_camino)}</td>
                      <td className={l.sin_rastro !== 0 ? 'num cuentas__fuerte' : 'num'}>{formatearMonto(l.sin_rastro)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </section>
  );
}
