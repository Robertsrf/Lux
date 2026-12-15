import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { FichaPerfume } from '../lib/tipos';

/*
  La ficha olfativa de un perfume (#79), de `v_perfume_ficha` (pública: la
  leen el catálogo sin sesión y el panel del revendedor). Null sin ficha,
  sin el #79 o si falla: la pieza se enseña como cualquiera.

  Una vez por producto y visita: una lista con muchos perfumes (el
  Inventario, Precios del revendedor) no repite la petición.
*/

const cache = new Map<number, Promise<FichaPerfume | null>>();

function traer(familia: number): Promise<FichaPerfume | null> {
  let p = cache.get(familia);
  if (!p) {
    p = Promise.resolve(supabase.from('v_perfume_ficha').select('*').eq('familia', familia).maybeSingle())
      .then(({ data, error }) => (error ? null : (data as FichaPerfume | null)))
      .catch(() => null);
    cache.set(familia, p);
  }
  return p;
}

/** Olvida la ficha guardada de un producto: el formulario la acaba de cambiar. */
export function olvidarFichaPerfume(familia: number) {
  cache.delete(familia);
}

export function useFichaPerfume(familia: number | null): FichaPerfume | null {
  const [ficha, setFicha] = useState<FichaPerfume | null>(null);
  useEffect(() => {
    setFicha(null);
    if (familia === null) return;
    let vigente = true;
    void traer(familia).then((f) => { if (vigente) setFicha(f); });
    return () => { vigente = false; };
  }, [familia]);
  return ficha;
}
