import { dondeEstoy, usuarioValido } from '../src/lib/dominio.ts';
import { piezaDeRuta } from '../src/lib/pieza.ts';
import { portadaLux, tarjetaDe, tarjetaDePieza, tarjetaPrivada } from './tarjeta.mjs';

const SIN_INDICE = 'noindex, nofollow, noarchive';
const COLUMNAS = 'nombre,variante,foto_path,foto_thumb_path';

async function lecturaPublica(env, ruta, filtros) {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return null;
  try {
    const consulta = new URL(`/rest/v1/${ruta}`, env.SUPABASE_URL);
    consulta.search = new URLSearchParams(filtros).toString();
    const respuesta = await fetch(consulta, {
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
      },
      signal: AbortSignal.timeout(1800),
    });
    return respuesta.ok ? await respuesta.json() : null;
  } catch {
    return null;
  }
}

async function buscarPieza(env, usuario, id) {
  const filtros = { select: COLUMNAS, id: `eq.${id}`, limit: '1' };
  if (usuario) {
    return (await lecturaPublica(env, 'rpc/rv_catalogo_publico', { ...filtros, p_usuario: usuario }))?.[0];
  }
  const hojas = await Promise.all(['v_disponible_publico', 'v_proximamente'].map(
    (vista) => lecturaPublica(env, vista, filtros),
  ));
  return hojas[0]?.[0] ?? hojas[1]?.[0];
}

async function buscarCategoria(env, usuario, tipo) {
  if (!tipo || !/^[\p{L}\p{N} -]{1,50}$/u.test(tipo)) return null;
  const filtros = { select: 'categoria', categoria: `eq.${tipo}`, limit: '1' };
  const filas = usuario
    ? await lecturaPublica(env, 'rpc/rv_catalogo_publico', { ...filtros, p_usuario: usuario })
    : await lecturaPublica(env, 'v_disponible_publico', filtros);
  return filas?.[0]?.categoria ?? null;
}

function reescribir(respuesta, tarjeta, canonical, { conservaIconos, tienda, privada }) {
  const quitar = { element(e) { e.remove(); } };
  const atributo = (nombre, valor) => ({ element(e) { e.setAttribute(nombre, String(valor)); } });
  const meta = (valor) => valor ? atributo('content', valor) : quitar;
  const icono = tarjeta.logo ? { element(e) {
    e.setAttribute('href', tarjeta.logo);
    e.removeAttribute('type');
    e.removeAttribute('sizes');
  } } : quitar;
  const headers = new Headers(respuesta.headers);
  for (const nombre of ['etag', 'last-modified', 'content-length']) headers.delete(nombre);
  headers.set('Cache-Control', privada ? 'private, no-store' : 'no-cache');
  if (!canonical) headers.set('X-Robots-Tag', SIN_INDICE);
  if (privada) headers.set('Referrer-Policy', 'no-referrer');
  const html = new Response(respuesta.body, { status: respuesta.status, headers });
  return new HTMLRewriter()
    .on('title', { element(e) { e.setInnerContent(tarjeta.titulo); } })
    .on('meta[name="description"]', meta(tarjeta.descripcion))
    .on('meta[name="robots"]', canonical ? quitar : meta(SIN_INDICE))
    .on('meta[name="referrer"]', { element(e) { if (privada) e.setAttribute('content', 'no-referrer'); } })
    .on('link[rel="canonical"]', canonical ? atributo('href', canonical) : quitar)
    .on('meta[property="og:site_name"]', meta(tarjeta.marca))
    .on('meta[property="og:title"]', meta(tarjeta.titulo))
    .on('meta[property="og:description"]', meta(tarjeta.descripcion))
    .on('meta[property="og:url"]', meta(canonical))
    .on('meta[property="og:image"]', meta(tarjeta.imagen))
    .on('meta[property="og:image:alt"]', meta(tarjeta.imagen && tarjeta.alt))
    .on('meta[property="og:image:width"]', meta(tarjeta.ancho))
    .on('meta[property="og:image:height"]', meta(tarjeta.alto))
    .on('meta[name="twitter:card"]', meta(tarjeta.imagen && (tarjeta.ancho || tarjeta.imagen !== tarjeta.logo ? 'summary_large_image' : 'summary')))
    .on('link[rel="icon"],link[rel="apple-touch-icon"]', conservaIconos ? { element() {} } : icono)
    .on('script[type="application/ld+json"]', tienda ? { element() {} } : quitar)
    .transform(html);
}

function redireccionPublica(url, lugar, base) {
  if (!base) return null;
  const destino = new URL(url);
  if (url.hostname === `www.${base}`) destino.hostname = base;
  if (lugar.tipo === 'tienda') {
    if (/^\/publico\/?$/.test(url.pathname)) destino.pathname = '/';
    if (url.pathname === '/guia-revendedor/') destino.pathname = '/guia-revendedor';
    const usuario = /^\/r\/([a-z0-9-]+)\/?$/i.exec(url.pathname)?.[1]?.toLowerCase();
    if (usuario && usuarioValido(usuario)) {
      destino.hostname = `${usuario}.${base}`;
      destino.pathname = '/';
    }
  }
  if (destino.href === url.href) return null;
  destino.protocol = 'https:';
  return Response.redirect(destino.href, 308);
}

