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


-- ---------------------------------------------------------------------
-- 3. EDITAR UN PEDIDO O UN CRÉDITO
-- ---------------------------------------------------------------------

-- Que agregar no suelte un apartado: si el total de un pedido confirmado
-- subió, su % mínimo baja para que el mínimo en DINERO quede el mismo
-- (40 % de $10 = $4; con $12, 33,33 %). Hacia abajo, a dos decimales: así
-- el mínimo nunca pasa de lo que ya se pedía. Por dentro.
create or replace function ajustar_apartado_pct(p_reserva_id bigint, p_pct_antes numeric, p_total_antes numeric)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  r reservas%rowtype;
begin
  select * into r from reservas where id = p_reserva_id;
  if r.estado = 'confirmada' and p_pct_antes is not null and r.apartado_pct is not null
     and r.total_usd > coalesce(p_total_antes, 0) and r.total_usd > 0 then
    update reservas
       set apartado_pct = least(p_pct_antes, floor(p_pct_antes * p_total_antes / r.total_usd * 100) / 100)
     where id = r.id;
  end if;
end;
$fn$;
revoke all on function ajustar_apartado_pct(bigint, numeric, numeric) from public, anon, authenticated;

-- El motivo que se escribe al editar: obligatorio y corto, como en Quitar.
create or replace function motivo_de_cambio(p_motivo text)
returns text
language plpgsql
immutable
set search_path = public
as $fn$
begin
  if nullif(btrim(coalesce(p_motivo, '')), '') is null then
    raise exception 'Escribe por qué se cambia: queda en la historia.';
  end if;
  if length(btrim(p_motivo)) > 300 then
    raise exception 'El motivo es muy largo: dilo en menos de 300 letras.';
  end if;
  return btrim(p_motivo);
end;
$fn$;
revoke all on function motivo_de_cambio(text) from public, anon, authenticated;

