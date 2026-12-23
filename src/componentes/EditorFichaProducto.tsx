import { useEffect, useRef, useState } from 'react';
import { supabase, mensajeDeError } from '../lib/supabase';
import { Campo } from './Piezas';
import { procesarFoto, subirFoto, urlPublicaFoto } from '../lib/fotos';
import type { FotoProcesada } from '../lib/fotos';
import {
  destacadoDe, juntar, MARCAS_RELOJ_SUGERIDAS, partesDe, resumenCortoDe,
} from '../lib/tiposProducto';
import type { CampoTipo, FotoFicha, TipoProducto } from '../lib/tiposProducto';
import { olvidarFichaProducto, useFichaProducto } from '../hooks/useTiposProducto';
import { formatearBcv, formatearBs } from '../lib/dinero';
import type { Familia } from '../lib/familias';
import type { PiezaTarjeta } from '../paginas/publico/caras/Tarjeta';
import '../estilos/publico.css';

interface FotoExtra {
  clave: string;
  /** Ruta ya guardada en Storage, o null si aún falta subirla al guardar el producto. */
  guardada: FotoFicha | null;
  nueva: FotoProcesada | null;
  previa: string | null;
}

/**
 * Editor visual vivo (#83) dentro de FormularioModelo:
 * 1. Pregunta las características del tipo elegido (Reloj, Cartera, Perfume, etc.)
 *    con botones rápidos para marcas frecuentes (Poedagar, Pagani Design...).
 * 2. Permite cargar hasta 8 fotos adicionales del producto.
 * 3. Muestra al lado la vista previa en vivo de la tarjeta real del catálogo
 *    mientras el dueño escribe.
 */
