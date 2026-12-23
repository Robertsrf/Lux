import { useState } from 'react';
import { supabase, mensajeDeError } from '../../lib/supabase';
import { Aviso, Campo } from '../../componentes/Piezas';
import { Icono } from '../../componentes/Iconos';
import { olvidarTipos, useTiposProducto } from '../../hooks/useTiposProducto';
import { claveDeCampo } from '../../lib/tiposProducto';
import type { CampoTipo, TipoCampo, TipoProducto } from '../../lib/tiposProducto';

const ETIQUETA_TIPO: Record<TipoCampo, string> = {
  texto: 'Texto corto',
  numero: 'Número (con unidad opcional)',
  opcion: 'Elegir una opción',
  varias: 'Elegir varias opciones',
  si_no: 'Sí / No',
};

interface CampoBorrador {
  clave: string;
  nombre: string;
  tipo: TipoCampo;
  unidad: string;
  opcionesTexto: string;
  destacado: boolean;
}

const aBorrador = (c: CampoTipo): CampoBorrador => ({
  clave: c.clave,
  nombre: c.nombre,
  tipo: c.tipo,
  unidad: c.unidad ?? '',
  opcionesTexto: (c.opciones ?? []).join(', '),
  destacado: Boolean(c.destacado),
});

/**
 * Administración → Mercancía → Tipos de producto (#83):
 * Permite crear rubros nuevos (Lentes, Gorras, Carteras...) y editar las
 * características que se preguntan al cargar productos de cada tipo.
 */
