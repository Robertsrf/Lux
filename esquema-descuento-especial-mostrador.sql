-- =====================================================================
-- #96 · esquema-descuento-especial-mostrador.sql
-- Descuento especial de cliente en Mostrador sin tope del 10 %
-- (pedido del dueño del 30/12/2026).
-- Depende de: #95 (esquema-ventas-confirmadas-revendedor.sql).
-- Se puede correr varias veces sin daño. No altera ventas históricas.
--
-- QUÉ HACE
-- 1. `v_clientes` gana al final `descuento_especial_sin_tope` (`boolean`,
--    verdadero cuando `clientes.descuento_pct > 0`), con el mismo filtro
--    `es_personal()` del #85. Así el Mostrador sabe si el #96 ya está
--    instalado sin alterar ventas de revendedores sin `clientes.descuento_pct`.
-- 2. Cuando un cliente registrado tiene un descuento especial asignado en
--    su ficha (`clientes.descuento_pct > 0`), `precio_de_linea` y
--    `partes_de_linea` IGNORAN la regla de máximo 10 % del mostrador
--    (`descuento_max_mostrador_pct` / `precio_minimo_de`) y el piso de
--    margen, permitiendo aplicar el porcentaje asignado íntegro sobre la
--    etiqueta —tanto automático como si quien cobra ajusta manualmente el
--    monto o porcentaje hasta ese descuento asignado.
--    - Para clientes sin descuento especial (`clientes.descuento_pct` vacío),
--      todo sigue exactamente igual: tope del 10 % en regateo y piso de margen
--      en tramos.
--    - Si además hay un tramo o código mayor al del cliente, gana el mayor
--      sin cobrar nunca más caro que el precio especial del cliente.
-- 3. Conserva las firmas exactas de `registrar_venta`, `apartar_en_tienda`
--    (cero impacto en navegadores abiertos) y preserva `search_path =
--    lux_interno, public` y el FIFO del #87.
--
-- DEBERÍA DAR (SQL Editor, después de correrlo)
--   select id, nombre_completo, descuento_pct, descuento_especial_sin_tope
--     from v_clientes where descuento_pct is not null;
--   Con un cliente con 20 % asignado y una pieza de $20 BCV, el mostrador
--   cobra $16,00 BCV (20 % real, ignorando el tope de 10 % de regateo).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. DESCUENTO ASIGNADO A UN CLIENTE REGISTRADO (`clientes.descuento_pct`)
-- ---------------------------------------------------------------------

create or replace function public.descuento_de_clienta(p_cliente_id bigint)
returns numeric
language sql
stable
security definer
set search_path = lux_interno, public
as $fn$
  select coalesce((select c.descuento_pct from public.clientes c where c.id = p_cliente_id), 0);
