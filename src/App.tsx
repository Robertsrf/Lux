import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { conMarcaDeTienda, destinoDeRuta } from './lib/dominio';
import { direcciones, lugarActual } from './lib/direccion';
import { ProveedorSesion, useSesion } from './hooks/useSesion';
import { RutaProtegida } from './componentes/RutaProtegida';
import { Cargando, LimiteDeError } from './componentes/Piezas';

/*
  QUE VIAJA JUNTO Y QUE VIAJA APARTE

  Quien abre el catálogo público en `luxbyemory.com` (normalmente desde
  WhatsApp con datos móviles) SOLO descarga el catálogo público y Supabase.
  El mostrador, la administración, el acceso, la reserva y los catálogos de
  revendedores viajan en trozos separados que se descargan solo al abrirlos.
*/

import { Catalogo as CatalogoPublico } from './paginas/publico/Catalogo';

const Disposicion = lazy(() => import('./componentes/Disposicion').then((m) => ({ default: m.Disposicion })));
const Entrar = lazy(() => import('./paginas/Entrar').then((m) => ({ default: m.Entrar })));
const Reserva = lazy(() => import('./paginas/publico/Reserva').then((m) => ({ default: m.Reserva })));
const CatalogoRv = lazy(() => import('./paginas/revendedor/catalogo/CatalogoRv').then((m) => ({ default: m.CatalogoRv })));
const ApartadoPublico = lazy(() => import('./paginas/revendedor/ApartadoPublico').then((m) => ({ default: m.ApartadoPublico })));

const Mostrador = lazy(() => import('./paginas/venta/Mostrador').then((m) => ({ default: m.Mostrador })));
const Tablero = lazy(() => import('./paginas/venta/Tablero').then((m) => ({ default: m.Tablero })));
const Cierre = lazy(() => import('./paginas/venta/Cierre').then((m) => ({ default: m.Cierre })));
const ConteoSemanal = lazy(() => import('./paginas/venta/ConteoSemanal').then((m) => ({ default: m.ConteoSemanal })));
const Guia = lazy(() => import('./paginas/venta/Guia').then((m) => ({ default: m.Guia })));
const Pedidos = lazy(() => import('./paginas/venta/Pedidos').then((m) => ({ default: m.Pedidos })));
const Codigo = lazy(() => import('./paginas/venta/Codigo').then((m) => ({ default: m.Codigo })));

const Configuracion = lazy(() => import('./paginas/admin/Configuracion').then((m) => ({ default: m.Configuracion })));
const Inventario = lazy(() => import('./paginas/admin/Inventario').then((m) => ({ default: m.Inventario })));
// El Inicio y el Flujo del administrador (fase 9). "InicioAdmin": `Inicio` es la raíz que reparte.
const InicioAdmin = lazy(() => import('./paginas/admin/Inicio').then((m) => ({ default: m.Inicio })));
const FormularioModelo = lazy(() => import('./paginas/admin/FormularioModelo').then((m) => ({ default: m.FormularioModelo })));
const Lotes = lazy(() => import('./paginas/admin/Lotes').then((m) => ({ default: m.Lotes })));
const LoteEnCamino = lazy(() => import('./paginas/admin/LoteEnCamino').then((m) => ({ default: m.LoteEnCamino })));
const Grupos = lazy(() => import('./paginas/admin/Grupos').then((m) => ({ default: m.Grupos })));
const Tasas = lazy(() => import('./paginas/Tasas').then((m) => ({ default: m.Tasas })));
const TiposProducto = lazy(() => import('./paginas/admin/TiposProducto').then((m) => ({ default: m.TiposProducto })));
const NotasPerfume = lazy(() => import('./paginas/admin/NotasPerfume').then((m) => ({ default: m.NotasPerfume })));
const Tramos = lazy(() => import('./paginas/admin/Tramos').then((m) => ({ default: m.Tramos })));
const Landing = lazy(() => import('./paginas/admin/Landing').then((m) => ({ default: m.Landing })));
const Textos = lazy(() => import('./paginas/admin/Textos').then((m) => ({ default: m.Textos })));
const Costos = lazy(() => import('./paginas/admin/Costos').then((m) => ({ default: m.Costos })));
const Inversiones = lazy(() => import('./paginas/admin/Inversiones').then((m) => ({ default: m.Inversiones })));
const Reportes = lazy(() => import('./paginas/admin/Reportes').then((m) => ({ default: m.Reportes })));
const Verificacion = lazy(() => import('./paginas/Verificacion').then((m) => ({ default: m.Verificacion })));
const CatalogoPdf = lazy(() => import('./paginas/CatalogoPdf').then((m) => ({ default: m.CatalogoPdf })));
const Vitrina = lazy(() => import('./paginas/Vitrina').then((m) => ({ default: m.Vitrina })));
const Clientes = lazy(() => import('./paginas/Clientes').then((m) => ({ default: m.Clientes })));
const Revendedores = lazy(() => import('./paginas/admin/Revendedores').then((m) => ({ default: m.Revendedores })));
const Vendedoras = lazy(() => import('./paginas/admin/Vendedoras').then((m) => ({ default: m.Vendedoras })));
const Cuentas = lazy(() => import('./paginas/admin/Cuentas').then((m) => ({ default: m.Cuentas })));
const Credito = lazy(() => import('./paginas/admin/Credito').then((m) => ({ default: m.Credito })));
const CapacitacionRv = lazy(() => import('./paginas/admin/CapacitacionRv').then((m) => ({ default: m.CapacitacionRv })));
const GuiaRevendedor = lazy(() => import('./paginas/publico/GuiaRevendedor').then((m) => ({ default: m.GuiaRevendedor })));
// El panel del revendedor va aparte: lo abre el, de vez en cuando, y no
// tiene por que pesarle a la clienta que abre un catalogo.
const EntrarRevendedor = lazy(() => import('./paginas/revendedor/EntrarRevendedor').then((m) => ({ default: m.EntrarRevendedor })));
const PanelRevendedor = lazy(() => import('./paginas/revendedor/Panel').then((m) => ({ default: m.PanelRevendedor })));

