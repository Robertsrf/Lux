import { formatearBcv, formatearBs, formatearDescuento, bsDeBcv } from '../../../../lib/dinero';
import { urlPublicaFoto } from '../../../../lib/fotos';
import { nombreConVariante } from '../../../../lib/familias';
import { TusDatos, datosParaReservar, queFalta } from '../../../../componentes/TusDatos';
import type { CatalogoRv } from '../tipos';
import { Dialogo } from './Dialogo';

const piezas = (n: number) => `${n} pieza${n === 1 ? '' : 's'}`;

/** La barra de abajo, siempre a la vista con algo elegido: cuántas y cuánto. */
export function BarraPedido({ c }: { c: CatalogoRv }) {
  const { datos: precio, calculando } = c.cotizacion;
  if (c.resumen.piezas === 0) return null;
  return (
    <div className="rvc-barra">
      <div className="rvc-barra__resumen">
        <span className="rvc-barra__piezas">{piezas(c.resumen.piezas)}</span>
        <span className="rvc-barra__total">{precio ? formatearBs(precio.total_bs) : calculando ? 'Cotizando…' : 'Revisar total'}</span>
      </div>
      <button type="button" className="rvc-boton" onClick={c.abrirPedido}>Ver mi pedido</button>
    </div>
  );
}

/**
 * El pedido en una hoja: las piezas, el total, la cédula y "Apartar". Antes
 * era otra pantalla; ahora se aparta sin salir del catálogo.
 */
export function HojaPedido({ c }: { c: CatalogoRv }) {
  const { datos: precio, calculando, error, actualizar } = c.cotizacion;
  const abierto = c.pedidoAbierto && c.elegidos.length > 0;
  const listo = datosParaReservar(c.datos);

  return (
    <Dialogo abierto={abierto} alCerrar={c.cerrarPedido} titulo="Tu pedido" clase="rvc-dialogo--pedido">
      <div className="rvc-pedido">
        <div className="rvc-pedido__cabeza">
          <h2 className="rvc-titulo">Tu pedido</h2>
          <button type="button" className="rvc-boton rvc-boton--claro rvc-boton--chico" onClick={c.cerrarPedido}>Seguir viendo</button>
        </div>

        <ul className="rvc-pedido__lineas">
          {c.elegidos.map(({ m, cantidad }) => {
            const mini = urlPublicaFoto(m.foto_thumb_path);
            const linea = precio?.lineas.find((l) => l.modelo_id === m.id);
            const nombre = nombreConVariante(m.nombre, linea ? linea.variante : m.variante);
            return (
              <li key={m.id} className="rvc-linea">
                {mini ? <img className="rvc-linea__foto" src={mini} alt="" /> : <span className="rvc-linea__foto" aria-hidden="true" />}
                <span className="rvc-linea__datos">
                  <span className="rvc-linea__nombre">{nombre}</span>
                  {linea && precio ? <span className="rvc-nota">{formatearBs(bsDeBcv(linea.precio, precio.tasa_bcv))} · {formatearBcv(linea.precio)} c/u</span> : null}
                </span>
                <span className="rvc-contador" role="group" aria-label={`${nombre}: ${cantidad}`}>
                  <button type="button" aria-label={`Quitar una de ${nombre}`} disabled={c.apartando} onClick={() => c.cambiar(m.id, cantidad - 1)}>−</button>
                  <span>{cantidad}</span>
                  <button type="button" aria-label={`Agregar otra de ${nombre}`} disabled={c.apartando || cantidad >= m.disponible} onClick={() => c.cambiar(m.id, cantidad + 1)}>+</button>
                </span>
              </li>
            );
          })}
        </ul>

        <div className="rvc-total" aria-live="polite" aria-busy={calculando}>
          <span>Total · {piezas(c.resumen.piezas)}</span>
          {precio ? <span className="rvc-total__cifras">
            <span className="rvc-total__cifra">{formatearBs(precio.total_bs)}</span>
            <span className="rvc-total__cifra">{formatearBcv(precio.total_usd)}</span>
          </span> : calculando ? <span>Verificando precios y disponibilidad…</span> : null}
        </div>
        {error ? <>
          <p className="rvc-error" role="alert">{error}</p>
          <button type="button" className="rvc-enlace" onClick={actualizar}>Volver a cotizar</button>
        </> : null}

        <section className="rvc-pedido__datos" aria-label="Tus datos">
          <h3 className="rvc-etiqueta">Tus datos</h3>
          <p className="rvc-nota">Usamos tus datos para identificar el pedido y coordinar el pago y la entrega con {c.primerNombre}.</p>
          <TusDatos valor={c.datos} alCambiar={c.setDatos} buscar={c.buscarSuClienta} vendedor={c.primerNombre} />
        </section>

        {c.error ? <p className="rvc-error" role="alert">{c.error}</p> : null}

        <div className="rvc-pedido__acciones">
          <button type="button" className="rvc-boton rvc-boton--ancho" disabled={c.apartando || !listo || !precio} onClick={() => void c.apartar()}>
            {c.apartando ? 'Apartando…' : 'Apartar mis piezas'}
          </button>
          {!listo ? <p className="rvc-nota">{queFalta(c.datos)}</p> : null}
          {precio ? <p className="rvc-nota">
            Págale a {c.primerNombre || c.perfil?.catalogo_nombre}.
            {' '}{c.perfil?.pago_movil_banco && c.perfil.pago_movil_cedula && c.perfil.pago_movil_telefono
              ? 'Verás sus datos de pago al apartar.' : 'Coordina el medio de pago con tu revendedor.'}
            {' '}Tienes {precio.horas_pago} {precio.horas_pago === 1 ? 'hora' : 'horas'} para reportar el pago.
            {' '}Si no lo reportas a tiempo, las piezas vuelven a estar disponibles.
            {precio.dias_credito
              ? ' Puedes pagar el total o abonar desde ' + formatearDescuento(precio.inicial_pct)
                + ' y completar el pago en ' + precio.dias_credito + ' días. Si el pedido vence con un abono, consulta con tu revendedor cómo se resolverá el monto abonado.'
              : ' Se paga el total.'}
          </p> : null}
          <button type="button" className="rvc-enlace" onClick={() => { c.vaciar(); c.cerrarPedido(); }}>Vaciar mi pedido</button>
        </div>
      </div>
    </Dialogo>
  );
}