$fn$;
revoke all on function public.descuento_de_clienta(bigint) from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 2. VISTA v_clientes (misma estructura del #71/#85 + descuento_especial_sin_tope AL FINAL)
-- ---------------------------------------------------------------------

create or replace view public.v_clientes
with (security_invoker = off) as
select
  c.id,
  c.cedula,
  c.cedula_digitos,
  c.nombre,
  c.apellido,
  c.nombre_completo,
  c.telefono,
  c.notas,
  c.creado_en,
  coalesce(r.compras, 0)   as compras,
  coalesce(r.piezas, 0)    as piezas,
  coalesce(r.total_usd, 0) as total_usd,
  r.primera_compra,
  r.ultima_compra,
  (r.ultima_compra + make_interval(months => public.meses_servicio())) as servicio_hasta,
  (r.ultima_compra is not null
   and now() < r.ultima_compra + make_interval(months => public.meses_servicio())) as servicio_vigente,
  coalesce(r.total_bcv, 0) as total_bcv,
  rv.nombre                as revendedor,
  c.descuento_pct,
  (select x.nombre from public.revendedores x where x.cliente_id = c.id) as es_revendedor,
  c.credito_dias,
  c.credito_tope_usd,
  (coalesce(c.descuento_pct, 0) > 0) as descuento_especial_sin_tope
from public.clientes c
left join public.revendedores rv on rv.id = c.revendedor_id
left join lateral (
  select
    count(*) filter (where v.devolucion_de is null)        as compras,
    sum(v.total_usd)                                       as total_usd,
    sum(v.total_bs / v.tasa_bcv_usada)                     as total_bcv,
    min(v.fecha) filter (where v.devolucion_de is null)    as primera_compra,
    max(v.fecha) filter (where v.devolucion_de is null)    as ultima_compra,
    coalesce(sum(p.piezas), 0)                             as piezas
  from public.ventas v
  left join lateral (
    select coalesce(sum(i.cantidad), 0) as piezas
      from public.venta_items i where i.venta_id = v.id
  ) p on true
  where v.cliente_id = c.id and not v.anulada
) r on true
where (select public.es_personal());

revoke all on public.v_clientes from public, anon;
grant select on public.v_clientes to authenticated;


-- ---------------------------------------------------------------------
-- 3. PRECIO DE LÍNEA Y PARTES DE LÍNEA (ignoran tope 10 % con descuento especial)
-- Ambas están revocadas a anon/authenticated (uso interno de RPCs).
-- Se sustituye la firma dentro de esta misma transacción para evitar
-- sobrecargas ambiguas al llamarse con 4 o 7 argumentos.
-- ---------------------------------------------------------------------

drop function if exists public.partes_de_linea(bigint, integer, numeric, numeric, jsonb, integer, numeric);
drop function if exists public.partes_de_linea(bigint, integer, numeric, numeric, jsonb, integer, numeric, numeric);
drop function if exists public.precio_de_linea(bigint, numeric, numeric, numeric);
drop function if exists public.precio_de_linea(bigint, numeric, numeric, numeric, numeric);

create or replace function public.precio_de_linea(
  p_modelo_id   bigint,
  p_pedido      numeric,
  p_desc        numeric,
  p_tasa_bcv    numeric,
  p_clienta_pct numeric default 0,
  out nombre       text,
  out precio_lista numeric,
  out precio_usd   numeric,
  out motivo       text,
  out costo        numeric
)
language plpgsql
stable
security definer
set search_path = lux_interno, public
as $fn$
declare
  v_piso         numeric(12,4);
  v_clienta      numeric(5,2) := least(greatest(coalesce(p_clienta_pct, 0), 0), 99.99);
  v_piso_clienta numeric(12,4);
begin
  select m.nombre || coalesce(' · ' || m.variante, ''),
         coalesce(m.precio_override_usd, g.precio_usd),
         m.costo_puesto_usd
    into nombre, precio_lista, costo
    from public.modelos m
    left join public.grupos_precio g on g.id = m.grupo_precio_id
   where m.id = p_modelo_id and m.activo;

  if not found then
    raise exception 'El modelo % no existe o esta retirado.', p_modelo_id;
  end if;
  if precio_lista is null then
    raise exception 'El modelo "%" no tiene precio: falta asignarle un grupo.', nombre;
  end if;

  precio_usd := precio_lista;
  motivo     := null;

  if v_clienta > 0 then
    -- Cliente registrado con descuento especial asignado: ignora el tope del 10 %
    -- y permite registrar hasta el porcentaje asignado íntegro sobre la etiqueta.
    v_piso_clienta := greatest(round(precio_lista * (1 - v_clienta / 100), 4), 0);

    if coalesce(p_desc, 0) > v_clienta then
      -- Si un tramo o código supera incluso al del cliente, gana el mayor sin
      -- cobrar nunca más caro que el precio especial del cliente.
      v_piso := least(coalesce(piso_margen_de(p_modelo_id), precio_lista), v_piso_clienta);
      precio_usd := least(precio_lista,
                          greatest(round(precio_lista * (1 - p_desc / 100), 4), v_piso));
      if precio_usd < precio_lista then
        motivo := 'tramo';
      end if;

    elsif p_pedido is not null then
      -- Ajuste manual en mostrador para un cliente con descuento especial:
      -- se permite cualquier monto desde su precio especial asignado hasta la etiqueta.
      v_piso := least(coalesce(precio_minimo_de(p_modelo_id), precio_lista), v_piso_clienta);
      if round(p_pedido * p_tasa_bcv, 2) < round(v_piso * p_tasa_bcv, 2) then
        raise exception 'No puedes vender "%" por menos de Bs %. Ese es el minimo para este cliente.',
          nombre, to_char(round(v_piso * p_tasa_bcv, 2), 'FM999G999G990D00');
      end if;
      if round(p_pedido * p_tasa_bcv, 2) > round(precio_lista * p_tasa_bcv, 2) then
        raise exception 'El precio de "%" no puede pasar de su precio de lista.', nombre;
      end if;
      precio_usd := least(greatest(p_pedido, v_piso), precio_lista);
      if precio_usd < precio_lista then
        motivo := 'cliente';
      end if;

    else
      -- Aplicación automática del descuento asignado al cliente, sin tope del 10 %.
      precio_usd := least(precio_lista, v_piso_clienta);
      if precio_usd < precio_lista then
        motivo := 'cliente';
      end if;
    end if;

  elsif coalesce(p_desc, 0) > 0 then
    v_piso := coalesce(piso_margen_de(p_modelo_id), precio_lista);
    precio_usd := least(precio_lista,
                        greatest(round(precio_lista * (1 - p_desc / 100), 4), v_piso));
    if precio_usd < precio_lista then
      motivo := 'tramo';
    end if;

  elsif p_pedido is not null then
    v_piso := coalesce(precio_minimo_de(p_modelo_id), precio_lista);
    if round(p_pedido * p_tasa_bcv, 2) < round(v_piso * p_tasa_bcv, 2) then
      raise exception 'No puedes vender "%" por menos de Bs %. Ese es el minimo.',
        nombre, to_char(round(v_piso * p_tasa_bcv, 2), 'FM999G999G990D00');
    end if;
    if round(p_pedido * p_tasa_bcv, 2) > round(precio_lista * p_tasa_bcv, 2) then
      raise exception 'El precio de "%" no puede pasar de su precio de lista.', nombre;
    end if;
    precio_usd := least(greatest(p_pedido, v_piso), precio_lista);
    if precio_usd < precio_lista then
      motivo := 'regateo';
    end if;
  end if;
end;
$fn$;
revoke all on function public.precio_de_linea(bigint, numeric, numeric, numeric, numeric) from public, anon, authenticated;

create or replace function public.partes_de_linea(
  p_modelo_id   bigint,
  p_cantidad    integer,
  p_pedido      numeric,
  p_tramo       numeric,
  p_oferta      jsonb,
  p_ya          integer,
  p_tasa_bcv    numeric,
  p_clienta_pct numeric default 0
)
returns table (orden integer, cantidad integer, nombre text, precio_lista numeric, precio_usd numeric,
               motivo text, costo numeric, oferta_codigo_id bigint, oferta_codigo text,
               precio_sin_oferta_usd numeric, motivo_sin_oferta text)
language plpgsql
stable
security definer
set search_path = lux_interno, public
as $fn$
declare
  v_pct     numeric := 0;
  v_cubre   integer := 0;
  v_tramo   numeric := coalesce(p_tramo, 0);
  v_clienta numeric := coalesce(p_clienta_pct, 0);
  p         record;
  s         record;
begin
  if p_oferta is not null then
    v_pct   := coalesce((p_oferta->>'pct')::numeric, 0);
    v_cubre := greatest(least(coalesce(p_cantidad, 0),
                              coalesce((p_oferta->>'unidades')::int, 0) - coalesce(p_ya, 0)), 0);
  end if;

  if v_cubre > 0 then
    select * into s from public.precio_de_linea(p_modelo_id, null, v_tramo, p_tasa_bcv, v_clienta);
    select * into p from public.precio_de_linea(p_modelo_id, null, greatest(v_tramo, v_pct), p_tasa_bcv, v_clienta);
    orden                 := 1;
    cantidad              := v_cubre;
    nombre                := p.nombre;
    precio_lista          := p.precio_lista;
    precio_usd            := p.precio_usd;
    motivo                := case when p.motivo is not null and p.precio_usd < s.precio_usd then 'oferta' else p.motivo end;
    costo                 := p.costo;
    oferta_codigo_id      := (p_oferta->>'codigo_id')::bigint;
    oferta_codigo         := p_oferta->>'codigo';
    precio_sin_oferta_usd := s.precio_usd;
    motivo_sin_oferta     := s.motivo;
    return next;
  end if;

  if coalesce(p_cantidad, 0) > v_cubre then
    select * into p from public.precio_de_linea(p_modelo_id, p_pedido, p_tramo, p_tasa_bcv, v_clienta);
    orden                 := 2;
    cantidad              := p_cantidad - v_cubre;
    nombre                := p.nombre;
    precio_lista          := p.precio_lista;
    precio_usd            := p.precio_usd;
    motivo                := p.motivo;
    costo                 := p.costo;
    oferta_codigo_id      := null;
    oferta_codigo         := null;
    precio_sin_oferta_usd := null;
    motivo_sin_oferta     := null;
    return next;
  end if;
end;
$fn$;
revoke all on function public.partes_de_linea(bigint, integer, numeric, numeric, jsonb, integer, numeric, numeric)
  from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 4. REGISTRAR_VENTA (copia exacta del #87 FIFO, pasando v_clienta a partes_de_linea)
-- ---------------------------------------------------------------------

create or replace function public.registrar_venta(
  p_tipo             text,
  p_metodo           text,
  p_items            jsonb,
  p_kit_id           bigint default null,
  p_cliente_nombre   text default null,
  p_cliente_telefono text default null,
  p_notas            text default null,
  p_cliente_id       bigint default null,
  p_cliente_cedula   text default null,
  p_cliente_apellido text default null,
  p_por_verificar    boolean default false,
  p_pago_referencia  text default null,
  p_extra_bs         numeric default null,
  p_extra_nota       text default null,
  p_codigos          text[] default null
)
returns bigint
language plpgsql
security definer
set search_path = lux_interno, public
as $function$
declare
  v_venta_id     bigint;
  v_cliente_id   bigint;
  v_cliente_nom  text;
  v_cliente_tel  text;
  v_tasa         tasas%rowtype;
  v_item         jsonb;
  v_modelo_id    bigint;
  v_ubicacion_id bigint;
  v_cantidad     int;
  v_disponible   int;
  v_libre        int;
  v_apartadas    int;
  v_pedido       numeric(12,4);
  v_precio_bs    numeric(14,2);
  v_operativo    numeric(12,4);
  v_ubi_nombre   text;
  v_nombre       text;
  v_piezas       int := 0;
  v_desc         numeric(5,2) := 0;
  v_clienta      numeric(5,2) := 0;
  v_tramo        jsonb;
  v_oferta       jsonb;
  v_cubiertas    jsonb := '{}'::jsonb;
  v_partes       jsonb;
  v_parte        jsonb;
  v_total_bs     numeric(14,2) := 0;
  v_extra_bs     numeric(14,2);
  v_extra_nota   text;
begin
  if auth.uid() is null then
    raise exception 'Hay que iniciar sesion para registrar una venta.';
  end if;
  if not es_personal() then
    raise exception 'Tu usuario no tiene un perfil activo.';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta no tiene piezas.';
  end if;

  v_extra_bs   := round(coalesce(p_extra_bs, 0), 2);
  v_extra_nota := nullif(btrim(coalesce(p_extra_nota, '')), '');
  if v_extra_bs < 0 then
    raise exception 'Lo que sumas fuera del catálogo no puede ser negativo. Para rebajar, cambia el precio de la pieza.';
  end if;
  if v_extra_bs > 0 and v_extra_nota is null then
    raise exception 'Di qué es lo que sumas fuera del catálogo, por ejemplo "dije para la cadena".';
  end if;
  if length(v_extra_nota) > 120 then
    raise exception 'Lo que escribiste de lo que sumas es muy largo: con unas palabras basta.';
  end if;
  if v_extra_bs = 0 then
    v_extra_nota := null;
  end if;

  select * into v_tasa from tasas where vigente limit 1;
  if not found then
    raise exception 'No hay tasa vigente. Fijala en la pantalla de Tasas antes de cobrar.';
  end if;

  v_cliente_id := resolver_cliente(p_cliente_id, p_cliente_cedula,
                                   p_cliente_nombre, p_cliente_apellido, p_cliente_telefono);

  v_cliente_nom := nullif(btrim(coalesce(p_cliente_nombre, '')), '');
  v_cliente_tel := nullif(btrim(coalesce(p_cliente_telefono, '')), '');
  if v_cliente_id is not null then
    select coalesce(v_cliente_nom, c.nombre_completo), coalesce(v_cliente_tel, c.telefono)
      into v_cliente_nom, v_cliente_tel
      from clientes c where c.id = v_cliente_id;
  end if;

  if p_cliente_id is not null and v_cliente_id = p_cliente_id then
    v_clienta := descuento_de_clienta(v_cliente_id);
  end if;

  v_operativo := coalesce(costo_operativo_por_pieza(), 0);
  v_tramo     := tramo_de_carrito(p_items);
  v_piezas    := (v_tramo->>'piezas')::int;

  for v_modelo_id in
    select distinct (x->>'modelo_id')::bigint from jsonb_array_elements(p_items) x order by 1
  loop
    perform pg_advisory_xact_lock(v_modelo_id);
  end loop;

  v_oferta := tomar_codigos(p_items, p_codigos);

  insert into ventas (usuario_id, tipo, metodo, tasa_venta_usada, tasa_bcv_usada,
                      kit_id, cliente_id, cliente_nombre, cliente_telefono, notas,
                      por_verificar, pago_referencia, extra_bs, extra_nota)
  values (auth.uid(), p_tipo::tipo_venta, p_metodo::metodo_pago,
          v_tasa.tasa_venta, v_tasa.tasa_bcv,
          p_kit_id, v_cliente_id, v_cliente_nom, v_cliente_tel, p_notas,
          coalesce(p_por_verificar, false), nullif(btrim(coalesce(p_pago_referencia, '')), ''),
          v_extra_bs, v_extra_nota)
  returning id into v_venta_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_modelo_id    := (v_item->>'modelo_id')::bigint;
    v_ubicacion_id := (v_item->>'ubicacion_id')::bigint;
    v_cantidad     := (v_item->>'cantidad')::int;
    v_pedido       := nullif(v_item->>'precio_unitario_usd', '')::numeric;

    if v_cantidad is null or v_cantidad <= 0 then
      raise exception 'La cantidad de cada pieza tiene que ser mayor que cero.';
    end if;

    select e.cantidad into v_disponible
      from existencias e
     where e.modelo_id = v_modelo_id and e.ubicacion_id = v_ubicacion_id
     for update;

    select l.libre, l.apartadas into v_libre, v_apartadas
      from v_existencia_libre l
     where l.modelo_id = v_modelo_id and l.ubicacion_id = v_ubicacion_id;
    v_libre     := coalesce(v_libre, 0);
    v_apartadas := coalesce(v_apartadas, 0);

    v_desc := coalesce((v_tramo->'por_modelo'->>v_modelo_id::text)::numeric, 0);
    select coalesce(jsonb_agg(to_jsonb(x) order by x.orden), '[]'::jsonb)
      into v_partes
      from partes_de_linea(v_modelo_id, v_cantidad, v_pedido, greatest(v_desc, v_clienta),
                           v_oferta->'por_modelo'->(v_modelo_id::text),
                           coalesce((v_cubiertas->>v_modelo_id::text)::int, 0), v_tasa.tasa_bcv,
                           v_clienta) x;
    v_nombre := v_partes->0->>'nombre';

    select nombre into v_ubi_nombre from ubicaciones where id = v_ubicacion_id;

    if v_disponible is null or v_libre < v_cantidad then
      if v_apartadas > 0 then
        raise exception 'De "%" en % quedan % libres: % están apartadas para un pedido. Pides %.',
          v_nombre, coalesce(v_ubi_nombre, 'esa ubicacion'), v_libre, v_apartadas, v_cantidad;
      end if;
      raise exception 'No hay suficiente "%" en %. Quedan %, y pides %.',
        v_nombre, coalesce(v_ubi_nombre, 'esa ubicacion'), coalesce(v_disponible, 0), v_cantidad;
    end if;

    -- El disparador FIFO del #87 descuenta las capas al insertar en venta_items.
    for v_parte in select e from jsonb_array_elements(v_partes) e
    loop
      v_precio_bs := round((v_parte->>'precio_usd')::numeric * v_tasa.tasa_bcv, 2);

      insert into venta_items (venta_id, modelo_id, ubicacion_id, cantidad,
                               precio_unitario_usd, precio_unitario_bs,
                               precio_lista_usd, costo_puesto_usd_snap,
                               costo_operativo_usd_snap, motivo_rebaja,
                               oferta_codigo_id, precio_sin_oferta_usd, precio_sin_oferta_bs, motivo_sin_oferta)
      values (v_venta_id, v_modelo_id, v_ubicacion_id, (v_parte->>'cantidad')::int,
              (v_parte->>'precio_usd')::numeric, v_precio_bs, (v_parte->>'precio_lista')::numeric,
              (v_parte->>'costo')::numeric, v_operativo,
              motivo_con_clienta(v_parte->>'motivo', v_desc, v_clienta),
              (v_parte->>'oferta_codigo_id')::bigint, (v_parte->>'precio_sin_oferta_usd')::numeric,
              round((v_parte->>'precio_sin_oferta_usd')::numeric * v_tasa.tasa_bcv, 2),
              motivo_con_clienta(v_parte->>'motivo_sin_oferta', v_desc, v_clienta));

      v_total_bs := v_total_bs + (v_precio_bs * (v_parte->>'cantidad')::int);
      if v_parte->>'oferta_codigo_id' is not null then
        v_cubiertas := v_cubiertas || jsonb_build_object(v_modelo_id::text,
          coalesce((v_cubiertas->>v_modelo_id::text)::int, 0) + (v_parte->>'cantidad')::int);
      end if;
    end loop;
  end loop;

  v_total_bs := v_total_bs + v_extra_bs;

  update ventas
     set total_bs  = v_total_bs,
         total_usd = round(v_total_bs / v_tasa.tasa_venta, 4)
   where id = v_venta_id;

  perform gastar_codigos(v_oferta, null, v_venta_id);

  return v_venta_id;
end;
$function$;

revoke all on function public.registrar_venta(text, text, jsonb, bigint, text, text, text, bigint, text, text, boolean, text, numeric, text, text[])
  from public, anon;
grant execute on function public.registrar_venta(text, text, jsonb, bigint, text, text, text, bigint, text, text, boolean, text, numeric, text, text[])
  to authenticated;


-- ---------------------------------------------------------------------
-- 5. APARTAR_EN_TIENDA (misma firma del #70, pasando v_clienta a partes_de_linea)
-- ---------------------------------------------------------------------

create or replace function public.apartar_en_tienda(
  p_items            jsonb,
  p_pagos            jsonb,
  p_cliente_id       bigint  default null,
  p_cliente_cedula   text    default null,
  p_cliente_nombre   text    default null,
  p_cliente_apellido text    default null,
  p_cliente_telefono text    default null,
  p_verificado       boolean default true,
  p_codigos          text[]  default null
)
returns jsonb
language plpgsql
security definer
set search_path = lux_interno, public
as $fn$
declare
  v_tasa      tasas%rowtype;
  v_cliente   clientes%rowtype;
  v_cli_id    bigint;
  v_modelo    bigint;
  v_item      jsonb;
  v_pago      jsonb;
  v_cantidad  int;
  v_piezas    int := 0;
  v_desc      numeric(5,2);
  v_linea     numeric(5,2);
  v_clienta   numeric(5,2) := 0;
  v_tramo     jsonb;
  v_oferta    jsonb;
  v_cubiertas jsonb := '{}'::jsonb;
  v_partes    jsonb;
  v_parte     jsonb;
  v_disp      int;
  v_pedidas   int;
  p           record;
  v_lineas    jsonb := '[]'::jsonb;
  v_subtotal  numeric(12,4) := 0;
  v_total     numeric(12,4) := 0;
  v_id        bigint;
  v_token     uuid;
  v_falta     numeric;
  v_minimo    numeric;
  v_metodo    text;
begin
  if not es_personal() then
    raise exception 'Hay que iniciar sesión.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El apartado no tiene piezas.';
  end if;
  if p_pagos is null or jsonb_typeof(p_pagos) <> 'array' or jsonb_array_length(p_pagos) = 0 then
    raise exception 'Para apartar hace falta el primer pago.';
  end if;

  select * into v_tasa from tasas where vigente limit 1;
  if not found then
    raise exception 'No hay tasa vigente. Fíjala en la pantalla de Tasas antes de cobrar.';
  end if;

  v_cli_id := resolver_cliente(p_cliente_id, p_cliente_cedula, p_cliente_nombre,
                               p_cliente_apellido, p_cliente_telefono);
  if v_cli_id is null then
    raise exception 'Para apartar hace falta la clienta: búscala o escribe su cédula y su nombre.';
  end if;
  select * into v_cliente from clientes where id = v_cli_id;
  if v_cliente.cedula_digitos is null then
    raise exception 'Para apartar hace falta la cédula de la clienta.';
  end if;

  if p_cliente_id is not null and v_cli_id = p_cliente_id then
    v_clienta := descuento_de_clienta(v_cli_id);
  end if;

  select coalesce(sum((x->>'cantidad')::int), 0) into v_piezas from jsonb_array_elements(p_items) x;
  v_tramo := tramo_de_carrito(p_items);
  v_desc  := (v_tramo->>'descuento_pct')::numeric;

  for v_modelo in
    select distinct (x->>'modelo_id')::bigint from jsonb_array_elements(p_items) x order by 1
  loop
    perform pg_advisory_xact_lock(v_modelo);
    perform 1 from existencias where modelo_id = v_modelo for update;
  end loop;

  v_oferta := tomar_codigos(p_items, p_codigos);

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_modelo   := (v_item->>'modelo_id')::bigint;
    v_cantidad := (v_item->>'cantidad')::int;
    if v_cantidad is null or v_cantidad <= 0 then
      raise exception 'La cantidad de cada pieza tiene que ser mayor que cero.';
    end if;

    v_linea := coalesce((v_tramo->'por_modelo'->>v_modelo::text)::numeric, 0);
    select coalesce(jsonb_agg(to_jsonb(x) order by x.orden), '[]'::jsonb)
      into v_partes
      from partes_de_linea(v_modelo, v_cantidad, nullif(v_item->>'precio_unitario_usd', '')::numeric,
                           greatest(v_linea, v_clienta),
                           v_oferta->'por_modelo'->(v_modelo::text),
                           coalesce((v_cubiertas->>v_modelo::text)::int, 0), v_tasa.tasa_bcv,
                           v_clienta) x;

    for v_parte in select e from jsonb_array_elements(v_partes) e
    loop
      v_lineas := v_lineas || jsonb_build_array(jsonb_build_object(
        'modelo_id', v_modelo, 'cantidad', (v_parte->>'cantidad')::int,
        'precio_usd', v_parte->'precio_usd', 'precio_lista_usd', v_parte->'precio_lista',
        'motivo', motivo_con_clienta(v_parte->>'motivo', v_linea, v_clienta),
        'oferta_codigo_id', v_parte->'oferta_codigo_id',
        'precio_sin_oferta_usd', v_parte->'precio_sin_oferta_usd',
        'motivo_sin_oferta', motivo_con_clienta(v_parte->>'motivo_sin_oferta', v_linea, v_clienta)));
      v_subtotal := v_subtotal + (v_parte->>'precio_lista')::numeric * (v_parte->>'cantidad')::int;
      v_total    := v_total + (v_parte->>'precio_usd')::numeric * (v_parte->>'cantidad')::int;
      if v_parte->>'oferta_codigo_id' is not null then
        v_cubiertas := v_cubiertas || jsonb_build_object(v_modelo::text,
          coalesce((v_cubiertas->>v_modelo::text)::int, 0) + (v_parte->>'cantidad')::int);
      end if;
    end loop;
  end loop;

  for v_modelo, v_pedidas in
    select (x->>'modelo_id')::bigint, sum((x->>'cantidad')::int)::int
      from jsonb_array_elements(p_items) x group by 1
  loop
    select coalesce((select sum(cantidad) from existencias where modelo_id = v_modelo), 0)
         - apartadas_de(v_modelo)
      into v_disp;
    if v_pedidas > v_disp then
      select nombre into p from precio_de_linea(v_modelo, null, 0, null);
      raise exception 'De "%" quedan % libres y quieres apartar %.', p.nombre, greatest(v_disp, 0), v_pedidas;
    end if;
  end loop;

  v_total := round(v_total, 4);

  insert into reservas (cliente_nombre, cliente_apellido, cliente_cedula, cliente_telefono,
                        entrega, piezas, subtotal_usd, descuento_pct, total_usd,
                        expira_en, cliente_id, datos_del_maestro, origen, creado_por, estado)
  values (v_cliente.nombre, v_cliente.apellido, v_cliente.cedula, v_cliente.telefono,
          'tienda', v_piezas, round(v_subtotal, 4), greatest(v_desc, v_clienta), v_total,
          now(), v_cli_id, false, 'tienda', auth.uid(), 'abierta')
  returning id, token into v_id, v_token;

  insert into reserva_items (reserva_id, modelo_id, cantidad, precio_usd, precio_lista_usd, motivo_rebaja,
                             oferta_codigo_id, precio_sin_oferta_usd, motivo_sin_oferta)
  select v_id, (x->>'modelo_id')::bigint, (x->>'cantidad')::int,
         (x->>'precio_usd')::numeric, (x->>'precio_lista_usd')::numeric, x->>'motivo',
         (x->>'oferta_codigo_id')::bigint, (x->>'precio_sin_oferta_usd')::numeric, x->>'motivo_sin_oferta'
    from jsonb_array_elements(v_lineas) with ordinality as e(x, n)
   order by e.n;

  perform gastar_codigos(v_oferta, v_id, null);

  for v_pago in select * from jsonb_array_elements(p_pagos)
  loop
    v_metodo := v_pago->>'metodo';
    v_falta  := saldo_padre_bcv(null, v_id, null);
    perform anotar_abono_en(null, v_id, null, 'tienda', v_metodo,
                            nullif(v_pago->>'monto', '')::numeric, v_pago->>'referencia',
                            coalesce(p_verificado, true) or v_metodo in ('efectivo_bs', 'efectivo_usd', 'punto'),
                            v_falta);
  end loop;

  v_minimo := v_total * config_requerida('apartado_inicial_pct') / 100;
  v_falta  := saldo_padre_bcv(null, v_id, null);
  if v_total - v_falta < v_minimo - 0.005 then
    raise exception 'Para apartar, lo que paga hoy tiene que ser al menos el % %%: $% BCV, hoy Bs %.',
      to_char(config_requerida('apartado_inicial_pct'), 'FM990'),
      to_char(v_minimo, 'FM999G999G990D00'),
      to_char(round(v_minimo * v_tasa.tasa_bcv, 2), 'FM999G999G990D00');
  end if;
  if v_falta < 0.005 then
    raise exception 'Con eso ya está pagado completo: cóbralo como venta, no como apartado.';
  end if;

  perform pedido_al_dia(v_id);

  return jsonb_build_object('id', v_id, 'token', v_token, 'falta_bcv', falta_pedido_bcv(v_id),
                            'vence_apartado_en', (select vence_apartado_en from reservas where id = v_id));
end;
$fn$;

revoke all on function public.apartar_en_tienda(jsonb, jsonb, bigint, text, text, text, text, boolean, text[]) from public, anon;
grant execute on function public.apartar_en_tienda(jsonb, jsonb, bigint, text, text, text, text, boolean, text[]) to authenticated;

notify pgrst, 'reload schema';
commit;
