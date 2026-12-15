import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, mensajeDeError } from '../../lib/supabase';
import { Aviso, Ayuda, Cargando, Vacio } from '../../componentes/Piezas';
import { Banda } from '../../componentes/Banda';
import { AnotarCaja, Gaveta } from './cuentas/CajaPiezas';
import { useTasa } from '../../hooks/useTasa';
import {
  formatearBcv, formatearBinance, formatearBs, formatearMonto, formatearPorcentaje,
  restarCifras, sumarCifras,
} from '../../lib/dinero';
import { CATEGORIAS_CAJA, METODOS_PAGO } from '../../lib/tipos';
import type {
  CajaPorCategoria, CajaPorDia, CajaPorMetodo, MetodoPago, MovimientoCaja,
} from '../../lib/tipos';

/**
 * La caja: lo que entra y lo que sale de la tienda, día por día y mes por
 * mes (esquema-caja.sql).
 *
 * LO QUE ENTRA NO SE ANOTA
 * Las ventas y los abonos ya están en la base con su forma de pago. Aquí se
 * anota lo que sale (el agua, el delivery, la luz, el sueldo) y lo poco que
 * entra sin ser venta (el dueño mete dinero a la caja). Las cuentas las
 * hace la base con una sola regla (`caja_flujo`); esta pantalla las enseña.
 *
 * POR FORMA DE PAGO, EN SU MONEDA
 * La pregunta de todos los días es "¿cuadra la gaveta?", y la gaveta no
 * está en dólares BCV: tiene bolívares en efectivo y dólares en efectivo.
 * Por eso cada forma de pago va en su moneda, y el total al pie en dólares
 * BCV, que es la unidad ancla, y en bolívares.
 *
 * NO ES LA GANANCIA
 * Lo que entró menos lo que salió es dinero que se movió. La ganancia sigue
 * en Reportes, y Costos sigue con los gastos que el dueño escribe allí.
 */

type Vista = 'dia' | 'mes';

const dos = (n: number) => String(n).padStart(2, '0');

/** El día de hoy en el teléfono o la computadora, que están en Venezuela. */
function hoyLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

/** "2026-09-27" como fecha local, sin que la zona horaria la corra un día. */
function aFecha(dia: string): Date {
  const [a = 1970, m = 1, d = 1] = dia.split('-').map(Number);
  return new Date(a, m - 1, d);
}

