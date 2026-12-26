import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, mensajeDeError } from '../../lib/supabase';
import { Aviso, Ayuda, Campo, Cargando, Vacio } from '../../componentes/Piezas';
import { Progreso } from '../../componentes/Progreso';
import { Banda } from '../../componentes/Banda';
import {
  formatearBcv, formatearBinance, formatearDecimal, formatearFecha, formatearPorcentaje, leerCifra,
} from '../../lib/dinero';
import type { Inversion, Recuperacion } from '../../lib/tipos';

const CATEGORIAS = ['mobiliario', 'exhibidor', 'equipo', 'local', 'otro'];

/** Cada inversión en la moneda en que se pagó. */
const enSuMoneda = (i: Inversion) => (i.moneda === 'real' ? formatearBinance(i.monto_usd) : formatearBcv(i.monto_usd));


export function Inversiones() {
  const [lista, setLista] = useState<Inversion[]>([]);
  const [rec, setRec] = useState<Recuperacion | null>(null);
  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState('mobiliario');
  const [monto, setMonto] = useState('');
  const [moneda, setMoneda] = useState<'bcv' | 'real'>('bcv');
  const [tasaBcv, setTasaBcv] = useState('');
  const [tasaBinance, setTasaBinance] = useState('');
  const [comprobante, setComprobante] = useState('');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    const [i, r] = await Promise.all([
      supabase.from('inversiones').select('*').order('fecha', { ascending: false }),
      supabase.from('v_recuperacion').select('*').maybeSingle(),
    ]);
    const fallo = i.error ?? r.error;
    setError(fallo ? mensajeDeError(fallo) : null);
    setLista((i.data as Inversion[] | null) ?? []);
    setRec((r.data as Recuperacion | null) ?? null);
    setCargando(false);
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  async function agregar(ev: React.FormEvent) {
    ev.preventDefault();
    setError(null);
    // Como se escribe aquí: "1.500" son mil quinientos. El campo era
    // numérico y el navegador leía 1,5: una vitrina de $1.500 se guardaba
    // en $1,50 y la barra de lo invertido mentía.
    const cifra = leerCifra(monto);
    if (cifra === null) { setError('Escribe cuánto costó, solo el número: por ejemplo 1.500 o 250,50.'); return; }
    const bcv = leerCifra(tasaBcv);
    const binance = leerCifra(tasaBinance);
    if ((tasaBcv || tasaBinance) && (!comprobante.trim() || (tasaBcv && bcv === null) || (tasaBinance && binance === null))) {
      setError('Revisa las tasas del pago y su referencia.');
      return;
    }
    const { error: err } = await supabase.from('inversiones').insert({
      nombre: nombre.trim(),
      categoria,
      monto_usd: cifra,
      moneda,
      tasa_bcv_pago: bcv,
      tasa_binance_pago: binance,
      comprobante_pago: comprobante.trim() || null,
      // Ninguna entra al precio (esquema-precio-esencial.sql): se pagan con la ganancia.
      amortizar_meses: null,
    });
    if (err) setError(mensajeDeError(err));
    else { setNombre(''); setMonto(''); setTasaBcv(''); setTasaBinance(''); setComprobante(''); await cargar(); }
  }

  async function borrar(inv: Inversion) {
    if (!window.confirm(`¿Quitar "${inv.nombre}" de las inversiones?`)) return;
    const { error: err } = await supabase.from('inversiones').delete().eq('id', inv.id);
    if (err) setError(mensajeDeError(err)); else await cargar();
  }

  if (cargando) return <Cargando texto="Calculando lo que ha vuelto" />;

  const sobra = rec ? Number(rec.ganancia_acumulada_usd) : 0;

  return (
    <div className="pagina pagina--angosta">
      <div className="encabezado-pagina">
        <div>
          <h1>Inversiones</h1>
          <p>Capital del local, mercancía y cuánto se ha recuperado.</p>
        </div>
      </div>

      {error ? <Aviso tono="error" titulo="Algo no cuadró">{error}</Aviso> : null}


      {rec ? (
        <Banda
          etiqueta="Resultado registrado acumulado"
          cifra={formatearBcv(sobra, 0).replace(/\s*BCV$/, '')}
          moneda="BCV"
          detalle={<>Contribución menos gastos operativos registrados. Consulta los pagos y aportes en <Link to="/admin/cuentas?parte=local">Dinero</Link>.</>}
          cuadritos={[
            { etiqueta: 'Mercancía vendida', valor: formatearPorcentaje(rec.mercancia_recuperada_pct, 0) },
            { etiqueta: 'Muebles y exhibidores', valor: formatearPorcentaje(rec.activos_recuperado_pct, 0) },
          ]}
        />
      ) : null}

      {rec ? (
        <div className="tarjeta">
          <h2>Recuperación de capital</h2>
          <hr className="divisor" />

          <div className="pila">
            <div>
              <Progreso
                titulo="Mercancía vendida, a lo que costó"
                pct={rec.mercancia_recuperada_pct}
                pie={`${formatearBinance(rec.mercancia_vendida_real_usd, 0)} vendidos de ${formatearBinance(rec.invertido_mercancia_real_usd, 0)}`}
              />
              <p className="campo__pista">
                En dólares Binance, como se compró. Es el costo de lo que salió vendido, cobrado o
                no: una venta a crédito o por verificar ya cuenta. Los cobros verificados están en Dinero.
              </p>
            </div>

            <dl className="panel">
              <dt>Valor físico con costo registrado</dt>
              <dd>{formatearBinance(rec.mercancia_en_vitrina_real_usd)} · {rec.piezas_fisicas_sin_costo ?? 0} piezas con costo pendiente</dd>
              <dt>Valor en camino con costo registrado</dt>
              <dd>{formatearBinance(rec.mercancia_en_camino_binance ?? 0)} · {rec.piezas_en_camino_sin_costo ?? 0} piezas con costo pendiente</dd>
              <dt>Saldo de lotes por conciliar</dt>
              <dd>{formatearBinance(rec.mercancia_por_conciliar_binance ?? 0)}</dd>
            </dl>
            <div>
              <Progreso
                titulo="Muebles y exhibidores"
                pct={rec.activos_recuperado_pct}
                pie={`${formatearBcv(Math.max(sobra, 0), 0)} de ${formatearBcv(rec.invertido_activos_usd, 0)}`}
              />
              <p className="campo__pista">
                En dólares BCV. Vuelven de lo que sobra después de pagar el día a día.
              </p>
            </div>
          </div>

          <div className="panel">
            <span className="panel__titulo">De dónde sale lo que ha vuelto</span>
            <ol className="cadena">
              <li>
                <span className="dato__etiqueta">Las ventas dejaron</span>
                <div className="dato__valor">{formatearBcv(rec.contribucion_acumulada_usd, 0)}</div>
                <div className="campo__pista">
                  en {rec.piezas_vendidas} piezas, después de la mercancía y el empaque
                </div>
              </li>
              <li>
                <span className="dato__etiqueta">Gastos operativos registrados</span>
                <div className="dato__valor">{formatearBcv(rec.gastos_operativos_acumulados_usd, 0)}</div>
                <div className="campo__pista">
                  {formatearDecimal(rec.meses_abierta)} meses de operación
                </div>
              </li>
              <li className="cadena__final">
                <span className="dato__etiqueta">Ha vuelto</span>
                <div className={sobra < 0 ? 'dato__valor dato__valor--grande negativo' : 'dato__valor dato__valor--grande'}>
                  {formatearBcv(sobra, 0)}
                </div>
                <div className="campo__pista">
                  {sobra < 0 ? 'todavía no alcanza para el día a día' : 'para pagar lo invertido'}
                </div>
              </li>
            </ol>
            <p className="campo__pista" style={{ marginTop: 'var(--e-3)' }}>
              {rec.equivalencias_pendientes ?? 0} partidas de inversión con equivalencias pendientes.
              {' '}{rec.piezas_vendidas_sin_costo ?? 0} piezas vendidas con costo pendiente y
              {' '}{rec.piezas_vendidas_sin_empaque ?? 0} con empaque pendiente.
            </p>
          </div>

          <p className="campo__pista" style={{ marginTop: 'var(--e-4)' }}>
            Invertido en total, al dólar de hoy: {formatearBcv(rec.invertido_total_usd, 0)}, todo
            llevado a dólares BCV con la brecha de hoy (si la brecha sube, esta cifra sube sola; el
            Las cuentas usan la tasa de cada día). Cuántas piezas vender al mes para cubrir los
            gastos está en <Link to="/admin/costos">Costos</Link>.
          </p>
        </div>
      ) : null}

      <Ayuda titulo="Cómo se paga una inversión">
        <p>
          <strong>Con la ganancia, no con el precio.</strong> Un mueble, un exhibidor o un equipo
          es inversión del local: no se le suma a cada joya. Se recupera de lo que sobra de las
          ventas después de pagar la mercancía, el alquiler, los sueldos y los servicios, y la barra
          de arriba te dice cuánto va. Así el precio lleva solo lo esencial. Si la barra no avanza,
          no es señal de subir precios: es señal de vender más o de revisar gastos.
        </p>
        <p>
          <strong>Dónde la pagaste importa.</strong> Si la compraste aquí en bolívares es un dólar
          BCV; si la trajiste de afuera es un dólar Binance y hay que convertirla. Son cantidades de
          dinero distintas.
        </p>
      </Ayuda>

      <h2 className="seccion-titulo">Agregar inversión</h2>

      <form className="tarjeta" onSubmit={(e) => void agregar(e)}>
        <div className="fila">
          <Campo etiqueta="Qué compraste" htmlFor="i-nombre" pista="Vitrina 1, mueble del mostrador, aire acondicionado...">
            <input id="i-nombre" required value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </Campo>
          <Campo etiqueta="Categoría" htmlFor="i-cat">
            <select id="i-cat" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              {CATEGORIAS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Dónde la pagaste" htmlFor="i-moneda">
            <select id="i-moneda" value={moneda} onChange={(e) => setMoneda(e.target.value as 'bcv' | 'real')}>
              <option value="bcv">Aquí, en bolívares · $ BCV</option>
              <option value="real">Afuera · $ Binance</option>
            </select>
          </Campo>
          <Campo etiqueta={moneda === 'real' ? 'Cuánto costó · $ Binance' : 'Cuánto costó · $ BCV'} htmlFor="i-monto">
            <input id="i-monto" type="text" inputMode="decimal" autoComplete="off" required value={monto} onChange={(e) => setMonto(e.target.value)} />
          </Campo>
        </div>

        <p className="campo__pista">
          No toca los precios: se paga con lo que sobra de las ventas, y la ves subir en la barra de arriba.
        </p>

        <div className="fila" style={{ marginTop: 'var(--e-4)' }}>
          <Campo etiqueta="Tasa BCV del pago" htmlFor="inv-tasa-bcv">
            <input id="inv-tasa-bcv" inputMode="decimal" value={tasaBcv} onChange={(e) => setTasaBcv(e.target.value)} />
          </Campo>
          <Campo etiqueta="Tasa Binance del pago" htmlFor="inv-tasa-binance">
            <input id="inv-tasa-binance" inputMode="decimal" value={tasaBinance} onChange={(e) => setTasaBinance(e.target.value)} />
          </Campo>
          <Campo etiqueta="Referencia del pago" htmlFor="inv-comprobante">
            <input id="inv-comprobante" value={comprobante} onChange={(e) => setComprobante(e.target.value)} maxLength={120} />
          </Campo>
        </div>

        <div className="acciones">
          <button type="submit" className="boton">Agregar</button>
        </div>
      </form>

      <h2 className="seccion-titulo">Lo que llevas invertido</h2>

      {lista.length === 0 ? (
        <Vacio titulo="Aún no has anotado ninguna inversión">
          <p>Agrega las vitrinas, los muebles y los equipos. Los exhibidores que vinieron en los lotes ya se cuentan solos.</p>
        </Vacio>
      ) : (
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead>
              <tr>
                <th>Qué</th><th>Categoría</th><th className="num">Costó</th>
                <th>Cómo se paga</th><th>Fecha</th><th></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((i) => (
                <tr key={i.id}>
                  <td className="celda-nombre">{i.nombre}</td>
                  <td className="util">{i.categoria}</td>
                  {/* Cada fila en su moneda: aquí la columna mezcla las dos a
                      propósito, así que la etiqueta va en la cifra y no en la
                      cabecera. */}
                  <td className="num">{enSuMoneda(i)}</td>
                  {/* Desde esquema-precio-esencial.sql ninguna entra al precio,
                      tampoco las que se cargaron "al precio" antes. */}
                  <td><span className="etiqueta">Con la ganancia</span></td>
                  <td>{formatearFecha(i.fecha)}</td>
                  <td>
                    <button type="button" className="boton boton--peligro boton--pequeno" onClick={() => void borrar(i)}>
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
