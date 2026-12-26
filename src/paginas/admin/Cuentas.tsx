import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { mensajeCuentas } from './cuentas/comun';
import { Aviso, Cargando } from '../../componentes/Piezas';
import { Banda } from '../../componentes/Banda';
import { Icono } from '../../componentes/Iconos';
import { GraficoEntroSalio } from '../../componentes/Graficos';
import { fechaVenezuelaMas, formatearFecha, restarCifras, sumarCifras } from '../../lib/dinero';
import {
  NOMBRE_MONEDA, celdaDe, entroSalioPorDia, formatoDe, periodoDeRuta, porMes, quedoOperacion,
} from '../../lib/cuentas';
import type { ClavePeriodo, FilaFlujo, FilaMes, Moneda, Movimiento } from '../../lib/cuentas';
import type { DatosCuentas } from '../../lib/excelCuentas';
import { Libro } from './cuentas/Libro';
import { Meses } from './cuentas/Meses';
import { Piezas } from './cuentas/Piezas';
import { Reinvertido } from './cuentas/Reinvertido';
import { Local } from './cuentas/Local';
import { Conciliacion } from './cuentas/Conciliacion';
import '../../estilos/cuentas.css';

type Contabilidad = Record<
  'pendiente_bs' | 'pendiente_bcv' | 'pendiente_binance' | 'unidades_sin_costo' | 'unidades_sin_empaque'
  | 'extras_sin_costo_bcv' | 'equivalencias_pendientes', number
>;

interface DineroPeriodo {
  libro: Movimiento[];
  meses: FilaMes[];
  contabilidad: Contabilidad;
  flujo: FilaFlujo[];
}

const GRUPOS = [
  { texto: 'Caja y movimientos', partes: [{ clave: 'dia', texto: 'Movimientos' }, { clave: 'conciliacion', texto: 'Conciliación' }] },
  { texto: 'Resultados', partes: [{ clave: 'mes', texto: 'Por mes' }, { clave: 'pieza', texto: 'Por producto' }] },
  { texto: 'Capital', partes: [{ clave: 'local', texto: 'Inversión del local' }, { clave: 'reinv', texto: 'Mercancía y capital' }] },
] as const;
const PERIODOS: { clave: ClavePeriodo; texto: string }[] = [
  { clave: 'mes', texto: 'Este mes' },
  { clave: 'mes_pasado', texto: 'Mes pasado' },
  { clave: 'anio', texto: 'Este año' },
  { clave: 'todo', texto: 'Desde el principio' },
  { clave: 'fechas', texto: 'Fechas personalizadas' },
];
const MONEDAS: Moneda[] = ['bcv', 'binance', 'bs'];
const FILTROS = 'lux.filtros.dinero';

function filtrosGuardados(): URLSearchParams {
  try { return new URLSearchParams(sessionStorage.getItem(FILTROS) ?? ''); }
  catch { return new URLSearchParams(); }
}

