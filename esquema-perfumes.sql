-- =====================================================================
-- #79 · esquema-perfumes.sql
-- Los perfumes y su ficha olfativa (pedido del dueño del 15/12/2026: "vamos
-- a añadir los perfumes al sistema, me gustaría como Fragrantica"; diseño en
-- docs/superpowers/specs/2026-12-15-perfumes-design.md).
-- Depende del #78 (esquema-enlaces-y-editar.sql). Se puede correr varias veces.
--
-- QUÉ HACE
-- Un perfume es una pieza como cualquiera (categoría 'perfume': precio,
-- costo, existencia, medidas). Esto le suma su FICHA, por PRODUCTO
-- (`coalesce(familia_id, id)`, como `producto_enlaces`: 50 ml y 100 ml
-- huelen igual):
-- - `perfume_fichas`: descripción y perfil (duración, estela, estaciones,
--   momento), todo opcional.
-- - `perfume_ficha_acordes` (frutal, amaderado...) en orden de fuerza, y
--   `perfume_ficha_notas` por nivel (salida, corazón, fondo, o 'general'
--   cuando el perfume no tiene pirámide), en orden.
-- - Dos bibliotecas que crecen con el uso: `perfume_notas` (cada nota con su
--   foto, cargada una vez) y `perfume_acordes` (cada acorde con su color;
--   se siembran los de fragrantica.es).
-- No se lee Fragrantica: el dueño pega los NOMBRES desde fragrantica.es y el
-- navegador los separa. Las fotos de las notas son de Lux.
--
-- Todo revocado; se escribe solo con `admin_guardar_nota`,
-- `admin_guardar_acorde` y `admin_guardar_ficha_perfume` (solo el
-- administrador). La ficha es pública (`v_perfume_ficha`): el catálogo la
-- lee sin sesión. Ningún costo. La biblioteca la lee el personal
-- (`v_perfume_notas`, `v_perfume_acordes`). `admin_respaldo` gana las cinco
-- tablas.
--
-- DEBERÍA DAR
--     select count(*) >= 20 from perfume_acordes;           -- true
--     select clave_perfume('  Pimienta  Rosa ');            -- pimienta rosa
--     select * from v_perfume_ficha;                        -- sin sesión, responde
--     select admin_guardar_nota(null, 'X', null, null);     -- vendedora: "Solo el administrador..."
-- =====================================================================

-- La clave de un nombre: sin acentos, sin mayúsculas, sin espacios de más.
-- La misma regla que `claveNota` de src/lib/perfumes.ts: si cambia una,
-- cambia la otra.
create or replace function clave_perfume(p text)
returns text
language sql
immutable
set search_path = public
as $fn$
  select regexp_replace(
           lower(translate(btrim(coalesce(p, '')),
             'ÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇáàäâãéèëêíìïîóòöôõúùüûñç',
             'aaaaaeeeeiiiiooooouuuuncaaaaaeeeeiiiiooooouuuunc')),
           '\s+', ' ', 'g');