/*
  RUTAS SIN NUMERAL (fase 2, 19/11/2026). Cloudflare devuelve index.html
  para cualquier dirección (wrangler.jsonc), así que el sitio usa rutas de
  verdad: luxbyemory.com/rv, no luxbyemory.com/#/rv. Antes era HashRouter
  porque GitHub Pages no sabía hacerlo.

  Y una sola aplicación sirve tres clases de dirección (lib/dominio.ts):
  luxbyemory.com (la landing, los pedidos, la guía, /rv, la vitrina),
  entrar.luxbyemory.com (el personal) y <usuario>.luxbyemory.com (el
  catálogo de un revendedor). `PorDireccion` mira cada ruta: si es de otra
  dirección, lleva allá. La clienta de un revendedor nunca cae en Lux.
*/
const LUGAR = lugarActual();

/** La raíz de cada dirección. */
const raiz = (() => {
  switch (LUGAR.tipo) {
    case 'tienda': return 'catalogo';
    case 'revendedor':
    case 'ninguno': return 'revendedor';
    default: return 'inicio';
  }
})();

function Salto({ a }: { a: string }) {
  useEffect(() => { window.location.replace(a); }, [a]);
  return <Cargando texto="Abriendo" />;
}

function PorDireccion({ children }: { children: React.ReactNode }) {
  const { pathname, search } = useLocation();
  const destino = destinoDeRuta(LUGAR, pathname + search, direcciones());
  if ('ir' in destino) {
    if (destino.ir.startsWith('/')) return <Navigate to={destino.ir} replace />;
    // De entrar. solo se sale hacia la tienda, y quien sale es el personal:
    // el salto lleva la marca para que sus visitas no cuenten.
    return <Salto a={LUGAR.tipo === 'entrar' ? conMarcaDeTienda(destino.ir) : destino.ir} />;
  }
  return <>{children}</>;
}

function Inicio() {
  const { sesion, perfil, cargando } = useSesion();
  if (cargando) return <Cargando texto="Abriendo" />;
  if (!sesion) return <Navigate to="/entrar" replace />;
  // El dueño entra a su Inicio (fase 9): lo que le toca hoy y cómo va el mes.
  return <Navigate to={perfil?.rol === 'admin' ? '/admin' : '/venta'} replace />;
}

const soloAdmin = (elemento: React.ReactNode) => <RutaProtegida soloAdmin>{elemento}</RutaProtegida>;