export function Cuentas() {
  const [url, setParams] = useSearchParams();
  const [guardados, setGuardados] = useState(filtrosGuardados);
  const params = new URLSearchParams(guardados);
  if (url.has('periodo') || url.has('desde') || url.has('hasta')) {
    for (const k of ['periodo', 'desde', 'hasta']) params.delete(k);
  }
  url.forEach((v, k) => params.set(k, v));

  const hoy = fechaVenezuelaMas(0);
  const periodo = periodoDeRuta(params, hoy);
  const { desde, hasta } = periodo;
  const grupo = GRUPOS.find((g) => g.partes.some((p) => p.clave === params.get('parte'))) ?? GRUPOS[0];
  const parte = grupo.partes.find((p) => p.clave === params.get('parte'))?.clave ?? grupo.partes[0].clave;
  const moneda = MONEDAS.find((m) => m === params.get('moneda')) ?? 'bcv';

  const [vuelta, setVuelta] = useState(0);
  const clave = JSON.stringify([desde, hasta, vuelta]);
  const [estado, setEstado] = useState<{ clave: string; datos: DineroPeriodo | null; error: string | null } | null>(null);
  const vigente = estado?.clave === clave ? estado : null;
  const datos = vigente?.datos;
  const [exportando, setExportando] = useState(false);
  const [errorExcel, setErrorExcel] = useState<{ clave: string; texto: string } | null>(null);
  const [fechas, setFechas] = useState({ desde: desde ?? hoy, hasta });
  const [personalizar, setPersonalizar] = useState(periodo.clave === 'fechas');

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      const { data, error } = await supabase.rpc('admin_dinero_periodo', { p_desde: desde, p_hasta: hasta }).abortSignal(controller.signal);
      if (!controller.signal.aborted) {
        setEstado({
          clave,
          datos: error ? null : data as DineroPeriodo | null,
          error: error ? mensajeCuentas(error) : data ? null : 'No se recibieron los datos del período.',
        });
      }
    })();
    return () => controller.abort();
  }, [clave, desde, hasta]);

  const recargar = useCallback(() => setVuelta((v) => v + 1), []);

  const poner = (cambios: Record<string, string | null>) => {
    for (const [k, v] of Object.entries(cambios)) { if (v === null) params.delete(k); else params.set(k, v); }
    const preferencias = new URLSearchParams(params);
    preferencias.delete('parte');
    setGuardados(preferencias);
    try { sessionStorage.setItem(FILTROS, preferencias.toString()); } catch { /* modo privado */ }
    setParams(params, { replace: true });
  };

  function cambiarPeriodo(c: ClavePeriodo) {
    setPersonalizar(c === 'fechas');
    if (c === 'fechas') setFechas({ desde: desde ?? hoy, hasta });
    else poner({ periodo: c, desde: null, hasta: null });
  }

  async function descargar() {
    if (!datos || exportando) return;
    setExportando(true);
    setErrorExcel(null);
    try {
      const { data, error } = await supabase.rpc('admin_dinero_periodo', { p_desde: desde, p_hasta: hasta, p_excel: true });
      if (error) throw new Error(mensajeCuentas(error));
      const hojas = data as Omit<DatosCuentas, 'desde' | 'hasta'> | null;
      if (!hojas || [hojas.libro, hojas.local, hojas.meses, hojas.lineas, hojas.reinvertido].some((x) => !Array.isArray(x))) {
        throw new Error('La descarga llegó incompleta. Intenta de nuevo.');
      }
      const { descargarCuentas } = await import('../../lib/excelCuentas');
      await descargarCuentas({ ...hojas, desde, hasta });
    } catch (e) {
      setErrorExcel({ clave, texto: e instanceof Error ? e.message : String(e) });
    } finally {
      setExportando(false);
    }
  }

  const resumen = useMemo(() => {
    if (!datos) return null;
    const filas = [...porMes(datos.meses, moneda).values()];
    const suma = (c: 'entro' | 'ganaste' | 'vendido' | 'te_dejo' | 'gastos_ganancia' | 'inversiones') =>
      sumarCifras(filas.map((x) => x[c]));
    const entro = suma('entro');
    const quedo = sumarCifras(filas.map(quedoOperacion));
    return {
      entro, quedo, salio: restarCifras(entro, quedo), ganaste: suma('ganaste'), local: suma('inversiones'),
      vendido: suma('vendido'), contribucion: suma('te_dejo'), gastos: suma('gastos_ganancia'),
    };
  }, [datos, moneda]);
  const inicioGrafico = desde ?? datos?.libro.find((m) => m.tipo !== 'saldo_anterior')?.dia ?? hasta;
  const largo = (Date.parse(hasta) - Date.parse(inicioGrafico)) / 864e5 > 62;
  const grafico = useMemo(() => datos ? entroSalioPorDia(datos.libro, moneda, largo) : [], [datos, moneda, largo]);
  const fmt = formatoDe(moneda);
  const periodoTexto = desde ? formatearFecha(desde) + ' al ' + formatearFecha(hasta) : 'Desde el principio al ' + formatearFecha(hasta);
  const c = datos?.contabilidad;
  const parcial = c && (c.unidades_sin_costo || c.unidades_sin_empaque || c.extras_sin_costo_bcv || c.equivalencias_pendientes);

  return (
    <div className="pagina cuentas">
      <header className="encabezado-pagina"><div><h1>Dinero</h1><p>{periodoTexto} · {NOMBRE_MONEDA[moneda]}</p></div></header>

      <nav className="selector-periodo cuentas__partes cuentas__grupos" aria-label="Secciones de Dinero">
        {GRUPOS.map((g) => (
          <button key={g.texto} type="button" aria-pressed={g === grupo} onClick={() => poner({ parte: g.partes[0].clave })}>
            {g.texto}
          </button>
        ))}
      </nav>

      {!vigente ? <Cargando texto="Consultando el período" /> : null}
      {vigente?.error ? (
        <Aviso tono="error" titulo="No se pudieron cargar las cuentas">
          <p>{vigente.error}</p><button type="button" className="boton boton--secundario" onClick={recargar}>Reintentar</button>
        </Aviso>
      ) : null}
      {resumen && datos ? (
        grupo.texto === 'Resultados' ? (
          <Banda etiqueta={parcial ? 'Resultado registrado parcial' : 'Resultado con gastos registrados'} cifra={fmt(resumen.ganaste)}
            detalle="Contribución de ventas menos gastos operativos registrados en el período."
            cuadritos={[
              { etiqueta: 'Facturado', valor: fmt(resumen.vendido) },
              { etiqueta: 'Contribución', valor: fmt(resumen.contribucion) },
              { etiqueta: 'Gastos registrados', valor: fmt(resumen.gastos) },
            ]} />
        ) : grupo.texto === 'Capital' ? (
          <Banda etiqueta="Inversión del local registrada en el período" cifra={fmt(resumen.local)}
            detalle="Mobiliario, equipamiento y exhibidores. Consulta el detalle de capital y la mercancía por su origen."
            cuadritos={[{ etiqueta: 'Mercancía', valor: <Link to="/admin/lotes">Ver lotes</Link> }]} />
        ) : (
          <Banda etiqueta="Movimiento neto de la operación" cifra={fmt(resumen.quedo)}
            detalle="Entradas confirmadas menos salidas operativas registradas. La disponibilidad se verifica en Conciliación."
            cuadritos={[
              { etiqueta: 'Entradas confirmadas', valor: fmt(resumen.entro) },
              { etiqueta: 'Salidas operativas', valor: fmt(resumen.salio) },
              { etiqueta: 'Por verificar en el período', valor: <Link to="/venta/pedidos">{fmt(datos.contabilidad[`pendiente_${moneda}`])}</Link> },
            ]} />
        )
      ) : null}

      <div className="cuentas__controles">
        <label className="cuentas__fechas">Período
          <select aria-label="Período" value={personalizar ? 'fechas' : periodo.clave} onChange={(e) => cambiarPeriodo(e.target.value as ClavePeriodo)}>
            {PERIODOS.map((p) => <option key={p.clave} value={p.clave}>{p.texto}</option>)}
          </select>
        </label>
        <label className="cuentas__fechas">Moneda
          <select aria-label="Moneda" value={moneda} onChange={(e) => poner({ moneda: e.target.value })}>
            {MONEDAS.map((m) => <option key={m} value={m}>{NOMBRE_MONEDA[m]}</option>)}
          </select>
        </label>
        <button type="button" className="boton boton--secundario" onClick={() => void descargar()} disabled={exportando || !datos}>
          <Icono nombre="descargar" className="icono icono--sm" />
          {exportando ? 'Armando el Excel…' : 'Descargar Excel'}
        </button>
      </div>
      {personalizar ? (
        <form className="cuentas__fechas" onSubmit={(e) => { e.preventDefault(); poner({ periodo: 'fechas', ...fechas }); }}>
          <label>Desde <input type="date" required max={fechas.hasta || hoy} value={fechas.desde} onChange={(e) => setFechas((f) => ({ ...f, desde: e.target.value }))} /></label>
          <label>Hasta <input type="date" required min={fechas.desde} max={hoy} value={fechas.hasta} onChange={(e) => setFechas((f) => ({ ...f, hasta: e.target.value }))} /></label>
          <button type="submit" className="boton boton--secundario">Aplicar fechas</button>
        </form>
      ) : null}
      {errorExcel?.clave === clave ? <Aviso tono="error" titulo="No se descargó el Excel">{errorExcel.texto}</Aviso> : null}

      {parcial && c ? <p className="campo__pista">
        Hay {c.unidades_sin_costo} unidades con costo pendiente, {c.unidades_sin_empaque} con empaque pendiente,
        {' '}{c.equivalencias_pendientes} conversiones y {formatoDe('bcv')(c.extras_sin_costo_bcv)} en extras por conciliar.
      </p> : null}

      {datos ? (
        <div className="cuentas__parte" key={clave}>
          <nav className="selector-periodo cuentas__partes" aria-label={grupo.texto}>
            {grupo.partes.map((p) => (
              <button key={p.clave} type="button" aria-pressed={parte === p.clave} onClick={() => poner({ parte: p.clave })}>{p.texto}</button>
            ))}
            {grupo.texto === 'Resultados' ? <Link className="boton boton--secundario boton--pequeno" to="/admin/reportes">Reportes</Link> : null}
            {grupo.texto === 'Capital' ? <Link className="boton boton--secundario boton--pequeno" to="/admin/inversiones">Inversiones</Link> : null}
          </nav>
          {parte === 'dia' ? <>
            <section className="tarjeta cuentas__grafico" aria-labelledby="cuentas-grafico">
              <h2 id="cuentas-grafico">{largo ? 'Por mes' : 'Por día'} · Entradas y salidas · {NOMBRE_MONEDA[moneda]}</h2>
              <GraficoEntroSalio datos={grafico} formato={fmt} eje={celdaDe(moneda)} vacio="No hubo entradas ni salidas en este período." />
            </section>
            <Libro movs={datos.libro} moneda={moneda} hoy={hoy} desde={desde} hasta={hasta} alCambiar={recargar} vuelta={vuelta} />
          </> : null}
          {parte === 'mes' ? <Meses filas={datos.meses} libro={datos.libro} moneda={moneda} hoy={hoy} /> : null}
          {parte === 'pieza' ? <Piezas desde={desde} hasta={hasta} moneda={moneda} meses={datos.meses} /> : null}
          {parte === 'reinv' ? <Reinvertido flujo={datos.flujo} moneda={moneda} /> : null}
          {parte === 'local' ? <Local desde={desde} hasta={hasta} moneda={moneda} /> : null}
          {parte === 'conciliacion' ? <Conciliacion desde={desde} hasta={hasta} alCambiar={recargar} /> : null}
        </div>
      ) : null}
    </div>
  );
}