$fn$;
revoke all on function clave_perfume(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- LAS BIBLIOTECAS
-- ---------------------------------------------------------------------

create table if not exists perfume_notas (
  id              bigserial primary key,
  nombre          text not null check (char_length(nombre) between 1 and 40),
  clave           text not null unique,
  foto_path       text check (foto_path is null or foto_path like 'notas/%'),
  foto_thumb_path text check (foto_thumb_path is null or foto_thumb_path like 'notas/%'),
  creada_en       timestamptz not null default now()
);
alter table perfume_notas enable row level security;
revoke all on perfume_notas from public, anon, authenticated;

create table if not exists perfume_acordes (
  id     bigserial primary key,
  nombre text not null check (char_length(nombre) between 1 and 30),
  clave  text not null unique,
  color  text not null default '#8c8577' check (color ~ '^#[0-9a-f]{6}$')
);
alter table perfume_acordes enable row level security;
revoke all on perfume_acordes from public, anon, authenticated;

-- Los acordes de fragrantica.es, cada uno con un color que lo distingue. El
-- dueño los cambia en el formulario; correr esto otra vez no los pisa.
-- Con sus nombres de allá: "afrutados", "cálido especiado", "fresco
-- especiado" y "pachulí" salen tal cual de un texto pegado de verdad
-- (Candee, 15/12/2026). Uno que no esté se crea al guardar, con color neutro.
insert into perfume_acordes (nombre, clave, color)
select n, clave_perfume(n), c
  from (values
    ('cítrico', '#e8cf3a'), ('afrutados', '#e0663d'), ('floral', '#e78fb3'),
    ('floral blanco', '#efe4cf'), ('rosa', '#d9436f'), ('dulce', '#c2416b'),
    ('avainillado', '#f1dcb4'), ('amaderado', '#7a5230'), ('almizclado', '#c9b8c4'),
    ('ámbar', '#c47a2c'), ('cálido especiado', '#a3341f'), ('fresco especiado', '#6fae5b'),
    ('aromático', '#4f8c7a'), ('fresco', '#8fd3e0'), ('verde', '#3f8f3a'),
    ('atalcado', '#ead7e3'), ('cuero', '#5b3a29'), ('ahumado', '#6b6a6a'),
    ('terroso', '#6e5a3a'), ('acuático', '#3d8fc4'), ('ozónico', '#b9dde8'),
    ('oud', '#3e2a1f'), ('balsámico', '#8a5a3c'), ('atabacado', '#8b5e34'),
    ('lactónico', '#f3efe2'), ('coco', '#e9e1cf'), ('tropical', '#f2a23a'),
    ('herbal', '#7aa05a'), ('miel', '#d9a521'), ('cacao', '#5a3424'),
    ('café', '#4a2e22'), ('almendra', '#d8bc94'), ('animal', '#7d6a55'),
    ('metálico', '#a4a9ad'), ('mineral', '#9aa3a6'), ('cereza', '#9e1b32'),
    ('caramelo', '#b8692a'), ('iris', '#9c8fc4'), ('violeta', '#7b5aa6'),
    ('tuberosa', '#f0e6d6'), ('lavanda', '#9a87c9'), ('salado', '#c8d6d9'),
    ('anisado', '#cfd9a8'), ('marino', '#2f6f9e'), ('pachulí', '#5e4b32')
  ) v(n, c)
on conflict (clave) do nothing;

-- ---------------------------------------------------------------------
-- LA FICHA DE CADA PERFUME
-- ---------------------------------------------------------------------

create table if not exists perfume_fichas (
  familia      bigint primary key,
  descripcion  text check (descripcion is null or char_length(descripcion) <= 1200),
  duracion     text check (duracion in ('suave', 'moderada', 'duradera', 'muy_duradera')),
  estela       text check (estela in ('suave', 'moderada', 'fuerte', 'enorme')),
  estaciones   text[] not null default '{}' check (estaciones <@ array['primavera', 'verano', 'otono', 'invierno']),
  momento      text[] not null default '{}' check (momento <@ array['dia', 'noche']),
  cambiado_por uuid references perfiles(id),
  cambiado_en  timestamptz not null default now()
);
alter table perfume_fichas enable row level security;
revoke all on perfume_fichas from public, anon, authenticated;

create table if not exists perfume_ficha_acordes (
  familia   bigint not null references perfume_fichas(familia) on delete cascade,
  acorde_id bigint not null references perfume_acordes(id),
  orden     smallint not null,
  primary key (familia, acorde_id)
);
alter table perfume_ficha_acordes enable row level security;
revoke all on perfume_ficha_acordes from public, anon, authenticated;

create table if not exists perfume_ficha_notas (
  familia bigint not null references perfume_fichas(familia) on delete cascade,
  nota_id bigint not null references perfume_notas(id),
  nivel   text not null check (nivel in ('salida', 'corazon', 'fondo', 'general')),
  orden   smallint not null,
  primary key (familia, nivel, nota_id)
);
create index if not exists perfume_ficha_notas_nota_idx on perfume_ficha_notas (nota_id);
alter table perfume_ficha_notas enable row level security;
revoke all on perfume_ficha_notas from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- LO QUE SE LEE
-- ---------------------------------------------------------------------

-- La ficha, pública: el catálogo la lee sin sesión. Ningún costo.
create or replace view v_perfume_ficha
with (security_invoker = off) as
select f.familia, f.descripcion, f.duracion, f.estela, f.estaciones, f.momento,
       coalesce((select jsonb_agg(jsonb_build_object('nombre', a.nombre, 'color', a.color) order by fa.orden)
                   from perfume_ficha_acordes fa join perfume_acordes a on a.id = fa.acorde_id
                  where fa.familia = f.familia), '[]'::jsonb) as acordes,
       coalesce((select jsonb_agg(jsonb_build_object('nombre', n.nombre, 'nivel', fn.nivel,
                                                     'foto_path', n.foto_path, 'foto_thumb_path', n.foto_thumb_path)
                                  order by fn.orden)
                   from perfume_ficha_notas fn join perfume_notas n on n.id = fn.nota_id
                  where fn.familia = f.familia), '[]'::jsonb) as notas
  from perfume_fichas f;
revoke all on v_perfume_ficha from public, anon, authenticated;
grant select on v_perfume_ficha to anon, authenticated;

-- Las bibliotecas, para el formulario.
create or replace view v_perfume_notas
with (security_invoker = off) as
select id, nombre, clave, foto_path, foto_thumb_path from perfume_notas where es_personal();
revoke all on v_perfume_notas from public, anon, authenticated;
grant select on v_perfume_notas to authenticated;

create or replace view v_perfume_acordes
with (security_invoker = off) as
select id, nombre, clave, color from perfume_acordes where es_personal();
revoke all on v_perfume_acordes from public, anon, authenticated;
grant select on v_perfume_acordes to authenticated;

-- ---------------------------------------------------------------------
-- LO QUE ESCRIBE (solo el administrador)
-- ---------------------------------------------------------------------

-- Crea una nota (p_id null) o la cambia. Con un nombre que ya está (misma
-- clave) devuelve esa: pegar dos veces no duplica. Una foto null deja la que
-- había.
create or replace function admin_guardar_nota(p_id bigint, p_nombre text, p_foto_path text, p_foto_thumb_path text)
returns bigint
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_nombre text := nullif(regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g'), '');
  v_id bigint;
begin
  if not es_admin() then
    raise exception 'Solo el administrador cambia la biblioteca de notas.';
  end if;
  if (p_foto_path is not null and p_foto_path not like 'notas/%')
     or (p_foto_thumb_path is not null and p_foto_thumb_path not like 'notas/%') then
    raise exception 'La foto de una nota va en la carpeta notas/.';
  end if;
  if v_nombre is not null and char_length(v_nombre) > 40 then
    raise exception 'El nombre de una nota es de hasta 40 letras.';
  end if;

  if p_id is null then
    if v_nombre is null then
      raise exception 'Escribe el nombre de la nota.';
    end if;
    insert into perfume_notas (nombre, clave, foto_path, foto_thumb_path)
    values (v_nombre, clave_perfume(v_nombre), p_foto_path, p_foto_thumb_path)
    on conflict (clave) do update
      set foto_path = coalesce(excluded.foto_path, perfume_notas.foto_path),
          foto_thumb_path = coalesce(excluded.foto_thumb_path, perfume_notas.foto_thumb_path)
    returning id into v_id;
    return v_id;
  end if;

  begin
    update perfume_notas
       set nombre = coalesce(v_nombre, nombre),
           clave = coalesce(clave_perfume(v_nombre), clave),
           foto_path = coalesce(p_foto_path, foto_path),
           foto_thumb_path = coalesce(p_foto_thumb_path, foto_thumb_path)
     where id = p_id
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Ya hay una nota con ese nombre.';
  end;
  if v_id is null then
    raise exception 'Esa nota no existe.';
  end if;
  return v_id;
end;
$fn$;
revoke all on function admin_guardar_nota(bigint, text, text, text) from public, anon;
grant execute on function admin_guardar_nota(bigint, text, text, text) to authenticated;

-- Lo mismo para un acorde. Uno nuevo sin color sale neutro.
create or replace function admin_guardar_acorde(p_id bigint, p_nombre text, p_color text)
returns bigint
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_nombre text := nullif(regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g'), '');
  v_color text := nullif(lower(btrim(coalesce(p_color, ''))), '');
  v_id bigint;
begin
  if not es_admin() then
    raise exception 'Solo el administrador cambia la biblioteca de acordes.';
  end if;
  if v_color is not null and v_color !~ '^#[0-9a-f]{6}$' then
    raise exception 'El color va como #rrggbb.';
  end if;
  if v_nombre is not null and char_length(v_nombre) > 30 then
    raise exception 'El nombre de un acorde es de hasta 30 letras.';
  end if;

  if p_id is null then
    if v_nombre is null then
      raise exception 'Escribe el nombre del acorde.';
    end if;
    insert into perfume_acordes (nombre, clave, color)
    values (v_nombre, clave_perfume(v_nombre), coalesce(v_color, '#8c8577'))
    on conflict (clave) do update
      set color = coalesce(v_color, perfume_acordes.color)
    returning id into v_id;
    return v_id;
  end if;

  begin
    update perfume_acordes
       set nombre = coalesce(v_nombre, nombre),
           clave = coalesce(clave_perfume(v_nombre), clave),
           color = coalesce(v_color, color)
     where id = p_id
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Ya hay un acorde con ese nombre.';
  end;
  if v_id is null then
    raise exception 'Ese acorde no existe.';
  end if;
  return v_id;
end;
$fn$;
revoke all on function admin_guardar_acorde(bigint, text, text) from public, anon;
grant execute on function admin_guardar_acorde(bigint, text, text) to authenticated;

-- Reemplaza la ficha entera de un producto, en una transacción.
-- p_perfil: {duracion, estela, estaciones, momento}, cada uno puede faltar.
-- p_acordes: ids de la biblioteca, en orden. p_notas: [{nota_id, nivel}], en orden.
create or replace function admin_guardar_ficha_perfume(
  p_familia bigint, p_descripcion text, p_perfil jsonb, p_acordes bigint[], p_notas jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_perfil jsonb := coalesce(p_perfil, '{}'::jsonb);
  v_notas jsonb := coalesce(p_notas, '[]'::jsonb);
begin
  if not es_admin() then
    raise exception 'Solo el administrador cambia la ficha de un perfume.';
  end if;
  if not exists (select 1 from modelos where coalesce(familia_id, id) = p_familia) then
    raise exception 'Ese producto no existe.';
  end if;
  if cardinality(coalesce(p_acordes, '{}')) > 20 then
    raise exception 'Son demasiados acordes: con los principales basta (hasta 20).';
  end if;
  if jsonb_typeof(v_notas) <> 'array' or jsonb_array_length(v_notas) > 60 then
    raise exception 'Son demasiadas notas (hasta 60).';
  end if;

  insert into perfume_fichas (familia, descripcion, duracion, estela, estaciones, momento, cambiado_por, cambiado_en)
  values (p_familia,
          nullif(btrim(coalesce(p_descripcion, '')), ''),
          nullif(v_perfil->>'duracion', ''),
          nullif(v_perfil->>'estela', ''),
          array(select jsonb_array_elements_text(coalesce(v_perfil->'estaciones', '[]'::jsonb))),
          array(select jsonb_array_elements_text(coalesce(v_perfil->'momento', '[]'::jsonb))),
          auth.uid(), now())
  on conflict (familia) do update
    set descripcion = excluded.descripcion, duracion = excluded.duracion, estela = excluded.estela,
        estaciones = excluded.estaciones, momento = excluded.momento,
        cambiado_por = excluded.cambiado_por, cambiado_en = excluded.cambiado_en;

  delete from perfume_ficha_acordes where familia = p_familia;
  insert into perfume_ficha_acordes (familia, acorde_id, orden)
  select p_familia, a, min(o)
    from unnest(coalesce(p_acordes, '{}')) with ordinality u(a, o)
   group by a;

  delete from perfume_ficha_notas where familia = p_familia;
  insert into perfume_ficha_notas (familia, nota_id, nivel, orden)
  select p_familia, (e->>'nota_id')::bigint, e->>'nivel', min(o)
    from jsonb_array_elements(v_notas) with ordinality u(e, o)
   group by (e->>'nota_id')::bigint, e->>'nivel';
end;
$fn$;
revoke all on function admin_guardar_ficha_perfume(bigint, text, jsonb, bigint[], jsonb) from public, anon;
grant execute on function admin_guardar_ficha_perfume(bigint, text, jsonb, bigint[], jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- EL RESPALDO GANA LAS CINCO TABLAS (la del #72, misma firma)
-- ---------------------------------------------------------------------

create or replace function admin_respaldo(p_tabla text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_filas jsonb;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede sacar un respaldo.';
  end if;
  if p_tabla not in ('modelos', 'lotes', 'venta_items',
                     'abonos', 'abono_cambios', 'caja_movimientos',
                     'revendedores', 'revendedor_precios', 'revendedor_clientes',
                     'apartados', 'apartado_items', 'apartado_abonos',
                     'por_llegar', 'reserva_armados',
                     'landing_secciones', 'catalogo_miradas',
                     'ofertas_casa', 'oferta_casa_items', 'seleccion_manual',
                     'combos_rearmados', 'combos_semana', 'combo_semana_items',
                     'ofertas_codigos', 'ofertas_codigo_items',
                     'revendedor_ajustes',
                     'perfume_notas', 'perfume_acordes', 'perfume_fichas',
                     'perfume_ficha_acordes', 'perfume_ficha_notas') then
    raise exception 'Esa tabla no esta en la lista del respaldo: %', p_tabla;
  end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from %I t', p_tabla)
     into v_filas;
  return v_filas;
end;
$fn$;

revoke all on function admin_respaldo(text) from public, anon;
grant execute on function admin_respaldo(text) to authenticated;

notify pgrst, 'reload schema';
