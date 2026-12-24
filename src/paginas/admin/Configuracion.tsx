import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icono } from '../../componentes/Iconos';
import { ENLACES_ADMIN } from '../../lib/menu';

const modulos = ENLACES_ADMIN.filter((e) => e.grupo === 'Configuración');
const normalizar = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

export function Configuracion() {
  const [buscar, setBuscar] = useState('');
  const q = normalizar(buscar.trim());
  const visibles = modulos.filter((m) => normalizar(m.texto).includes(q));

  return (
    <div className="pagina">
      <header className="encabezado-pagina"><h1>Configuración</h1></header>
      <label className="campo">
        <span>Buscar un módulo</span>
        <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
      </label>
      <nav className="admin-modulos" aria-label="Módulos de configuración">
        {visibles.map((m) => (
          <Link to={m.a} key={m.a} className="admin-indicador">
            <Icono nombre={m.icono} />
            {m.texto}
          </Link>
        ))}
      </nav>
      {(!q || normalizar('Respaldos').includes(q)) ? (
        <details className="tarjeta cuentas__gaveta">
          <summary>Respaldos</summary>
          <p>El respaldo de datos y fotos se genera desde el repositorio de Lux con <code>npm run respaldo</code>.</p>
        </details>
      ) : null}
      {visibles.length === 0 && !normalizar('Respaldos').includes(q) ? <p role="status">No hay módulos que coincidan con la búsqueda.</p> : null}
    </div>
  );
}
