-- =====================================================================
-- #78 · esquema-enlaces-y-editar.sql
-- Las piezas que van juntas, brazalete → pulsera, y editar un pedido o un
-- crédito (pedido del dueño del 01/12/2026; diseño en
-- docs/superpowers/specs/2026-12-01-enlaces-pulsera-y-editar-pedidos-design.md).
-- Depende del #77 (esquema-credito-al-cobrar.sql). Se puede correr varias veces.
--
-- QUÉ HACE
-- 1. LAS PIEZAS QUE VAN JUNTAS. Hay juegos que se cargan separados (collar,
--    aretes, pulsera). El dueño enlaza productos en su formulario y el
--    Mostrador, al poner uno, dice "¿Te interesan también estas?".
--    `producto_enlaces` (por PRODUCTO, `coalesce(familia_id, id)`, nunca por
--    medida; un enlace vale en los dos sentidos), revocada a todos.
--    `admin_enlaces_de(familia, familias)` reemplaza la lista de un producto
--    (solo el administrador). `v_enlaces (familia, enlazada)`, una fila por
--    sentido, para quien es personal activo: solo ids, ningún precio.
-- 2. BRAZALETE ES PULSERA. Todas las piezas de 'brazalete' pasan a
--    'pulsera', y un disparador la convierte siempre: no vuelve aunque
--    alguien la escriba. Los botones de la landing que llevaban al tipo
--    'brazalete' llevan a 'pulsera'.
-- 3. EDITAR UN PEDIDO O UN CRÉDITO (de las dos caras, "por si nos
--    equivocamos"). Junto a `quitar_de_pedido` y `quitar_de_venta`, que no
--    cambian:
--    - `agregar_a_pedido` y `agregar_a_venta` meten una pieza LIBRE a un
--      pedido sin entregar o a una venta por verificar (a crédito o no).
--      Las piezas que ya estaban conservan su precio congelado; la nueva
--      entra a su etiqueta de HOY en $ BCV, con el descuento fijo de la
--      clienta si el pedido o la venta tiene su ficha, nunca bajo su piso
--      (`precio_de_linea`, la regla de siempre), sin tramo ni código. En una
--      venta, en bolívares a la tasa BCV DE ESA VENTA (decisión del dueño).
--    - `cambiar_en_pedido` y `cambiar_en_venta` agregan la buena y después
--      quitan la equivocada con el `quitar_de_*` de siempre, en la misma
--      transacción: así se cambia hasta la única pieza, y el dinero que
--      sobre lo decide el administrador como hoy.
--    - Un apartado no se suelta al editar (decisión del dueño): si agregar
--      sube el total de un pedido confirmado, su `apartado_pct` baja para
--      que el mínimo en dinero quede igual. `pedido_al_dia`, el tope de
--      pedidos sin pagar y `apartadas_de` no cambian.
--    - En un crédito, quitar y cambiar dejan de ser solo del administrador
--      (`venta_item_credito_solo_admin`); anularlo sigue siendo suyo.
--      Agregar mira el tope de la clienta, como `vender_a_credito`.
--
-- DEBERÍA DAR (SQL Editor, después de correrlo)
--   select count(*) from modelos where categoria = 'brazalete';   -- 0
--   select count(*) from pg_proc where proname in
--     ('agregar_a_pedido', 'agregar_a_venta', 'cambiar_en_pedido', 'cambiar_en_venta',
--      'admin_enlaces_de');                                          -- 5
--   Como vendedora, esto TIENE QUE FALLAR:
--     select admin_enlaces_de(1, '{2}');      -- "Solo el administrador..."
--     select * from producto_enlaces;         -- permission denied
--
-- Probado en PGlite sobre la instalación entera (prueba-78a y prueba-78b).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. LAS PIEZAS QUE VAN JUNTAS
-- ---------------------------------------------------------------------

create table if not exists producto_enlaces (
  familia_a  bigint not null,
  familia_b  bigint not null,
  creado_por uuid references perfiles(id),
  creado_en  timestamptz not null default now(),
  primary key (familia_a, familia_b),
  check (familia_a < familia_b)
);
create index if not exists producto_enlaces_b_idx on producto_enlaces (familia_b);
alter table producto_enlaces enable row level security;
revoke all on producto_enlaces from public, anon, authenticated;

-- Reemplaza la lista entera de lo que va con un producto. Ignora el
-- producto mismo, los repetidos y los que no existen. Devuelve cuántos
-- quedaron.
create or replace function admin_enlaces_de(p_familia bigint, p_familias bigint[])
returns int
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_n int;
begin
  if not es_admin() then
    raise exception 'Solo el administrador dice qué piezas van juntas.';
  end if;
  if not exists (select 1 from modelos where coalesce(familia_id, id) = p_familia) then
    raise exception 'Ese producto no existe.';
  end if;
  if cardinality(coalesce(p_familias, '{}')) > 50 then
    raise exception 'Son demasiadas piezas para una sola: con las del juego basta.';
  end if;

  delete from producto_enlaces where p_familia in (familia_a, familia_b);

  insert into producto_enlaces (familia_a, familia_b, creado_por)
  select distinct least(p_familia, f), greatest(p_familia, f), auth.uid()
    from unnest(coalesce(p_familias, '{}')) f
   where f <> p_familia
     and exists (select 1 from modelos m where coalesce(m.familia_id, m.id) = f)
  on conflict do nothing;

  select count(*) into v_n from producto_enlaces where p_familia in (familia_a, familia_b);
  return v_n;
end;
$fn$;
revoke all on function admin_enlaces_de(bigint, bigint[]) from public, anon;
grant execute on function admin_enlaces_de(bigint, bigint[]) to authenticated;

-- Una fila por sentido: el Mostrador busca "lo que va con esta familia".
create or replace view v_enlaces
with (security_invoker = off) as
select e.familia_a as familia, e.familia_b as enlazada from producto_enlaces e where es_personal()
union all
select e.familia_b, e.familia_a from producto_enlaces e where es_personal();
revoke all on v_enlaces from public, anon, authenticated;
grant select on v_enlaces to authenticated;


-- ---------------------------------------------------------------------
-- 2. BRAZALETE ES PULSERA
-- ---------------------------------------------------------------------

create or replace function modelo_brazalete_es_pulsera()
returns trigger
language plpgsql
set search_path = public
as $fn$
begin
  if lower(btrim(coalesce(new.categoria, ''))) = 'brazalete' then
    new.categoria := 'pulsera';
  end if;
  return new;
end;
$fn$;
revoke all on function modelo_brazalete_es_pulsera() from public, anon, authenticated;

drop trigger if exists modelo_brazalete_es_pulsera on modelos;
create trigger modelo_brazalete_es_pulsera
  before insert or update of categoria on modelos
  for each row execute function modelo_brazalete_es_pulsera();

update modelos set categoria = 'pulsera' where lower(btrim(categoria)) = 'brazalete';

-- Los botones de la landing que llevaban a "tipo:brazalete".
update landing_secciones
   set datos = replace(datos::text, '"tipo:brazalete"', '"tipo:pulsera"')::jsonb
 where datos::text like '%"tipo:brazalete"%';
