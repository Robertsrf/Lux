import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { TIPOS_DE_ARRANQUE } from '../lib/tiposProducto';
import type { AcordeResumen, FichaProducto, TipoProducto } from '../lib/tiposProducto';

/*
  Los tipos de producto, las fichas (#83) y el resumen de acordes de perfumes
  (#79), leídos de vistas públicas. Se piden una vez por visita: los usan el
  catálogo, el Mostrador, la vitrina, el PDF y el Inventario.
*/

let pedidos: Promise<TipoProducto[]> | null = null;
let versionFichas = 0;
const oyentesTipos = new Set<() => void>();
const oyentesFichas = new Set<() => void>();

function traerTipos(): Promise<TipoProducto[]> {
  pedidos ??= Promise.resolve(supabase.from('v_tipos_producto').select('*').order('orden'))
    .then(({ data, error }) => {
      if (error || !data || data.length === 0) throw error ?? new Error('sin tipos');
      return data as TipoProducto[];
    })
    .catch(() => { pedidos = null; return TIPOS_DE_ARRANQUE; });
  return pedidos;
}

/** Olvida los tipos y avisa a las pantallas vivas: la pantalla Tipos acaba de cambiar uno. */
export function olvidarTipos() {
  pedidos = null;
  for (const fn of oyentesTipos) fn();
}

/** Avisa que cambió la ficha de un producto, para refrescar tarjetas y vista de detalle. */
export function olvidarFichaProducto() {
  versionFichas += 1;
  for (const fn of oyentesFichas) fn();
}

export function useTiposProducto(): TipoProducto[] {
  const [tipos, setTipos] = useState(TIPOS_DE_ARRANQUE);
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    const recargar = () => setVuelta((n) => n + 1);
    oyentesTipos.add(recargar);
    return () => { oyentesTipos.delete(recargar); };
  }, []);
  useEffect(() => {
    let vivo = true;
    void traerTipos().then((t) => { if (vivo) setTipos(t); });
    return () => { vivo = false; };
  }, [vuelta]);
  return tipos;
}

/** La ficha completa de un producto, o null si no tiene (o si falla: el producto se enseña igual). */
export function useFichaProducto(familia: number | null): FichaProducto | null {
  const [ficha, setFicha] = useState<FichaProducto | null>(null);
  const [vuelta, setVuelta] = useState(versionFichas);
  useEffect(() => {
    const recargar = () => setVuelta(versionFichas);
    oyentesFichas.add(recargar);
    return () => { oyentesFichas.delete(recargar); };
  }, []);
  useEffect(() => {
    setFicha(null);
    if (familia === null) return;
    let vivo = true;
    void (async () => {
      const { data, error } = await supabase.from('v_producto_ficha').select('*').eq('familia', familia).maybeSingle();
      if (vivo && !error) setFicha(data as FichaProducto | null);
    })();
    return () => { vivo = false; };
  }, [familia, vuelta]);
  return ficha;
}

/** Las características de todos los productos que las tienen, para las tarjetas y la búsqueda. */
export function useValoresDeFichas(activo = true): Map<number, Record<string, string>> {
  const [valores, setValores] = useState<Map<number, Record<string, string>>>(new Map());
  const [vuelta, setVuelta] = useState(versionFichas);
  useEffect(() => {
    const recargar = () => setVuelta(versionFichas);
    oyentesFichas.add(recargar);
    return () => { oyentesFichas.delete(recargar); };
  }, []);
  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    void (async () => {
      const { data, error } = await supabase.from('v_producto_ficha').select('familia, valores').neq('valores', '{}').limit(1000);
      if (vivo && !error) {
        setValores(new Map(((data as Pick<FichaProducto, 'familia' | 'valores'>[] | null) ?? []).map((f) => [f.familia, f.valores])));
      }
    })();
    return () => { vivo = false; };
  }, [vuelta, activo]);
  return valores;
}

let pedidosAcordes: Promise<Map<number, AcordeResumen[]>> | null = null;

/**
 * Los 3 acordes principales (con su color) de cada perfume que ya tiene ficha
 * olfativa (#79), en una sola lectura ligera. Así los perfumes existentes se
 * ven con identidad de perfumería en la tarjeta sin tener que reeditarlos.
 */
export function useAcordesDePerfumes(activo = true): Map<number, AcordeResumen[]> {
  const [acordes, setAcordes] = useState<Map<number, AcordeResumen[]>>(new Map());
  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    pedidosAcordes ??= Promise.resolve(
      supabase.from('v_perfume_ficha').select('familia, acordes').limit(500),
    ).then(({ data, error }) => {
      if (error || !data) throw error ?? new Error('sin acordes');
      const mapa = new Map<number, AcordeResumen[]>();
      for (const fila of data as { familia: number; acordes: AcordeResumen[] | null }[]) {
        if (Array.isArray(fila.acordes) && fila.acordes.length > 0) {
          mapa.set(fila.familia, fila.acordes.slice(0, 3));
        }
      }
      return mapa;
    }).catch(() => {
      pedidosAcordes = null;
      return new Map<number, AcordeResumen[]>();
    });
    void pedidosAcordes.then((m) => { if (vivo) setAcordes(m); });
    return () => { vivo = false; };
  }, [activo]);
  return acordes;
}
