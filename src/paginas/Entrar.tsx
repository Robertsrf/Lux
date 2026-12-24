import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Monograma, Wordmark } from '../componentes/Marca';
import { Aviso, Campo, Cargando } from '../componentes/Piezas';
import { cerrarSesion, entrarConCodigo } from '../lib/auth';
import { hayConfiguracion } from '../lib/supabase';
import { useSesion } from '../hooks/useSesion';

import { destinoTrasEntrar } from '../lib/menu';

const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'borrar', '0', 'entrar'];

/**
 * Acceso con un solo codigo. No se escribe usuario: cada persona tiene el
 * suyo y el sistema deduce quien es.
 *
 * No se envia solo al llegar a cuatro digitos porque los codigos ya no
 * tienen todos el mismo largo, y un envio prematuro gastaria un intento
 * contra el limite de Supabase. Se entra con el boton, que esta bajo el
 * pulgar.
 */
export function Entrar() {
  const { sesion, perfil, cargando: cargandoSesion, errorPerfil } = useSesion();
  const { state } = useLocation();
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [entrando, setEntrando] = useState(false);

  async function entrar() {
    if (entrando || !codigo.trim()) return;
    setEntrando(true);
    setError(null);

    const { error: err } = await entrarConCodigo(codigo);
    setCodigo('');
    setEntrando(false);
    if (err) {
      const estado = 'status' in err ? err.status : undefined;
      setError(estado === 429
        ? 'Hubo demasiados intentos. Espera unos minutos y vuelve a entrar.'
        : 'status' in err
          ? 'No pudimos iniciar sesión. Revisa tu código e intenta otra vez.'
          : err.message);
    }
    // Si entro, el proveedor de sesion redirige solo.
  }

  if (sesion && perfil?.activo && !cargandoSesion && !errorPerfil) {
    return <Navigate to={destinoTrasEntrar(state?.desde, perfil.rol === 'admin')} replace />;
  }

  function tecla(t: string) {
    setError(null);
    if (t === 'borrar') setCodigo((c) => c.slice(0, -1));
    else if (t === 'entrar') void entrar();
    else setCodigo((c) => c + t);
  }

  return (
    <div className="login">
      <div className="login__caja">
        <div className="login__marca">
          <Monograma tamano={60} />
          <Wordmark alto={68} />
        </div>

        {!hayConfiguracion ? (
          <Aviso tono="error" titulo="Falta configurar Supabase">
            No hay VITE_SUPABASE_URL ni VITE_SUPABASE_ANON_KEY. Copia .env.example a .env,
            pon la URL y la anon key del proyecto, y vuelve a levantar el sitio.
          </Aviso>
        ) : null}

        {error ? <Aviso tono="error">{error}</Aviso> : null}

        {sesion && cargandoSesion ? (
          <Cargando texto="Verificando sesión" />
        ) : sesion ? (
          <>
            <Aviso tono="error" titulo="Acceso al sistema">
              {errorPerfil ?? 'Tu cuenta está pausada. Pídele al administrador que revise tu acceso.'}
            </Aviso>
            <button type="button" className="boton" onClick={() => void cerrarSesion()}>Cerrar sesión</button>
          </>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void entrar(); }}>
            <Campo etiqueta="Tu código" htmlFor="codigo">
              <input
                id="codigo"
                type="password"
                inputMode="text"
                value={codigo}
                onChange={(e) => { setCodigo(e.target.value); setError(null); }}
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
              />
            </Campo>

            <div className="puntos-pin" aria-hidden="true">
              {Array.from({ length: Math.min(codigo.length, 12) }, (_, i) => (
                <span key={i} className="lleno" />
              ))}
            </div>

            <div className="teclado-pin">
              {TECLAS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => tecla(t)}
                  disabled={entrando}
                  className={t === 'borrar' || t === 'entrar' ? 'tecla-util' : undefined}
                  aria-label={t === 'borrar' ? 'Borrar' : t === 'entrar' ? 'Entrar' : `Dígito ${t}`}
                >
                  {t === 'borrar' ? 'Borrar' : t === 'entrar' ? 'Entrar' : t}
                </button>
              ))}
            </div>

            <div className="acciones">
              <button type="submit" className="boton" disabled={entrando || codigo.length === 0}>
                {entrando ? 'Entrando' : 'Entrar'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