export function App() {
  return (
    <BrowserRouter>
      <ProveedorSesion>
        <LimiteDeError>
        <PorDireccion>
        <Routes>
          <Route path="/entrar" element={<Suspense fallback={<Cargando texto="Abriendo" />}><Entrar /></Suspense>} />

          {/* Publico: sin sesion. Es el enlace que se comparte. */}
          <Route path="/publico" element={<CatalogoPublico />} />
          <Route path="/reserva/:token" element={<Suspense fallback={<Cargando texto="Abriendo tu pedido" />}><Reserva /></Suspense>} />

          {/* Revendedores. Su catalogo y el apartado de su clienta, sin
              sesion. Su panel, con SU codigo: para la base no tiene sesion
              de Supabase (ver esquema-revendedores.sql), asi que no pasa
              por RutaProtegida ni por la sesion de la tienda. */}
          <Route path="/r/:usuario" element={<Suspense fallback={<Cargando texto="Abriendo el catálogo" />}><CatalogoRv /></Suspense>} />
          <Route path="/apartado/:token" element={<Suspense fallback={<Cargando texto="Abriendo tu apartado" />}><ApartadoPublico /></Suspense>} />
          {/* La guia para quien quiere ser revendedor: publica, como el
              catalogo. La manda el dueno desde "Capacitacion revendedores". */}
          <Route
            path="/guia-revendedor"
            element={<Suspense fallback={<Cargando texto="Abriendo la guía" />}><GuiaRevendedor /></Suspense>}
          />
          <Route
            path="/rv/entrar"
            element={<Suspense fallback={<Cargando texto="Abriendo" />}><EntrarRevendedor /></Suspense>}
          />
          <Route
            path="/rv/*"
            element={<Suspense fallback={<Cargando texto="Abriendo tu panel" />}><PanelRevendedor /></Suspense>}
          />

          {/* Vitrina: pantalla completa, sin barra lateral y SIN SESION,
              como el catalogo: se abre desde el navegador del televisor sin
              escribir un codigo. Lee lo mismo que el catalogo publico, asi
              que no ensena nada que no este ya en el enlace de WhatsApp. */}
          {/* Lleva Suspense propio: es la unica pantalla perezosa que no
              vive dentro de Disposicion, asi que no hereda el de alla. */}
          <Route
            path="/vitrina"
            element={
              <Suspense fallback={<Cargando texto="Encendiendo la vitrina" />}>
                <Vitrina />
              </Suspense>
            }
          />

          <Route element={<RutaProtegida><Suspense fallback={<Cargando texto="Abriendo" />}><Disposicion /></Suspense></RutaProtegida>}>
            {/* Mostrador */}
            <Route path="/venta" element={<Mostrador />} />
            <Route path="/venta/tablero" element={<Tablero />} />
            <Route path="/venta/cierre" element={<Cierre />} />
            <Route path="/venta/conteo" element={<ConteoSemanal />} />
            <Route path="/venta/pedidos" element={<Pedidos />} />
            <Route path="/venta/guia" element={<Guia />} />
            {/* Revisar un codigo de oferta: las dos caras. */}
            <Route path="/venta/codigo" element={<Codigo />} />

            {/* La verificacion es de administrador. No enseña datos a quien
                no debe verlos, pero si el nombre de cada vista y cada funcion
                protegida, que es un mapa que la vendedora no necesita. */}
            <Route path="/verificacion" element={soloAdmin(<Verificacion />)} />
            <Route path="/catalogo" element={<CatalogoPdf />} />

            {/* El maestro de clientas lo ven las dos caras: ella lo
                necesita con la clienta delante y el no tiene por que
                pedirselo. No lleva una sola cifra de costo. */}
            <Route path="/clientes" element={<Clientes />} />
            <Route path="/clientes/:id" element={<Clientes />} />

            {/* Las tasas tambien las fija ella: la tasa se mueve durante el
                dia y es ella la que esta en la tienda. La base deja escrito
                quien fijo cada una. */}
            <Route path="/tasas" element={<Tasas />} />

            {/* Administracion */}
            <Route path="/admin" element={soloAdmin(<InicioAdmin />)} />
            <Route path="/admin/configuracion" element={soloAdmin(<Configuracion />)} />
            {/* Flujo y Caja viven en Las cuentas (#80): sus direcciones llevan allí. */}
            <Route path="/admin/flujo" element={<Navigate to="/admin/cuentas?parte=mes" replace />} />
            <Route path="/admin/inventario" element={soloAdmin(<Inventario />)} />
            <Route path="/admin/modelos/nuevo" element={soloAdmin(<FormularioModelo />)} />
            <Route path="/admin/modelos/:id" element={soloAdmin(<FormularioModelo />)} />
            <Route path="/admin/lotes" element={soloAdmin(<Lotes />)} />
            <Route path="/admin/lotes/:id" element={soloAdmin(<LoteEnCamino />)} />
            <Route path="/admin/grupos" element={soloAdmin(<Grupos />)} />
            <Route path="/admin/tramos" element={soloAdmin(<Tramos />)} />
            <Route path="/admin/tipos" element={soloAdmin(<TiposProducto />)} />
            <Route path="/admin/notas" element={soloAdmin(<NotasPerfume />)} />
            <Route path="/admin/landing" element={soloAdmin(<Landing />)} />
            <Route path="/admin/textos" element={soloAdmin(<Textos />)} />
            <Route path="/admin/costos" element={soloAdmin(<Costos />)} />
            <Route path="/admin/inversiones" element={soloAdmin(<Inversiones />)} />
            {/* La direccion vieja, por si quedo guardada en un marcador. */}
            <Route path="/admin/tasas" element={<Navigate to="/tasas" replace />} />
            <Route path="/admin/reportes" element={soloAdmin(<Reportes />)} />
            <Route path="/admin/revendedores" element={soloAdmin(<Revendedores />)} />
            <Route path="/admin/vendedoras" element={soloAdmin(<Vendedoras />)} />
            <Route path="/admin/caja" element={<Navigate to="/admin/cuentas" replace />} />
            <Route path="/admin/cuentas" element={soloAdmin(<Cuentas />)} />
            <Route path="/admin/credito" element={soloAdmin(<Credito />)} />
            <Route path="/admin/capacitacion" element={soloAdmin(<CapacitacionRv />)} />
          </Route>

          <Route
            path="/"
            element={raiz === 'catalogo' ? <CatalogoPublico /> : raiz === 'revendedor' ? <Suspense fallback={<Cargando texto="Abriendo el catálogo" />}><CatalogoRv /></Suspense> : <Inicio />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </PorDireccion>
        </LimiteDeError>
      </ProveedorSesion>
    </BrowserRouter>
  );
}
