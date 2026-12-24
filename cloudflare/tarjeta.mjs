/** URL pública de una foto del catálogo o logo, dentro del bucket fotos. */
export function urlLogo(supabaseUrl, logoPath) {
  if (!supabaseUrl || typeof logoPath !== 'string' || !logoPath || /[\\\x00-\x1f]/.test(logoPath)) return null;
  const partes = logoPath.split('/');
  if (partes.some((parte) => !parte || parte === '.' || parte === '..')) return null;
  return `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/fotos/${partes.map(encodeURIComponent).join('/')}`;
}

export const portadaLux = {
  marca: 'Lux by Emory',
  titulo: 'Lux by Emory | Joyas y regalos',
  descripcion: 'Descubre joyas, perfumes y accesorios. Compra por unidad, aparta o encuentra un regalo. Envíos a toda Venezuela.',
  imagen: 'https://luxbyemory.com/marca/og-catalogo-v2.jpg',
  alt: 'Joyería de Lux by Emory',
  ancho: 1200,
  alto: 630,
};

export function tarjetaDe(perfil, supabaseUrl) {
  if (!perfil?.catalogo_nombre) {
    return { titulo: 'Catálogo de joyas', descripcion: 'Este catálogo no está disponible.', imagen: null };
  }
  return {
    marca: perfil.catalogo_nombre,
    titulo: perfil.catalogo_nombre,
    descripcion: `Catálogo de ${perfil.catalogo_nombre}. Joyas Lux by Emory.`,
    imagen: urlLogo(supabaseUrl, perfil.logo_path),
    alt: perfil.catalogo_nombre,
  };
}

export function tarjetaDePieza(portada, pieza, supabaseUrl) {
  const imagen = urlLogo(supabaseUrl, pieza.foto_path) ?? urlLogo(supabaseUrl, pieza.foto_thumb_path);
  const nombre = pieza.variante && !pieza.nombre.toLowerCase().includes(pieza.variante.toLowerCase())
    ? `${pieza.nombre} · ${pieza.variante}`
    : pieza.nombre;
  return {
    ...portada,
    titulo: `${nombre} | ${portada.marca}`,
    descripcion: 'Consulta el precio vigente y las opciones disponibles en el catálogo.',
    ...(imagen ? { imagen, alt: nombre, ancho: null, alto: null } : {}),
  };
}

export function tarjetaPrivada(titulo) {
  return { titulo, descripcion: 'Abre el enlace para continuar.', imagen: null };
}
