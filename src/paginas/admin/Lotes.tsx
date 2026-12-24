import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase, mensajeDeError } from '../../lib/supabase';
import { Aviso, Ayuda, Campo, Cargando, Vacio } from '../../componentes/Piezas';
import { formatearBinance, formatearEntero, formatearFecha, formatearMonto, formatearTasa, leerCifra, previsualizarProrrateo } from '../../lib/dinero';
import type { LoteAdmin } from '../../lib/tipos';

const dos = (n: number) => String(n).padStart(2, '0');
/** Hoy en el reloj de quien carga el lote. toISOString() es UTC: desde las
    8 de la noche de Venezuela ya decía mañana. */
const HOY = () => { const d = new Date(); return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`; };

/** Un monto como se escribe aquí: "1.200" son mil doscientos. Vacío es cero. */
const monto = (texto: string) => (texto.trim() === '' ? 0 : leerCifra(texto, { cero: true }));
/** Una cifra guardada, con coma decimal, para volver a escribirla. */
const aCampo = (n: number) => String(n).replace('.', ',');

const MONTOS = [
  ['costo_mercancia_usd', 'Costo de mercancía'],
  ['costo_exhibidores_usd', 'Costo de exhibidores'],
  ['costo_flete_usd', 'Flete total'],
] as const;

const FORM_VACIO = {
  id: null as number | null,
  codigo: '',
  fecha_llegada: HOY(),
  tasa_binance_compra: '',
  costo_mercancia_usd: '',
  costo_exhibidores_usd: '',
  costo_flete_usd: '',
  piezas_mercancia: '',
  unidades_exhibidores: '',
  notas: '',
  /** Todavía no llega: lo que se cargue no se vende hasta liberarlo. */
  en_camino: false,
};

/**
 * Cada lote sella la tasa Binance del dia de compra y no se toca nunca mas:
 * es un hecho historico. Nunca recalcules el costo de un lote viejo con una
 * tasa nueva.
 *
 * Los exhibidores son inversion de tienda (CAPEX), no mercancia: su costo y su
 * parte del flete no se cargan jamas al costo de las joyas.
 */
export function Lotes() {
  const navegar = useNavigate();
  const [lotes, setLotes] = useState<LoteAdmin[]>([]);
  const [cargando, setCargando] = useState(true);
  const [formAbierto, setFormAbierto] = useState(false);
  const [form, setForm] = useState(FORM_VACIO);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [documento, setDocumento] = useState({ fecha: '', tasa: '', referencia: '' });
  const [documentando, setDocumentando] = useState(false);

  const recargar = useCallback(async () => {
    setCargando(true);
    const { data, error: err } = await supabase
      .from('v_lotes_admin')
      .select('id, codigo, fecha_llegada, tasa_binance_compra, costo_mercancia_usd, costo_exhibidores_usd, costo_flete_usd, piezas_mercancia, unidades_exhibidores, notas, flete_mercancia_usd, flete_exhibidores_usd, capex_total_usd, flete_por_unidad_usd, modelos_cargados, en_camino, liberado_en, liberado_por, piezas_esperadas, piezas_recibidas, tasa_bcv_compra, fecha_pago_compra, comprobante_compra')
      .order('fecha_llegada', { ascending: false });
    if (err) setError(mensajeDeError(err));
    setLotes((data as LoteAdmin[] | null) ?? []);
    setCargando(false);
  }, []);

  useEffect(() => { void recargar(); }, [recargar]);

  const vistaPrevia = useMemo(() => previsualizarProrrateo({
    costoMercanciaUsd: monto(form.costo_mercancia_usd) ?? 0,
    costoExhibidoresUsd: monto(form.costo_exhibidores_usd) ?? 0,
    costoFleteUsd: monto(form.costo_flete_usd) ?? 0,
    piezasMercancia: form.piezas_mercancia,
    unidadesExhibidores: form.unidades_exhibidores,
  }), [form]);

  // "En camino" se elige mientras el lote no tenga nada cargado. Con piezas
  // dentro, "ya llegó" es liberarlo (que revisa lo que vino), y a un lote
  // cuyas piezas ya se venden no se le pone "en camino". La base dice lo mismo.
  const loteEditado = form.id === null ? null : lotes.find((l) => l.id === form.id) ?? null;
  const puedeCambiarEstado = loteEditado === null
    || (loteEditado.liberado_en === null && loteEditado.modelos_cargados === 0 && loteEditado.piezas_esperadas === 0);

  function cambiar<K extends keyof typeof FORM_VACIO>(campo: K, valor: (typeof FORM_VACIO)[K]) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  function editar(l: LoteAdmin) {
    setFormAbierto(true);
    setDocumento({
      fecha: l.fecha_pago_compra ?? '',
      tasa: l.tasa_bcv_compra == null ? '' : aCampo(l.tasa_bcv_compra),
      referencia: l.comprobante_compra ?? '',
    });
    setForm({
      id: l.id,
      codigo: l.codigo,
      fecha_llegada: l.fecha_llegada,
      tasa_binance_compra: String(l.tasa_binance_compra),
      costo_mercancia_usd: aCampo(l.costo_mercancia_usd),
      costo_exhibidores_usd: aCampo(l.costo_exhibidores_usd),
      costo_flete_usd: aCampo(l.costo_flete_usd),
      piezas_mercancia: String(l.piezas_mercancia),
      unidades_exhibidores: String(l.unidades_exhibidores),
      notas: l.notas ?? '',
      en_camino: l.en_camino,
    });
    setExito(null);
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function documentar() {
    if (form.id === null || documentando) return;
    const tasa = leerCifra(documento.tasa);
    if (!documento.fecha || tasa === null || !documento.referencia.trim()) {
      setError('Indica la fecha, la tasa BCV y la referencia del pago.');
      return;
    }
    setDocumentando(true);
    setError(null);
    setExito(null);
    const { error: fallo } = await supabase.rpc('admin_documentar_compra_lote', {
      p_lote_id: form.id,
      p_fecha: documento.fecha,
      p_tasa_bcv: tasa,
      p_comprobante: documento.referencia.trim(),
    });
    setDocumentando(false);
    if (fallo) setError(mensajeDeError(fallo));
    else {
      setExito('Compra documentada.');
      await recargar();
    }
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setExito(null);
    /*
      Los montos como se escriben aquí. Eran campos numéricos leídos con
      Number(): "1.200" de flete eran 1,2 dólares, y como el flete se
      reparte entre las piezas, abarataba el costo de todo el lote.
    */
    const malos = MONTOS.filter(([campo]) => monto(form[campo]) === null).map(([, etiqueta]) => etiqueta);
    if (malos.length > 0) {
      setError(`${malos.join(', ')}: escribe solo el número, por ejemplo 1.200 o 85,50.`);
      return;
    }
    setGuardando(true);
    setError(null);

    const { data, error: err } = await supabase.rpc('admin_guardar_lote', {
      p_id: form.id,
      p_codigo: form.codigo,
      p_fecha_llegada: form.fecha_llegada,
      p_tasa_binance_compra: Number(form.tasa_binance_compra),
      p_costo_mercancia_usd: monto(form.costo_mercancia_usd),
      p_costo_exhibidores_usd: monto(form.costo_exhibidores_usd),
      p_costo_flete_usd: monto(form.costo_flete_usd),
      p_piezas_mercancia: Math.trunc(Number(form.piezas_mercancia || 0)),
      p_unidades_exhibidores: Math.trunc(Number(form.unidades_exhibidores || 0)),
      p_notas: form.notas || null,
      // Null: como esta. Con piezas cargadas el estado no se toca aqui:
      // "ya llego" es liberarlo, en la pantalla del lote.
      p_en_camino: puedeCambiarEstado ? form.en_camino : null,
    });

    if (err) setError(mensajeDeError(err));
    else if (!form.id && form.en_camino && typeof data === 'number') {
      // Lo siguiente es cargarle lo que trae: se va directo a su pantalla.
      navegar(`/admin/lotes/${data}`);
      return;
    } else {
      setExito(form.id ? 'Lote actualizado. Se recalculo el flete de sus modelos.' : 'Lote registrado con su tasa sellada.');
      setForm({ ...FORM_VACIO, fecha_llegada: HOY() });
      await recargar();
    }
    setGuardando(false);
  }

  return (
    <div className="pagina">
      <div className="encabezado-pagina">
        <div>
          <h1>Lotes</h1>
          <p>Cada lote sella la tasa Binance del día de compra. Ese costo queda congelado en dolares para siempre.</p>
        </div>
        <button type="button" className="boton" aria-expanded={formAbierto} aria-controls="form-lote"
          onClick={() => { setForm({ ...FORM_VACIO, fecha_llegada: HOY() }); setFormAbierto((v) => !v); }}>
          {formAbierto ? 'Cerrar formulario' : 'Registrar lote'}
        </button>
      </div>

      <Ayuda titulo="Qué es un lote y por qué importa tanto">
        <p>
          Un lote es una compra: lo que trajiste de una vez, con su flete y sus
          exhibidores. De aquí sale el costo de cada pieza, así que si esto
          está mal, todos los precios están mal.
        </p>
        <p>
          <strong>El flete se reparte por bulto</strong>, no por lo que vale
          cada pieza. Si vinieron 300 joyas y 20 exhibidores, son 320 bultos y
          cada uno paga lo mismo: al flete le da igual si la caja trae un
          collar caro o una pulsera barata.
        </p>
        <p>
          <strong>Los exhibidores no son mercancía.</strong> Su costo y su
          parte del flete van aparte, como inversion de tienda, y se recuperan
          poco a poco de la ganancia. Cargarselos a las joyas encareceria cada
          pieza por un mueble que no se vende.
        </p>
        <p>
          <strong>La tasa Binance se sella y no se toca.</strong> Es el precio
          real que pagaste ese día. Si se recalculara con la tasa de hoy, el
          costo de un lote viejo cambiaria solo y no sabrias cuanto ganaste de
          verdad.
        </p>
        <p>
          <strong>Un lote que todavía no llega</strong> se registra con
          {' '}"Todavía no ha llegado" y se le carga todo con tiempo: productos
          nuevos y más piezas de los que ya vendes. Nada de eso se vende ni
          cuenta en el inventario; las clientas ven lo nuevo como Próximamente.
          Cuando llegue, en <strong>Lo que viene</strong>, revisas lo que vino
          y lo liberas.
        </p>
      </Ayuda>


      {error ? <Aviso tono="error" titulo="No se pudo guardar el lote">{error}</Aviso> : null}
      {exito ? <Aviso tono="exito">{exito}</Aviso> : null}

      <div id="form-lote" hidden={!formAbierto}>
      {loteEditado ? (
        <section className="tarjeta" aria-labelledby="l-documento">
          <h2 id="l-documento">Pago de compra · {loteEditado.codigo}</h2>
          {loteEditado.comprobante_compra ? (
            <p>{loteEditado.fecha_pago_compra} · {loteEditado.comprobante_compra} · tasa BCV {aCampo(loteEditado.tasa_bcv_compra ?? 0)}</p>
          ) : (
            <>
              <div className="fila">
                <Campo etiqueta="Fecha efectiva" htmlFor="l-fecha-pago">
                  <input id="l-fecha-pago" type="date" value={documento.fecha} max={HOY()}
                    onChange={(e) => setDocumento({ ...documento, fecha: e.target.value })} />
                </Campo>
                <Campo etiqueta="Tasa BCV del pago" htmlFor="l-tasa-bcv">
                  <input id="l-tasa-bcv" inputMode="decimal" value={documento.tasa}
                    onChange={(e) => setDocumento({ ...documento, tasa: e.target.value })} />
                </Campo>
                <Campo etiqueta="Referencia del pago" htmlFor="l-comprobante">
                  <input id="l-comprobante" value={documento.referencia} maxLength={120}
                    onChange={(e) => setDocumento({ ...documento, referencia: e.target.value })} />
                </Campo>
              </div>
              <button type="button" className="boton boton--secundario" disabled={documentando}
                onClick={() => void documentar()}>{documentando ? 'Guardando' : 'Documentar compra'}</button>
            </>
          )}
        </section>
      ) : null}

      <form className="tarjeta" onSubmit={(e) => void guardar(e)}>
        <h2>{form.id ? `Editar lote ${form.codigo}` : 'Registrar lote'}</h2>
        <hr className="divisor" />

        <div className="fila">
          <Campo etiqueta="Código" htmlFor="l-codigo" pista="Si lo dejas vacío, el sistema lo genera.">
            <input id="l-codigo" value={form.codigo} onChange={(e) => cambiar('codigo', e.target.value)} maxLength={30} />
          </Campo>
          <Campo
            etiqueta={form.en_camino ? 'Llegada estimada' : 'Fecha de llegada'}
            htmlFor="l-fecha"
            pista={form.en_camino ? 'Al liberarlo, queda la fecha del día en que llegó.' : undefined}
          >
            <input id="l-fecha" type="date" required value={form.fecha_llegada} onChange={(e) => cambiar('fecha_llegada', e.target.value)} />
          </Campo>
          <Campo
            etiqueta="Tasa Binance de compra"
            htmlFor="l-tasa"
            pista={form.id ? 'Sellada: la tasa de un lote es historia y no se edita.' : 'Se sella al guardar y no se puede cambiar despues.'}
          >
            <input
              id="l-tasa" type="number" step="0.0001" min="0.0001" required
              disabled={form.id !== null}
              value={form.tasa_binance_compra}
              onChange={(e) => cambiar('tasa_binance_compra', e.target.value)}
            />
          </Campo>
        </div>

        <label className="casilla" htmlFor="l-camino">
          <input
            id="l-camino" type="checkbox"
            checked={form.en_camino}
            disabled={!puedeCambiarEstado}
            aria-describedby="l-camino-pista"
            onChange={(e) => cambiar('en_camino', e.target.checked)}
          />
          <span>Todavía no ha llegado</span>
        </label>
        <p className="campo__pista" id="l-camino-pista">
          {!puedeCambiarEstado && loteEditado?.en_camino
            ? 'Ya tiene piezas cargadas: para darlo por llegado, revísalo y libéralo en su pantalla.'
            : !puedeCambiarEstado
              ? 'Sus piezas ya se venden.'
              : 'Lo que cargues en este lote no se vende hasta que lo liberes. Las clientas lo ven en el catálogo como Próximamente.'}
        </p>

        <div className="fila">
          <Campo etiqueta="Costo de mercancía $" htmlFor="l-cm">
            <input id="l-cm" disabled={Boolean(loteEditado?.comprobante_compra)} type="text" inputMode="decimal" autoComplete="off" value={form.costo_mercancia_usd} onChange={(e) => cambiar('costo_mercancia_usd', e.target.value)} />
          </Campo>
          <Campo etiqueta="Costo de exhibidores $" htmlFor="l-ce" pista="Inversion de tienda. No entra al costo de las joyas.">
            <input id="l-ce" disabled={Boolean(loteEditado?.comprobante_compra)} type="text" inputMode="decimal" autoComplete="off" value={form.costo_exhibidores_usd} onChange={(e) => cambiar('costo_exhibidores_usd', e.target.value)} />
          </Campo>
          <Campo etiqueta="Flete total $" htmlFor="l-fl">
            <input id="l-fl" disabled={Boolean(loteEditado?.comprobante_compra)} type="text" inputMode="decimal" autoComplete="off" value={form.costo_flete_usd} onChange={(e) => cambiar('costo_flete_usd', e.target.value)} />
          </Campo>
        </div>

        <div className="fila">
          <Campo etiqueta="Piezas que vinieron" htmlFor="l-pm" pista="Todas las del envío (joyas, relojes, carteras, perfumes), aunque todavía no las hayas cargado.">
            <input id="l-pm" disabled={Boolean(loteEditado?.comprobante_compra)} type="number" step="1" min="0" value={form.piezas_mercancia} onChange={(e) => cambiar('piezas_mercancia', e.target.value)} />
          </Campo>
          <Campo etiqueta="Exhibidores que vinieron" htmlFor="l-pe" pista="También son bultos: pagan su parte del flete.">
            <input id="l-pe" disabled={Boolean(loteEditado?.comprobante_compra)} type="number" step="1" min="0" value={form.unidades_exhibidores} onChange={(e) => cambiar('unidades_exhibidores', e.target.value)} />
          </Campo>
        </div>

        <Campo etiqueta="Notas" htmlFor="l-notas">
          <textarea id="l-notas" value={form.notas} onChange={(e) => cambiar('notas', e.target.value)} />
        </Campo>

        <div className="panel">
          <span className="panel__titulo">Reparto del flete (previsualizacion)</span>
          <div className="rejilla rejilla--3">
            <div>
              <span className="dato__etiqueta">A mercancía</span>
              <div className="dato__valor">{formatearBinance(vistaPrevia.fleteMercanciaUsd)}</div>
            </div>
            <div>
              <span className="dato__etiqueta">A exhibidores</span>
              <div className="dato__valor">{formatearBinance(vistaPrevia.fleteExhibidoresUsd)}</div>
            </div>
            <div>
              <span className="dato__etiqueta">CAPEX de tienda</span>
              <div className="dato__valor">{formatearBinance(vistaPrevia.capexTiendaUsd)}</div>
            </div>
            <div>
              <span className="dato__etiqueta">Flete por bulto</span>
              <div className="cifra">{vistaPrevia.fletePorUnidadUsd === null ? '—' : formatearBinance(vistaPrevia.fletePorUnidadUsd, 4)}</div>
            </div>
          </div>
          <p className="campo__pista">
            El flete se divide entre todos los bultos: cada joya y cada exhibidor pagan lo mismo.
            La cifra que manda es la que calcula la base al guardar.
          </p>
        </div>

        <div className="acciones">
          <button type="submit" className="boton boton--confirmar" disabled={guardando}>
            {guardando ? 'Guardando' : form.id ? 'Guardar cambios' : form.en_camino ? 'Registrar y cargar lo que viene' : 'Registrar lote'}
          </button>
          {form.id ? (
            <button type="button" className="boton boton--secundario" onClick={() => { setForm({ ...FORM_VACIO, fecha_llegada: HOY() }); setFormAbierto(false); }}>
              Cancelar edicion
            </button>
          ) : null}
        </div>
      </form>
      </div>

      <h2 className="seccion-titulo">Lotes registrados</h2>

      {cargando ? <Cargando /> : lotes.length === 0 && !error ? (
        <Vacio titulo="Aún no hay lotes">
          <p>Registra el primero arriba. Sin lote, un modelo no puede repartir flete.</p>
        </Vacio>
      ) : (
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead>
              <tr>
                <th>Código y acciones</th>
                <th>Llegada</th>
                <th className="num">Tasa sellada</th>
                <th className="num">Mercancía · $ Binance</th>
                <th className="num">Flete a mercancía · $ Binance</th>
                <th className="num">Por bulto · $ Binance</th>
                <th className="num">Para la tienda · $ Binance</th>
                <th className="num">Modelos</th>
              </tr>
            </thead>
            <tbody>
              {lotes.map((l) => (
                <tr key={l.id}>
                  <td>
                    <div className="lote-estado"><span className="util">{l.codigo}</span>
                      <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => editar(l)}>Editar lote</button>
                    </div>
                    {/* El estado y el camino a lo que trae, junto al código: la
                        última columna queda fuera de la pantalla hasta que se
                        desliza la tabla. */}
                    {l.en_camino ? (
                      <div className="lote-estado">
                        <span className="etiqueta etiqueta--proxima">En camino</span>
                        <span className="celda-nota">llegan {formatearEntero(l.piezas_esperadas)}</span>
                        <Link className="boton boton--pequeno" to={`/admin/lotes/${l.id}`}>Lo que viene</Link>
                      </div>
                    ) : l.liberado_en ? (
                      <div className="lote-estado">
                        <span className="celda-nota">llegaron {formatearEntero(l.piezas_recibidas ?? 0)} de {formatearEntero(l.piezas_esperadas)}</span>
                        <Link className="boton boton--secundario boton--pequeno" to={`/admin/lotes/${l.id}`}>Lo que llegó</Link>
                      </div>
                    ) : null}
                  </td>
                  <td>
                    {formatearFecha(l.fecha_llegada)}
                    {l.en_camino ? <div className="celda-nota">estimada</div> : null}
                  </td>
                  <td className="num">{formatearTasa(l.tasa_binance_compra)}</td>
                  <td className="num">{formatearMonto(l.costo_mercancia_usd)}</td>
                  <td className="num">{formatearMonto(l.flete_mercancia_usd)}</td>
                  <td className="num">{l.flete_por_unidad_usd === null ? '—' : formatearMonto(l.flete_por_unidad_usd, 4)}</td>
                  <td className="num">{formatearMonto(l.capex_total_usd)}</td>
                  <td className="num">{l.modelos_cargados}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={8}>
                  Bultos del ultimo lote: {formatearEntero((lotes[0]?.piezas_mercancia ?? 0) + (lotes[0]?.unidades_exhibidores ?? 0))} ·
                  el CAPEX no se carga al costo de las joyas
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
