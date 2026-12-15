import { Fragment, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { Aviso, Cargando, Vacio } from '../../../componentes/Piezas';
import { NOMBRE_MONEDA, celdaDe, etiquetaDia, formatoDe, porMes } from '../../../lib/cuentas';
import type { FilaMes, Moneda } from '../../../lib/cuentas';
import type { Linea } from '../../../lib/excelCuentas';
import { sumarCifras } from '../../../lib/dinero';
import { mensajeCuentas } from './comun';

type Num = number | string | null;
interface Pieza {
  familia: number;
  nombre: string;
  categoria: string | null;
  vendidas: number;
  [campo: string]: Num | string | number | null;
}
type Orden = 'deja' | 'vendidas' | 'menos' | 'pct';
const n = (v: unknown): number => Number(v) || 0;
const de = (fila: Record<string, unknown>, campo: string, moneda: Moneda) => n(fila[`${campo}_${moneda}`]);
const MOTIVO: Record<string, string> = { regateo: 'Regateo', tramo: 'Por cantidad', revendedor: 'Revendedor', oferta: 'Oferta', cliente: 'Descuento de clienta' };

/**
 * Cada pieza: cuánto te dejó cada producto (las medidas juntas). "Te dejó"
 * es lo cobrado menos la mercancía con su flete (el costo que tenía el día
 * que se vendió) y el empaque. Los gastos de la tienda se restan una sola
 * vez, en el mes: por eso la pieza no lleva "su parte".
 */
export function Piezas({ desde, hasta, moneda, meses }: { desde: string | null; hasta: string; moneda: Moneda; meses: FilaMes[] }) {
  const [piezas, setPiezas] = useState<Pieza[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buscar, setBuscar] = useState('');
  const [tipo, setTipo] = useState('');
  const [orden, setOrden] = useState<Orden>('deja');
  const [abierta, setAbierta] = useState<number | null>(null);
  const [lineas, setLineas] = useState<Linea[] | null>(null);

  useEffect(() => {
    let vigente = true;
    setPiezas(null);
    void (async () => {
      const { data, error: err } = await supabase.rpc('admin_cuentas_piezas', { p_desde: desde, p_hasta: hasta });
      if (!vigente) return;
      setError(err ? mensajeCuentas(err) : null);
      setPiezas((data as Pieza[] | null) ?? []);
    })();
    return () => { vigente = false; };
  }, [desde, hasta]);

  useEffect(() => {
    if (abierta === null) return;
    let vigente = true;
    setLineas(null);
    void (async () => {
      const { data, error: err } = await supabase.rpc('admin_cuentas_lineas', { p_desde: desde, p_hasta: hasta, p_familia: abierta });
      if (!vigente) return;
      if (err) setError(mensajeCuentas(err));
      setLineas((data as Linea[] | null) ?? []);
    })();
    return () => { vigente = false; };
  }, [abierta, desde, hasta]);

  const tipos = useMemo(() => [...new Set((piezas ?? []).map((p) => p.categoria ?? '').filter(Boolean))].sort(), [piezas]);
  const vistas = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    const pct = (p: Pieza) => (de(p, 'cobrado', moneda) > 0 ? de(p, 'te_dejo', moneda) / de(p, 'cobrado', moneda) : 0);
    const lista = (piezas ?? []).filter((p) => (!q || p.nombre.toLowerCase().includes(q)) && (!tipo || p.categoria === tipo));
    const por: Record<Orden, (a: Pieza, b: Pieza) => number> = {
      deja: (a, b) => de(b, 'te_dejo', moneda) - de(a, 'te_dejo', moneda),
      vendidas: (a, b) => n(b.vendidas) - n(a.vendidas),
      menos: (a, b) => de(a, 'te_dejo', moneda) - de(b, 'te_dejo', moneda),
      pct: (a, b) => pct(a) - pct(b),
    };
    return [...lista].sort(por[orden]);
  }, [piezas, buscar, tipo, orden, moneda]);
  const frase = useMemo(() => {
    const todos = [...porMes(meses, moneda).values()];
    return {
      dejaron: sumarCifras(todos.map((m) => m.te_dejo)),
      gastos: sumarCifras(todos.map((m) => m.gastos_ganancia)),
      ganaste: sumarCifras(todos.map((m) => m.ganaste)),
    };
  }, [meses, moneda]);

  if (error && !piezas) return <Aviso tono="error">{error}</Aviso>;
  if (!piezas) return <Cargando texto="Sumando lo de cada pieza" />;
  if (piezas.length === 0) return <Vacio titulo="Nada en este período"><p>No se vendió ninguna pieza en estas fechas.</p></Vacio>;

  const celda = celdaDe(moneda);
  const fmt = formatoDe(moneda);

  return (
    <section className="cuentas__parte" aria-label="Cada pieza">
      {error ? <Aviso tono="error">{error}</Aviso> : null}
      <div className="cuentas__filtros">
        <label className="cuentas__metodo">Buscar
          <input type="search" value={buscar} placeholder="Nombre de la pieza" onChange={(e) => setBuscar(e.target.value)} />
        </label>
        <label className="cuentas__metodo">Tipo
          <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Todos</option>
            {tipos.map((t) => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
          </select>
        </label>
        <label className="cuentas__metodo">Ordenar
          <select value={orden} onChange={(e) => setOrden(e.target.value as Orden)}>
            <option value="deja">Lo que más te dejó</option>
            <option value="vendidas">Las más vendidas</option>
            <option value="menos">Lo que menos te dejó</option>
            <option value="pct">El % más bajo</option>
          </select>
        </label>
      </div>

      <div className="cuentas__tabla">
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">Pieza</th>
              <th scope="col" className="num">Vendidas</th>
              <th scope="col" className="num">Cobrado · {NOMBRE_MONEDA[moneda]}</th>
              <th scope="col" className="num">Mercancía y flete</th>
              <th scope="col" className="num">Empaque</th>
              <th scope="col" className="num">Te dejó</th>
              <th scope="col">De cada $100</th>
            </tr>
          </thead>
          <tbody>
            {vistas.map((p) => {
              const cob = de(p, 'cobrado', moneda);
              const parte = (campo: string) => (cob > 0 ? Math.max((de(p, campo, moneda) / cob) * 100, 0) : 0);
              const deja = parte('te_dejo');
              return (
                <Fragment key={p.familia}>
                  <tr>
                    <th scope="row">
                      <button type="button" className="cuentas__mes" aria-expanded={abierta === p.familia}
                        onClick={() => setAbierta(abierta === p.familia ? null : p.familia)}>
                        {p.nombre}
                      </button>
                      {p.categoria ? <span className="cuentas__nota">{p.categoria}</span> : null}
                    </th>
                    <td className="num">{p.vendidas}</td>
                    <td className="num">{celda(cob)}</td>
                    <td className="num">{celda(de(p, 'mercancia', moneda))}</td>
                    <td className="num">{celda(de(p, 'empaque', moneda))}</td>
                    <td className={de(p, 'te_dejo', moneda) < 0 ? 'num cuentas__fuerte cuentas__rojo' : 'num cuentas__fuerte'}>{celda(de(p, 'te_dejo', moneda))}</td>
                    <td>
                      <span className="cuentas__fila-barra">
                        <span className="cuentas__pila cuentas__pila--chica" aria-hidden="true">
                          <span className="cuentas__p-mercancia" style={{ width: `${Math.min(parte('mercancia'), 100)}%` }} />
                          <span className="cuentas__p-empaque" style={{ width: `${parte('empaque')}%` }} />
                          <span className="cuentas__p-ganancia" style={{ width: `${deja}%` }} />
                        </span>
                        <span className="num">{cob > 0 ? `${Math.round((de(p, 'te_dejo', moneda) / cob) * 100)}` : '—'}</span>
                      </span>
                    </td>
                  </tr>
                  {abierta === p.familia ? (
                    <tr className="cuentas__detalle-fila">
                      <td colSpan={7}>
                        {!lineas ? <Cargando texto="Buscando sus ventas" /> : (
                          <table className="tabla cuentas__sub">
                            <thead>
                              <tr>
                                <th scope="col">Día</th><th scope="col">Medida</th><th scope="col">Clienta</th>
                                <th scope="col" className="num">Cantidad</th><th scope="col" className="num">Cobrado</th>
                                <th scope="col">Rebaja</th><th scope="col" className="num">Te dejó</th>
                              </tr>
                            </thead>
                            <tbody>
                              {lineas.map((l, i) => (
                                <tr key={i}>
                                  <td>{etiquetaDia(l.dia)}{l.devolucion ? <span className="etiqueta">Devolución</span> : null}</td>
                                  <td>{l.variante ?? '—'}</td>
                                  <td>{l.cliente ?? '—'}</td>
                                  <td className="num">{l.cantidad}</td>
                                  <td className="num">{celda(de(l as unknown as Record<string, unknown>, 'cobrado', moneda))}</td>
                                  <td>{l.motivo_rebaja ? MOTIVO[l.motivo_rebaja] ?? l.motivo_rebaja : '—'}</td>
                                  <td className="num">{celda(de(l as unknown as Record<string, unknown>, 'te_dejo', moneda))}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="cuentas__leyenda cuentas__leyenda--fila" aria-hidden="true">
        <span><i className="cuentas__p-mercancia" />Mercancía y flete</span>
        <span><i className="cuentas__p-empaque" />Empaque</span>
        <span><i className="cuentas__p-ganancia" />Te dejó</span>
      </div>
      <p className="cuentas__frase">
        Entre todas te dejaron <strong>{fmt(frase.dejaron)}</strong>. Con eso se pagan los gastos de la tienda
        ({fmt(frase.gastos)} pagados) y lo que sobra es la ganancia: <strong>{fmt(frase.ganaste)}</strong>.
      </p>
      <p className="campo__pista">
        Con el costo que tenía cada pieza el día que se vendió. Toca una pieza para ver cada venta suya.
      </p>
    </section>
  );
}