-- Agregar una pieza a un pedido sin entregar. Entra a su etiqueta de hoy,
-- con el descuento fijo de la clienta si el pedido tiene su ficha, nunca
-- bajo su piso. Las demás piezas no cambian de precio.
create or replace function agregar_a_pedido(
  p_reserva_id bigint,
  p_modelo_id  bigint,
  p_cantidad   int,
  p_motivo     text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  r         reservas%rowtype;
  v_fase    text;
  v_motivo  text;
  v_libre   int;
  v_tiene   int;
  v_clienta numeric := 0;
  v_tasa    tasas%rowtype;
  p         record;
  v_total   numeric(12,4);
begin
  if not es_personal() then
    raise exception 'Hay que iniciar sesión.';
  end if;
  v_motivo := motivo_de_cambio(p_motivo);
  if coalesce(p_cantidad, 0) <= 0 then
    raise exception 'Di cuántas piezas se agregan.';
  end if;

  select * into r from reservas where id = p_reserva_id for update;
  if not found then
    raise exception 'Ese pedido no existe.';
  end if;
  v_fase := fase_pedido(r.id);
  if v_fase = 'entregado' then
    raise exception 'Ese pedido ya se entregó: lo que se lleve ahora es una venta nueva.';
  end if;
  if v_fase not in ('esperando_pago', 'reportado', 'apartado', 'pagado') then
    raise exception 'Ese pedido está cerrado o vencido: haz uno nuevo.';
  end if;
  if not pedido_con_precio(r.id) then
    raise exception 'Es un pedido de antes del apartado, sin precio por pieza: cancélalo y haz uno nuevo con lo que sí quiere.';
  end if;

  perform pg_advisory_xact_lock(p_modelo_id);

  select coalesce(sum(l.libre), 0) into v_libre from v_existencia_libre l where l.modelo_id = p_modelo_id;
  if v_libre < p_cantidad then
    raise exception 'De esa pieza quedan % libres y quieres agregar %.', v_libre, p_cantidad;
  end if;

  select * into v_tasa from tasas where vigente limit 1;
  if r.cliente_id is not null then
    v_clienta := descuento_de_clienta(r.cliente_id);
  end if;
  select * into p from precio_de_linea(p_modelo_id, null, v_clienta, v_tasa.tasa_bcv);

  select coalesce(sum(cantidad), 0) into v_tiene
    from reserva_items where reserva_id = r.id and modelo_id = p_modelo_id;

  insert into reserva_items (reserva_id, modelo_id, cantidad, precio_usd, precio_lista_usd, motivo_rebaja)
  values (r.id, p_modelo_id, p_cantidad, p.precio_usd, p.precio_lista,
          case when p.motivo = 'tramo' then 'cliente' else p.motivo end);

  select round(coalesce(sum(precio_usd * cantidad), 0), 4) into v_total from reserva_items where reserva_id = r.id;
  update reservas
     set total_usd    = v_total,
         subtotal_usd = (select round(coalesce(sum(coalesce(precio_lista_usd, precio_usd) * cantidad), 0), 4)
                           from reserva_items where reserva_id = r.id),
         piezas       = (select coalesce(sum(cantidad), 0) from reserva_items where reserva_id = r.id)
   where id = r.id;

  insert into pedido_cambios (reserva_id, modelo_id, antes, despues, total_antes, total_despues, motivo, cambiado_por)
  values (r.id, p_modelo_id, v_tiene, v_tiene + p_cantidad, r.total_usd, v_total, v_motivo, auth.uid());

  perform ajustar_apartado_pct(r.id, r.apartado_pct, r.total_usd);
  perform pedido_al_dia(r.id);

  return jsonb_build_object('total_usd', v_total, 'falta_bcv', falta_pedido_bcv(r.id));
end;
$fn$;
revoke all on function agregar_a_pedido(bigint, bigint, int, text) from public, anon;
grant execute on function agregar_a_pedido(bigint, bigint, int, text) to authenticated;

-- Lo que debe la clienta de un crédito, para mirar su tope. Null si la
-- venta no es a crédito o la clienta no tiene tope. Bloquea su ficha: dos
-- cambios a la vez no se saltan el tope. Por dentro.
create or replace function deuda_para_tope(p_venta_id bigint)
returns numeric
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_cliente bigint;
  v_tope    numeric;
begin
  select cliente_id into v_cliente from ventas where id = p_venta_id and credito_vence is not null;
  if v_cliente is null then return null; end if;
  select credito_tope_usd into v_tope from clientes where id = v_cliente for update;
  if v_tope is null then return null; end if;
  return deuda_comprobada_de(v_cliente);
end;
$fn$;
revoke all on function deuda_para_tope(bigint) from public, anon, authenticated;

-- Un crédito con tope: lo que debe después no puede pasarlo, salvo que el
-- cambio no le sume deuda (una clienta que ya estaba sobre su tope puede
-- cambiar una pieza por otra igual o más barata). Por dentro.
create or replace function mirar_tope_de_venta(p_venta_id bigint, p_debia numeric)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_cliente bigint;
  v_tope    numeric;
  v_debe    numeric;
begin
  if p_debia is null then return; end if;
  select v.cliente_id, c.credito_tope_usd into v_cliente, v_tope
    from ventas v join clientes c on c.id = v.cliente_id
   where v.id = p_venta_id;
  v_debe := deuda_comprobada_de(v_cliente);
  if v_tope is not null and v_debe > v_tope + 0.005 and v_debe > p_debia + 0.005 then
    raise exception 'Con esa pieza debería $% BCV (sin contar pagos sin comprobar) y su tope es $% BCV.',
      to_char(v_debe, 'FM999G999G990D00'), to_char(v_tope, 'FM999G999G990D00');
  end if;
end;
$fn$;
revoke all on function mirar_tope_de_venta(bigint, numeric) from public, anon, authenticated;

-- Agregar una pieza a una venta por verificar (a crédito o no). Sale de
-- esa ubicación, libre, y entra en bolívares a la tasa BCV DE LA VENTA.
-- El tope del crédito lo mira quien la llama (`agregar_a_venta` enseguida;
-- `cambiar_en_venta` cuando ya salió la otra pieza). Por dentro.
create or replace function agregar_a_venta_dentro(
  p_venta_id     bigint,
  p_modelo_id    bigint,
  p_ubicacion_id bigint,
  p_cantidad     int,
  p_motivo       text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v          ventas%rowtype;
  v_motivo   text;
  v_hay      int;
  v_libre    int;
  v_tiene    int;
  v_clienta  numeric := 0;
  p          record;
  v_bs       numeric(14,2);
  v_total_bs numeric(14,2);
begin
  if not es_personal() then
    raise exception 'Hay que iniciar sesión.';
  end if;
  v_motivo := motivo_de_cambio(p_motivo);
  if coalesce(p_cantidad, 0) <= 0 then
    raise exception 'Di cuántas piezas se agregan.';
  end if;

  select * into v from ventas where id = p_venta_id for update;
  if not found then raise exception 'Esa venta no existe.'; end if;
  if v.devolucion_de is not null then raise exception 'Eso es una nota de crédito, no una venta.'; end if;
  if v.anulada then raise exception 'Esa venta está anulada.'; end if;
  if not v.por_verificar then
    raise exception 'Esa venta ya se verificó: lo que se lleve ahora es una venta nueva.';
  end if;
  if exists (select 1 from reservas where venta_id = v.id)
     or exists (select 1 from apartados where venta_id = v.id) then
    raise exception 'Esa venta salió de un pedido: lo que se le cambia lo decide el administrador.';
  end if;

  perform pg_advisory_xact_lock(p_modelo_id);

  select e.cantidad into v_hay
    from existencias e
   where e.modelo_id = p_modelo_id and e.ubicacion_id = p_ubicacion_id
   for update;
  select l.libre into v_libre
    from v_existencia_libre l
   where l.modelo_id = p_modelo_id and l.ubicacion_id = p_ubicacion_id;
  if v_hay is null or coalesce(v_libre, 0) < p_cantidad then
    raise exception 'De esa pieza quedan % libres en esa ubicación y quieres agregar %.', coalesce(v_libre, 0), p_cantidad;
  end if;

  if v.cliente_id is not null then
    v_clienta := descuento_de_clienta(v.cliente_id);
  end if;
  select * into p from precio_de_linea(p_modelo_id, null, v_clienta, v.tasa_bcv_usada);
  v_bs := round(p.precio_usd * v.tasa_bcv_usada, 2);

  select coalesce(sum(cantidad), 0) into v_tiene
    from venta_items where venta_id = v.id and modelo_id = p_modelo_id;

  update existencias
     set cantidad = cantidad - p_cantidad, actualizado_en = now()
   where modelo_id = p_modelo_id and ubicacion_id = p_ubicacion_id;

  insert into venta_items (venta_id, modelo_id, ubicacion_id, cantidad,
                           precio_unitario_usd, precio_unitario_bs, precio_lista_usd,
                           costo_puesto_usd_snap, costo_operativo_usd_snap, motivo_rebaja)
  values (v.id, p_modelo_id, p_ubicacion_id, p_cantidad,
          p.precio_usd, v_bs, p.precio_lista, p.costo, coalesce(costo_operativo_por_pieza(), 0),
          case when p.motivo = 'tramo' then 'cliente' else p.motivo end);

  -- El total como lo calcula registrar_venta: cada línea a sus bolívares
  -- congelados, más lo de fuera del catálogo.
  select coalesce(sum(precio_unitario_bs * cantidad), 0) + coalesce(v.extra_bs, 0)
    into v_total_bs
    from venta_items where venta_id = v.id;
  update ventas
     set total_bs  = v_total_bs,
         total_usd = round(v_total_bs / v.tasa_venta_usada, 4)
   where id = v.id;

  insert into venta_cambios (venta_id, modelo_id, antes, despues, total_antes_bs, total_despues_bs, motivo, cambiado_por)
  values (v.id, p_modelo_id, v_tiene, v_tiene + p_cantidad, v.total_bs, v_total_bs, v_motivo, auth.uid());

  return jsonb_build_object(
    'total_bs', v_total_bs,
    'total_bcv', round(v_total_bs / nullif(v.tasa_bcv_usada, 0), 4),
    'falta_bcv', falta_bcv_de(v.id));
end;
$fn$;
revoke all on function agregar_a_venta_dentro(bigint, bigint, bigint, int, text) from public, anon, authenticated;

create or replace function agregar_a_venta(
  p_venta_id     bigint,
  p_modelo_id    bigint,
  p_ubicacion_id bigint,
  p_cantidad     int,
  p_motivo       text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_debia numeric;
  v_resp  jsonb;
begin
  if not es_personal() then
    raise exception 'Hay que iniciar sesión.';
  end if;
  v_debia := deuda_para_tope(p_venta_id);
  v_resp  := agregar_a_venta_dentro(p_venta_id, p_modelo_id, p_ubicacion_id, p_cantidad, p_motivo);
  perform mirar_tope_de_venta(p_venta_id, v_debia);
  return v_resp;
end;
$fn$;
revoke all on function agregar_a_venta(bigint, bigint, bigint, int, text) from public, anon;
grant execute on function agregar_a_venta(bigint, bigint, bigint, int, text) to authenticated;

-- Cambiar una pieza por otra: primero entra la buena (así se cambia hasta
-- la única) y después sale la equivocada por el Quitar de siempre, que
-- decide el dinero que sobre. Una sola transacción.
create or replace function cambiar_en_pedido(
  p_reserva_id       bigint,
  p_quitar_modelo    bigint,
  p_quitar_cantidad  int,
  p_agregar_modelo   bigint,
  p_agregar_cantidad int,
  p_motivo           text,
  p_devolver         boolean default null,
  p_metodo           text    default null,
  p_monto            numeric default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  r      reservas%rowtype;
  v_resp jsonb;
begin
  if not es_personal() then
    raise exception 'Hay que iniciar sesión.';
  end if;
  if p_quitar_modelo = p_agregar_modelo then
    raise exception 'Es la misma pieza: para cambiar la cantidad, quita o agrega.';
  end if;
  select * into r from reservas where id = p_reserva_id for update;
  if not found then
    raise exception 'Ese pedido no existe.';
  end if;
  if not exists (select 1 from reserva_items where reserva_id = r.id and modelo_id = p_quitar_modelo and cantidad > 0) then
    raise exception 'Esa pieza no está en el pedido.';
  end if;

  perform agregar_a_pedido(r.id, p_agregar_modelo, p_agregar_cantidad, p_motivo);
  v_resp := quitar_de_pedido(r.id, p_quitar_modelo, p_quitar_cantidad, p_motivo, p_devolver, p_metodo, p_monto);
  -- El % mínimo, medido contra el total de ANTES del cambio y el de
  -- ahora (agregar lo midió contra el total con las dos piezas dentro).
  if r.apartado_pct is not null then
    update reservas set apartado_pct = r.apartado_pct where id = r.id and apartado_pct is not null;
    perform ajustar_apartado_pct(r.id, r.apartado_pct, r.total_usd);
    perform pedido_al_dia(r.id);
  end if;
  return v_resp || jsonb_build_object('falta_bcv', falta_pedido_bcv(r.id));
end;
$fn$;
revoke all on function cambiar_en_pedido(bigint, bigint, int, bigint, int, text, boolean, text, numeric) from public, anon;
grant execute on function cambiar_en_pedido(bigint, bigint, int, bigint, int, text, boolean, text, numeric) to authenticated;

create or replace function cambiar_en_venta(
  p_venta_id         bigint,
  p_quitar_modelo    bigint,
  p_quitar_cantidad  int,
  p_agregar_modelo   bigint,
  p_ubicacion_id     bigint,
  p_agregar_cantidad int,
  p_motivo           text,
  p_devolver         boolean default null,
  p_metodo           text    default null,
  p_monto            numeric default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_debia numeric;
  v_resp  jsonb;
begin
  if not es_personal() then
    raise exception 'Hay que iniciar sesión.';
  end if;
  if p_quitar_modelo = p_agregar_modelo then
    raise exception 'Es la misma pieza: para cambiar la cantidad, quita o agrega.';
  end if;
  if not exists (select 1 from venta_items where venta_id = p_venta_id and modelo_id = p_quitar_modelo and cantidad > 0) then
    raise exception 'Esa pieza no está en la venta.';
  end if;
  -- El tope se mira al final, con la otra pieza ya fuera: cambiar una de
  -- $20 por otra de $20 no le suma deuda aunque esté en su tope.
  v_debia := deuda_para_tope(p_venta_id);
  perform agregar_a_venta_dentro(p_venta_id, p_agregar_modelo, p_ubicacion_id, p_agregar_cantidad, p_motivo);
  v_resp := quitar_de_venta(p_venta_id, p_quitar_modelo, p_quitar_cantidad, p_motivo, p_devolver, p_metodo, p_monto);
  perform mirar_tope_de_venta(p_venta_id, v_debia);
  return v_resp;
end;
$fn$;
revoke all on function cambiar_en_venta(bigint, bigint, int, bigint, bigint, int, text, boolean, text, numeric) from public, anon;
grant execute on function cambiar_en_venta(bigint, bigint, int, bigint, bigint, int, text, boolean, text, numeric) to authenticated;

-- En un crédito, quitar o cambiar una pieza deja de ser solo del
-- administrador (decisión del dueño, "por si nos equivocamos"): basta ser
-- personal activo. Anular un crédito entero sigue siendo suyo
-- (`venta_credito_solo_admin`, que no se toca).
create or replace function venta_item_credito_solo_admin()
returns trigger
language plpgsql
set search_path = public
as $fn$
begin
  if exists (select 1 from ventas where id = new.venta_id and credito_vence is not null)
     and auth.uid() is not null and not es_personal() then
    raise exception 'Esa venta es a crédito: la cambia alguien de la tienda.';
  end if;
  return new;
end;
$fn$;
revoke all on function venta_item_credito_solo_admin() from public, anon, authenticated;
