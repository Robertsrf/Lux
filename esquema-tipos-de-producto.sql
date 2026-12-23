-- =====================================================================
-- LOS TIPOS DE PRODUCTO (#83)
--
-- Depende de: esquema-perfumes.sql (#79) y esquema-landing-y-ofertas.sql
-- (#65). Se puede correr otra vez sin daño. No borra ni cambia ningún dato.
--
-- POR QUÉ
-- Llegaron relojes, carteras y perfumes (dueño, 22/12/2026) y todo se
-- cargaba y se enseñaba como una joya. Ahora hay TIPOS: cada uno con las
-- características que se le preguntan al cargarlo y que la clienta ve.
--
-- * `tipos_producto`: el tipo de un producto lo dice su categoría. Si la
--   categoría es la `clave` de un tipo ('reloj', 'cartera', 'perfume'), es
--   de ese; si no (anillo, collar...), es una joya. Así ningún producto
--   cargado cambia. El dueño crea tipos nuevos en la pantalla Tipos.
-- * `producto_fichas`: por PRODUCTO (`coalesce(familia_id, id)`), sus
--   características, su descripción y sus fotos de más. La foto principal
--   sigue en `modelos`.
-- * `con_descuento`: si el tipo entra en el descuento por cantidad y en las
--   ofertas automáticas. Aquí solo se guarda: quien lo aplica es
--   esquema-descuento-solo-joyas.sql (#84). Este archivo no cambia ninguna
--   función que ya exista.
--
-- Todo revocado: se lee por `v_tipos_producto` y `v_producto_ficha`
-- (públicas, sin un solo costo) y se escribe por `admin_guardar_tipo`,
-- `admin_borrar_tipo` y `admin_guardar_ficha_producto`.
--
-- DEBERÍA DAR
--     select clave, plural, con_descuento from v_tipos_producto order by orden;
--       -- joya t · reloj f · cartera f · perfume f
--     select categoria_con_descuento('anillo'), categoria_con_descuento('reloj');  -- t, f
-- =====================================================================

-- Las características de un tipo: [{clave, nombre, tipo, unidad, opciones, destacado}].
create or replace function tipo_campos_validos(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = public
as $fn$
declare
  c jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 20 then
    return false;
  end if;
  for c in select e from jsonb_array_elements(p) e
  loop
    if jsonb_typeof(c) <> 'object'
       or coalesce(c->>'clave', '') !~ '^[a-z0-9_]{1,40}$'
       or char_length(btrim(coalesce(c->>'nombre', ''))) not between 1 and 40
       or coalesce(c->>'tipo', '') not in ('texto', 'numero', 'opcion', 'varias', 'si_no')
       or char_length(coalesce(c->>'unidad', '')) > 10
       or jsonb_typeof(coalesce(c->'destacado', 'false'::jsonb)) <> 'boolean'
       or jsonb_typeof(coalesce(c->'opciones', '[]'::jsonb)) <> 'array' then
      return false;
    end if;
    if jsonb_array_length(coalesce(c->'opciones', '[]'::jsonb)) > 40
       or (c->>'tipo' in ('opcion', 'varias') and jsonb_array_length(coalesce(c->'opciones', '[]'::jsonb)) = 0)
       or exists (select 1 from jsonb_array_elements(coalesce(c->'opciones', '[]'::jsonb)) o
                   where jsonb_typeof(o) <> 'string' or char_length(btrim(o #>> '{}')) not between 1 and 40) then
      return false;
    end if;
  end loop;
  return (select count(*) = count(distinct e->>'clave') from jsonb_array_elements(p) e);
end;
$fn$;
revoke all on function tipo_campos_validos(jsonb) from public, anon, authenticated;

create table if not exists tipos_producto (
  clave         text primary key check (clave = lower(btrim(clave)) and char_length(clave) between 2 and 30),
  singular      text not null check (char_length(btrim(singular)) between 2 and 30),
  plural        text not null check (char_length(btrim(plural)) between 2 and 30),
  orden         integer not null default 100,
  con_descuento boolean not null default false,
  materiales    text check (materiales is null or char_length(materiales) <= 400),
  campos        jsonb not null default '[]'::jsonb check (tipo_campos_validos(campos)),
  cambiado_por  uuid references perfiles(id),
  cambiado_en   timestamptz not null default now(),
  -- Las joyas son lo de siempre: siempre con su descuento por cantidad.
  constraint joya_con_descuento check (clave <> 'joya' or con_descuento)
);
alter table tipos_producto enable row level security;
revoke all on tipos_producto from public, anon, authenticated;

create table if not exists producto_fichas (
  familia      bigint primary key,
  descripcion  text check (descripcion is null or char_length(descripcion) <= 1200),
  valores      jsonb not null default '{}'::jsonb check (jsonb_typeof(valores) = 'object'),
  fotos        jsonb not null default '[]'::jsonb check (jsonb_typeof(fotos) = 'array'),
  cambiado_por uuid references perfiles(id),
  cambiado_en  timestamptz not null default now()
);
alter table producto_fichas enable row level security;
revoke all on producto_fichas from public, anon, authenticated;

-- Los cuatro de arranque. Correr esto otra vez no pisa lo que cambie el dueño.
insert into tipos_producto (clave, singular, plural, orden, con_descuento, campos) values
('joya', 'Joya', 'Joyas', 10, true, '[]'),
('reloj', 'Reloj', 'Relojes', 20, false, '[
  {"clave":"marca","nombre":"Marca","tipo":"texto","destacado":true},
  {"clave":"modelo","nombre":"Modelo","tipo":"texto"},
  {"clave":"funciones","nombre":"Funciones","tipo":"varias","opciones":["Cronógrafo","Fecha","Día de la semana","Manecillas luminosas","Cronómetro"]},
  {"clave":"movimiento","nombre":"Movimiento","tipo":"opcion","opciones":["Cuarzo","Automático","Digital","Cuerda manual"]},
  {"clave":"caja","nombre":"Tamaño de la caja","tipo":"numero","unidad":"mm"},
  {"clave":"correa","nombre":"Correa","tipo":"opcion","opciones":["Acero","Cuero","Silicona","Malla de acero"]},
  {"clave":"color","nombre":"Color","tipo":"texto"},
  {"clave":"agua","nombre":"Resistencia al agua","tipo":"opcion","opciones":["Salpicaduras","3 ATM","5 ATM","10 ATM"]},
  {"clave":"estuche","nombre":"Trae estuche","tipo":"si_no"}
]'),
('cartera', 'Cartera', 'Carteras', 30, false, '[
  {"clave":"marca","nombre":"Marca","tipo":"texto","destacado":true},
  {"clave":"estilo","nombre":"Estilo","tipo":"opcion","opciones":["Bandolera","De mano","De hombro","Mochila","Tote","Sobre"]},
  {"clave":"material","nombre":"Material","tipo":"texto"},
  {"clave":"color","nombre":"Color","tipo":"texto"},
  {"clave":"medidas","nombre":"Medidas","tipo":"texto","unidad":"cm"},
  {"clave":"cierre","nombre":"Cierre","tipo":"opcion","opciones":["Cremallera","Broche","Imán","Cordón"]},
  {"clave":"compartimientos","nombre":"Compartimientos","tipo":"numero"},
  {"clave":"correa","nombre":"Trae correa larga","tipo":"si_no"}
]'),
('perfume', 'Perfume', 'Perfumes', 40, false, '[
  {"clave":"marca","nombre":"Marca","tipo":"texto","destacado":true},
  {"clave":"concentracion","nombre":"Concentración","tipo":"opcion","opciones":["Eau de Parfum","Eau de Toilette","Parfum","Extrait de Parfum","Body mist"]},
  {"clave":"tamano","nombre":"Tamaño","tipo":"numero","unidad":"ml"}
]')
on conflict (clave) do nothing;

-- ---------------------------------------------------------------------
-- LO QUE SE LEE (sin sesión, sin un solo costo)
-- ---------------------------------------------------------------------

create or replace view v_tipos_producto
with (security_invoker = off) as
select clave, singular, plural, orden, con_descuento, materiales, campos from tipos_producto;
revoke all on v_tipos_producto from public, anon, authenticated;
grant select on v_tipos_producto to anon, authenticated;

create or replace view v_producto_ficha
with (security_invoker = off) as
select f.familia, f.descripcion, f.valores, f.fotos
  from producto_fichas f
 where exists (select 1 from modelos m where coalesce(m.familia_id, m.id) = f.familia and m.activo);
revoke all on v_producto_ficha from public, anon, authenticated;
grant select on v_producto_ficha to anon, authenticated;

-- La regla, una vez: una categoría sin tipo propio es una joya.
create or replace function categoria_con_descuento(p_categoria text)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select coalesce((select t.con_descuento from tipos_producto t where t.clave = lower(btrim(p_categoria))), true);
$fn$;
revoke all on function categoria_con_descuento(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- LO QUE ESCRIBE (solo el administrador)
-- ---------------------------------------------------------------------

-- Crea un tipo (p_clave null: sale del singular) o cambia el que hay. La
-- clave es la categoría de sus productos: no cambia al renombrarlo.
create or replace function admin_guardar_tipo(
  p_clave text, p_singular text, p_plural text, p_con_descuento boolean, p_materiales text, p_campos jsonb)
returns text
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_singular text := regexp_replace(btrim(coalesce(p_singular, '')), '\s+', ' ', 'g');
  v_plural   text := regexp_replace(btrim(coalesce(p_plural, '')), '\s+', ' ', 'g');
  v_clave    text := nullif(lower(btrim(coalesce(p_clave, ''))), '');
  v_campos   jsonb := coalesce(p_campos, '[]'::jsonb);
begin
  if not es_admin() then
    raise exception 'Solo el administrador cambia los tipos de producto.';
  end if;
  if char_length(v_singular) not between 2 and 30 or char_length(v_plural) not between 2 and 30 then
    raise exception 'Escribe el nombre en singular y en plural, de 2 a 30 letras: Reloj, Relojes.';
  end if;
  if not tipo_campos_validos(v_campos) then
    raise exception 'Revisa las características: cada una con su nombre (hasta 40 letras), sin repetirse, hasta 20, y las de elegir con al menos una opción.';
  end if;

  if v_clave is null then
    v_clave := lower(v_singular);
    if exists (select 1 from tipos_producto where clave = v_clave) then
      raise exception 'Ya hay un tipo que se llama %.', v_singular;
    end if;
    insert into tipos_producto (clave, singular, plural, orden, con_descuento, materiales, campos, cambiado_por)
    values (v_clave, v_singular, v_plural, (select coalesce(max(orden), 0) + 10 from tipos_producto),
            coalesce(p_con_descuento, false), nullif(btrim(coalesce(p_materiales, '')), ''), v_campos, auth.uid());
    return v_clave;
  end if;

  update tipos_producto
     set singular = v_singular, plural = v_plural,
         con_descuento = clave = 'joya' or coalesce(p_con_descuento, con_descuento),
         materiales = nullif(btrim(coalesce(p_materiales, '')), ''),
         campos = v_campos, cambiado_por = auth.uid(), cambiado_en = now()
   where clave = v_clave;
  if not found then
    raise exception 'Ese tipo no existe.';
  end if;
  return v_clave;
end;
$fn$;
revoke all on function admin_guardar_tipo(text, text, text, boolean, text, jsonb) from public, anon;
grant execute on function admin_guardar_tipo(text, text, text, boolean, text, jsonb) to authenticated;

-- Un tipo con productos no se borra: volverían a ser joyas, con descuento.
create or replace function admin_borrar_tipo(p_clave text)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_clave text := lower(btrim(coalesce(p_clave, '')));
begin
  if not es_admin() then
    raise exception 'Solo el administrador cambia los tipos de producto.';
  end if;
  if v_clave in ('joya', 'perfume') then
    raise exception 'Ese tipo no se borra: el sistema lo usa.';
  end if;
  if exists (select 1 from modelos where lower(btrim(categoria)) = v_clave) then
    raise exception 'Ese tipo ya tiene productos: no se borra.';
  end if;
  delete from tipos_producto where clave = v_clave;
  if not found then
    raise exception 'Ese tipo no existe.';
  end if;
end;
$fn$;
revoke all on function admin_borrar_tipo(text) from public, anon;
grant execute on function admin_borrar_tipo(text) to authenticated;

-- La ficha entera de un producto. De `p_valores` queda solo lo que el tipo
-- del producto pregunta, escrito; lo demás se ignora.
create or replace function admin_guardar_ficha_producto(
  p_familia bigint, p_descripcion text, p_valores jsonb, p_fotos jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_fotos   jsonb := coalesce(p_fotos, '[]'::jsonb);
  v_valores jsonb;
  v_cat     text;
begin
  if not es_admin() then
    raise exception 'Solo el administrador cambia la ficha de un producto.';
  end if;
  select lower(btrim(m.categoria)) into v_cat
    from modelos m where coalesce(m.familia_id, m.id) = p_familia
   order by (m.id = p_familia) desc limit 1;
  if not found then
    raise exception 'Ese producto no existe.';
  end if;
  if char_length(coalesce(p_descripcion, '')) > 1200 then
    raise exception 'La descripción es de hasta 1.200 letras.';
  end if;
  if jsonb_typeof(v_fotos) <> 'array' or jsonb_array_length(v_fotos) > 8 then
    raise exception 'Son hasta 8 fotos más por producto.';
  end if;
  -- Rutas de nuestro almacén, nunca una dirección de otro sitio.
  if exists (select 1 from jsonb_array_elements(v_fotos) f
              where jsonb_typeof(f) <> 'object'
                 or coalesce(f->>'foto_path', '') !~ '^[A-Za-z0-9_][A-Za-z0-9_./-]{0,199}$'
                 or coalesce(f->>'foto_thumb_path', '') !~ '^[A-Za-z0-9_][A-Za-z0-9_./-]{0,199}$'
                 or f->>'foto_path' like '%..%' or f->>'foto_thumb_path' like '%..%') then
    raise exception 'Una de las fotos no se subió bien. Quítala y ponla otra vez.';
  end if;
  if p_valores is not null and jsonb_typeof(p_valores) <> 'object' then
    raise exception 'Las características no llegaron bien.';
  end if;

  select coalesce(jsonb_object_agg(c->>'clave', btrim(p_valores->>(c->>'clave'))), '{}'::jsonb)
    into v_valores
    from tipos_producto t, jsonb_array_elements(t.campos) c
   where t.clave = coalesce((select x.clave from tipos_producto x where x.clave = v_cat), 'joya')
     and btrim(coalesce(p_valores->>(c->>'clave'), '')) <> '';
  if exists (select 1 from jsonb_each_text(v_valores) v where char_length(v.value) > 160) then
    raise exception 'Una característica es muy larga: hasta 160 letras. Lo demás va en la descripción.';
  end if;

  insert into producto_fichas (familia, descripcion, valores, fotos, cambiado_por, cambiado_en)
  values (p_familia, nullif(btrim(coalesce(p_descripcion, '')), ''), v_valores,
          (select coalesce(jsonb_agg(jsonb_build_object('foto_path', f->>'foto_path', 'foto_thumb_path', f->>'foto_thumb_path') order by n), '[]'::jsonb)
             from jsonb_array_elements(v_fotos) with ordinality u(f, n)),
          auth.uid(), now())
  on conflict (familia) do update
    set descripcion = excluded.descripcion, valores = excluded.valores, fotos = excluded.fotos,
        cambiado_por = excluded.cambiado_por, cambiado_en = excluded.cambiado_en;
end;
$fn$;
revoke all on function admin_guardar_ficha_producto(bigint, text, jsonb, jsonb) from public, anon;
grant execute on function admin_guardar_ficha_producto(bigint, text, jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