function archivoDeIndice(url, lugar, head) {
  const tienda = lugar.tipo === 'tienda';
  const revendedor = lugar.tipo === 'revendedor';
  const raiz = `https://${url.hostname}`;
  const robots = url.pathname === '/robots.txt';
  if (!robots && !tienda && !revendedor) return new Response(null, { status: 404 });
  // Se permite que los rastreadores lean el noindex de las rutas privadas.
  const texto = robots
    ? `User-agent: *\nAllow: /\n${tienda || revendedor ? `Sitemap: ${raiz}/sitemap.xml\n` : ''}`
    : `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`
      + `<url><loc>${raiz}/</loc></url>`
      + (tienda ? `<url><loc>${raiz}/guia-revendedor</loc></url>` : '')
      + '</urlset>\n';
  return new Response(head ? null : texto, {
    headers: { 'Content-Type': robots ? 'text/plain; charset=utf-8' : 'application/xml; charset=utf-8' },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') return env.ASSETS.fetch(request);
    const head = request.method === 'HEAD';
    const base = env.DOMINIO_BASE?.toLowerCase() || null;
    const lugar = dondeEstoy(url.hostname, base);
    const salto = redireccionPublica(url, lugar, base);
    if (salto) return salto;

    if (url.pathname === '/robots.txt' || url.pathname === '/sitemap.xml') {
      if (url.pathname === '/sitemap.xml' && lugar.tipo === 'revendedor') {
        const perfil = await lecturaPublica(env, 'rpc/rv_perfil_publico', { p_usuario: lugar.usuario });
        if (!perfil?.catalogo_nombre) return new Response(null, { status: 404 });
      }
      return archivoDeIndice(url, lugar, head);
    }

    const tienda = lugar.tipo === 'tienda';
    const revendedor = lugar.tipo === 'revendedor';
    const principal = url.pathname === '/';
    const guia = tienda && url.pathname === '/guia-revendedor';
    const esCatalogo = principal && (tienda || revendedor);
    const privada = !(esCatalogo || guia) || url.searchParams.has('paso');
    // La raíz es el asset del SPA. Pedirlo explícitamente sirve el mismo HTML
    // a navegadores, HEAD y rastreadores que no envían Sec-Fetch-Mode.
    const respuesta = await env.ASSETS.fetch(new Request(new URL('/', url), { method: request.method }));
    const canonica = new URL(url.pathname, `https://${url.hostname}`);
    let tarjeta = tarjetaPrivada('Lux by Emory');
    let indexar = !privada;
    let conservaIconos = tienda || lugar.tipo === 'entrar';

    if (privada) {
      const pedido = /^\/(reserva|apartado)(\/|$)/i.test(url.pathname) || (esCatalogo && url.searchParams.has('paso'));
      if (pedido) {
        tarjeta = tarjetaPrivada('Tu pedido');
        conservaIconos = false;
      } else if (lugar.tipo === 'entrar') tarjeta = tarjetaPrivada('Acceso del personal · Lux by Emory');
      else if (/^\/rv(\/|$)/i.test(url.pathname)) tarjeta = tarjetaPrivada('Panel del revendedor');
    } else if (guia) {
      tarjeta = { ...portadaLux, titulo: 'Guía para revendedores | Lux by Emory', descripcion: 'Conoce cómo vender con tu catálogo, administrar tus pedidos y pagarle a Lux.' };
    } else {
      const usuario = revendedor ? lugar.usuario : null;
      const id = piezaDeRuta(url.searchParams.get('pieza'));
      const tipo = url.searchParams.get('tipo');
      const [perfil, pieza, categoria] = await Promise.all([
        usuario ? lecturaPublica(env, 'rpc/rv_perfil_publico', { p_usuario: usuario }) : null,
        id ? buscarPieza(env, usuario, id) : null,
        !id && tipo ? buscarCategoria(env, usuario, tipo) : null,
      ]);
      tarjeta = usuario ? tarjetaDe(perfil, env.SUPABASE_URL) : portadaLux;
      const logo = usuario ? tarjeta.imagen : null;
      if (!tarjeta.marca) indexar = false;
      else if (pieza?.nombre) {
        canonica.searchParams.set('pieza', String(id));
        tarjeta = tarjetaDePieza(tarjeta, pieza, env.SUPABASE_URL);
      } else if (url.searchParams.has('pieza')) {
        tarjeta = { ...tarjeta, titulo: `Pieza no disponible | ${tarjeta.marca}` };
        indexar = false;
      } else if (categoria) {
        canonica.searchParams.set('tipo', categoria);
        tarjeta = { ...tarjeta, titulo: `${categoria[0].toLocaleUpperCase('es')}${categoria.slice(1)} | ${tarjeta.marca}` };
      }
      tarjeta = { ...tarjeta, logo };
    }

    const html = reescribir(respuesta, tarjeta, indexar ? canonica.href : null, {
      conservaIconos, tienda: tienda && esCatalogo && !privada && !url.searchParams.has('pieza'), privada,
    });
    if (head) {
      await html.body?.cancel();
      return new Response(null, { status: html.status, headers: html.headers });
    }
    return html;
  },
};
