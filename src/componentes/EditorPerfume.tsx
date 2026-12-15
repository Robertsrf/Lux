import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, mensajeDeError } from '../lib/supabase';
import { guardarFotoNota, urlPublicaFoto } from '../lib/fotos';
import {
  claveNota, leerFragrantica, letraSobre, NIVELES, DURACIONES, ESTELAS, ESTACIONES, MOMENTOS,
} from '../lib/perfumes';
import type {
  AcordeBiblioteca, Duracion, Estacion, Estela, FichaPerfume, Momento, NivelNota, NotaBiblioteca,
} from '../lib/tipos';
import { Aviso, Campo } from './Piezas';
import { Icono } from './Iconos';
import { olvidarFichaPerfume } from '../hooks/useFichaPerfume';

/**
 * La ficha olfativa de un perfume (#79), en su formulario: acordes, notas
 * por nivel, perfil y descripción. Se llena pegando lo copiado de
 * fragrantica.es o eligiendo de la biblioteca, que crece con el uso. Sin el
 * #79 no sale.
 *
 * Vive DENTRO del formulario del producto desde que se elige "perfume"
 * (pedido del dueño del 15/12/2026: "no tener que guardar e ir a editar"):
 * con `registrar`, el formulario recibe la función que guarda la ficha y la
 * llama después de guardar el producto, con su familia (la de un producto
 * nuevo es su id). Sin `registrar`, la ficha lleva su propio botón.
 */

const NEUTRO = '#8c8577';

interface AcordeEnPantalla { clave: string; nombre: string; id: number | null; color: string; colorGuardado: string | null }
interface NotaEnPantalla { clave: string; nombre: string; nivel: NivelNota; id: number | null; thumb: string | null }

interface Perfil { duracion: Duracion | ''; estela: Estela | ''; estaciones: Estacion[]; momento: Momento[] }
const PERFIL_VACIO: Perfil = { duracion: '', estela: '', estaciones: [], momento: [] };

const ORDEN_NIVEL: Record<NivelNota, number> = { salida: 0, corazon: 1, fondo: 2, general: 3 };
const ordenarNotas = (n: NotaEnPantalla[]) => [...n].sort((a, b) => ORDEN_NIVEL[a.nivel] - ORDEN_NIVEL[b.nivel]);

function foto(n: { thumb: string | null }) {
  return urlPublicaFoto(n.thumb);
}

