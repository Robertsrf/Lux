-- #86. Pagos netos y operaciones de venta.
-- Requiere #85. Una devolución se registra una sola vez, en Caja, con su padre.
begin;

alter table public.caja_movimientos
  add column if not exists devolucion_venta_id bigint references public.ventas(id),
  add column if not exists devolucion_reserva_id bigint references public.reservas(id),
  add column if not exists devolucion_apartado_id bigint references public.apartados(id),
  add column if not exists nota_credito_id bigint references public.ventas(id);

alter table public.venta_cambios
  add column if not exists devolucion_caja_id bigint references public.caja_movimientos(id);
alter table public.pedido_cambios
  add column if not exists devolucion_caja_id bigint references public.caja_movimientos(id);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conrelid = 'public.caja_movimientos'::regclass
      and conname = 'caja_devolucion_padre'
  ) then
    alter table public.caja_movimientos add constraint caja_devolucion_padre check (
      (num_nonnulls(devolucion_venta_id, devolucion_reserva_id, devolucion_apartado_id) = 0
        and nota_credito_id is null)
      or (num_nonnulls(devolucion_venta_id, devolucion_reserva_id, devolucion_apartado_id) = 1
        and tipo = 'salida' and categoria = 'devolucion'
        and (nota_credito_id is null or devolucion_venta_id is not null))
    );
  end if;
end;
$$;

create index if not exists caja_devolucion_venta_idx on public.caja_movimientos (devolucion_venta_id)
  where devolucion_venta_id is not null;
create index if not exists caja_devolucion_reserva_idx on public.caja_movimientos (devolucion_reserva_id)
  where devolucion_reserva_id is not null;
create index if not exists caja_devolucion_apartado_idx on public.caja_movimientos (devolucion_apartado_id)
  where devolucion_apartado_id is not null;
create unique index if not exists caja_devolucion_nota_idx on public.caja_movimientos (nota_credito_id)
  where nota_credito_id is not null;

-- Una salida manual antigua sigue en Caja. Vincularla requiere su comprobante.
create or replace view public.v_devoluciones_por_conciliar as
select id, fecha, concepto, metodo, monto_bs, monto_usd, monto_bcv, tasa_bcv, tasa_venta
from public.caja_movimientos
where tipo = 'salida' and categoria = 'devolucion' and anulado_en is null
  and num_nonnulls(devolucion_venta_id, devolucion_reserva_id, devolucion_apartado_id) = 0
  and public.es_admin();
revoke all on public.v_devoluciones_por_conciliar from public, anon, authenticated;
grant select on public.v_devoluciones_por_conciliar to authenticated;

create or replace function lux_interno.devuelto_bcv(
  p_venta bigint, p_reserva bigint, p_apartado bigint, p_hasta timestamptz default null
) returns numeric
language sql stable security definer
set search_path = public
as $$
  select coalesce(sum(c.monto_bcv), 0)
  from caja_movimientos c
  where (c.devolucion_venta_id = p_venta or c.devolucion_reserva_id = p_reserva
      or c.devolucion_apartado_id = p_apartado)
    and (c.anulado_en is null or (p_hasta is not null and c.anulado_en > p_hasta))
    and (p_hasta is null or c.registrado_en <= p_hasta);
$$;
revoke all on function lux_interno.devuelto_bcv(bigint, bigint, bigint, timestamptz) from public, anon, authenticated;

-- Una entrega conserva los abonos y devoluciones de su pedido de origen. Las
-- devoluciones posteriores a la entrega quedan también enlazadas a la venta.
create or replace function lux_interno.pagado_neto_bcv(
  p_venta bigint, p_reserva bigint, p_apartado bigint,
  p_sin_abono bigint default null, p_solo_verificado boolean default false
) returns numeric
language sql stable security definer
set search_path = lux_interno, public
as $$
  with padre as (
    select coalesce(p_reserva, (select r.id from reservas r where r.venta_id = p_venta
                               order by r.id limit 1)) as reserva,
           coalesce(p_apartado, (select a.id from apartados a where a.venta_id = p_venta
                                order by a.id limit 1)) as apartado
  )
  select coalesce((select sum(a.monto_bcv)
    from abonos a
    where a.anulado_en is null
      and (p_sin_abono is null or a.id <> p_sin_abono)
      and (not p_solo_verificado or a.verificado_en is not null)
      and case when padre.reserva is not null then a.reserva_id = padre.reserva
               when padre.apartado is not null then a.apartado_id = padre.apartado
               else a.venta_id = p_venta end), 0)
    + coalesce((select v.total_bs / nullif(v.tasa_bcv_usada, 0)
                from ventas v where v.id = p_venta and not v.pago_parcial
                  and not v.por_verificar and not v.anulada), 0)
    - devuelto_bcv(p_venta, padre.reserva, padre.apartado)
  from padre;
$$;
revoke all on function lux_interno.pagado_neto_bcv(bigint, bigint, bigint, bigint, boolean) from public, anon, authenticated;
-- Las vistas de personal conservan la resolución por OID. lux_interno carece
-- de USAGE para los roles de API.
grant execute on function lux_interno.pagado_neto_bcv(bigint, bigint, bigint, bigint, boolean) to authenticated;

create or replace function lux_interno.saldo_padre_bcv(
  p_venta_id bigint, p_reserva_id bigint, p_apartado_id bigint,
  p_sin_abono bigint default null, p_solo_verificado boolean default false
) returns numeric
language sql stable security definer
set search_path = lux_interno, public
as $$
  select total_padre_bcv(p_venta_id, p_reserva_id, p_apartado_id)
    - pagado_neto_bcv(p_venta_id, p_reserva_id, p_apartado_id, p_sin_abono, p_solo_verificado);
$$;

create or replace function lux_interno.falta_comprobada_bcv(p_venta_id bigint)
returns numeric
language sql stable security definer
set search_path = lux_interno, public
as $$
  select case when f.saldo >= 0.005 then round(f.saldo, 4) else 0 end
  from (select saldo_padre_bcv(p_venta_id, null, null, null, true) as saldo) f;
$$;
revoke all on function lux_interno.falta_comprobada_bcv(bigint) from public, anon, authenticated;
grant execute on function lux_interno.falta_comprobada_bcv(bigint) to authenticated;

create or replace function lux_interno.anotar_devolucion(
  p_venta bigint, p_reserva bigint, p_apartado bigint, p_nota bigint, p_concepto text,
  p_metodo text, p_monto numeric, p_maximo_bcv numeric
) returns bigint
language plpgsql security definer
set search_path = public
as $$
declare
  v_tasa tasas%rowtype;
  v_metodo metodo_pago;
  m record;
  v_id bigint;
begin
  if not es_admin() then
    raise exception 'Solo el administrador registra una devolución.';
  end if;
  if p_monto is null or p_monto <= 0 or p_monto = 'NaN'::numeric then
    raise exception 'Escribe cuánto se le devuelve.';
  end if;
  if nullif(btrim(p_metodo), '') is null then
    raise exception 'Falta cómo se le devuelve.';
  end if;
  begin
    v_metodo := btrim(p_metodo)::metodo_pago;
  exception when invalid_text_representation then
    raise exception 'Esa forma de pago no existe.';
  end;
  select * into v_tasa from tasas where vigente;
  if not found then raise exception 'Fija las tasas antes de devolver dinero.'; end if;
  select * into m from montos_de_abono(v_metodo, p_monto, v_tasa.tasa_venta, v_tasa.tasa_bcv);
  if m.bs <= 0 then raise exception 'La devolución es demasiado chica: no llega a un céntimo.'; end if;
  if round(m.bcv, 6) > round(greatest(p_maximo_bcv, 0), 6) then
    raise exception 'La devolución supera el máximo disponible de $% BCV.',
      to_char(trunc(greatest(p_maximo_bcv, 0), 4), 'FM999G999G990D0000');
  end if;
  insert into caja_movimientos (tipo, fecha, categoria, concepto, metodo,
    monto_bs, monto_usd, monto_bcv, tasa_bcv, tasa_venta, registrado_por,
    devolucion_venta_id, devolucion_reserva_id, devolucion_apartado_id, nota_credito_id)
  values ('salida', hoy_ve(), 'devolucion', left(p_concepto, 120), v_metodo,
    m.bs, m.usd, m.bcv, v_tasa.tasa_bcv, v_tasa.tasa_venta, auth.uid(),
    p_venta, p_reserva, p_apartado, p_nota)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function lux_interno.anotar_devolucion(bigint, bigint, bigint, bigint, text, text, numeric, numeric)
  from public, anon, authenticated;

-- Se ejecuta con los padres ya bloqueados por editar_abono y anular_abono.
create or replace function lux_interno.validar_abono_tras_devolucion(p_abono public.abonos)
returns void
language plpgsql security definer
set search_path = lux_interno, public
as $$
declare
  v_confirmado numeric;
  v_pendiente numeric;
begin
  v_confirmado := pagado_neto_bcv(p_abono.venta_id, p_abono.reserva_id, p_abono.apartado_id, null, true);
  if v_confirmado < 0 then
    raise exception 'Este cambio dejaría devuelto más dinero del que se comprobó. Revisa primero la devolución en Caja.';
  end if;
  if p_abono.venta_id is not null and p_abono.verificado_en is not null
     and exists (select 1 from ventas v where v.id = p_abono.venta_id
                 and not v.anulada and not v.por_verificar) then
    v_pendiente := total_padre_bcv(p_abono.venta_id, null, null) + coalesce((
      select sum(n.total_bs / n.tasa_bcv_usada) from ventas n
      where n.devolucion_de = p_abono.venta_id and not n.anulada), 0) - v_confirmado;
    if v_pendiente >= 0.005 then
      raise exception 'Este cambio deja sin cubrir una venta ya liquidada.';
    end if;
  end if;
end;
$$;
revoke all on function lux_interno.validar_abono_tras_devolucion(public.abonos) from public, anon, authenticated;