export function EditorFichaProducto({
  tipo,
  familia,
  nombre,
  variante,
  variantesNota,
  precioBs,
  precioBcv,
  fotoPrincipal,
  registrar,
}: {
  tipo: TipoProducto;
  familia: number | null;
  nombre: string;
  variante: string;
  variantesNota: string;
  precioBs: number | null;
  precioBcv: number | null;
  fotoPrincipal: string | null;
  registrar: (fn: ((fam: number, carpeta: string) => Promise<void>) | null) => void;
}) {
  const fichaActual = useFichaProducto(familia);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [descripcion, setDescripcion] = useState('');
  const [fotosExtra, setFotosExtra] = useState<FotoExtra[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [errorFoto, setErrorFoto] = useState<string | null>(null);
  const cargadaDe = useRef<number | null>(null);
  const inputFotos = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!fichaActual || cargadaDe.current === fichaActual.familia) return;
    cargadaDe.current = fichaActual.familia;
    setValores(fichaActual.valores ?? {});
    setDescripcion(fichaActual.descripcion ?? '');
    setFotosExtra((fichaActual.fotos ?? []).map((f, i) => ({
      clave: `g-${i}-${f.foto_path}`,
      guardada: f,
      nueva: null,
      previa: urlPublicaFoto(f.foto_thumb_path ?? f.foto_path),
    })));
  }, [fichaActual]);

  const valoresRef = useRef(valores);
  const descRef = useRef(descripcion);
  const fotosRef = useRef(fotosExtra);
  valoresRef.current = valores;
  descRef.current = descripcion;
  fotosRef.current = fotosExtra;

  useEffect(() => {
    const tieneAlgo = tipo.campos.length > 0 || fotosExtra.length > 0 || descripcion.trim() !== '';
    if (!tieneAlgo) { registrar(null); return; }
    registrar(async (fam: number, carpeta: string) => {
      const subidas: FotoFicha[] = [];
      for (const f of fotosRef.current.slice(0, 8)) {
        if (f.guardada) {
          subidas.push(f.guardada);
        } else if (f.nueva) {
          const res = await subirFoto(`${carpeta}-extra`, f.nueva);
          if (res.foto_path && res.foto_thumb_path) {
            subidas.push({ foto_path: res.foto_path, foto_thumb_path: res.foto_thumb_path });
          }
        }
      }
      const { error: err } = await supabase.rpc('admin_guardar_ficha_producto', {
        p_familia: fam,
        p_descripcion: descRef.current.trim() || null,
        p_valores: valoresRef.current,
        p_fotos: subidas,
      });
      if (err) throw new Error(mensajeDeError(err));
      olvidarFichaProducto();
    });
    return () => registrar(null);
  }, [tipo.clave, tipo.campos.length, fotosExtra.length, descripcion, registrar]);

  function fijarValor(clave: string, valor: string) {
    setValores((v) => ({ ...v, [clave]: valor }));
  }

  function alternarMultiple(clave: string, opcion: string) {
    const actuales = partesDe(valores[clave]);
    const sig = actuales.includes(opcion) ? actuales.filter((x) => x !== opcion) : [...actuales, opcion];
    fijarValor(clave, juntar(sig));
  }

  async function agregarFotos(lista: FileList | null) {
    if (!lista || lista.length === 0) return;
    setErrorFoto(null);
    setSubiendo(true);
    try {
      const libres = Math.max(0, 8 - fotosExtra.length);
      const elegidas = [...lista].slice(0, libres);
      const nuevas: FotoExtra[] = [];
      for (const arch of elegidas) {
        const proc = await procesarFoto(arch);
        nuevas.push({
          clave: `n-${Date.now()}-${Math.random()}`,
          guardada: null,
          nueva: proc,
          previa: URL.createObjectURL(proc.grande),
        });
      }
      setFotosExtra((prev) => [...prev, ...nuevas]);
    } catch (e) {
      setErrorFoto(e instanceof Error ? e.message : 'No se pudo procesar una foto.');
    } finally {
      setSubiendo(false);
    }
  }

  // Vista previa en vivo con la misma Tarjeta real del catálogo.
  const marcaPrevia = destacadoDe(tipo, valores);
  const resumenPrevia = resumenCortoDe(tipo, valores);
  const sing = tipo.singular.toLowerCase();
  const nombreDefecto = `${/(?:a|ón|cion|ción)$/i.test(sing) ? 'Nueva' : 'Nuevo'} ${sing}`;
  const familiaPrevia: Familia<PiezaTarjeta> = {
    clave: familia ?? 0,
    cabeza: {
      id: 0,
      familia: familia ?? 0,
      nombre: nombre.trim() || nombreDefecto,
      categoria: tipo.clave,
      variante: variante.trim() || null,
      variantes_nota: variantesNota.trim() || null,
      foto_path: null,
      foto_thumb_path: null,
      precio_bs: precioBs,
      precio_usd: precioBcv,
    },
    variantes: [{
      id: 0,
      familia: familia ?? 0,
      nombre: nombre.trim() || nombreDefecto,
      categoria: tipo.clave,
      variante: variante.trim() || null,
      variantes_nota: variantesNota.trim() || null,
      foto_path: null,
      foto_thumb_path: null,
      precio_bs: precioBs,
      precio_usd: precioBcv,
    }],
  };

  return (
    <div className="tarjeta">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '8px' }}>
        <h2>Ficha de {tipo.singular.toLowerCase()} y vista previa</h2>
        <span className="campo__pista">
          {tipo.con_descuento ? 'Entra en tramos de joyería' : 'Precio fijo de etiqueta (sin tramos)'}
        </span>
      </div>
      <hr className="divisor" />

      <div className="editor-vivo">
        <div className="pila">
          {tipo.campos.map((c: CampoTipo) => {
            const val = valores[c.clave] ?? '';
            if (c.tipo === 'opcion') {
              return (
                <div key={c.clave}>
                  <span className="campo__etiqueta">{c.nombre}</span>
                  <div className="ficha-chips">
                    {(c.opciones ?? []).map((op) => (
                      <button
                        key={op}
                        type="button"
                        aria-pressed={val === op}
                        onClick={() => fijarValor(c.clave, val === op ? '' : op)}
                      >
                        {op}
                      </button>
                    ))}
                  </div>
                </div>
              );
            }
            if (c.tipo === 'varias') {
              const seleccionadas = partesDe(val);
              return (
                <div key={c.clave}>
                  <span className="campo__etiqueta">{c.nombre}</span>
                  <div className="ficha-chips">
                    {(c.opciones ?? []).map((op) => (
                      <button
                        key={op}
                        type="button"
                        aria-pressed={seleccionadas.includes(op)}
                        onClick={() => alternarMultiple(c.clave, op)}
                      >
                        {op}
                      </button>
                    ))}
                  </div>
                </div>
              );
            }
            if (c.tipo === 'si_no') {
              return (
                <div key={c.clave}>
                  <span className="campo__etiqueta">{c.nombre}</span>
                  <div className="ficha-chips">
                    {([['si', 'Sí'], ['no', 'No']] as const).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={val === k}
                        onClick={() => fijarValor(c.clave, val === k ? '' : k)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              );
            }
            const esMarcaReloj = tipo.clave === 'reloj' && c.clave === 'marca';
            return (
              <div key={c.clave}>
                <Campo
                  etiqueta={c.unidad ? `${c.nombre} (${c.unidad})` : c.nombre}
                  htmlFor={`ficha-${c.clave}`}
                >
                  <input
                    id={`ficha-${c.clave}`}
                    type={c.tipo === 'numero' ? 'text' : 'text'}
                    inputMode={c.tipo === 'numero' ? 'decimal' : undefined}
                    maxLength={160}
                    value={val}
                    onChange={(e) => fijarValor(c.clave, e.target.value)}
                  />
                </Campo>
                {esMarcaReloj ? (
                  <div className="ficha-chips">
                    {MARCAS_RELOJ_SUGERIDAS.map((m) => (
                      <button key={m} type="button" aria-pressed={val === m} onClick={() => fijarValor(c.clave, m)}>
                        {m}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}

          {tipo.clave !== 'perfume' ? (
            <Campo
              etiqueta="Descripción para la clienta (opcional)"
              htmlFor="ficha-desc"
              pista="Sale en la ficha del producto, debajo del precio."
            >
              <textarea id="ficha-desc" rows={2} maxLength={1200} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
            </Campo>
          ) : null}

          <div>
            <span className="campo__etiqueta">Fotos adicionales ({fotosExtra.length}/8)</span>
            <div className="ficha-fotos__fila">
              <input
                ref={inputFotos}
                id="ficha-fotos"
                type="file"
                accept="image/*"
                multiple
                hidden
                disabled={subiendo || fotosExtra.length >= 8}
                onChange={(e) => { void agregarFotos(e.target.files); e.target.value = ''; }}
              />
              <button
                type="button"
                className="boton boton--secundario boton--pequeno"
                disabled={subiendo || fotosExtra.length >= 8}
                onClick={() => inputFotos.current?.click()}
              >
                {subiendo ? 'Procesando…' : fotosExtra.length >= 8 ? 'Máximo alcanzado' : 'Agregar fotos'}
              </button>
              <span className="campo__pista">Galería deslizable en la página del producto.</span>
            </div>
            {errorFoto ? <p className="campo__error" role="alert">{errorFoto}</p> : null}
            {fotosExtra.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
                {fotosExtra.map((f, i) => (
                  <div key={f.clave} style={{ position: 'relative', width: '64px' }}>
                    {f.previa ? <img src={f.previa} alt={`Extra ${i + 1}`} style={{ width: '64px', height: '80px', objectFit: 'cover', borderRadius: '6px', display: 'block' }} /> : null}
                    <button
                      type="button"
                      className="boton boton--secundario boton--pequeno"
                      style={{ width: '100%', minHeight: '28px', padding: '0 4px', marginTop: '4px', fontSize: '11px' }}
                      onClick={() => setFotosExtra((prev) => prev.filter((x) => x.clave !== f.clave))}
                    >
                      Quitar
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <aside className="editor-vivo__previa" aria-label="Vista previa en el catálogo">
          <span className="campo__pista" style={{ display: 'block', marginBottom: '8px' }}>Así lo ve la clienta</span>
          <div className="editor-vivo__tarjeta">
            {/* Reutilizamos la tarjeta real en apariencia sin duplicar estilos */}
            <div className="pub-tarjeta pub-tarjeta--rejilla" style={{ pointerEvents: 'none' }}>
              <div className="pub-tarjeta__caja">
                <div className="pub-tarjeta__ver">
                  {fotoPrincipal
                    ? <img className="pub-tarjeta__foto" src={fotoPrincipal} alt="" />
                    : <span className="pub-tarjeta__foto" />}
                </div>
              </div>
              <div className="pub-tarjeta__cuerpo">
                {marcaPrevia ? <p className="pub-tarjeta__marca">{marcaPrevia}</p> : null}
                <h3 className="pub-tarjeta__nombre">{familiaPrevia.cabeza.nombre}</h3>
                {resumenPrevia ? <p className="pub-tarjeta__medidas">{resumenPrevia}</p> : null}
                <p className="pub-tarjeta__precio">
                  <span className="pub-precio">{formatearBs(precioBs)}</span>
                  <span className="pub-tarjeta__sep pub-secundario"> · </span>
                  <span className="pub-precio pub-secundario">{formatearBcv(precioBcv)}</span>
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