function sumarDias(dia: string, n: number): string {
  const f = aFecha(dia);
  f.setDate(f.getDate() + n);
  return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`;
}

function rangoDeMes(mes: string): { desde: string; hasta: string } {
  const [a = 1970, m = 1] = mes.split('-').map(Number);
  return { desde: `${mes}-01`, hasta: `${mes}-${dos(new Date(a, m, 0).getDate())}` };
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** "sábado 27 de septiembre". */
function nombreDia(dia: string): string {
  return new Intl.DateTimeFormat('es-VE', { weekday: 'long', day: 'numeric', month: 'long' })
    .format(aFecha(dia)).replace(',', '');
}

/** "sáb 27": la columna del día por día. */
function diaCorto(dia: string): string {
  return new Intl.DateTimeFormat('es-VE', { weekday: 'short', day: 'numeric' })
    .format(aFecha(dia)).replace(',', '').replace('.', '');
}

function nombreMes(mes: string): string {
  return mayuscula(new Intl.DateTimeFormat('es-VE', { month: 'long', year: 'numeric' }).format(aFecha(`${mes}-01`)));
}

/** Este mes y los once anteriores: lo que se puede pedir de una vez. */
function ultimosMeses(hoy: string): string[] {
  const [a = 1970, m = 1] = hoy.split('-').map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const f = new Date(a, m - 1 - i, 1);
    return `${f.getFullYear()}-${dos(f.getMonth() + 1)}`;
  });
}

const textoMetodo = (m: MetodoPago) => METODOS_PAGO.find((x) => x.valor === m)?.texto ?? m;
const textoCategoria = (c: string) => CATEGORIAS_CAJA.find((x) => x.valor === c)?.texto ?? c;

/** La parte de un total, en por ciento. Solo para leer: no entra en ninguna cuenta. */
function parteDe(parte: number, total: number): string {
  return total > 0 ? formatearPorcentaje((parte / total) * 100, 0) : '—';
}

export function Caja() {
  const hoy = hoyLocal();
  const { tasa } = useTasa();
  const [vista, setVista] = useState<Vista>('dia');
  const [dia, setDia] = useState(hoy);
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [porMetodo, setPorMetodo] = useState<CajaPorMetodo[]>([]);
  const [porDia, setPorDia] = useState<CajaPorDia[]>([]);
  const [porCategoria, setPorCategoria] = useState<CajaPorCategoria[]>([]);
  const [movimientos, setMovimientos] = useState<MovimientoCaja[]>([]);
  const [conceptos, setConceptos] = useState<string[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { desde, hasta } = vista === 'dia' ? { desde: dia, hasta: dia } : rangoDeMes(mes);

  const cargar = useCallback(async () => {
    setCargando(true);
    const periodo = { p_desde: desde, p_hasta: hasta };
    const [pm, pd, pc, mv] = await Promise.all([
      supabase.rpc('admin_caja_por_metodo', periodo),
      supabase.rpc('admin_caja_por_dia', periodo),
      supabase.rpc('admin_caja_por_categoria', periodo),
      supabase.from('v_caja')
        .select('id, tipo, fecha, categoria, concepto, metodo, monto_bs, monto_usd, monto_bcv, referencia, registrado_por, registrado_en, anulado_en, anulado_por, anulado_motivo')
        .gte('fecha', desde).lte('fecha', hasta)
        .order('fecha', { ascending: false })
        .order('registrado_en', { ascending: false }),
    ]);
    // Cuatro consultas, cuatro errores que mirar: una que falle callada deja
    // la caja cuadrando con la mitad de los datos.
    const fallo = pm.error ?? pd.error ?? pc.error ?? mv.error;
    setError(fallo ? mensajeDeError(fallo) : null);
    setPorMetodo((pm.data as CajaPorMetodo[] | null) ?? []);
    setPorDia((pd.data as CajaPorDia[] | null) ?? []);
    setPorCategoria((pc.data as CajaPorCategoria[] | null) ?? []);
    setMovimientos((mv.data as MovimientoCaja[] | null) ?? []);
    setCargando(false);
  }, [desde, hasta]);

  // Lo que ya se escribió antes, para no volver a teclear "Agua potable"
  // todos los días: el campo lo sugiere.
  const cargarConceptos = useCallback(async () => {
    const { data } = await supabase.from('v_caja').select('concepto')
      .order('registrado_en', { ascending: false }).limit(300);
    const vistos = new Set<string>();
    for (const f of (data as { concepto: string }[] | null) ?? []) vistos.add(f.concepto);
    setConceptos([...vistos]);
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => { void cargarConceptos(); }, [cargarConceptos]);

  const totales = useMemo(() => {
    const entroBcv = sumarCifras(porMetodo.map((f) => f.entro_bcv));
    const salioBcv = sumarCifras(porMetodo.map((f) => f.salio_bcv));
    const entroBs = sumarCifras(porMetodo.map((f) => f.entro_bs));
    const salioBs = sumarCifras(porMetodo.map((f) => f.salio_bs));
    return {
      entroBcv, salioBcv, quedaBcv: restarCifras(entroBcv, salioBcv),
      entroBs, salioBs, quedaBs: restarCifras(entroBs, salioBs),
      porVerificarBcv: sumarCifras(porMetodo.map((f) => f.por_verificar_bcv)),
      porVerificarBs: sumarCifras(porMetodo.map((f) => f.por_verificar_bs)),
    };
  }, [porMetodo]);

  const salidas = useMemo(() => porCategoria.filter((c) => c.tipo === 'salida'), [porCategoria]);
  const entradasAparte = useMemo(() => porCategoria.filter((c) => c.tipo === 'entrada'), [porCategoria]);
  const totalSalidas = useMemo(() => sumarCifras(salidas.map((c) => c.bcv)), [salidas]);
  const meses = useMemo(() => ultimosMeses(hoy), [hoy]);

  function verDia(fecha: string) {
    setVista('dia');
    setDia(fecha);
  }

  /** Tras anotar, la caja enseña el período donde cayó lo anotado. */
  async function alAnotar(fecha: string) {
    if (vista === 'dia' && fecha !== dia) setDia(fecha);
    else if (vista === 'mes' && !fecha.startsWith(mes)) setMes(fecha.slice(0, 7));
    else await cargar();
    void cargarConceptos();
  }

  async function anular(m: MovimientoCaja) {
    const cifra = m.monto_usd !== null ? formatearBinance(m.monto_usd) : formatearBs(m.monto_bs);
    const motivo = window.prompt(
      `¿Anular "${m.concepto}", ${cifra}?\n\nDeja de contar en la caja y se queda en la lista como anulado. Si quieres, escribe por qué:`,
      '',
    );
    if (motivo === null) return;
    const { error: err } = await supabase.rpc('admin_anular_caja', { p_id: m.id, p_motivo: motivo.trim() || null });
    if (err) setError(mensajeDeError(err));
    else await cargar();
  }

  const titulo = vista === 'mes'
    ? nombreMes(mes)
    : dia === hoy
      ? `Hoy, ${nombreDia(dia)}`
      : dia === sumarDias(hoy, -1)
        ? `Ayer, ${nombreDia(dia)}`
        : mayuscula(nombreDia(dia));

  return (
    <div className="pagina">
      <div className="encabezado-pagina">
        <div>
          <h1>Caja</h1>
          <p>Lo que entra y lo que sale de la tienda. Las ventas y los abonos entran solos; los gastos los anotas tú.</p>
        </div>
      </div>

      {error ? <Aviso tono="error" titulo="Algo no cuadró">{error}</Aviso> : null}

      {/* La cifra que manda (fase 9): lo que quedó en el período, en $ BCV. */}
      {!cargando && porMetodo.length > 0 ? (
        <Banda
          etiqueta={titulo}
          cifra={formatearBcv(totales.quedaBcv).replace(/\s*BCV$/, '')}
          moneda="BCV quedó"
          detalle={<>Lo que entró menos lo que salió: {formatearBs(totales.quedaBs)}. Los lotes no pasan por aquí; el gasto entero del negocio está en <Link to="/admin/flujo">Flujo</Link>.</>}
          cuadritos={[
            { etiqueta: 'Entró', valor: formatearBcv(totales.entroBcv) },
            { etiqueta: 'Salió', valor: formatearBcv(totales.salioBcv) },
            ...(totales.porVerificarBcv > 0 ? [{ etiqueta: 'Sin comprobar', valor: formatearBcv(totales.porVerificarBcv) }] : []),
          ]}
        />
      ) : null}

      <div className="caja">
        <div className="caja__anotar">
          <AnotarCaja hoy={hoy} tasa={tasa} conceptos={conceptos} alAnotar={alAnotar} />

          <Ayuda titulo="Qué se anota y qué no">
            <p>
              <strong>Las ventas no se anotan.</strong> Cada venta y cada abono ya entran solos, con
              su forma de pago. Anotarlos aquí sería contarlos dos veces.
            </p>
            <p>
              <strong>Se anota lo que sale:</strong> un gasto, un pago, un sueldo, un retiro tuyo. Y
              lo que entra sin ser venta, como el dinero que metes a la caja.
            </p>
            <p>
              <strong>Un gasto de otro día</strong> se pasa a dólares con la tasa de ese día, no con
              la de hoy.
            </p>
            <p>
              <strong>Esto no es la ganancia.</strong> Es el dinero que se movió. La ganancia sigue
              en <Link to="/admin/reportes">Reportes</Link>, y los precios siguen saliendo de los
              gastos que escribes en <Link to="/admin/costos">Costos</Link>.
            </p>
            <p>
              <strong>Nada se borra.</strong> Si te equivocaste, anúlalo y vuelve a anotarlo: el
              anulado deja de contar y se queda en la lista.
            </p>
          </Ayuda>
        </div>

        <div className="caja__cuentas">
          <div className="caja__periodo">
            <div className="metodos-pago caja__vista" role="group" aria-label="Qué ver">
              <button type="button" aria-pressed={vista === 'dia'} onClick={() => setVista('dia')}>Un día</button>
              <button type="button" aria-pressed={vista === 'mes'} onClick={() => setVista('mes')}>Un mes</button>
            </div>
            {vista === 'dia' ? (
              <input
                type="date"
                className="caja__fecha"
                aria-label="Qué día"
                max={hoy}
                value={dia}
                onChange={(e) => { if (e.target.value) setDia(e.target.value); }}
              />
            ) : (
              <select className="caja__fecha" aria-label="Qué mes" value={mes} onChange={(e) => setMes(e.target.value)}>
                {meses.map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
              </select>
            )}
          </div>

          {cargando ? <Cargando texto="Sacando las cuentas" /> : porMetodo.length === 0 ? (
            <Vacio titulo={titulo}>
              <p>
                {vista === 'dia' && dia === hoy
                  ? 'Todavía no ha entrado ni salido nada hoy. Cuando se cobre una venta o anotes un gasto, aparece aquí.'
                  : 'No hubo ventas, abonos ni nada anotado.'}
              </p>
            </Vacio>
          ) : (
            <section className="tarjeta" aria-labelledby="caja-titulo">
              <h2 id="caja-titulo">{titulo}</h2>
              <Gaveta porMetodo={porMetodo} />

              {/* En el teléfono el pie solo dice lo que queda: esto dice
                  de dónde sale, en una línea. */}
              <p className="libro__resumen">
                Entró <strong>{formatearBcv(totales.entroBcv)}</strong> y salió{' '}
                <strong>{formatearBcv(totales.salioBcv)}</strong>.
              </p>

              {totales.porVerificarBcv > 0 ? (
                <p className="caja__verificar">
                  De lo que entró, {formatearBcv(totales.porVerificarBcv)} ({formatearBs(totales.porVerificarBs)})
                  {' '}son de ventas que falta verificar en el banco. Se verifican en{' '}
                  <Link to="/venta/pedidos">Pedidos</Link>.
                </p>
              ) : null}
            </section>
          )}

          {!cargando && vista === 'mes' && salidas.length + entradasAparte.length > 0 ? (
            <section className="tarjeta" aria-labelledby="caja-categorias">
              <h2 id="caja-categorias">En qué se fue</h2>
              {salidas.length > 0 ? (
                <ul className="caja-partes">
                  {salidas.map((c) => (
                    <li key={c.categoria} className="caja-partes__fila">
                      <span className="caja-partes__nombre">
                        {textoCategoria(c.categoria)}
                        <span className="libro__nota">{c.movimientos} {c.movimientos === 1 ? 'vez' : 'veces'}</span>
                      </span>
                      <span className="libro__cifra">{formatearBcv(c.bcv)}</span>
                      <span className="caja-partes__parte">{parteDe(c.bcv, totalSalidas)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="campo__pista">Este mes no se anotó ninguna salida.</p>}
              {entradasAparte.length > 0 ? (
                <div className="panel">
                  <span className="panel__titulo">Lo que entró sin ser venta</span>
                  <ul className="caja-partes">
                    {entradasAparte.map((c) => (
                      <li key={c.categoria} className="caja-partes__fila">
                        <span className="caja-partes__nombre">{textoCategoria(c.categoria)}</span>
                        <span className="libro__cifra">{formatearBcv(c.bcv)}</span>
                        <span className="caja-partes__parte" />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          ) : null}

          {!cargando && vista === 'mes' && porDia.length > 0 ? (
            <section className="tarjeta" aria-labelledby="caja-dias">
              <h2 id="caja-dias">Día por día</h2>
              <div className="libro-envoltura">
              <table className="libro">
                <thead>
                  <tr>
                    <th scope="col">Día</th>
                    <th scope="col" className="num">Entró · $ BCV</th>
                    <th scope="col" className="num">Salió · $ BCV</th>
                    <th scope="col" className="num solo-ancho">Queda · $ BCV</th>
                  </tr>
                </thead>
                <tbody>
                  {porDia.map((d) => (
                    <tr key={d.fecha}>
                      <th scope="row">
                        <button type="button" className="libro__dia" onClick={() => verDia(d.fecha)}>
                          {diaCorto(d.fecha)}
                        </button>
                      </th>
                      <td className="num libro__cifra">{d.entro_bcv > 0 ? formatearMonto(d.entro_bcv) : '—'}</td>
                      <td className="num libro__cifra">{d.salio_bcv > 0 ? formatearMonto(d.salio_bcv) : '—'}</td>
                      <td className="num libro__cifra solo-ancho">{formatearMonto(restarCifras(d.entro_bcv, d.salio_bcv))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              <p className="campo__pista">Toca un día para ver cada forma de pago y lo anotado.</p>
            </section>
          ) : null}

          {!cargando && movimientos.length > 0 ? (
            <section className="tarjeta" aria-labelledby="caja-anotado">
              <h2 id="caja-anotado">Lo anotado</h2>
              <ul className="caja-lista">
                {movimientos.map((m) => {
                  const enDolares = m.monto_usd !== null;
                  const signo = m.tipo === 'salida' ? -1 : 1;
                  const cifra = enDolares
                    ? formatearBinance(signo * (m.monto_usd ?? 0))
                    : formatearBs(signo * m.monto_bs);
                  return (
                    <li key={m.id} className={m.anulado_en ? 'caja-mov caja-mov--anulado' : 'caja-mov'}>
                      <div className="caja-mov__cabeza">
                        <span className="caja-mov__concepto">{m.concepto}</span>
                        <span className="caja-mov__monto">{m.tipo === 'entrada' && !cifra.startsWith('−') ? '+' : ''}{cifra}</span>
                      </div>
                      <div className="caja-mov__pie">
                        <span className="caja-mov__meta">
                          {m.tipo === 'entrada' ? <span className="etiqueta">Entrada</span> : null}
                          {m.anulado_en ? <span className="etiqueta etiqueta--error">Anulado</span> : null}
                          {' '}{textoCategoria(m.categoria)} · {textoMetodo(m.metodo)}
                          {m.referencia ? ` · ref. ${m.referencia}` : ''}
                          {vista === 'mes' ? ` · ${diaCorto(m.fecha)}` : ''}
                          {m.registrado_por ? ` · ${m.registrado_por}` : ''}
                          {` · ${formatearBcv(m.monto_bcv)}`}
                        </span>
                        {m.anulado_en ? null : (
                          <button type="button" className="boton boton--peligro boton--pequeno" onClick={() => void anular(m)}>
                            Anular
                          </button>
                        )}
                      </div>
                      {m.anulado_en ? (
                        <p className="caja-mov__anulado">
                          Anulado{m.anulado_por ? ` por ${m.anulado_por}` : ''}{m.anulado_motivo ? `: ${m.anulado_motivo}` : ''}.
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