function Inicial({ nombre, color }: { nombre: string; color: string }) {
  return (
    <span className="perfume-editor__inicial" style={{ background: color, color: letraSobre(color) ?? '#1f4045' }} aria-hidden="true">
      {nombre.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function EditorPerfume({ familia, registrar }: {
  familia: number | null;
  registrar?: (guardar: ((familia: number) => Promise<void>) | null) => void;
}) {
  const [disponible, setDisponible] = useState(true);
  const [bibNotas, setBibNotas] = useState<NotaBiblioteca[]>([]);
  const [bibAcordes, setBibAcordes] = useState<AcordeBiblioteca[]>([]);
  const [acordes, setAcordes] = useState<AcordeEnPantalla[]>([]);
  const [notas, setNotas] = useState<NotaEnPantalla[]>([]);
  const [perfil, setPerfil] = useState<Perfil>(PERFIL_VACIO);
  const [descripcion, setDescripcion] = useState('');
  const [guardada, setGuardada] = useState('');
  const [pegado, setPegado] = useState('');
  const [buscaNota, setBuscaNota] = useState('');
  const [nivelNuevo, setNivelNuevo] = useState<NivelNota>('salida');
  const [buscaAcorde, setBuscaAcorde] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const foto0 = (clave: string) => bibNotas.find((n) => n.clave === clave)?.foto_thumb_path ?? null;
  const huella = (a: AcordeEnPantalla[], n: NotaEnPantalla[], p: Perfil, d: string) =>
    JSON.stringify([a.map((x) => [x.clave, x.color]), ordenarNotas(n).map((x) => [x.clave, x.nivel]), p, d.trim()]);

  useEffect(() => {
    let vigente = true;
    void (async () => {
      const [f, bn, ba] = await Promise.all([
        familia === null ? Promise.resolve({ data: null, error: null })
          : supabase.from('v_perfume_ficha').select('*').eq('familia', familia).maybeSingle(),
        supabase.from('v_perfume_notas').select('*').order('nombre'),
        supabase.from('v_perfume_acordes').select('*').order('nombre'),
      ]);
      if (!vigente) return;
      if (f.error || bn.error || ba.error) { setDisponible(false); return; }
      const notasBib = (bn.data as NotaBiblioteca[] | null) ?? [];
      const acordesBib = (ba.data as AcordeBiblioteca[] | null) ?? [];
      setBibNotas(notasBib);
      setBibAcordes(acordesBib);
      const ficha = f.data as FichaPerfume | null;
      if (!ficha) { setGuardada(huella([], [], PERFIL_VACIO, '')); return; }
      const a = ficha.acordes.map((x) => {
        const b = acordesBib.find((y) => y.clave === claveNota(x.nombre));
        return { clave: claveNota(x.nombre), nombre: x.nombre, id: b?.id ?? null, color: x.color, colorGuardado: x.color };
      });
      const n = ficha.notas.map((x) => ({
        clave: claveNota(x.nombre), nombre: x.nombre, nivel: x.nivel,
        id: notasBib.find((y) => y.clave === claveNota(x.nombre))?.id ?? null, thumb: x.foto_thumb_path,
      }));
      const p: Perfil = { duracion: ficha.duracion ?? '', estela: ficha.estela ?? '', estaciones: ficha.estaciones, momento: ficha.momento };
      setAcordes(a); setNotas(n); setPerfil(p); setDescripcion(ficha.descripcion ?? '');
      setGuardada(huella(a, n, p, ficha.descripcion ?? ''));
    })();
    return () => { vigente = false; };
    // huella es pura y no cambia: solo depende de la familia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [familia]);

  const notasHalladas = useMemo(() => {
    const t = claveNota(buscaNota);
    if (t.length < 2) return [];
    return bibNotas.filter((n) => n.clave.includes(t) && !notas.some((x) => x.clave === n.clave && x.nivel === nivelNuevo)).slice(0, 8);
  }, [buscaNota, bibNotas, notas, nivelNuevo]);
  const acordesHallados = useMemo(() => {
    const t = claveNota(buscaAcorde);
    if (t.length < 2) return [];
    return bibAcordes.filter((a) => a.clave.includes(t) && !acordes.some((x) => x.clave === a.clave)).slice(0, 8);
  }, [buscaAcorde, bibAcordes, acordes]);

  const sinGuardar = guardada !== '' && huella(acordes, notas, perfil, descripcion) !== guardada;

  // El formulario guarda la ficha con el producto, solo si cambió algo.
  useEffect(() => {
    registrar?.(disponible && sinGuardar ? (f: number) => guardarEn(f) : null);
  });

  if (!disponible) return null;
  const colorPrimero = acordes[0]?.color ?? NEUTRO;

  function deBibliotecaAcorde(nombre: string): AcordeEnPantalla {
    const clave = claveNota(nombre);
    const b = bibAcordes.find((a) => a.clave === clave);
    return b ? { clave, nombre: b.nombre, id: b.id, color: b.color, colorGuardado: b.color }
      : { clave, nombre: nombre.trim(), id: null, color: NEUTRO, colorGuardado: null };
  }
  function deBibliotecaNota(nombre: string, nivel: NivelNota): NotaEnPantalla {
    const clave = claveNota(nombre);
    const b = bibNotas.find((n) => n.clave === clave);
    return b ? { clave, nombre: b.nombre, nivel, id: b.id, thumb: b.foto_thumb_path }
      : { clave, nombre: nombre.trim(), nivel, id: null, thumb: null };
  }

  function leerPegado() {
    setAviso(null);
    const r = leerFragrantica(pegado);
    if ('error' in r) { setError(r.error); return; }
    setError(null);
    setAcordes(r.acordes.map(deBibliotecaAcorde));
    setNotas(r.notas.map((n) => deBibliotecaNota(n.nombre, n.nivel)));
    setPegado('');
    const nuevas = r.notas.filter((n) => !bibNotas.some((b) => b.clave === claveNota(n.nombre))).length;
    setAviso(`Leí ${r.acordes.length} acordes y ${r.notas.length} notas${nuevas ? `; ${nuevas} son nuevas y esperan su foto` : ''}. Revísalo y guarda.`);
  }

  function moverAcorde(i: number, paso: -1 | 1) {
    setAcordes((l) => {
      const j = i + paso;
      if (j < 0 || j >= l.length) return l;
      const c = [...l];
      [c[i], c[j]] = [c[j]!, c[i]!];
      return c;
    });
  }

  async function ponerFoto(n: NotaEnPantalla, archivo: File | undefined) {
    if (!archivo) return;
    setSubiendo(n.clave + n.nivel);
    setError(null);
    try {
      const { id, ...rutas } = await guardarFotoNota(n, archivo);
      setNotas((l) => l.map((x) => (x.clave === n.clave ? { ...x, id, thumb: rutas.foto_thumb_path } : x)));
      setBibNotas((l) => [...l.filter((x) => x.clave !== n.clave),
        { id, nombre: n.nombre, clave: n.clave, foto_path: rutas.foto_path, foto_thumb_path: rutas.foto_thumb_path }]);
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setSubiendo(null);
    }
  }

  /** Guarda la ficha en esa familia. Lanza el error: lo dice quien la llama. */
  async function guardarEn(destino: number) {
      const listos: AcordeEnPantalla[] = [];
      for (const a of acordes) {
        if (a.id !== null && a.color === a.colorGuardado) { listos.push(a); continue; }
        const { data, error: err } = await supabase.rpc('admin_guardar_acorde', {
          p_id: a.id, p_nombre: a.id === null ? a.nombre : null, p_color: a.color,
        });
        if (err) throw err;
        listos.push({ ...a, id: data as number, colorGuardado: a.color });
      }
      const notasListas: NotaEnPantalla[] = [];
      for (const n of ordenarNotas(notas)) {
        if (n.id !== null) { notasListas.push(n); continue; }
        const ya = notasListas.find((x) => x.clave === n.clave && x.id !== null);
        if (ya) { notasListas.push({ ...n, id: ya.id }); continue; }
        const { data, error: err } = await supabase.rpc('admin_guardar_nota', {
          p_id: null, p_nombre: n.nombre, p_foto_path: null, p_foto_thumb_path: null,
        });
        if (err) throw err;
        notasListas.push({ ...n, id: data as number });
      }
      const { error: err } = await supabase.rpc('admin_guardar_ficha_perfume', {
        p_familia: destino,
        p_descripcion: descripcion.trim() || null,
        p_perfil: {
          duracion: perfil.duracion || null, estela: perfil.estela || null,
          estaciones: perfil.estaciones, momento: perfil.momento,
        },
        p_acordes: listos.map((a) => a.id),
        p_notas: notasListas.map((n) => ({ nota_id: n.id, nivel: n.nivel })),
      });
      if (err) throw err;
      setAcordes(listos);
      setNotas(notasListas);
      setBibAcordes((b) => [...b.filter((x) => !listos.some((a) => a.clave === x.clave)),
        ...listos.map((a) => ({ id: a.id!, nombre: a.nombre, clave: a.clave, color: a.color }))]);
      setBibNotas((b) => [...b.filter((x) => !notasListas.some((n) => n.clave === x.clave)),
        ...notasListas.map((n) => ({ id: n.id!, nombre: n.nombre, clave: n.clave, foto_path: null, foto_thumb_path: n.thumb }))]);
      setGuardada(huella(listos, notasListas, perfil, descripcion));
      olvidarFichaPerfume(destino);
  }

  async function guardar() {
    if (familia === null) return;
    setGuardando(true);
    setError(null);
    setAviso(null);
    try {
      await guardarEn(familia);
      setAviso('Ficha guardada. Ya sale en el catálogo.');
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  }

  function alternar<T extends string>(lista: T[], valor: T): T[] {
    return lista.includes(valor) ? lista.filter((x) => x !== valor) : [...lista, valor];
  }

  const niveles = NIVELES.filter((nv) => nv.valor !== 'general' || notas.some((n) => n.nivel === 'general'));

  return (
    <section className="tarjeta perfume-editor" aria-labelledby="perfume-titulo">
      <h2 id="perfume-titulo">Ficha del perfume</h2>
      <hr className="divisor" />
      <p className="campo__pista">
        Lo que sale en el catálogo al abrir este perfume: sus acordes, sus notas con su foto, su
        perfil y su descripción. La comparten todas sus medidas. Las fotos de las notas se
        completan también en <Link to="/admin/notas">Notas de perfumes</Link>.
      </p>

      <h3 className="perfume-editor__sub">Pegar desde Fragrantica</h3>
      <Campo
        etiqueta="Lo que copiaste de fragrantica.es"
        htmlFor="perfume-pegar"
        pista="Abre el perfume en fragrantica.es (en español), copia desde «Acordes principales» hasta el final de la pirámide y pégalo aquí. Solo se toman los nombres."
      >
        <textarea id="perfume-pegar" rows={5} value={pegado} onChange={(e) => setPegado(e.target.value)} />
      </Campo>
      <div className="acciones acciones--sueltas">
        <button type="button" className="boton boton--secundario" disabled={pegado.trim() === ''} onClick={leerPegado}>
          Leer lo pegado
        </button>
      </div>

      <h3 className="perfume-editor__sub">Acordes</h3>
      <p className="campo__pista">En orden: el primero es el que más se siente.</p>
      {acordes.length > 0 ? (
        <ol className="perfume-editor__lista">
          {acordes.map((a, i) => (
            <li key={a.clave} className="perfume-editor__fila">
              <input
                type="color" className="perfume-editor__color" value={a.color}
                aria-label={`Color de ${a.nombre}`}
                onChange={(e) => { const c = e.target.value.toLowerCase(); setAcordes((l) => l.map((x) => (x.clave === a.clave ? { ...x, color: c } : x))); }}
              />
              <span className="perfume-editor__nombre">
                {a.nombre}{a.id === null ? <span className="perfume-editor__nueva"> · nuevo</span> : null}
              </span>
              <span className="perfume-editor__botones">
                <button type="button" className="boton boton--secundario boton--pequeno" disabled={i === 0} onClick={() => moverAcorde(i, -1)} aria-label={`Subir ${a.nombre}`}>Subir</button>
                <button type="button" className="boton boton--secundario boton--pequeno" disabled={i === acordes.length - 1} onClick={() => moverAcorde(i, 1)} aria-label={`Bajar ${a.nombre}`}>Bajar</button>
                <button type="button" className="boton boton--secundario boton--pequeno boton--icono" aria-label={`Quitar ${a.nombre}`} title={`Quitar ${a.nombre}`}
                  onClick={() => setAcordes((l) => l.filter((x) => x.clave !== a.clave))}>
                  <Icono nombre="quitar" className="icono icono--sm" />
                </button>
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      <Campo etiqueta="Agregar un acorde" htmlFor="perfume-acorde" pista="Frutal, amaderado, dulce...">
        <input id="perfume-acorde" value={buscaAcorde} maxLength={30} autoComplete="off" onChange={(e) => setBuscaAcorde(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
      </Campo>
      {buscaAcorde.trim().length >= 2 ? (
        <ul className="perfume-editor__ofrecidos">
          {acordesHallados.map((a) => (
            <li key={a.id}>
              <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => { setAcordes((l) => [...l, deBibliotecaAcorde(a.nombre)]); setBuscaAcorde(''); }}>
                <span className="perfume-editor__punto" style={{ background: a.color }} aria-hidden="true" />{a.nombre}
              </button>
            </li>
          ))}
          {!bibAcordes.some((a) => a.clave === claveNota(buscaAcorde)) && !acordes.some((a) => a.clave === claveNota(buscaAcorde)) ? (
            <li>
              <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => { setAcordes((l) => [...l, deBibliotecaAcorde(buscaAcorde)]); setBuscaAcorde(''); }}>
                <Icono nombre="agregar" className="icono icono--sm" />Crear «{buscaAcorde.trim()}»
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}

      <h3 className="perfume-editor__sub">Notas</h3>
      {niveles.map((nv) => {
        const deNivel = notas.filter((n) => n.nivel === nv.valor);
        if (deNivel.length === 0) return null;
        return (
          <div key={nv.valor} className="perfume-editor__nivel">
            <p className="perfume-editor__etiqueta">{nv.texto}</p>
            <ul className="perfume-editor__lista">
              {deNivel.map((n) => {
                const url = foto(n) ?? urlPublicaFoto(foto0(n.clave));
                const idArchivo = `perfume-foto-${n.nivel}-${n.clave.replace(/\W/g, '_')}`;
                return (
                  <li key={n.nivel + n.clave} className="perfume-editor__fila">
                    {url ? <img src={url} alt="" className="perfume-editor__foto" /> : <Inicial nombre={n.nombre} color={colorPrimero} />}
                    <span className="perfume-editor__nombre">
                      {n.nombre}{n.id === null ? <span className="perfume-editor__nueva"> · nueva</span> : null}
                      {!url ? <span className="perfume-editor__nueva"> · sin foto</span> : null}
                    </span>
                    <span className="perfume-editor__botones">
                      <label className="boton boton--secundario boton--pequeno" htmlFor={idArchivo}>
                        {subiendo === n.clave + n.nivel ? 'Subiendo' : url ? 'Cambiar foto' : 'Poner foto'}
                      </label>
                      <input id={idArchivo} type="file" accept="image/*" className="visualmente-oculto"
                        disabled={subiendo !== null} onChange={(e) => void ponerFoto(n, e.target.files?.[0])} />
                      <select aria-label={`Nivel de ${n.nombre}`} className="perfume-editor__select" value={n.nivel}
                        onChange={(e) => { const v = e.target.value as NivelNota; setNotas((l) => l.map((x) => (x === n ? { ...x, nivel: v } : x))); }}>
                        {NIVELES.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
                      </select>
                      <button type="button" className="boton boton--secundario boton--pequeno boton--icono" aria-label={`Quitar ${n.nombre}`} title={`Quitar ${n.nombre}`}
                        onClick={() => setNotas((l) => l.filter((x) => x !== n))}>
                        <Icono nombre="quitar" className="icono icono--sm" />
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      <div className="perfume-editor__agregar">
        <Campo etiqueta="Agregar una nota" htmlFor="perfume-nota" pista="Bergamota, vainilla, jazmín...">
          <input id="perfume-nota" value={buscaNota} maxLength={40} autoComplete="off" onChange={(e) => setBuscaNota(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
        </Campo>
        <Campo etiqueta="En" htmlFor="perfume-nivel">
          <select id="perfume-nivel" value={nivelNuevo} onChange={(e) => setNivelNuevo(e.target.value as NivelNota)}>
            {NIVELES.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
          </select>
        </Campo>
      </div>
      {buscaNota.trim().length >= 2 ? (
        <ul className="perfume-editor__ofrecidos">
          {notasHalladas.map((n) => (
            <li key={n.id}>
              <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => { setNotas((l) => [...l, deBibliotecaNota(n.nombre, nivelNuevo)]); setBuscaNota(''); }}>
                {n.nombre}
              </button>
            </li>
          ))}
          {!bibNotas.some((n) => n.clave === claveNota(buscaNota)) && !notas.some((n) => n.clave === claveNota(buscaNota) && n.nivel === nivelNuevo) ? (
            <li>
              <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => { setNotas((l) => [...l, deBibliotecaNota(buscaNota, nivelNuevo)]); setBuscaNota(''); }}>
                <Icono nombre="agregar" className="icono icono--sm" />Crear «{buscaNota.trim()}»
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}

      <h3 className="perfume-editor__sub">Perfil</h3>
      <div className="perfume-editor__perfil">
        <Campo etiqueta="Duración" htmlFor="perfume-duracion">
          <select id="perfume-duracion" value={perfil.duracion} onChange={(e) => setPerfil((p) => ({ ...p, duracion: e.target.value as Duracion | '' }))}>
            <option value="">Sin decir</option>
            {(Object.keys(DURACIONES) as Duracion[]).map((d) => <option key={d} value={d}>{DURACIONES[d]}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Estela" htmlFor="perfume-estela" pista="Cuánto se siente alrededor.">
          <select id="perfume-estela" value={perfil.estela} onChange={(e) => setPerfil((p) => ({ ...p, estela: e.target.value as Estela | '' }))}>
            <option value="">Sin decir</option>
            {(Object.keys(ESTELAS) as Estela[]).map((d) => <option key={d} value={d}>{ESTELAS[d]}</option>)}
          </select>
        </Campo>
      </div>
      <fieldset className="perfume-editor__casillas">
        <legend>Estaciones</legend>
        {(Object.keys(ESTACIONES) as Estacion[]).map((e) => (
          <label key={e} className="casilla">
            <input type="checkbox" checked={perfil.estaciones.includes(e)} onChange={() => setPerfil((p) => ({ ...p, estaciones: alternar(p.estaciones, e) }))} />
            <span>{ESTACIONES[e]}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="perfume-editor__casillas">
        <legend>Momento</legend>
        {(Object.keys(MOMENTOS) as Momento[]).map((m) => (
          <label key={m} className="casilla">
            <input type="checkbox" checked={perfil.momento.includes(m)} onChange={() => setPerfil((p) => ({ ...p, momento: alternar(p.momento, m) }))} />
            <span>{MOMENTOS[m]}</span>
          </label>
        ))}
      </fieldset>

      <Campo etiqueta="Descripción" htmlFor="perfume-descripcion" pista="Cómo huele, con tus palabras. Hasta 1.200 letras.">
        <textarea id="perfume-descripcion" rows={4} maxLength={1200} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
      </Campo>

      {error ? <Aviso tono="error" titulo="No se pudo">{error}</Aviso> : null}
      {aviso ? <Aviso tono={sinGuardar ? 'neutro' : 'exito'}>{aviso}</Aviso> : null}

      {registrar ? (
        <p className="campo__pista">La ficha se guarda con el perfume, con el botón de abajo.</p>
      ) : (
        <div className="acciones acciones--sueltas">
          <button type="button" className="boton" disabled={guardando || !sinGuardar} onClick={() => void guardar()}>
            {guardando ? 'Guardando' : 'Guardar la ficha'}
          </button>
          {sinGuardar ? <span className="campo__pista">Sin guardar</span> : null}
        </div>
      )}
    </section>
  );
}