CREATE OR REPLACE FUNCTION public.quitar_de_pedido(p_reserva_id bigint, p_modelo_id bigint, p_cantidad integer, p_motivo text, p_devolver boolean DEFAULT NULL::boolean, p_metodo text DEFAULT NULL::text, p_monto numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = lux_interno, public
AS $fn$
declare
  r            reservas%rowtype;
  v_fase       text;
  v_tiene      int;
  v_quedan     int;
  v_falta      int;
  v_linea      record;
  v_toma       int;
  v_total_ant  numeric(12,4);
  v_total      numeric(12,4);
  v_pagado     numeric;
  v_verif      numeric;
  v_sobra      numeric;
  v_caja       bigint;
  v_nombre     text;
  v_dinero     text;
  v_dev_bs     numeric(14,2);
  v_metodo     metodo_pago;
  v_codigo     bigint;
  v_codigo_txt text;
  v_revertidas int := 0;
  v_codigo_roto jsonb;
begin
  if not es_personal() then
    raise exception 'Hay que iniciar sesión.';
  end if;
  if nullif(btrim(coalesce(p_motivo, '')), '') is null then
    raise exception 'Escribe por qué se quita: queda en la historia del pedido.';
  end if;
  if coalesce(p_cantidad, 0) <= 0 then
    raise exception 'Di cuántas piezas se quitan.';
  end if;

  select * into r from reservas where id = p_reserva_id for update;
  if not found then
    raise exception 'Ese pedido no existe.';
  end if;
  v_fase := fase_pedido(r.id);
  if v_fase = 'entregado' then
    raise exception 'Ese pedido ya se entregó: la pieza se devuelve desde la ficha de la clienta.';
  end if;
  if v_fase not in ('esperando_pago', 'reportado', 'apartado', 'pagado') then
    raise exception 'Ese pedido está cerrado o vencido: sus piezas ya están libres.';
  end if;
  if not pedido_con_precio(r.id) then
    raise exception 'Es un pedido de antes del apartado, sin precio por pieza: cancélalo y haz uno nuevo con lo que sí quiere.';
  end if;

  perform pg_advisory_xact_lock(p_modelo_id);

  select coalesce(sum(cantidad), 0) into v_tiene
    from reserva_items where reserva_id = r.id and modelo_id = p_modelo_id;
  if v_tiene < p_cantidad then
    raise exception 'El pedido tiene % de esa pieza y quieres quitar %.', v_tiene, p_cantidad;
  end if;
  select coalesce(sum(cantidad), 0) - p_cantidad into v_quedan from reserva_items where reserva_id = r.id;
  if v_quedan <= 0 then
    raise exception 'Esa es la última pieza del pedido: para quitarlas todas, cancela el pedido.';
  end if;

  select m2.nombre || coalesce(' · ' || m2.variante, '') into v_nombre from modelos m2 where m2.id = p_modelo_id;
  v_total_ant := r.total_usd;

  -- Se baja la línea (la última primero). Cero es "quitada".
  v_falta := p_cantidad;
  for v_linea in
    select id, cantidad, oferta_codigo_id from reserva_items
     where reserva_id = r.id and modelo_id = p_modelo_id and cantidad > 0
     order by id desc
  loop
    exit when v_falta = 0;
    v_toma := least(v_falta, v_linea.cantidad);
    update reserva_items set cantidad = cantidad - v_toma where id = v_linea.id;
    v_codigo := coalesce(v_codigo, v_linea.oferta_codigo_id);
    v_falta := v_falta - v_toma;
  end loop;

  -- Si la pieza era de un código de oferta, el código se rompe: las demás
  -- piezas de ese código vuelven a lo que costarían sin él (lo que dejó
  -- congelado cada línea) y el código no vuelve a servir. Uno que ya
  -- estaba roto no se toca: sus líneas ya volvieron.
  if v_codigo is not null then
    select c.codigo into v_codigo_txt from ofertas_codigos c
     where c.id = v_codigo and c.roto_en is null;
    if found then
      select coalesce(sum(cantidad), 0) into v_revertidas
        from reserva_items
       where reserva_id = r.id and oferta_codigo_id = v_codigo and cantidad > 0
         and precio_sin_oferta_usd is not null;
      update reserva_items
         set precio_usd    = precio_sin_oferta_usd,
             motivo_rebaja = motivo_sin_oferta
       where reserva_id = r.id and oferta_codigo_id = v_codigo and cantidad > 0
         and precio_sin_oferta_usd is not null;
      update ofertas_codigos set roto_en = now() where id = v_codigo;
    end if;
  end if;

  -- El pedido con lo que queda, a sus precios congelados.
  select round(coalesce(sum(precio_usd * cantidad), 0), 4) into v_total from reserva_items where reserva_id = r.id;
  update reservas
     set total_usd    = v_total,
         subtotal_usd = (select round(coalesce(sum(coalesce(precio_lista_usd, precio_usd) * cantidad), 0), 4)
                           from reserva_items where reserva_id = r.id),
         piezas       = (select coalesce(sum(cantidad), 0) from reserva_items where reserva_id = r.id)
   where id = r.id;

  -- Lo pagado contra el total nuevo.
  v_pagado := lux_interno.pagado_neto_bcv(null, r.id, null, null, false);
  v_verif := lux_interno.pagado_neto_bcv(null, r.id, null, null, true);

  if v_pagado > v_total + 0.005 and v_pagado > v_verif + 0.005 then
    raise exception 'Hay pagos sin revisar y con ellos pasa del total nuevo: márcalos como que llegaron o que no llegaron antes de quitar la pieza.';
  end if;

  v_sobra := v_verif - v_total;
  if v_sobra > 0.005 then
    if not es_admin() then
      raise exception 'Con esa pieza fuera, lo pagado pasa del total en $% BCV. Lo hace el administrador, que decide si se le devuelve.',
        to_char(v_sobra, 'FM999G990D00');
    end if;
    if p_devolver is null then
      raise exception 'Sobran $% BCV de lo pagado: di si se le devuelven o se quedan a su favor.', to_char(v_sobra, 'FM999G990D00');
    end if;
    if p_devolver then
      v_caja := lux_interno.anotar_devolucion(null, r.id, null, null,
        'Devolución del pedido #' || r.id || ' · quitó ' || v_nombre, p_metodo, p_monto, v_sobra);
      select monto_bs, metodo into v_dev_bs, v_metodo from caja_movimientos where id = v_caja;
      v_dinero := 'devuelto';
    else
      v_dinero := 'a_favor';
    end if;
  elsif p_devolver then
    raise exception 'Ya no hay un excedente para devolver en esta operación.';
  end if;

  insert into pedido_cambios (reserva_id, modelo_id, antes, despues, total_antes, total_despues,
                              dinero, devuelto_bs, devuelto_metodo, motivo, cambiado_por, devolucion_caja_id)
  values (r.id, p_modelo_id, v_tiene, v_tiene - p_cantidad, v_total_ant, v_total,
          v_dinero, v_dev_bs,
          case when v_dinero = 'devuelto' then v_metodo end,
          btrim(p_motivo), auth.uid(), v_caja);

  perform pedido_al_dia(r.id);

  if v_codigo_txt is not null then
    v_codigo_roto := jsonb_build_object('codigo', v_codigo_txt, 'piezas', v_revertidas,
                                        'total_antes', v_total_ant, 'total_despues', v_total,
                                        'moneda', 'usd');
  end if;

  return jsonb_build_object(
    'total_usd', v_total,
    'falta_bcv', falta_pedido_bcv(r.id),
    'sobraba_bcv', round(greatest(v_sobra, 0), 4),
    'dinero', v_dinero,
    'codigo_roto', v_codigo_roto);
end;
$fn$;

CREATE OR REPLACE FUNCTION public.quitar_de_venta(p_venta_id bigint, p_modelo_id bigint, p_cantidad integer, p_motivo text, p_devolver boolean DEFAULT NULL::boolean, p_metodo text DEFAULT NULL::text, p_monto numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = lux_interno, public
AS $fn$
declare
  v           ventas%rowtype;
  v_debia     numeric;
  v_tiene     int;
  v_quedan    int;
  v_falta     int;
  v_toma      int;
  v_linea     record;
  v_total_bs  numeric(14,2);
  v_total_bcv numeric;
  v_pagado    numeric;
  v_verif     numeric;
  v_sobra     numeric := 0;
  v_caja       bigint;
  v_nombre    text;
  v_dinero    text;
  v_dev_bs     numeric(14,2);
  v_metodo     metodo_pago;
  v_codigo    bigint;
  v_codigo_txt text;
  v_revertidas int := 0;
  v_codigo_roto jsonb;
begin
  if not es_personal() then
    raise exception 'Hay que iniciar sesión.';
  end if;
  if nullif(btrim(coalesce(p_motivo, '')), '') is null then
    raise exception 'Escribe por qué se quita: queda en la historia de la venta.';
  end if;
  -- La pantalla corta en 200; la base no se fía de la pantalla.
  if length(btrim(p_motivo)) > 300 then
    raise exception 'El motivo es muy largo: dilo en menos de 300 letras.';
  end if;
  if coalesce(p_cantidad, 0) <= 0 then
    raise exception 'Di cuántas piezas se quitan.';
  end if;

  v_debia := deuda_para_tope(p_venta_id);
  select * into v from ventas where id = p_venta_id for update;
  if not found then raise exception 'Esa venta no existe.'; end if;
  if v.devolucion_de is not null then raise exception 'Eso es una nota de crédito, no una venta.'; end if;
  if v.anulada then raise exception 'Esa venta está anulada: sus piezas ya volvieron.'; end if;
  if not v.por_verificar then
    raise exception 'Esa venta ya se verificó: la pieza se devuelve desde la ficha de la clienta.';
  end if;
  if exists (select 1 from reservas where venta_id = v.id)
     or exists (select 1 from apartados where venta_id = v.id) then
    raise exception 'Esa venta salió de un pedido: lo que se le quita lo decide el administrador.';
  end if;

  -- El mismo candado por pieza que la venta y el conteo.
  perform pg_advisory_xact_lock(p_modelo_id);

  select coalesce(sum(cantidad), 0) into v_tiene
    from venta_items where venta_id = v.id and modelo_id = p_modelo_id;
  if v_tiene < p_cantidad then
    raise exception 'La venta tiene % de esa pieza y quieres quitar %.', v_tiene, p_cantidad;
  end if;
  select coalesce(sum(cantidad), 0) - p_cantidad into v_quedan from venta_items where venta_id = v.id;
  if v_quedan <= 0 then
    raise exception 'Esa es la última pieza de la venta: para quitarlas todas, anula la venta.';
  end if;

  select m2.nombre || coalesce(' · ' || m2.variante, '') into v_nombre from modelos m2 where m2.id = p_modelo_id;

  -- Se bajan las líneas (la última primero) y cada pieza vuelve a su sitio.
  v_falta := p_cantidad;
  for v_linea in
    select id, ubicacion_id, cantidad, oferta_codigo_id from venta_items
     where venta_id = v.id and modelo_id = p_modelo_id and cantidad > 0
     order by id desc
  loop
    exit when v_falta = 0;
    v_toma := least(v_falta, v_linea.cantidad);
    update venta_items set cantidad = cantidad - v_toma where id = v_linea.id;
    v_codigo := coalesce(v_codigo, v_linea.oferta_codigo_id);
    insert into existencias (modelo_id, ubicacion_id, cantidad)
    values (p_modelo_id, v_linea.ubicacion_id, v_toma)
    on conflict (modelo_id, ubicacion_id)
    do update set cantidad = existencias.cantidad + excluded.cantidad, actualizado_en = now();
    v_falta := v_falta - v_toma;
  end loop;

  -- Si la pieza era de un código de oferta, el código se rompe: las demás
  -- piezas de ese código vuelven a lo que costarían sin él (sus bolívares
  -- y sus dólares sin el código, congelados en cada línea) y el código no
  -- vuelve a servir. Uno que ya estaba roto no se toca.
  if v_codigo is not null then
    select c.codigo into v_codigo_txt from ofertas_codigos c
     where c.id = v_codigo and c.roto_en is null;
    if found then
      select coalesce(sum(cantidad), 0) into v_revertidas
        from venta_items
       where venta_id = v.id and oferta_codigo_id = v_codigo and cantidad > 0
         and precio_sin_oferta_bs is not null;
      update venta_items
         set precio_unitario_usd = precio_sin_oferta_usd,
             precio_unitario_bs  = precio_sin_oferta_bs,
             motivo_rebaja       = motivo_sin_oferta
       where venta_id = v.id and oferta_codigo_id = v_codigo and cantidad > 0
         and precio_sin_oferta_bs is not null;
      update ofertas_codigos set roto_en = now() where id = v_codigo;
    end if;
  end if;

  -- El total con lo que queda, como lo calcula registrar_venta: cada línea a
  -- sus bolívares congelados, más lo de fuera del catálogo.
  select coalesce(sum(precio_unitario_bs * cantidad), 0) + coalesce(v.extra_bs, 0)
    into v_total_bs
    from venta_items where venta_id = v.id;
  update ventas
     set total_bs  = v_total_bs,
         total_usd = round(v_total_bs / v.tasa_venta_usada, 4)
   where id = v.id;
  v_total_bcv := v_total_bs / nullif(v.tasa_bcv_usada, 0);

  -- Lo pagado contra el total nuevo (solo una venta por partes tiene abonos).
  v_pagado := lux_interno.pagado_neto_bcv(v.id, null, null, null, false);
  v_verif := lux_interno.pagado_neto_bcv(v.id, null, null, null, true);

  if v_pagado > v_total_bcv + 0.005 and v_pagado > v_verif + 0.005 then
    raise exception 'Hay pagos sin revisar y con ellos pasa del total nuevo: márcalos como que llegaron o que no llegaron antes de quitar la pieza.';
  end if;

  v_sobra := v_verif - v_total_bcv;
  if v_sobra > 0.005 then
    if not es_admin() then
      raise exception 'Con esa pieza fuera, lo pagado pasa del total en $% BCV. Lo hace el administrador, que decide si se le devuelve.',
        to_char(v_sobra, 'FM999G990D00');
    end if;
    if p_devolver is null then
      raise exception 'Sobran $% BCV de lo pagado: di si se le devuelven o se quedan.', to_char(v_sobra, 'FM999G990D00');
    end if;
    if p_devolver then
      v_caja := lux_interno.anotar_devolucion(v.id, null, null, null,
        'Devolución de la venta #' || v.id || ' · quitó ' || v_nombre, p_metodo, p_monto, v_sobra);
      select monto_bs, metodo into v_dev_bs, v_metodo from caja_movimientos where id = v_caja;
      v_dinero := 'devuelto';
    else
      v_dinero := 'se_queda';
    end if;
  elsif p_devolver then
    raise exception 'Ya no hay un excedente para devolver en esta operación.';
  end if;

  insert into venta_cambios (venta_id, modelo_id, antes, despues, total_antes_bs, total_despues_bs,
                             dinero, devuelto_bs, devuelto_metodo, motivo, cambiado_por, devolucion_caja_id)
  values (v.id, p_modelo_id, v_tiene, v_tiene - p_cantidad, v.total_bs, v_total_bs,
          v_dinero, v_dev_bs,
          case when v_dinero = 'devuelto' then v_metodo end,
          btrim(p_motivo), auth.uid(), v_caja);

  perform mirar_tope_de_venta(v.id, v_debia);

  if v_codigo_txt is not null then
    v_codigo_roto := jsonb_build_object('codigo', v_codigo_txt, 'piezas', v_revertidas,
                                        'total_antes', v.total_bs, 'total_despues', v_total_bs,
                                        'moneda', 'bs');
  end if;

  return jsonb_build_object(
    'total_bs', v_total_bs,
    'total_bcv', round(v_total_bcv, 4),
    'falta_bcv', falta_bcv_de(v.id),
    'sobraba_bcv', round(greatest(v_sobra, 0), 4),
    'dinero', v_dinero,
    'codigo_roto', v_codigo_roto);
end;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_anular_venta(p_venta_id bigint, p_motivo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
declare
  v_venta ventas%rowtype;
  v_item venta_items%rowtype;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede anular una venta.';
  end if;
  select * into v_venta from ventas where id = p_venta_id for update;
  if not found then raise exception 'Esa venta no existe.'; end if;
  if v_venta.anulada then return; end if;
  if v_venta.devolucion_de is not null then
    raise exception 'Eso es una nota de crédito: no se anula.';
  end if;
  if exists (select 1 from ventas where devolucion_de = p_venta_id and not anulada) then
    raise exception 'Esa venta tiene piezas devueltas: no se puede anular entera.';
  end if;
  -- #75: sus abonos saldrían de la caja de su día. admin_anular_credito
  -- deja dicho qué pasó con el dinero (credito_cierre) y después llama aquí.
  if (v_venta.pago_parcial and v_venta.credito_cierre is null)
     and exists (select 1 from abonos where venta_id = p_venta_id and anulado_en is null) then
    raise exception 'Esa venta tiene pagos: anúlala diciendo si el dinero se devuelve o se queda.';
  end if;

  for v_item in select * from venta_items where venta_id = p_venta_id and cantidad > 0 order by modelo_id, ubicacion_id, id
  loop
    insert into existencias (modelo_id, ubicacion_id, cantidad)
    values (v_item.modelo_id, v_item.ubicacion_id, v_item.cantidad)
    on conflict (modelo_id, ubicacion_id)
    do update set cantidad = existencias.cantidad + excluded.cantidad, actualizado_en = now();
  end loop;

  update ventas
     set anulada = true,
         notas = coalesce(notas || ' | ', '') || 'Anulada: ' || coalesce(p_motivo, 'sin motivo')
   where id = p_venta_id;

  perform soltar_codigos_de_venta(p_venta_id);
end;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_anular_credito(p_venta_id bigint, p_devolver boolean, p_metodo text DEFAULT NULL::text, p_monto numeric DEFAULT NULL::numeric, p_motivo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
declare
  v ventas%rowtype;
begin
  if not es_admin() then
    raise exception 'Solo el administrador anula una venta con pagos.';
  end if;
  select * into v from ventas where id = p_venta_id for update;
  if not found or (v.credito_vence is null and not v.pago_parcial) then
    raise exception 'Esa venta no es a crédito ni por partes.';
  end if;
  if v.anulada then return; end if;
  if exists (select 1 from abonos where venta_id = v.id and anulado_en is null) then
    if exists (select 1 from abonos where venta_id = v.id and anulado_en is null and verificado_en is null) then
      raise exception 'Hay pagos sin revisar: márcalos como que llegaron o que no llegaron antes de anular.';
    end if;
    if p_devolver is null then
      raise exception 'Di si lo que pagó se le devuelve o se queda.';
    end if;
    if p_devolver then
      perform lux_interno.anotar_devolucion(v.id, null, null, null,
      'Devolución de la venta #' || v.id, p_metodo, p_monto,
      lux_interno.pagado_neto_bcv(v.id, null, null, null, true));
    end if;
    update ventas set credito_cierre = case when p_devolver then 'devuelto' else 'se_queda' end where id = v.id;
  elsif p_devolver then
    raise exception 'No hay dinero comprobado para devolver.';
  end if;
  perform admin_anular_venta(v.id, coalesce(nullif(btrim(coalesce(p_motivo, '')), ''),
                                            case when v.credito_vence is not null then 'la clienta devolvió las piezas'
                                                 else 'anulada con sus pagos' end));
end;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_cerrar_pedido(p_reserva_id bigint, p_devolver boolean, p_metodo text DEFAULT NULL::text, p_monto numeric DEFAULT NULL::numeric, p_motivo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = lux_interno, public
AS $fn$
declare
  r      reservas%rowtype;
  v_fase text;
begin
  if not es_admin() then
    raise exception 'Solo el administrador cierra un pedido con dinero.';
  end if;

  select * into r from reservas where id = p_reserva_id for update;
  if not found then
    raise exception 'Ese pedido no existe.';
  end if;
  v_fase := fase_pedido(r.id);
  if v_fase in ('entregado', 'cancelado', 'cerrado') then
    raise exception 'Ese pedido ya está cerrado.';
  end if;
  if exists (select 1 from abonos where reserva_id = r.id and anulado_en is null and verificado_en is null) then
    raise exception 'Hay pagos sin revisar: márcalos como que llegaron o que no llegaron antes de cerrar.';
  end if;

  if coalesce(p_devolver, false) then
    perform lux_interno.anotar_devolucion(null, r.id, null, null,
      'Devolución del pedido #' || r.id, p_metodo, p_monto,
      lux_interno.pagado_neto_bcv(null, r.id, null, null, true));
  end if;

  update reservas
     set estado        = case when v_fase = 'vencido' then 'vencida'::estado_reserva else 'cancelada'::estado_reserva end,
         cerrada_en    = now(),
         cerrada_por   = auth.uid(),
         cierre        = case when coalesce(p_devolver, false) then 'devuelto' else 'se_queda' end,
         cierre_motivo = nullif(btrim(coalesce(p_motivo, '')), '')
   where id = r.id;
end;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_cerrar_apartado(p_apartado_id bigint, p_devolver boolean, p_metodo text DEFAULT NULL::text, p_monto numeric DEFAULT NULL::numeric, p_motivo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
declare
  a apartados%rowtype;
begin
  if not es_admin() then
    raise exception 'Solo el administrador cierra un pedido con dinero.';
  end if;
  select * into a from apartados where id = p_apartado_id for update;
  if not found or a.estado <> 'abierto' or a.cerrado_en is not null then
    raise exception 'Ese pedido ya no está abierto.';
  end if;
  if exists (select 1 from abonos where apartado_id = a.id and anulado_en is null and verificado_en is null) then
    raise exception 'Hay pagos sin revisar: márcalos como que llegaron o que no llegaron antes de cerrar.';
  end if;

  if coalesce(p_devolver, false) then
    perform lux_interno.anotar_devolucion(null, null, a.id, null,
      'Devolución del apartado #' || a.id, p_metodo, p_monto,
      lux_interno.pagado_neto_bcv(null, null, a.id, null, true));
  end if;

  update apartados
     set estado = 'cancelado', cancelado_en = now(), cancelado_por = 'tienda',
         motivo = btrim(coalesce(nullif(btrim(coalesce(p_motivo, '')), '') || ' · ', '')
                        || case when coalesce(p_devolver, false) then 'se le devolvió' else 'el dinero se quedó' end)
   where id = a.id;
end;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_devolver_pieza(p_venta_id bigint, p_modelo_id bigint, p_cantidad integer, p_ubicacion_id bigint, p_devolver boolean, p_metodo text DEFAULT NULL::text, p_monto numeric DEFAULT NULL::numeric, p_motivo text DEFAULT NULL::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
declare
  v          ventas%rowtype;
  v_linea    record;
  v_puede    int;
  v_falta    int;
  v_toma     int;
  v_destino  bigint;
  v_nota     bigint;
  v_total_bs numeric(14,2) := 0;
  v_nombre   text;
  v_codigo   bigint;
  v_codigo_txt text;
  v_extra_bs numeric(14,2) := 0;
  v_extra_nota text;
begin
  if not es_admin() then
    raise exception 'Solo el administrador devuelve piezas de una venta.';
  end if;
  if nullif(btrim(coalesce(p_motivo, '')), '') is null then
    raise exception 'Escribe por qué la devuelve: queda en la nota de crédito.';
  end if;
  if coalesce(p_cantidad, 0) <= 0 then
    raise exception 'Di cuántas piezas devuelve.';
  end if;
  if p_devolver is null then
    raise exception 'Di si se le devuelve el dinero o no.';
  end if;

  select * into v from ventas where id = p_venta_id for update;
  if not found then raise exception 'Esa venta no existe.'; end if;
  if v.anulada then raise exception 'Esa venta está anulada: sus piezas ya volvieron.'; end if;
  if v.devolucion_de is not null then raise exception 'Eso es una nota de crédito, no una venta.'; end if;
  if v.por_verificar then
    raise exception 'Esa venta está por verificar: verifícala o anúlala en Pedidos antes de devolver una pieza.';
  end if;

  perform pg_advisory_xact_lock(p_modelo_id);

  -- Cuántas de esa pieza se pueden devolver todavía.
  select coalesce(sum(i.cantidad - coalesce(d.devueltas, 0)), 0) into v_puede
    from venta_items i
    left join lateral (
      select -sum(r.cantidad) as devueltas
        from venta_items r join ventas rv on rv.id = r.venta_id and not rv.anulada
       where r.devuelve_item_id = i.id
    ) d on true
   where i.venta_id = v.id and i.modelo_id = p_modelo_id and i.cantidad > 0;
  if v_puede < p_cantidad then
    raise exception 'De esa pieza se pueden devolver % y pides %.', v_puede, p_cantidad;
  end if;

  select m2.nombre || coalesce(' · ' || m2.variante, '') into v_nombre from modelos m2 where m2.id = p_modelo_id;

  -- A dónde vuelve: la que él diga, o de donde salió.
  if p_ubicacion_id is not null then
    if not exists (select 1 from ubicaciones where id = p_ubicacion_id and activo) then
      raise exception 'Esa ubicación no existe o está desactivada.';
    end if;
    v_destino := p_ubicacion_id;
  else
    select ubicacion_id into v_destino from venta_items
     where venta_id = v.id and modelo_id = p_modelo_id order by id limit 1;
  end if;

  -- La nota de crédito: con las tasas de la venta original, para que lo
  -- que reste sea exactamente lo que esa pieza sumó.
  insert into ventas (usuario_id, tipo, metodo, tasa_venta_usada, tasa_bcv_usada,
                      cliente_id, cliente_nombre, cliente_telefono, notas,
                      por_verificar, pago_parcial, revendedor_id, devolucion_de)
  values (auth.uid(), v.tipo,
          coalesce(nullif(btrim(coalesce(p_metodo, '')), '')::metodo_pago, v.metodo),
          v.tasa_venta_usada, v.tasa_bcv_usada,
          v.cliente_id, v.cliente_nombre, v.cliente_telefono,
          'Devolución de la venta #' || v.id || ': ' || btrim(p_motivo),
          false, false, v.revendedor_id, v.id)
  returning id into v_nota;

  v_falta := p_cantidad;
  for v_linea in
    select i.*, i.cantidad - coalesce(d.devueltas, 0) as libre
      from venta_items i
      left join lateral (
        select -sum(r.cantidad) as devueltas
          from venta_items r join ventas rv on rv.id = r.venta_id and not rv.anulada
         where r.devuelve_item_id = i.id
      ) d on true
     where i.venta_id = v.id and i.modelo_id = p_modelo_id and i.cantidad > 0
     order by i.id
  loop
    exit when v_falta = 0;
    continue when v_linea.libre <= 0;
    v_toma := least(v_falta, v_linea.libre);
    insert into venta_items (venta_id, modelo_id, ubicacion_id, cantidad,
                             precio_unitario_usd, precio_unitario_bs, precio_lista_usd,
                             costo_puesto_usd_snap, costo_operativo_usd_snap, motivo_rebaja,
                             devuelve_item_id,
                             oferta_codigo_id, precio_sin_oferta_usd, precio_sin_oferta_bs, motivo_sin_oferta)
    values (v_nota, p_modelo_id, v_destino, -v_toma,
            v_linea.precio_unitario_usd, v_linea.precio_unitario_bs, v_linea.precio_lista_usd,
            v_linea.costo_puesto_usd_snap, v_linea.costo_operativo_usd_snap, v_linea.motivo_rebaja,
            v_linea.id,
            v_linea.oferta_codigo_id, v_linea.precio_sin_oferta_usd, v_linea.precio_sin_oferta_bs,
            v_linea.motivo_sin_oferta);
    v_codigo := coalesce(v_codigo, v_linea.oferta_codigo_id);
    v_total_bs := v_total_bs - v_linea.precio_unitario_bs * v_toma;
      v_falta    := v_falta - v_toma;
  end loop;

  -- Si la pieza era de un código de oferta, las demás de ese código ya
  -- no lo tienen: la nota de crédito cobra, en "fuera del catálogo", lo
  -- que esas piezas se ahorraron (la etiqueta sin el código menos lo que
  -- pagaron, de lo que les queda sin devolver), nunca más de lo que vale
  -- la pieza devuelta. El código se rompe y no vuelve a servir; uno que
  -- ya estaba roto (otra devolución antes) no cobra otra vez.
  if v_codigo is not null then
    select c.codigo into v_codigo_txt from ofertas_codigos c
     where c.id = v_codigo and c.roto_en is null;
    if found then
      select coalesce(sum(greatest(i.precio_sin_oferta_bs - i.precio_unitario_bs, 0)
                          * (i.cantidad - coalesce(d.devueltas, 0))), 0)
        into v_extra_bs
        from venta_items i
        left join lateral (
          select -sum(r.cantidad) as devueltas
            from venta_items r join ventas rv on rv.id = r.venta_id and not rv.anulada
           where r.devuelve_item_id = i.id
        ) d on true
       where i.venta_id = v.id and i.oferta_codigo_id = v_codigo and i.cantidad > 0
         and i.precio_sin_oferta_bs is not null;
      v_extra_bs := greatest(least(round(v_extra_bs, 2), -v_total_bs), 0);
      if v_extra_bs > 0 then
        v_extra_nota := 'Descuento del código ' || v_codigo_txt || ' que pierden las otras piezas';
      end if;
      update ofertas_codigos set roto_en = now() where id = v_codigo;
      v_total_bs := v_total_bs + v_extra_bs;
    end if;
  end if;

  update ventas
     set total_bs   = v_total_bs,
         total_usd  = round(v_total_bs / v.tasa_venta_usada, 4),
         extra_bs   = v_extra_bs,
         extra_nota = v_extra_nota
   where id = v_nota;

  -- La pieza vuelve.
  insert into existencias (modelo_id, ubicacion_id, cantidad)
  values (p_modelo_id, v_destino, p_cantidad)
  on conflict (modelo_id, ubicacion_id)
  do update set cantidad = existencias.cantidad + excluded.cantidad, actualizado_en = now();

  -- El dinero, por la caja. Nunca más de lo que valía la pieza.
  if p_devolver then
    perform lux_interno.anotar_devolucion(v.id, null, null, v_nota,
      'Devolución de la venta #' || v.id || ' · ' || v_nombre, p_metodo, p_monto,
      least(-v_total_bs / nullif(v.tasa_bcv_usada, 0), lux_interno.pagado_neto_bcv(v.id, null, null, null, true)));
  end if;

  return v_nota;
end;
$fn$;

CREATE OR REPLACE FUNCTION public.pedido_al_dia(p_reserva_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = lux_interno, public
AS $fn$
declare
  r         reservas%rowtype;
  v_pagado  numeric;
  v_primero timestamptz;
  v_pct     numeric;
  v_minimo  numeric;
begin
  select * into r from reservas where id = p_reserva_id;
  if not found or r.venta_id is not null or r.cerrada_en is not null or r.estado = 'cancelada' then
    return;
  end if;

  select min(fecha) into v_primero
    from abonos
   where reserva_id = r.id and anulado_en is null;
  v_pagado := lux_interno.pagado_neto_bcv(null, r.id, null, null, false);

  v_pct    := config_requerida('apartado_inicial_pct');
  v_minimo := r.total_usd * v_pct / 100;

  if r.vence_apartado_en is null and v_primero is not null and v_pagado >= v_minimo - 0.005
     and r.estado in ('abierta', 'confirmada') then
    -- Llegó al mínimo: apartado, con su plazo desde el primer pago.
    update reservas
       set estado            = 'confirmada',
           vence_apartado_en = v_primero + make_interval(days => config_requerida('apartado_dias')::int),
           pago_reportado_en = coalesce(pago_reportado_en, now()),
           apartado_pct      = v_pct
     where id = r.id;

  elsif r.estado = 'confirmada' and r.vence_apartado_en is not null
        and v_pagado < r.total_usd * coalesce(r.apartado_pct, v_pct) / 100 - 0.005 then
    if r.pago_reportado_en < (select min(a.fecha) from abonos a where a.reserva_id = r.id) then
      -- Un pedido de antes del apartado: reportó su pago (por el
      -- `reportar_pago` de antes) ANTES de tener un solo abono. En uno nuevo
      -- el primer reporte es el mismo instante que su primer abono (van en
      -- la misma transacción) o después. Vuelve a como estaba, "reportado",
      -- confirmado y sin plazo. No se toca más que eso.
      update reservas
         set vence_apartado_en = null,
             apartado_pct      = null
       where id = r.id;
    else
      -- Lo que lo apartaba no llegó: vuelve a esperar el pago, y con tiempo
      -- para completarlo (los minutos de siempre desde ahora). Sin eso
      -- moría en el acto: un apartado del mostrador nace con su plazo ya
      -- pasado, y un abono corregido a la baja no dejaba ni cargar el bueno
      -- ("ese apartado venció"). Si en ese rato no paga, vence como
      -- cualquier pedido y sus piezas vuelven a la venta.
      update reservas
         set estado            = 'abierta',
             vence_apartado_en = null,
             apartado_pct      = null,
             expira_en         = greatest(expira_en, now() + make_interval(mins =>
                                   coalesce((select valor from configuracion where clave = 'reserva_minutos'), 60)::int))
       where id = r.id;
    end if;
  end if;

  update reservas
     set pagado_en = case
                       when saldo_padre_bcv(null, r.id, null, null, true) < 0.005 then coalesce(pagado_en, now())
                       else null
                     end
   where id = r.id;
end;
$fn$;

CREATE OR REPLACE FUNCTION public.editar_abono(p_abono_id bigint, p_metodo text, p_monto numeric, p_referencia text, p_motivo text DEFAULT NULL::text)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = lux_interno, public
AS $fn$
declare
  a        abonos%rowtype;
  v_metodo metodo_pago;
  m        record;
  v_saldo  numeric;
  v_ref    text := nullif(btrim(coalesce(p_referencia, '')), '');
begin
  if not es_personal() then raise exception 'Hay que iniciar sesión con un perfil activo.'; end if;
  perform bloquear_padre_de(p_abono_id);
  select * into a from abonos where id = p_abono_id for update;
  perform abono_se_puede_tocar(p_abono_id, 'editar');

  begin
    v_metodo := coalesce(nullif(btrim(coalesce(p_metodo, '')), ''), a.metodo::text)::metodo_pago;
  exception when others then
    raise exception 'Esa forma de pago no existe.';
  end;

  if not es_admin()
     and (a.metodo in ('efectivo_bs', 'efectivo_usd')) <> (v_metodo in ('efectivo_bs', 'efectivo_usd')) then
    raise exception 'Pasar un abono de efectivo a otra forma de pago (o al revés) lo hace solo el administrador.';
  end if;
  if p_monto is null or p_monto <= 0 then
    raise exception 'El abono tiene que ser mayor que cero.';
  end if;

  select * into m from montos_de_abono(v_metodo, p_monto, a.tasa_venta, a.tasa_bcv);
  if m.bs <= 0 then
    raise exception 'El abono es demasiado chico: no llega a un céntimo.';
  end if;

  v_saldo := saldo_padre_bcv(a.venta_id, a.reserva_id, a.apartado_id, a.id);
  if m.bcv > greatest(v_saldo + margen_de_abono(v_metodo, a.tasa_venta, a.tasa_bcv), a.monto_bcv) then
    raise exception 'Con ese monto el abono pasa lo que falta: como mucho $% BCV.',
      to_char(greatest(v_saldo, 0), 'FM999G999G990D00');
  end if;

  if v_metodo = a.metodo and m.bs = a.monto_bs and coalesce(v_ref, '') = coalesce(a.referencia, '') then
    return saldo_padre_bcv(a.venta_id, a.reserva_id, a.apartado_id);
  end if;

  insert into abono_cambios (abono_id, cambiado_por, que, antes, despues, motivo)
  values (a.id, auth.uid(), 'editado',
          jsonb_build_object('metodo', a.metodo, 'monto_bs', a.monto_bs, 'monto_usd', a.monto_usd,
                             'monto_bcv', round(a.monto_bcv, 4), 'referencia', a.referencia),
          jsonb_build_object('metodo', v_metodo, 'monto_bs', m.bs, 'monto_usd', m.usd,
                             'monto_bcv', round(m.bcv, 4), 'referencia', v_ref),
          nullif(btrim(coalesce(p_motivo, '')), ''));

  update abonos
     set metodo = v_metodo, monto_bs = m.bs, monto_usd = m.usd, monto_bcv = m.bcv,
         referencia = v_ref, editado_en = now(), editado_por = auth.uid()
   where id = a.id;

  perform lux_interno.validar_abono_tras_devolucion(a);
  perform refrescar_padre(a.id);

  return greatest(round(saldo_padre_bcv(a.venta_id, a.reserva_id, a.apartado_id), 4), 0);
end;
$fn$;

CREATE OR REPLACE FUNCTION public.anular_abono(p_abono_id bigint, p_motivo text DEFAULT NULL::text)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = lux_interno, public
AS $fn$
declare
  a abonos%rowtype;
  v_motivo text := coalesce(nullif(btrim(coalesce(p_motivo, '')), ''), 'el pago no llegó');
begin
  if not es_personal() then raise exception 'Hay que iniciar sesión con un perfil activo.'; end if;
  perform bloquear_padre_de(p_abono_id);
  select * into a from abonos where id = p_abono_id for update;
  perform abono_se_puede_tocar(p_abono_id, 'anular');

  insert into abono_cambios (abono_id, cambiado_por, que, antes, despues, motivo)
  values (a.id, auth.uid(), 'anulado',
          jsonb_build_object('metodo', a.metodo, 'monto_bs', a.monto_bs, 'monto_usd', a.monto_usd,
                             'monto_bcv', round(a.monto_bcv, 4), 'referencia', a.referencia),
          null, v_motivo);

  update abonos
     set anulado_en = now(), anulado_por = auth.uid(), anulado_motivo = v_motivo
   where id = a.id;

  perform lux_interno.validar_abono_tras_devolucion(a);
  perform refrescar_padre(a.id);

  return greatest(round(saldo_padre_bcv(a.venta_id, a.reserva_id, a.apartado_id), 4), 0);
end;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_anular_caja(p_id bigint, p_motivo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
declare
  c caja_movimientos%rowtype;
begin
  if not es_admin() then
    raise exception 'Solo un administrador anula en la caja.';
  end if;

  select * into c from caja_movimientos where id = p_id;
  if not found then raise exception 'Ese movimiento no existe.'; end if;
  if c.devolucion_reserva_id is not null then
    perform 1 from reservas where id = c.devolucion_reserva_id for update;
  elsif c.devolucion_apartado_id is not null then
    perform 1 from apartados where id = c.devolucion_apartado_id for update;
  elsif c.devolucion_venta_id is not null then
    perform 1 from ventas where id = c.devolucion_venta_id for update;
  end if;

  update caja_movimientos
     set anulado_en     = now(),
         anulado_por    = auth.uid(),
         anulado_motivo = nullif(btrim(coalesce(p_motivo, '')), '')
   where id = p_id
     and anulado_en is null;

  if found and c.devolucion_reserva_id is not null then
    perform pedido_al_dia(c.devolucion_reserva_id);
  end if;
end;
$fn$;

CREATE OR REPLACE FUNCTION public.caja_flujo(p_desde date, p_hasta date)
 RETURNS TABLE(fecha date, metodo metodo_pago, tipo text, origen text, categoria text, bs numeric, usd numeric, bcv numeric, por_verificar boolean, binance numeric, momento timestamp with time zone, venta_id bigint, abono_id bigint, caja_id bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  with r as (
    select (p_desde::timestamp at time zone 'America/Caracas')       as desde,
           ((p_hasta + 1)::timestamp at time zone 'America/Caracas') as hasta
  )
  select (v.fecha at time zone 'America/Caracas')::date,
         v.metodo,
         'entrada',
         'venta',
         null::text,
         v.total_bs,
         case when metodo_en_dolares(v.metodo) then v.total_usd end,
         v.total_bs / nullif(v.tasa_bcv_usada, 0),
         v.por_verificar,
         v.total_usd,
         v.fecha,
         v.id,
         null::bigint,
         null::bigint
    from ventas v, r
   where not v.anulada
     and not v.pago_parcial
     and v.devolucion_de is null
     and v.fecha >= r.desde and v.fecha < r.hasta
  union all
  select (a.fecha at time zone 'America/Caracas')::date,
         a.metodo,
         'entrada',
         'abono',
         null::text,
         a.monto_bs,
         a.monto_usd,
         a.monto_bcv,
         a.verificado_en is null,
         a.monto_bs / nullif(a.tasa_venta, 0),
         a.fecha,
         a.venta_id,
         a.id,
         null::bigint
    from abonos a
    left join ventas v on v.id = a.venta_id
    cross join r
   where a.anulado_en is null
     -- #71: los de una venta a crédito anulada diciendo qué pasó con el
     -- dinero siguen en su día: llegaron de verdad.
     and (v.id is null or not v.anulada or v.credito_cierre is not null)
     and (a.origen = 'tienda' or a.verificado_en is not null)
     and a.fecha >= r.desde and a.fecha < r.hasta
  union all
  select c.fecha,
         c.metodo,
         c.tipo,
         'anotado',
         c.categoria,
         c.monto_bs,
         c.monto_usd,
         c.monto_bcv,
         false,
         c.monto_bs / nullif(c.tasa_venta, 0),
         case when dia_ve(c.registrado_en) = c.fecha then c.registrado_en
              else (c.fecha + time '12:00') at time zone 'America/Caracas' end,
         c.devolucion_venta_id,
         null::bigint,
         c.id
    from caja_movimientos c
   where c.anulado_en is null
     and c.fecha between p_desde and p_hasta;
$fn$;

-- Las vistas verifican EXECUTE con el rol de la sesión. El esquema privado
-- sigue sin USAGE para los roles de la API.
grant execute on function lux_interno.devuelto_bcv(bigint,bigint,bigint,timestamptz) to authenticated;

create or replace view public.abonos_saldo
with (security_invoker = off) as
SELECT id,
    total_bcv,
        CASE
            WHEN (anulado_en IS NULL) THEN GREATEST(round((total_bcv - acumulado + devuelto), 4), (0)::numeric)
            ELSE NULL::numeric
        END AS falta_despues_bcv
   FROM ( SELECT a.id,
            a.anulado_en,
            lux_interno.total_padre_bcv(a.venta_id, a.reserva_id, a.apartado_id) AS total_bcv,
            sum(
                CASE
                    WHEN (a.anulado_en IS NULL) THEN a.monto_bcv
                    ELSE (0)::numeric
                END) OVER (PARTITION BY COALESCE(('r'::text || a.reserva_id), ('a'::text || a.apartado_id), ('v'::text || a.venta_id)) ORDER BY a.fecha, a.id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS acumulado,
            lux_interno.devuelto_bcv(case when a.reserva_id is null and a.apartado_id is null then a.venta_id end,
              a.reserva_id, a.apartado_id, a.fecha) as devuelto
           FROM abonos a) x;

create or replace view public.v_abonos_detalle
with (security_invoker = off) as
select
  a.id,
  a.venta_id,
  a.reserva_id,
  a.apartado_id,
  a.fecha,
  a.origen,
  a.metodo,
  a.monto_bs,
  a.monto_usd,
  round(a.monto_bcv, 4)  as monto_bcv,
  a.tasa_bcv,
  a.tasa_venta,
  a.referencia,
  a.pago_fecha,
  a.pago_cedula,
  a.pago_telefono,
  pr.nombre              as registrado_por,
  a.verificado_en,
  pv.nombre              as verificado_por,
  a.anulado_en,
  pa.nombre              as anulado_por,
  a.anulado_motivo,
  a.editado_en,
  pe.nombre              as editado_por,
  (select count(*) from abono_cambios c where c.abono_id = a.id)::int as cambios,
  round(s.total_bcv, 4)  as total_bcv,
  s.falta_despues_bcv,
  coalesce(v.cliente_id, r.cliente_id) as cliente_id,
  lux_interno.saldo_padre_bcv(a.venta_id, a.reserva_id, a.apartado_id, a.id) as saldo_sin_abono_bcv
from abonos a
join abonos_saldo s     on s.id = a.id
left join ventas v      on v.id = a.venta_id
left join reservas r    on r.id = a.reserva_id
left join perfiles pr   on pr.id = a.registrado_por
left join perfiles pv   on pv.id = a.verificado_por
left join perfiles pa   on pa.id = a.anulado_por
left join perfiles pe   on pe.id = a.editado_por
where es_personal();

create or replace view public.v_pedido_vendedora
with (security_invoker = off) as
SELECT r.id AS reserva_id,
    r.token,
    r.estado,
    r.creado_en,
    r.expira_en,
    r.cliente_nombre,
    r.cliente_apellido,
    r.cliente_cedula,
    r.cliente_telefono,
    r.entrega,
    r.envio_empresa,
    r.envio_agencia,
    r.envio_direccion,
    r.pago_metodo,
    r.pago_referencia,
    r.pago_fecha,
    r.pago_cedula,
    r.pago_telefono,
    r.pago_reportado_en,
    r.piezas AS piezas_total,
    r.total_usd,
    ri.modelo_id,
    c.sku,
    c.nombre,
    c.variantes_nota,
    c.foto_thumb_path,
    ri.cantidad,
    COALESCE(u.nombre, 'Sin existencia suficiente'::text) AS ubicacion,
    c.variante,
    r.cliente_id,
    r.origen,
    f.fase,
    r.vence_apartado_en,
    r.pagado_en,
    round(lux_interno.pagado_neto_bcv(null, r.id, null, null, false), 4) AS pagado_bcv,
    round(lux_interno.pagado_neto_bcv(null, r.id, null, null, true), 4) AS verificado_bcv,
    lux_interno.falta_pedido_bcv(r.id) AS falta_bcv,
    (( SELECT count(*) AS count
           FROM abonos a
          WHERE ((a.reserva_id = r.id) AND (a.anulado_en IS NULL) AND (a.verificado_en IS NULL))))::integer AS por_revisar,
    lux_interno.pedido_con_precio(r.id) AS con_precio,
    ri.precio_usd AS precio_linea_usd,
    r.subtotal_usd,
    r.descuento_pct,
    round(((r.total_usd * ( SELECT configuracion.valor
           FROM configuracion
          WHERE (configuracion.clave = 'apartado_inicial_pct'::text))) / (100)::numeric), 4) AS minimo_bcv,
    pc.nombre AS creado_por,
    oc.codigo AS oferta_codigo,
    oc.pct AS oferta_pct,
    ri.precio_sin_oferta_usd
   FROM ((((((reservas r
     CROSS JOIN LATERAL ( SELECT lux_interno.fase_pedido(r.id) AS fase) f)
     JOIN reserva_items ri ON (((ri.reserva_id = r.id) AND (ri.cantidad > 0))))
     JOIN v_catalogo_venta c ON ((c.id = ri.modelo_id)))
     LEFT JOIN perfiles pc ON ((pc.id = r.creado_por)))
     LEFT JOIN LATERAL ( SELECT ub.nombre
           FROM (existencias e
             JOIN ubicaciones ub ON ((ub.id = e.ubicacion_id)))
          WHERE ((e.modelo_id = ri.modelo_id) AND (e.cantidad >= ri.cantidad))
          ORDER BY e.cantidad DESC, ub.orden
         LIMIT 1) u ON (true))
     LEFT JOIN ofertas_codigos oc ON ((oc.id = ri.oferta_codigo_id)))
  WHERE ((es_personal()) AND (r.venta_id IS NULL) AND (r.cerrada_en IS NULL) AND ((f.fase = ANY (ARRAY['esperando_pago'::text, 'reportado'::text, 'apartado'::text, 'pagado'::text])) OR ((f.fase = 'vencido'::text) AND (EXISTS ( SELECT 1
           FROM abonos a
          WHERE ((a.reserva_id = r.id) AND (a.anulado_en IS NULL)))))));

create or replace view public.v_apartados_revendedor
with (security_invoker = off) as
SELECT a.id,
    a.creado_en,
    a.expira_en,
    a.revendedor_id,
    r.nombre AS revendedor,
    r.telefono AS revendedor_telefono,
    btrim(((c.nombre || ' '::text) || COALESCE(c.apellido, ''::text))) AS clienta,
    x.piezas,
    x.total_usd,
    x.lista_usd,
    x.items,
    lux_interno.rv_fase_de(a.id) AS fase,
    a.confirmado_en,
    a.plazo_lux_en,
    c.cedula AS clienta_cedula,
    c.telefono AS clienta_telefono,
    round(lux_interno.pagado_neto_bcv(null, null, a.id, null, false), 4) AS lux_pagado_bcv,
    round(lux_interno.pagado_neto_bcv(null, null, a.id, null, true), 4) AS lux_verificado_bcv,
    GREATEST(round(lux_interno.saldo_padre_bcv(NULL::bigint, NULL::bigint, a.id), 4), (0)::numeric) AS lux_falta_bcv,
    (( SELECT count(*) AS count
           FROM abonos b
          WHERE ((b.apartado_id = a.id) AND (b.anulado_en IS NULL) AND (b.verificado_en IS NULL))))::integer AS por_revisar,
    a.venta_id,
    a.entregado_en,
    ((a.cliente_maestro_id IS NOT NULL) OR (EXISTS ( SELECT 1
           FROM clientes cl
          WHERE (cl.cedula_digitos = c.cedula_digitos)))) AS ya_es_clienta
   FROM (((apartados a
     JOIN revendedores r ON ((r.id = a.revendedor_id)))
     JOIN revendedor_clientes c ON ((c.id = a.cliente_id)))
     CROSS JOIN LATERAL ( SELECT (sum(i.cantidad))::integer AS piezas,
            sum((i.precio_lux_usd * (i.cantidad)::numeric)) AS total_usd,
            sum((i.precio_lista_usd * (i.cantidad)::numeric)) AS lista_usd,
            jsonb_agg(jsonb_build_object('modelo_id', i.modelo_id, 'sku', m.sku, 'nombre', m.nombre, 'variante', m.variante, 'foto_thumb_path', m.foto_thumb_path, 'cantidad', i.cantidad, 'precio_usd', i.precio_lux_usd, 'donde', ( SELECT string_agg(u.nombre, ' · '::text ORDER BY e.cantidad DESC, u.orden, u.id) AS string_agg
                   FROM (existencias e
                     JOIN ubicaciones u ON ((u.id = e.ubicacion_id)))
                  WHERE ((e.modelo_id = i.modelo_id) AND (e.cantidad > 0)))) ORDER BY m.nombre) AS items
           FROM (apartado_items i
             JOIN modelos m ON ((m.id = i.modelo_id)))
          WHERE ((i.apartado_id = a.id) AND (NOT i.de_su_inventario))) x)
  WHERE (es_personal() AND (((a.estado = 'abierto'::text) AND (a.cerrado_en IS NULL) AND (a.confirmado_en IS NOT NULL) AND ((a.expira_en > now()) OR (EXISTS ( SELECT 1
           FROM abonos b
          WHERE ((b.apartado_id = a.id) AND (b.anulado_en IS NULL)))))) OR ((a.estado = 'retirado'::text) AND (a.entregado_en IS NULL) AND (a.venta_id IS NOT NULL))));

create or replace view public.v_ventas_por_verificar
with (security_invoker = off) as
SELECT v.id AS venta_id,
    v.fecha,
    v.usuario_id,
    p.nombre AS vendedora,
    v.metodo,
    v.pago_referencia,
    v.cliente_id,
    v.cliente_nombre,
    v.cliente_telefono,
    cl.cedula AS cliente_cedula,
    v.total_bs,
    round((v.total_bs / NULLIF(v.tasa_bcv_usada, (0)::numeric)), 2) AS total_bcv,
    v.total_usd AS total_binance,
    i.modelo_id,
    m.sku,
    m.nombre,
    m.variante,
    m.foto_thumb_path,
    i.cantidad,
    i.precio_unitario_bs,
    ub.nombre AS ubicacion,
    v.pago_parcial,
    lux_interno.falta_bcv_de(v.id) AS falta_bcv,
    v.extra_bs,
    v.extra_nota,
    oc.codigo AS oferta_codigo,
    oc.pct AS oferta_pct,
    i.precio_sin_oferta_bs,
    v.credito_vence,
    round((i.precio_lista_usd * v.tasa_bcv_usada), 2) AS precio_lista_bs,
    round(lux_interno.pagado_neto_bcv(v.id, null, null, null, false), 4) as pagado_neto_bcv,
    round(lux_interno.pagado_neto_bcv(v.id, null, null, null, true), 4) as verificado_neto_bcv,
    v.tasa_bcv_usada,
    case when v.por_verificar and v.pago_parcial and not v.anulada then
      lux_interno.falta_comprobada_bcv(v.id)
    else 0 end as falta_comprobada_bcv
   FROM ((((((ventas v
     JOIN venta_items i ON (((i.venta_id = v.id) AND (i.cantidad > 0))))
     JOIN modelos m ON ((m.id = i.modelo_id)))
     LEFT JOIN ubicaciones ub ON ((ub.id = i.ubicacion_id)))
     LEFT JOIN perfiles p ON ((p.id = v.usuario_id)))
     LEFT JOIN clientes cl ON ((cl.id = v.cliente_id)))
     LEFT JOIN ofertas_codigos oc ON ((oc.id = i.oferta_codigo_id)))
  WHERE (v.por_verificar AND (NOT v.anulada) AND (es_personal()));

create or replace view public.v_cliente_compras
with (security_invoker = off) as
SELECT v.cliente_id,
    v.id AS venta_id,
    v.fecha,
    v.tipo,
    v.metodo,
    v.total_bs,
    v.total_usd,
    i.modelo_id,
    m.sku,
    m.nombre,
    m.categoria,
    m.variantes_nota,
    m.foto_thumb_path,
    i.cantidad,
    i.precio_unitario_bs,
    (v.fecha + make_interval(months => meses_servicio())) AS servicio_hasta,
    (now() < (v.fecha + make_interval(months => meses_servicio()))) AS servicio_vigente,
    m.variante,
    v.por_verificar,
    v.verificada_en,
    v.anulada AS anulada_sin_pago,
    v.pago_referencia,
    v.pago_parcial,
    case when v.por_verificar and not v.anulada then lux_interno.falta_bcv_de(v.id) else 0 end AS falta_bcv,
    rv.nombre AS revendedor,
    v.extra_bs,
    v.extra_nota,
    COALESCE(( SELECT (- (sum(r.cantidad))::integer)
           FROM (venta_items r
             JOIN ventas rv2 ON (((rv2.id = r.venta_id) AND (NOT rv2.anulada))))
          WHERE (r.devuelve_item_id = i.id)), 0) AS devueltas,
    i.ubicacion_id,
    i.precio_unitario_usd,
    m.foto_path,
    oc.codigo AS oferta_codigo,
    oc.pct AS oferta_pct,
    i.precio_sin_oferta_bs,
    round(lux_interno.pagado_neto_bcv(v.id, null, null, null, false), 4) as pagado_neto_bcv,
    round(lux_interno.pagado_neto_bcv(v.id, null, null, null, true), 4) as verificado_neto_bcv,
    v.tasa_bcv_usada,
    case when v.por_verificar and v.pago_parcial and not v.anulada then
      lux_interno.falta_comprobada_bcv(v.id)
    else 0 end as falta_comprobada_bcv
   FROM ((((ventas v
     JOIN venta_items i ON (((i.venta_id = v.id) AND (i.cantidad <> 0))))
     JOIN modelos m ON ((m.id = i.modelo_id)))
     LEFT JOIN revendedores rv ON ((rv.id = v.revendedor_id)))
     LEFT JOIN ofertas_codigos oc ON ((oc.id = i.oferta_codigo_id)))
  WHERE ((v.cliente_id IS NOT NULL) AND (v.devolucion_de IS NULL) AND ((NOT v.anulada) OR (v.notas ~~ '%Anulada sin pago:%'::text)) AND (es_personal()));

create or replace view public.v_credito
with (security_invoker = off) as
SELECT v.id AS venta_id,
    v.fecha,
    v.cliente_id,
    COALESCE(c.nombre_completo, v.cliente_nombre) AS cliente,
    c.cedula,
    COALESCE(c.telefono, v.cliente_telefono) AS telefono,
    c.descuento_pct,
    c.credito_dias,
    c.credito_tope_usd,
    v.total_bs,
    round((v.total_bs / NULLIF(v.tasa_bcv_usada, (0)::numeric)), 4) AS total_bcv,
    round(lux_interno.pagado_neto_bcv(v.id, null, null, null, true), 4) AS pagado_bcv,
    f.falta AS falta_bcv,
    v.credito_vence,
    ((v.credito_vence IS NOT NULL) AND (f.falta > (0)::numeric) AND (v.credito_vence < ((now() AT TIME ZONE 'America/Caracas'::text))::date)) AS vencida,
    v.metodo,
    round(lux_interno.pagado_neto_bcv(v.id, null, null, null, false), 4) as pagado_neto_bcv,
    round(lux_interno.pagado_neto_bcv(v.id, null, null, null, true), 4) as verificado_neto_bcv,
    f.por_cobrar as por_cobrar_bcv
   FROM ((ventas v
     JOIN clientes c ON ((c.id = v.cliente_id)))
     CROSS JOIN LATERAL ( SELECT lux_interno.falta_comprobada_bcv(v.id) AS falta,
             lux_interno.falta_bcv_de(v.id) as por_cobrar) f)
  WHERE (v.pago_parcial AND v.por_verificar AND (NOT v.anulada) AND (v.devolucion_de IS NULL) AND es_admin());

CREATE OR REPLACE FUNCTION public.creditos_vencidos()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = lux_interno, public
AS $fn$
  select case when es_admin() then
    (select count(*)::int from ventas v
      where v.credito_vence < (now() at time zone 'America/Caracas')::date
        and v.pago_parcial and v.por_verificar and not v.anulada
        and falta_comprobada_bcv(v.id) > 0)
  else 0 end;
$fn$;

CREATE OR REPLACE FUNCTION public.deuda_de_clienta(p_cliente_id bigint)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select deuda_comprobada_de(p_cliente_id);
$fn$;

-- Guardamos el resultado en la misma transacción de la operación. La clave
-- primaria serializa dos solicitudes iguales antes de ejecutar la escritura.
create table if not exists lux_interno.operaciones_de_venta (
  ambito text not null,
  solicitud uuid not null,
  operacion text not null,
  huella bytea not null,
  resultado jsonb,
  creado_en timestamptz not null default now(),
  primary key (ambito, solicitud)
);
revoke all on lux_interno.operaciones_de_venta from public, anon, authenticated;

create or replace function lux_interno.iniciar_operacion(
  p_ambito text, p_solicitud uuid, p_operacion text, p_datos jsonb
) returns jsonb
language plpgsql security definer
set search_path = lux_interno, public
as $$
declare
  v_huella bytea;
  v_previa operaciones_de_venta%rowtype;
begin
  if p_solicitud is null or jsonb_typeof(p_datos) is distinct from 'object' then
    raise exception 'Falta identificar la solicitud.';
  end if;
  v_huella := sha256(convert_to(p_datos::text, 'UTF8'));
  insert into operaciones_de_venta (ambito, solicitud, operacion, huella)
  values (p_ambito, p_solicitud, p_operacion, v_huella)
  on conflict (ambito, solicitud) do nothing;
  if found then return null; end if;

  select * into strict v_previa from operaciones_de_venta
  where ambito = p_ambito and solicitud = p_solicitud;
  if v_previa.operacion <> p_operacion or v_previa.huella <> v_huella then
    raise exception 'Esa solicitud ya se usó con otros datos.';
  end if;
  return v_previa.resultado;
end;
$$;
revoke all on function lux_interno.iniciar_operacion(text, uuid, text, jsonb) from public, anon, authenticated;

-- Una pantalla abierta en otra pestaña puede tener su propia solicitud.
-- Para devoluciones, comprueba la cantidad que esa pantalla mostró bajo
-- el mismo bloqueo que usa la escritura. La llamada antigua sigue vigente.
create or replace function lux_interno.comprobar_cantidad_devolucion(p_operacion text, p_datos jsonb)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_esperada integer := (p_datos->>'p_cantidad_esperada')::integer;
  v_venta bigint := (p_datos->>'p_venta_id')::bigint;
  v_reserva bigint := (p_datos->>'p_reserva_id')::bigint;
  v_modelo bigint := coalesce(p_datos->>'p_quitar_modelo', p_datos->>'p_modelo_id')::bigint;
  v_actual integer;
begin
  if v_esperada is null then return; end if;
  case p_operacion
    when 'quitar_de_pedido', 'cambiar_en_pedido' then
      perform 1 from reservas where id = v_reserva for update;
      select coalesce(sum(cantidad), 0) into v_actual from reserva_items
      where reserva_id = v_reserva and modelo_id = v_modelo;
    when 'quitar_de_venta', 'cambiar_en_venta' then
      perform deuda_para_tope(v_venta);
      perform 1 from ventas where id = v_venta for update;
      select coalesce(sum(cantidad), 0) into v_actual from venta_items
      where venta_id = v_venta and modelo_id = v_modelo;
    when 'admin_devolver_pieza' then
      perform 1 from ventas where id = v_venta for update;
      select coalesce(sum(i.cantidad), 0) into v_actual
      from venta_items i join ventas v on v.id = i.venta_id
      where i.modelo_id = v_modelo and not v.anulada
        and (v.id = v_venta or v.devolucion_de = v_venta);
    else return;
  end case;
  if v_actual <> v_esperada then
    raise exception 'La cantidad cambió mientras tenías abierta la operación. Vuelve a cargar la pieza.';
  end if;
end;
$$;
revoke all on function lux_interno.comprobar_cantidad_devolucion(text, jsonb) from public, anon, authenticated;

create or replace function public.operar_venta(p_operacion text, p_solicitud uuid, p_datos jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_ambito text;
  v_resultado jsonb;
begin
  if not es_personal() then raise exception 'Hace falta una sesión de personal activo.'; end if;
  if p_operacion in ('admin_devolver_pieza','admin_anular_venta','admin_cerrar_pedido',
      'admin_cerrar_apartado','admin_anular_credito') and not es_admin() then
    raise exception 'Hace falta una sesión de administrador.';
  end if;
  v_ambito := auth.uid()::text;
  v_resultado := lux_interno.iniciar_operacion(v_ambito, p_solicitud, p_operacion, p_datos);
  if v_resultado is not null then return v_resultado; end if;

  perform lux_interno.comprobar_cantidad_devolucion(p_operacion, p_datos);
  case p_operacion
    when 'quitar_de_pedido' then
      v_resultado := to_jsonb(public.quitar_de_pedido(
        p_reserva_id => (p_datos->>'p_reserva_id')::bigint,
        p_modelo_id => (p_datos->>'p_modelo_id')::bigint,
        p_cantidad => (p_datos->>'p_cantidad')::integer,
        p_motivo => (p_datos->>'p_motivo')::text,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric));
    when 'quitar_de_venta' then
      v_resultado := to_jsonb(public.quitar_de_venta(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_modelo_id => (p_datos->>'p_modelo_id')::bigint,
        p_cantidad => (p_datos->>'p_cantidad')::integer,
        p_motivo => (p_datos->>'p_motivo')::text,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric));
    when 'cambiar_en_pedido' then
      v_resultado := to_jsonb(public.cambiar_en_pedido(
        p_reserva_id => (p_datos->>'p_reserva_id')::bigint,
        p_quitar_modelo => (p_datos->>'p_quitar_modelo')::bigint,
        p_quitar_cantidad => (p_datos->>'p_quitar_cantidad')::integer,
        p_agregar_modelo => (p_datos->>'p_agregar_modelo')::bigint,
        p_agregar_cantidad => (p_datos->>'p_agregar_cantidad')::integer,
        p_motivo => (p_datos->>'p_motivo')::text,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric));
    when 'cambiar_en_venta' then
      v_resultado := to_jsonb(public.cambiar_en_venta(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_quitar_modelo => (p_datos->>'p_quitar_modelo')::bigint,
        p_quitar_cantidad => (p_datos->>'p_quitar_cantidad')::integer,
        p_agregar_modelo => (p_datos->>'p_agregar_modelo')::bigint,
        p_ubicacion_id => (p_datos->>'p_ubicacion_id')::bigint,
        p_agregar_cantidad => (p_datos->>'p_agregar_cantidad')::integer,
        p_motivo => (p_datos->>'p_motivo')::text,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric));
    when 'agregar_a_pedido' then
      v_resultado := to_jsonb(public.agregar_a_pedido(
        p_reserva_id => (p_datos->>'p_reserva_id')::bigint,
        p_modelo_id => (p_datos->>'p_modelo_id')::bigint,
        p_cantidad => (p_datos->>'p_cantidad')::integer,
        p_motivo => (p_datos->>'p_motivo')::text));
    when 'agregar_a_venta' then
      v_resultado := to_jsonb(public.agregar_a_venta(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_modelo_id => (p_datos->>'p_modelo_id')::bigint,
        p_ubicacion_id => (p_datos->>'p_ubicacion_id')::bigint,
        p_cantidad => (p_datos->>'p_cantidad')::integer,
        p_motivo => (p_datos->>'p_motivo')::text));
    when 'admin_devolver_pieza' then
      v_resultado := to_jsonb(public.admin_devolver_pieza(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_modelo_id => (p_datos->>'p_modelo_id')::bigint,
        p_cantidad => (p_datos->>'p_cantidad')::integer,
        p_ubicacion_id => (p_datos->>'p_ubicacion_id')::bigint,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_motivo => (p_datos->>'p_motivo')::text));
    when 'admin_cerrar_pedido' then
      perform public.admin_cerrar_pedido(
        p_reserva_id => (p_datos->>'p_reserva_id')::bigint,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_motivo => (p_datos->>'p_motivo')::text);
      v_resultado := 'null'::jsonb;
    when 'admin_cerrar_apartado' then
      perform public.admin_cerrar_apartado(
        p_apartado_id => (p_datos->>'p_apartado_id')::bigint,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_motivo => (p_datos->>'p_motivo')::text);
      v_resultado := 'null'::jsonb;
    when 'admin_anular_credito' then
      perform public.admin_anular_credito(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_motivo => (p_datos->>'p_motivo')::text);
      v_resultado := 'null'::jsonb;
    when 'admin_anular_venta' then
      perform public.admin_anular_venta(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_motivo => (p_datos->>'p_motivo')::text);
      v_resultado := 'null'::jsonb;
    when 'anular_venta_por_verificar' then
      perform public.anular_venta_por_verificar(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_motivo => (p_datos->>'p_motivo')::text);
      v_resultado := 'null'::jsonb;
    when 'registrar_abono' then
      v_resultado := to_jsonb(public.registrar_abono(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_referencia => (p_datos->>'p_referencia')::text));
    when 'abonar_pedido' then
      v_resultado := to_jsonb(public.abonar_pedido(
        p_reserva_id => (p_datos->>'p_reserva_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_referencia => (p_datos->>'p_referencia')::text,
        p_verificado => coalesce((p_datos->>'p_verificado')::boolean, true)));
    when 'abonar_apartado' then
      v_resultado := to_jsonb(public.abonar_apartado(
        p_apartado_id => (p_datos->>'p_apartado_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_referencia => (p_datos->>'p_referencia')::text,
        p_verificado => coalesce((p_datos->>'p_verificado')::boolean, true)));
    when 'abonar_venta' then
      v_resultado := to_jsonb(public.abonar_venta(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_referencia => (p_datos->>'p_referencia')::text,
        p_verificado => coalesce((p_datos->>'p_verificado')::boolean, false)));
    when 'verificar_abono' then
      perform public.verificar_abono(
        p_abono_id => (p_datos->>'p_abono_id')::bigint);
      v_resultado := 'null'::jsonb;
    when 'anular_abono' then
      v_resultado := to_jsonb(public.anular_abono(
        p_abono_id => (p_datos->>'p_abono_id')::bigint,
        p_motivo => (p_datos->>'p_motivo')::text));
    when 'editar_abono' then
      v_resultado := to_jsonb(public.editar_abono(
        p_abono_id => (p_datos->>'p_abono_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_referencia => (p_datos->>'p_referencia')::text,
        p_motivo => (p_datos->>'p_motivo')::text));
    when 'verificar_venta' then
      perform public.verificar_venta(
        p_venta_id => (p_datos->>'p_venta_id')::bigint);
      v_resultado := 'null'::jsonb;
    when 'entregar_pedido' then
      v_resultado := to_jsonb(public.entregar_pedido(
        p_reserva_id => (p_datos->>'p_reserva_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_referencia => (p_datos->>'p_referencia')::text));
    when 'cobrar_pedido' then
      v_resultado := to_jsonb(public.cobrar_pedido(
        p_reserva_id => (p_datos->>'p_reserva_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_pago_referencia => (p_datos->>'p_pago_referencia')::text));
    when 'aprobar_apartado' then
      v_resultado := to_jsonb(public.aprobar_apartado(
        p_apartado_id => (p_datos->>'p_apartado_id')::bigint));
    when 'cobrar_apartado' then
      v_resultado := to_jsonb(public.cobrar_apartado(
        p_apartado_id => (p_datos->>'p_apartado_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_pago_referencia => (p_datos->>'p_pago_referencia')::text,
        p_por_verificar => coalesce((p_datos->>'p_por_verificar')::boolean, false)));
    when 'registrar_venta' then
      v_resultado := to_jsonb(public.registrar_venta(
        p_tipo => (p_datos->>'p_tipo')::text,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_items => nullif(p_datos->'p_items', 'null'::jsonb),
        p_kit_id => (p_datos->>'p_kit_id')::bigint,
        p_cliente_nombre => (p_datos->>'p_cliente_nombre')::text,
        p_cliente_telefono => (p_datos->>'p_cliente_telefono')::text,
        p_notas => (p_datos->>'p_notas')::text,
        p_cliente_id => (p_datos->>'p_cliente_id')::bigint,
        p_cliente_cedula => (p_datos->>'p_cliente_cedula')::text,
        p_cliente_apellido => (p_datos->>'p_cliente_apellido')::text,
        p_por_verificar => coalesce((p_datos->>'p_por_verificar')::boolean, false),
        p_pago_referencia => (p_datos->>'p_pago_referencia')::text,
        p_extra_bs => (p_datos->>'p_extra_bs')::numeric,
        p_extra_nota => (p_datos->>'p_extra_nota')::text,
        p_codigos => case when jsonb_typeof(p_datos->'p_codigos') = 'array'
          then array(select jsonb_array_elements_text(p_datos->'p_codigos')) end));
    when 'vender_a_credito' then
      v_resultado := to_jsonb(public.vender_a_credito(
        p_items => nullif(p_datos->'p_items', 'null'::jsonb),
        p_cliente_id => (p_datos->>'p_cliente_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_pago_monto => (p_datos->>'p_pago_monto')::numeric,
        p_pago_referencia => (p_datos->>'p_pago_referencia')::text,
        p_pago_verificado => coalesce((p_datos->>'p_pago_verificado')::boolean, false),
        p_extra_bs => (p_datos->>'p_extra_bs')::numeric,
        p_extra_nota => (p_datos->>'p_extra_nota')::text,
        p_codigos => case when jsonb_typeof(p_datos->'p_codigos') = 'array'
          then array(select jsonb_array_elements_text(p_datos->'p_codigos')) end,
        p_para_inventario => coalesce((p_datos->>'p_para_inventario')::boolean, false),
        p_dias => (p_datos->>'p_dias')::integer));
    when 'vender_para_inventario' then
      v_resultado := to_jsonb(public.vender_para_inventario(
        p_tipo => (p_datos->>'p_tipo')::text,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_items => nullif(p_datos->'p_items', 'null'::jsonb),
        p_cliente_nombre => (p_datos->>'p_cliente_nombre')::text,
        p_cliente_telefono => (p_datos->>'p_cliente_telefono')::text,
        p_cliente_id => (p_datos->>'p_cliente_id')::bigint,
        p_cliente_cedula => (p_datos->>'p_cliente_cedula')::text,
        p_cliente_apellido => (p_datos->>'p_cliente_apellido')::text,
        p_notas => (p_datos->>'p_notas')::text,
        p_por_verificar => coalesce((p_datos->>'p_por_verificar')::boolean, false),
        p_pago_referencia => (p_datos->>'p_pago_referencia')::text,
        p_extra_bs => (p_datos->>'p_extra_bs')::numeric,
        p_extra_nota => (p_datos->>'p_extra_nota')::text,
        p_codigos => case when jsonb_typeof(p_datos->'p_codigos') = 'array'
          then array(select jsonb_array_elements_text(p_datos->'p_codigos')) end));
    when 'apartar_en_tienda' then
      v_resultado := to_jsonb(public.apartar_en_tienda(
        p_items => nullif(p_datos->'p_items', 'null'::jsonb),
        p_pagos => nullif(p_datos->'p_pagos', 'null'::jsonb),
        p_cliente_id => (p_datos->>'p_cliente_id')::bigint,
        p_cliente_cedula => (p_datos->>'p_cliente_cedula')::text,
        p_cliente_nombre => (p_datos->>'p_cliente_nombre')::text,
        p_cliente_apellido => (p_datos->>'p_cliente_apellido')::text,
        p_cliente_telefono => (p_datos->>'p_cliente_telefono')::text,
        p_verificado => coalesce((p_datos->>'p_verificado')::boolean, true),
        p_codigos => case when jsonb_typeof(p_datos->'p_codigos') = 'array'
          then array(select jsonb_array_elements_text(p_datos->'p_codigos')) end));
    else raise exception 'La operación no está disponible.';
  end case;
  update lux_interno.operaciones_de_venta set resultado = coalesce(v_resultado, 'null'::jsonb)
  where ambito = v_ambito and solicitud = p_solicitud;
  return v_resultado;
end;
$$;
revoke all on function public.operar_venta(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.operar_venta(text, uuid, jsonb) to authenticated;

-- El token del pedido delimita también el reintento de su reporte público.
create or replace function public.reportar_pago_una_vez(p_operacion text, p_solicitud uuid, p_datos jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_token uuid := (p_datos->>'p_token')::uuid;
  v_ambito text;
  v_resultado jsonb;
begin
  if v_token is null or not exists (select 1 from reservas where token = v_token) then
    raise exception 'No se encontró ese pedido.';
  end if;
  v_ambito := 'pedido:' || sha256(convert_to(v_token::text, 'UTF8'))::text;
  v_resultado := lux_interno.iniciar_operacion(v_ambito, p_solicitud, p_operacion, p_datos);
  if v_resultado is not null then return v_resultado; end if;

  case p_operacion
    when 'reportar_abono' then
      v_resultado := to_jsonb(public.reportar_abono(
        p_token => (p_datos->>'p_token')::uuid,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_referencia => (p_datos->>'p_referencia')::text,
        p_fecha => (p_datos->>'p_fecha')::date,
        p_cedula => (p_datos->>'p_cedula')::text,
        p_telefono => (p_datos->>'p_telefono')::text));
    when 'reportar_pago' then
      v_resultado := to_jsonb(public.reportar_pago(
        p_token => (p_datos->>'p_token')::uuid,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_referencia => (p_datos->>'p_referencia')::text,
        p_fecha => (p_datos->>'p_fecha')::date,
        p_cedula => (p_datos->>'p_cedula')::text,
        p_telefono => (p_datos->>'p_telefono')::text));
    else raise exception 'El reporte no está disponible.';
  end case;
  update lux_interno.operaciones_de_venta set resultado = coalesce(v_resultado, 'null'::jsonb)
  where ambito = v_ambito and solicitud = p_solicitud;
  return v_resultado;
end;
$$;
revoke all on function public.reportar_pago_una_vez(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.reportar_pago_una_vez(text, uuid, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