export function TiposProducto() {
  const tipos = useTiposProducto();
  const [editando, setEditando] = useState<string | null>(null); // clave o '__nuevo'
  const [singular, setSingular] = useState('');
  const [plural, setPlural] = useState('');
  const [conDescuento, setConDescuento] = useState(false);
  const [materiales, setMateriales] = useState('');
  const [campos, setCampos] = useState<CampoBorrador[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  function abrirNuevo() {
    setEditando('__nuevo');
    setSingular('');
    setPlural('');
    setConDescuento(false);
    setMateriales('');
    setCampos([{ clave: 'marca', nombre: 'Marca', tipo: 'texto', unidad: '', opcionesTexto: '', destacado: true }]);
    setError(null);
    setAviso(null);
  }

  function abrirEditar(t: TipoProducto) {
    setEditando(t.clave);
    setSingular(t.singular);
    setPlural(t.plural);
    setConDescuento(t.con_descuento);
    setMateriales(t.materiales ?? '');
    setCampos(t.campos.map(aBorrador));
    setError(null);
    setAviso(null);
  }

  function agregarCampo() {
    const usadas = campos.map((c) => c.clave);
    const clave = claveDeCampo('Característica', usadas);
    setCampos((prev) => [...prev, { clave, nombre: '', tipo: 'texto', unidad: '', opcionesTexto: '', destacado: false }]);
  }

  function actualizarCampo(idx: number, cambio: Partial<CampoBorrador>) {
    setCampos((prev) => prev.map((c, i) => {
      if (i !== idx) return c;
      const sig = { ...c, ...cambio };
      if (cambio.nombre !== undefined && editando === '__nuevo') {
        const otras = prev.filter((_, j) => j !== idx).map((x) => x.clave);
        sig.clave = claveDeCampo(cambio.nombre || 'campo', otras);
      }
      return sig;
    }));
  }

  function moverCampo(idx: number, dir: -1 | 1) {
    const dest = idx + dir;
    if (dest < 0 || dest >= campos.length) return;
    setCampos((prev) => {
      const copia = [...prev];
      const [item] = copia.splice(idx, 1);
      copia.splice(dest, 0, item!);
      return copia;
    });
  }

  async function guardar() {
    setError(null);
    setAviso(null);
    const usadas: string[] = [];
    const payload: CampoTipo[] = campos.map((c) => {
      const clave = c.clave && !usadas.includes(c.clave) ? c.clave : claveDeCampo(c.nombre || 'campo', usadas);
      usadas.push(clave);
      const opciones = c.opcionesTexto.split(',').map((o) => o.trim()).filter(Boolean);
      return {
        clave,
        nombre: c.nombre.trim(),
        tipo: c.tipo,
        ...(c.unidad.trim() ? { unidad: c.unidad.trim() } : {}),
        ...(c.tipo === 'opcion' || c.tipo === 'varias' ? { opciones } : {}),
        ...(c.destacado ? { destacado: true } : {}),
      };
    });

    setGuardando(true);
    const { data, error: err } = await supabase.rpc('admin_guardar_tipo', {
      p_clave: editando === '__nuevo' ? null : editando,
      p_singular: singular,
      p_plural: plural,
      p_con_descuento: editando === 'joya' ? true : conDescuento,
      p_materiales: editando === 'joya' ? null : (materiales.trim() || null),
      p_campos: payload,
    });
    setGuardando(false);
    if (err) { setError(mensajeDeError(err)); return; }
    olvidarTipos();
    setEditando(null);
    setAviso(`Tipo "${plural.trim()}" guardado (${data as string}).`);
  }

  async function borrar(t: TipoProducto) {
    if (!window.confirm(`¿Borrar el tipo "${t.plural}"? Solo se puede si no tiene productos cargados.`)) return;
    setError(null);
    setAviso(null);
    const { error: err } = await supabase.rpc('admin_borrar_tipo', { p_clave: t.clave });
    if (err) { setError(mensajeDeError(err)); return; }
    olvidarTipos();
    setAviso(`Tipo "${t.plural}" borrado.`);
  }

  return (
    <div className="pagina pagina--angosta">
      <div className="encabezado-pagina">
        <div>
          <h1>Tipos de producto</h1>
          <p>Cada rubro define las características que se llenan al cargarlo y que ve la clienta en el catálogo.</p>
        </div>
        {editando === null ? (
          <button type="button" className="boton boton--confirmar" onClick={abrirNuevo}>
            <Icono nombre="agregar" className="icono icono--sm" /> Nuevo tipo
          </button>
        ) : null}
      </div>

      {error ? <Aviso tono="error" titulo="No se pudo guardar">{error}</Aviso> : null}
      {aviso ? <Aviso tono="exito">{aviso}</Aviso> : null}

      {editando !== null ? (
        <form className="tarjeta pila" onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
          <h2>{editando === '__nuevo' ? 'Nuevo tipo de producto' : `Editar ${plural || editando}`}</h2>
          <hr className="divisor" />

          <div className="fila">
            <Campo etiqueta="Nombre en singular" htmlFor="tp-sing" pista="Ejemplo: Lente, Gorra, Reloj.">
              <input id="tp-sing" required value={singular} onChange={(e) => setSingular(e.target.value)} />
            </Campo>
            <Campo etiqueta="Nombre en plural" htmlFor="tp-plur" pista="Cómo sale en el catálogo: Lentes, Gorras, Relojes.">
              <input id="tp-plur" required value={plural} onChange={(e) => setPlural(e.target.value)} />
            </Campo>
          </div>

          {editando !== 'joya' ? (
            <>
              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
                <input type="checkbox" checked={conDescuento} onChange={(e) => setConDescuento(e.target.checked)} />
                <span>Entra en el descuento por cantidad (6, 12, 20 piezas) y ofertas automáticas</span>
              </label>
              <Campo
                etiqueta="Materiales (opcional)"
                htmlFor="tp-mat"
                pista="Se muestra en la ficha pública de este tipo. Déjalo vacío si cada producto lo dice en sus características."
              >
                <textarea id="tp-mat" rows={2} value={materiales} onChange={(e) => setMateriales(e.target.value)} />
              </Campo>
            </>
          ) : (
            <p className="campo__pista">Las joyas siempre entran en el descuento por cantidad y usan los materiales de Textos.</p>
          )}

          <div>
            <h3 style={{ marginBottom: '8px' }}>Características que se preguntan</h3>
            <div className="pila">
              {campos.map((c, idx) => (
                <div key={`${idx}-${c.clave}`} className="panel" style={{ display: 'grid', gap: '10px' }}>
                  <div className="fila">
                    <Campo etiqueta="Nombre visible" htmlFor={`c-nom-${idx}`}>
                      <input
                        id={`c-nom-${idx}`}
                        required
                        placeholder="Marca, Tamaño de caja, Resistencia al agua…"
                        value={c.nombre}
                        onChange={(e) => actualizarCampo(idx, { nombre: e.target.value })}
                      />
                    </Campo>
                    <Campo etiqueta="Tipo de dato" htmlFor={`c-tip-${idx}`}>
                      <select
                        id={`c-tip-${idx}`}
                        value={c.tipo}
                        onChange={(e) => actualizarCampo(idx, { tipo: e.target.value as TipoCampo })}
                      >
                        {Object.entries(ETIQUETA_TIPO).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                      </select>
                    </Campo>
                  </div>

                  {c.tipo === 'opcion' || c.tipo === 'varias' ? (
                    <Campo
                      etiqueta="Opciones (separadas por coma)"
                      htmlFor={`c-opc-${idx}`}
                      pista="Ejemplo: Cuarzo, Automático, Digital"
                    >
                      <input
                        id={`c-opc-${idx}`}
                        required
                        value={c.opcionesTexto}
                        onChange={(e) => actualizarCampo(idx, { opcionesTexto: e.target.value })}
                      />
                    </Campo>
                  ) : null}

                  <div className="fila" style={{ alignItems: 'end' }}>
                    {c.tipo === 'numero' || c.tipo === 'texto' ? (
                      <Campo etiqueta="Unidad (opcional)" htmlFor={`c-uni-${idx}`} pista="Ej: mm, ml, cm">
                        <input id={`c-uni-${idx}`} maxLength={10} value={c.unidad} onChange={(e) => actualizarCampo(idx, { unidad: e.target.value })} />
                      </Campo>
                    ) : <div />}

                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', minHeight: '42px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={c.destacado}
                        onChange={(e) => actualizarCampo(idx, { destacado: e.target.checked })}
                      />
                      <span>Destacar arriba del nombre (ej. Marca)</span>
                    </label>
                  </div>

                  <div className="acciones acciones--sueltas">
                    <button type="button" className="boton boton--secundario boton--pequeno" disabled={idx === 0} onClick={() => moverCampo(idx, -1)}>Subir</button>
                    <button type="button" className="boton boton--secundario boton--pequeno" disabled={idx === campos.length - 1} onClick={() => moverCampo(idx, 1)}>Bajar</button>
                    <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => setCampos((p) => p.filter((_, j) => j !== idx))}>Quitar</button>
                  </div>
                </div>
              ))}
            </div>
            <div className="acciones acciones--sueltas" style={{ marginTop: '12px' }}>
              <button type="button" className="boton boton--secundario" onClick={agregarCampo}>
                <Icono nombre="agregar" className="icono icono--sm" /> Agregar característica
              </button>
            </div>
          </div>

          <div className="acciones">
            <button type="submit" className="boton boton--confirmar" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar tipo'}
            </button>
            <button type="button" className="boton boton--secundario" onClick={() => setEditando(null)}>Cancelar</button>
          </div>
        </form>
      ) : (
        <div className="pila">
          {tipos.map((t) => (
            <article key={t.clave} className="tarjeta" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ marginBottom: '4px' }}>{t.plural} <span className="campo__pista" style={{ fontWeight: 400 }}>({t.clave})</span></h2>
                <p className="campo__pista">
                  {t.con_descuento ? 'Con descuento por cantidad y ofertas' : 'Precio fijo de etiqueta'}
                  {t.campos.length > 0 ? ` · ${t.campos.length} características (${t.campos.map((c) => c.nombre).join(', ')})` : ' · Sin campos adicionales'}
                </p>
              </div>
              <div className="acciones acciones--sueltas">
                <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => abrirEditar(t)}>Editar</button>
                {t.clave !== 'joya' && t.clave !== 'perfume' ? (
                  <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => void borrar(t)}>Borrar</button>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
