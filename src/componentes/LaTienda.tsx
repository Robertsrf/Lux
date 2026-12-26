import { useId } from 'react';
import { PagoMovil } from './PagoMovil';
import { direccionConCiudad, enlaceInstagram, enlaceMapa, enlaceWhatsAppA } from '../lib/enlaces';
import type { useTextos } from '../hooks/useTextos';
import { IcoChevron, IcoInstagram, IcoMapa, IcoWhatsapp } from '../paginas/publico/caras/iconos';

/**
 * Dónde está la tienda, cuándo abre, cómo se le escribe y a dónde se paga,
 * al final del catálogo de la tienda.
 *
 * SOLO EN EL CATÁLOGO DE LA TIENDA. El de un revendedor nunca la enseña.
 */
export function LaTienda({ id, textos }: { id?: string; textos: ReturnType<typeof useTextos> }) {
  const idTitulo = useId();
  const direccion = textos.direccion_tienda?.trim() ?? '';
  const horario = textos.horario_tienda?.trim() ?? '';
  const mapa = enlaceMapa(textos.mapa_tienda, direccion, textos.ciudad);
  const whatsapp = enlaceWhatsAppA(textos.whatsapp_tienda, 'Hola, vengo del catálogo de Lux by Emory.');
  const instagram = enlaceInstagram(textos.instagram_tienda);
  const hayPago = Boolean(textos.pago_movil_cedula || textos.pago_movil_telefono || textos.pago_movil_banco);

  if (!direccion && !horario && !mapa && !whatsapp && !instagram && !hayPago) return null;

  return (
    <section className="pub-tienda" id={id} aria-labelledby={idTitulo}>
      <div className="pub-tienda__interior">
        <div className="pub-tienda__cabeza">
          <p className="pub-tienda__etiqueta">
            <span className="pub-hero__filete" aria-hidden="true" />
            Visítanos
          </p>
          <h2 className="pub-tienda__titulo" id={idTitulo}>La tienda</h2>
        </div>

        <div className="pub-tienda__datos">
          {direccion || mapa ? (
            <div className="pub-tienda__dato">
              <span className="pub-tienda__rotulo">Dónde estamos</span>
              {direccion ? <p className="pub-tienda__texto">{direccionConCiudad(direccion, textos.ciudad)}</p> : null}
              {mapa ? (
                <a className="pub-boton pub-boton--oro pub-boton--chico" href={mapa} target="_blank" rel="noopener noreferrer">
                  <IcoMapa />
                  <span>Cómo llegar</span>
                  <span className="visualmente-oculto"> (abre Google Maps)</span>
                </a>
              ) : null}
            </div>
          ) : null}
          {horario ? (
            <div className="pub-tienda__dato">
              <span className="pub-tienda__rotulo">Horario de atención</span>
              <p className="pub-tienda__texto pub-tienda__texto--lineas">{horario}</p>
            </div>
          ) : null}
          {whatsapp || instagram ? (
            <div className="pub-tienda__dato">
              <span className="pub-tienda__rotulo">Escríbenos y síguenos</span>
              <div className="pub-tienda__botones">
                {whatsapp ? (
                  <a className="pub-boton pub-boton--oro pub-boton--chico" href={whatsapp} target="_blank" rel="noopener noreferrer">
                    <IcoWhatsapp />
                    <span>WhatsApp</span>
                  </a>
                ) : null}
                {instagram ? (
                  <a className="pub-boton pub-boton--borde-crema pub-boton--chico" href={instagram.url} target="_blank" rel="noopener noreferrer">
                    <IcoInstagram />
                    <span>@{instagram.usuario}</span>
                  </a>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        {hayPago ? (
          <details className="pub-tienda__pago">
            <summary className="pub-tienda__pago-resumen">
              <span>Datos de pago móvil</span>
              <span className="pub-tienda__chevron" aria-hidden="true"><IcoChevron /></span>
            </summary>
            <div className="pub-tienda__pago-cuerpo">
              <p className="pub-tienda__pista">
                Primero aparta tu pedido: ahí te decimos el monto exacto y reportas el pago con su referencia.
              </p>
              <PagoMovil
                cedula={textos.pago_movil_cedula ?? ''}
                telefono={textos.pago_movil_telefono ?? ''}
                banco={textos.pago_movil_banco ?? ''}
                titular={textos.pago_movil_titular ?? ''}
              />
            </div>
          </details>
        ) : null}
      </div>
    </section>
  );
}
