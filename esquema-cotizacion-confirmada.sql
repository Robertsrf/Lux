
-- #91. Cotizaciones de Lux y revendedores verificadas al reservar.
-- Conserva las firmas de #65 y #72 para el navegador instalado.
begin;


-- Las dos rutas públicas validan la selección antes de calcular precios.
create or replace function lux_interno.validar_items_cotizacion(p_items jsonb)
returns void language plpgsql immutable
set search_path = pg_catalog
as $$
begin
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Elige las piezas de tu pedido.';
  end if;
  if jsonb_array_length(p_items) not between 1 and 300 then
    raise exception 'Elige entre 1 y 300 líneas para el pedido.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) x
    where coalesce(x->>'modelo_id', '') !~ '^[1-9][0-9]{0,14}$'
       or coalesce(x->>'cantidad', '') !~ '^[1-9][0-9]{0,3}$'
  ) then
    raise exception 'Revisa las piezas y cantidades de tu pedido.';
  end if;
end;
$$;
revoke all on function lux_interno.validar_items_cotizacion(jsonb) from public, anon, authenticated;

create or replace function public.cotizacion_reserva(p_items jsonb, p_codigos text[] default null)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_cot jsonb;
  v_tasa numeric;
  v_reglas jsonb;
  v_variantes jsonb;
begin
  perform lux_interno.validar_items_cotizacion(p_items);
  v_cot := cotizar_pedido(p_items, p_codigos);
  if jsonb_array_length(v_cot->'sin_precio') > 0
     or jsonb_array_length(v_cot->'lineas') = 0 then
    raise exception 'Una de las piezas ya no está disponible con precio.';
  end if;
  select tasa_bcv into v_tasa from tasas where vigente;
  v_reglas := reglas_pedido();
  if coalesce(v_tasa, 0) <= 0 or (v_reglas->>'apartado_inicial_pct') is null
     or (v_reglas->>'apartado_dias') is null then
    raise exception 'Las condiciones de pago no están disponibles en este momento.';
  end if;
  select jsonb_object_agg(m.id, m.variante) into v_variantes
  from modelos m where m.id in (select (x->>'modelo_id')::bigint from jsonb_array_elements(p_items) x)
    and m.activo and not exists (select 1 from lotes l where l.id=m.lote_id and l.en_camino);
  if (select count(*) from jsonb_object_keys(coalesce(v_variantes, '{}'::jsonb)))
      <> (select count(distinct x->>'modelo_id') from jsonb_array_elements(p_items) x) then
    raise exception 'Una de las piezas ya no está disponible.';
  end if;
  return v_cot || jsonb_build_object(
    'tasa_bcv', v_tasa, 'total_bs', round((v_cot->>'total_usd')::numeric * v_tasa, 2),
    'reglas', v_reglas, 'variantes', v_variantes);
end;
$$;
revoke all on function public.cotizacion_reserva(jsonb, text[]) from public;
grant execute on function public.cotizacion_reserva(jsonb, text[]) to anon, authenticated;

-- La cotización se compara con la escritura real dentro de la transacción.
-- Cualquier diferencia revierte el pedido, las líneas, el código y el reintento.
create or replace function public.confirmar_pedido_cotizado(p_solicitud uuid, p_datos jsonb)
returns uuid language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_previa jsonb;
  v_esperada jsonb := p_datos->'cotizacion';
  v_items jsonb := p_datos->'items';
  v_codigos text[];
  v_token uuid;
  v_reserva reservas%rowtype;
  v_actual jsonb;
  v_lineas jsonb;
  v_tasa numeric;
  v_variantes jsonb;
begin
  v_previa := lux_interno.iniciar_operacion('catalogo-lux', p_solicitud, 'reservar', p_datos);
  if v_previa is not null then return (v_previa#>>'{}')::uuid; end if;

  if jsonb_typeof(v_esperada) is distinct from 'object' then
    raise exception 'Actualiza la cotización antes de apartar.';
  end if;
  v_codigos := array(select jsonb_array_elements_text(coalesce(p_datos->'codigos', '[]'::jsonb)));
  v_actual := cotizacion_reserva(v_items, v_codigos);
  if v_actual is distinct from v_esperada then
    raise exception using errcode='LUX01', message='Cambió el precio, el código o una condición del pedido. Revisa el nuevo total antes de apartar.';
  end if;

  v_token := crear_reserva(v_items, p_datos->>'nombre', p_datos->>'apellido',
    p_datos->>'cedula', p_datos->>'telefono', p_datos->>'entrega',
    p_datos->>'empresa', p_datos->>'agencia', p_datos->>'direccion',
    p_datos->'armados', v_codigos);

  select * into strict v_reserva from reservas where token=v_token;
  select jsonb_agg(jsonb_build_object(
      'modelo_id', ri.modelo_id, 'cantidad', ri.cantidad,
      'precio_usd', ri.precio_usd, 'precio_lista_usd', ri.precio_lista_usd,
      'motivo', ri.motivo_rebaja, 'oferta_codigo', oc.codigo,
      'precio_sin_oferta_usd', ri.precio_sin_oferta_usd) order by ri.id)
    into v_lineas
    from reserva_items ri left join ofertas_codigos oc on oc.id=ri.oferta_codigo_id
   where ri.reserva_id=v_reserva.id;
  select tasa_bcv into v_tasa from tasas where vigente;
  select jsonb_object_agg(m.id, m.variante) into v_variantes
  from modelos m where m.id in (select ri.modelo_id from reserva_items ri where ri.reserva_id=v_reserva.id)
    and m.activo and not exists (select 1 from lotes l where l.id=m.lote_id and l.en_camino);
  if v_lineas is distinct from v_esperada->'lineas'
     or v_reserva.total_usd is distinct from (v_esperada->>'total_usd')::numeric
     or v_tasa is distinct from (v_esperada->>'tasa_bcv')::numeric
     or reglas_pedido() is distinct from v_esperada->'reglas'
     or v_reserva.expira_en is distinct from now()
          + ((v_esperada->'reglas'->>'reserva_minutos') || ' minutes')::interval
     or v_variantes is distinct from v_esperada->'variantes' then
    raise exception using errcode='LUX01', message='Cambió el pedido mientras lo apartabas. Revisa la nueva cotización.';
  end if;

  update lux_interno.operaciones_de_venta set resultado=to_jsonb(v_token)
   where ambito='catalogo-lux' and solicitud=p_solicitud;
  return v_token;
end;
$$;
revoke all on function public.confirmar_pedido_cotizado(uuid, jsonb) from public;
grant execute on function public.confirmar_pedido_cotizado(uuid, jsonb) to anon, authenticated;

create or replace function tramo_de_carrito(p_items jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_lineas jsonb;
  v_piezas int := 0;
  v_bases  int := 0;
  v_desc   numeric := 0;
  v_mapa   jsonb := '{}'::jsonb;
  v_l      jsonb;
  v_cant   int;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    return jsonb_build_object('piezas', 0, 'descuento_pct', 0, 'por_modelo', '{}'::jsonb);
  end if;

  -- Por modelo, de menor a mayor: la misma pieza en dos ubicaciones es una
  -- sola línea aquí. Solo lo que se puede cobrar: una pieza retirada o sin
  -- precio no cuenta para el tramo (la cotización la deja fuera, y el
  -- pedido no se hace con ella).
  select coalesce(jsonb_agg(jsonb_build_object('modelo', q.modelo, 'cant', q.cant,
                                               'armado', m.armado,
                                               'baja', categoria_con_descuento(m.categoria)) order by q.modelo), '[]'::jsonb)
    into v_lineas
    from (select (x->>'modelo_id')::bigint as modelo,
                 sum(greatest(coalesce((x->>'cantidad')::int, 0), 0))::int as cant
            from jsonb_array_elements(p_items) x
           where x->>'modelo_id' is not null
           group by 1) q
    join modelos m on m.id = q.modelo and m.activo
    left join grupos_precio g on g.id = m.grupo_precio_id
   where coalesce(m.precio_override_usd, g.precio_usd) is not null;

  select coalesce(sum((l->>'cant')::int) filter (where coalesce(l->>'armado', '') <> 'dije' and (l->>'baja')::boolean), 0),
         coalesce(sum((l->>'cant')::int) filter (where l->>'armado' = 'base' and (l->>'baja')::boolean), 0)
    into v_piezas, v_bases
    from jsonb_array_elements(v_lineas) l;

  v_desc := coalesce(descuento_para(v_piezas), 0);

  for v_l in select e.l from jsonb_array_elements(v_lineas) with ordinality as e(l, n) order by e.n
  loop
    v_cant := (v_l->>'cant')::int;
    -- Un reloj, una cartera o un perfume va a su etiqueta: ni cuenta ni baja.
    if not (v_l->>'baja')::boolean then
      v_mapa := v_mapa || jsonb_build_object(v_l->>'modelo', 0);
    elsif v_l->>'armado' = 'dije' then
      if v_desc > 0 and v_cant <= v_bases then
        v_mapa  := v_mapa || jsonb_build_object(v_l->>'modelo', v_desc);
        v_bases := v_bases - v_cant;
      else
        v_mapa  := v_mapa || jsonb_build_object(v_l->>'modelo', 0);
      end if;
    else
      v_mapa := v_mapa || jsonb_build_object(v_l->>'modelo', v_desc);
    end if;
  end loop;

  return jsonb_build_object('piezas', v_piezas, 'descuento_pct', v_desc, 'por_modelo', v_mapa);
end;
$fn$;
revoke all on function tramo_de_carrito(jsonb) from public, anon, authenticated;

-- El cálculo de inventario propio, precio y cupo es común al catálogo y
-- a la escritura. La escritura toma primero los bloqueos de #72.
create or replace function lux_interno.lineas_apartado(r public.revendedores, p_items jsonb)
returns jsonb language plpgsql stable set search_path = public, pg_temp
as $fn$
declare
  v_desc      numeric;
  v_linea     record;
  v_lista     numeric;
  v_lux       numeric;
  v_precio    numeric;
  v_nombre    text;
  v_hay       int;
  v_lineas    jsonb := '[]'::jsonb;
  v_nuevo     numeric := 0;
  v_tope      record;
  -- #72: lo suyo libre, por pieza, y cuánto sale de lo suyo y de la tienda.
  v_suyas     jsonb;
  v_activo    boolean;
  v_suyo      int;
  v_tienda    int;
begin
  perform lux_interno.validar_items_cotizacion(p_items);
  v_desc := lux_interno.rv_descuento_de(r.id);

  -- #72: lo suyo libre, una vez (con su fila bloqueada, nadie más lo toma).
  -- Las que tiene (aunque estén apartadas): de esas se dice cuántas quedan.
  select coalesce(jsonb_object_agg(i.modelo_id::text, greatest(i.libre, 0)), '{}'::jsonb)
    into v_suyas
    from rv_inventario(r.id) i
   where i.tiene > 0;

  for v_linea in
    select (x->>'modelo_id')::bigint as modelo_id, sum((x->>'cantidad')::int)::int as cantidad
      from jsonb_array_elements(p_items) x
     group by 1
     order by 1
  loop
    select m.nombre || coalesce(' · ' || m.variante, ''), coalesce(m.precio_override_usd, g.precio_usd), m.activo
      into v_nombre, v_lista, v_activo
      from modelos m
      left join grupos_precio g on g.id = m.grupo_precio_id
     where m.id = v_linea.modelo_id;
    if not found or v_lista is null then
      raise exception 'Una de las piezas que elegiste ya no está disponible.';
    end if;

    -- #72: primero de lo suyo, que ya pagó; lo que falte, de la tienda.
    v_suyo   := least(coalesce((v_suyas->>v_linea.modelo_id::text)::int, 0), v_linea.cantidad);
    v_tienda := v_linea.cantidad - v_suyo;

    if v_tienda > 0 then
      v_lux := case when v_activo then rv_precio_lux(v_linea.modelo_id, v_desc) end;
      -- De la tienda solo lo que está en su catálogo (que el piso deje rebaja).
      if v_lux is null or v_lux >= v_lista then
        if not v_suyas ? v_linea.modelo_id::text then
          raise exception '"%" no está en este catálogo.', v_nombre;
        end if;
        raise exception 'De "%" quedan % disponibles y pediste %.', v_nombre, v_suyo, v_linea.cantidad;
      end if;

      select coalesce(sum(e.cantidad), 0) - lux_interno.apartadas_de(v_linea.modelo_id)
        into v_hay
        from existencias e
       where e.modelo_id = v_linea.modelo_id;
      if v_tienda > v_hay then
        raise exception 'De "%" quedan % disponibles y pediste %.', v_nombre, v_suyo + greatest(v_hay, 0), v_linea.cantidad;
      end if;
    end if;

    select rv_precio_clienta(rp.precio_usd, v_lista)
      into v_precio
      from (select 1) uno
      left join revendedor_precios rp on rp.revendedor_id = r.id and rp.modelo_id = v_linea.modelo_id;

    if v_suyo > 0 then
      v_lineas := v_lineas || jsonb_build_array(jsonb_build_object(
        'modelo_id', v_linea.modelo_id, 'cantidad', v_suyo,
        'lista', v_lista, 'lux', 0, 'precio', v_precio, 'suyo', true));
    end if;
    if v_tienda > 0 then
      v_lineas := v_lineas || jsonb_build_array(jsonb_build_object(
        'modelo_id', v_linea.modelo_id, 'cantidad', v_tienda,
        'lista', v_lista, 'lux', v_lux, 'precio', v_precio, 'suyo', false));
      v_nuevo := v_nuevo + v_lux * v_tienda;
    end if;
  end loop;

  select * into v_tope from lux_interno.rv_tope(r.id);
  if v_tope.usado_usd + v_nuevo > v_tope.tope_usd + 0.005 then
    raise exception 'Por ahora no se pueden apartar más piezas en este catálogo. Escríbele a % para apartarlas.',
      split_part(btrim(r.nombre), ' ', 1);
  end if;

  return v_lineas;
end;
$fn$;
revoke all on function lux_interno.lineas_apartado(public.revendedores, jsonb) from public, anon, authenticated;

create or replace function rv_crear_apartado(
  p_revendedor_id bigint,
  p_items         jsonb,
  p_cedula        text,
  p_nombre        text,
  p_apellido      text,
  p_telefono      text,
  p_origen        text,
  p_cliente_id    bigint default null
) returns bigint
language plpgsql
security definer
set search_path = lux_interno, public, pg_temp
as $fn$
declare
  r           revendedores%rowtype;
  v_cli       revendedor_clientes%rowtype;
  v_ced       text := nullif(btrim(coalesce(p_cedula, '')), '');
  v_nom       text := nullif(btrim(coalesce(p_nombre, '')), '');
  v_ape       text := nullif(btrim(coalesce(p_apellido, '')), '');
  v_tel       text := nullif(btrim(coalesce(p_telefono, '')), '');
  v_horas numeric;
  v_linea record;
  v_lineas jsonb;
  v_id bigint;
  -- #74: la clienta del panel, por sus dígitos.
  v_panel     boolean := p_origen = 'panel';
  v_dig_ced   text;
  v_dig_tel   text;
begin
  -- La fila del revendedor, bloqueada: el tope y lo suyo, de a un pedido.
  select * into r from revendedores where id = p_revendedor_id for update;
  if not found or not r.activo then
    raise exception 'Este catálogo no está disponible.';
  end if;

  perform lux_interno.validar_items_cotizacion(p_items);

  -- #74: desde su panel la cédula es opcional; desde el catálogo, no.
  if v_ced is null and not v_panel then raise exception 'Falta la cédula.'; end if;
  v_dig_ced := nullif(regexp_replace(coalesce(v_ced, ''), '[^0-9]', '', 'g'), '');
  if v_ced is not null and length(coalesce(v_dig_ced, '')) < 6 then
    raise exception 'Esa cédula está incompleta.';
  end if;
  v_dig_tel := right(regexp_replace(coalesce(v_tel, ''), '[^0-9]', '', 'g'), 10);

  -- Quién es: la que eligió de su lista (solo desde el panel y solo suya),
  -- la de esa cédula o, desde el panel y sin cédula, la de ese teléfono.
  if p_cliente_id is not null then
    if not v_panel then raise exception 'No encuentro esa clienta.'; end if;
    select * into v_cli
      from revendedor_clientes
     where id = p_cliente_id and revendedor_id = r.id;
    if not found then raise exception 'No encuentro esa clienta.'; end if;
  elsif v_dig_ced is not null then
    select * into v_cli
      from revendedor_clientes
     where revendedor_id = r.id
       and cedula_digitos = v_dig_ced;
  elsif v_panel and length(v_dig_tel) = 10 then
    select * into v_cli
      from revendedor_clientes
     where revendedor_id = r.id
       and right(regexp_replace(coalesce(telefono, ''), '[^0-9]', '', 'g'), 10) = v_dig_tel
     order by id desc
     limit 1;
  end if;

  if v_cli.id is not null then
    v_nom := coalesce(nullif(btrim(v_cli.nombre), ''), v_nom);
    v_ape := coalesce(v_ape, nullif(btrim(coalesce(v_cli.apellido, '')), ''));
    if v_tel is null and length(regexp_replace(coalesce(v_cli.telefono, ''), '[^0-9]', '', 'g')) >= 10 then
      v_tel := btrim(v_cli.telefono);
    end if;
  end if;

  if v_nom is null then raise exception 'Falta el nombre.'; end if;
  if v_ape is null and not v_panel then raise exception 'Falta el apellido.'; end if;
  if v_tel is null then raise exception 'Falta el número de teléfono.'; end if;
  if length(regexp_replace(v_tel, '[^0-9]', '', 'g')) < 10 then
    raise exception 'Ese teléfono está incompleto. Escríbelo con el código, por ejemplo 0412 1234567.';
  end if;

  if v_cli.id is null then
    insert into revendedor_clientes (revendedor_id, nombre, apellido, cedula, telefono)
    values (r.id, v_nom, v_ape, v_ced, v_tel)
    returning * into v_cli;
  else
    update revendedor_clientes
       set apellido = coalesce(nullif(btrim(coalesce(apellido, '')), ''), v_ape),
           telefono = case when length(regexp_replace(coalesce(telefono, ''), '[^0-9]', '', 'g')) >= 10
                           then telefono else v_tel end,
           -- #74: la cédula, solo si no tenía y no es de otra suya.
           cedula   = case when cedula_digitos is null and v_dig_ced is not null
                            and not exists (select 1 from revendedor_clientes o
                                             where o.revendedor_id = r.id and o.cedula_digitos = v_dig_ced
                                               and o.id <> v_cli.id)
                           then v_ced else cedula end
     where id = v_cli.id;
  end if;

  v_horas := config_requerida('revendedor_horas_pago');

  for v_linea in
    select (x->>'modelo_id')::bigint as modelo_id
      from jsonb_array_elements(p_items) x
     group by 1
     order by 1
  loop
    perform pg_advisory_xact_lock(v_linea.modelo_id);
    perform 1 from existencias where modelo_id = v_linea.modelo_id for update;
  end loop;

  v_lineas := lux_interno.lineas_apartado(r, p_items);

  insert into apartados (revendedor_id, cliente_id, expira_en, plazo_pago_en, origen)
  values (r.id, v_cli.id, now() + make_interval(hours => v_horas::int),
          now() + make_interval(hours => v_horas::int), p_origen)
  returning id into v_id;

  insert into apartado_items (apartado_id, modelo_id, cantidad, precio_lista_usd, precio_lux_usd, precio_clienta_usd,
                              de_su_inventario)
  select v_id, l.modelo_id, l.cantidad, l.lista, l.lux, l.precio, l.suyo
    from jsonb_to_recordset(v_lineas)
      as l(modelo_id bigint, cantidad int, lista numeric, lux numeric, precio numeric, suyo boolean);

  return v_id;
end;
$fn$;

revoke all on function rv_crear_apartado(bigint, jsonb, text, text, text, text, text, bigint) from public, anon, authenticated;

-- Solo devuelve a la clienta su precio y las condiciones de su catálogo.
create or replace function lux_interno.cotizacion_revendedor(p_revendedor public.revendedores, p_lineas jsonb)
returns jsonb language sql stable
set search_path = public, pg_temp
as $$
  with detalle as (
    select l.modelo_id, sum(l.cantidad)::int cantidad, l.precio, m.variante
    from jsonb_to_recordset(p_lineas) as l(modelo_id bigint, cantidad int, precio numeric)
    join modelos m on m.id=l.modelo_id
    group by l.modelo_id, l.precio, m.variante
  ), totales as (
    select sum(d.precio*d.cantidad) total, jsonb_agg(to_jsonb(d) order by d.modelo_id) lineas from detalle d
  )
  select jsonb_build_object(
    'lineas', z.lineas, 'total_usd', z.total, 'tasa_bcv', t.tasa_bcv,
    'total_bs', round(z.total*t.tasa_bcv, 2),
    'horas_pago', config_requerida('revendedor_horas_pago'),
    'dias_credito', p_revendedor.dias_credito,
    'inicial_pct', case when p_revendedor.dias_credito is null then 100 else config_requerida('apartado_inicial_pct') end)
  from totales z cross join (select tasa_bcv from tasas where vigente and tasa_bcv>0) t;
$$;
revoke all on function lux_interno.cotizacion_revendedor(public.revendedores, jsonb) from public, anon, authenticated;

create or replace function public.rv_cotizar_apartado(p_usuario text, p_items jsonb)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  r revendedores%rowtype;
  v_cot jsonb;
begin
  select * into r from revendedores where usuario=lower(btrim(p_usuario)) and activo;
  if not found then raise exception 'Este catálogo no está disponible.'; end if;
  v_cot := lux_interno.cotizacion_revendedor(r, lux_interno.lineas_apartado(r, p_items));
  if v_cot is null then raise exception 'La tasa de pago no está disponible.'; end if;
  return v_cot;
end;
$$;
revoke all on function public.rv_cotizar_apartado(text, jsonb) from public;
grant execute on function public.rv_cotizar_apartado(text, jsonb) to anon, authenticated;

create or replace function public.rv_confirmar_apartado_cotizado(p_solicitud uuid, p_datos jsonb)
returns uuid language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_ambito text := 'catalogo-rv:' || lower(btrim(p_datos->>'usuario'));
  v_previa jsonb;
  v_esperada jsonb := p_datos->'cotizacion';
  r revendedores%rowtype;
  v_token uuid;
  v_lineas jsonb;
  v_horas numeric;
begin
  v_previa := lux_interno.iniciar_operacion(v_ambito, p_solicitud, 'apartar', p_datos);
  if v_previa is not null then return (v_previa#>>'{}')::uuid; end if;
  if jsonb_typeof(v_esperada) is distinct from 'object' then
    raise exception 'Actualiza la cotización antes de apartar.';
  end if;

  v_token := rv_apartar(p_datos->>'usuario', p_datos->'items', p_datos->>'cedula',
    p_datos->>'nombre', p_datos->>'apellido', p_datos->>'telefono');

  select rv.* into strict r
  from apartados a join revendedores rv on rv.id=a.revendedor_id where a.token=v_token;
  select jsonb_agg(jsonb_build_object(
      'modelo_id', i.modelo_id, 'cantidad', i.cantidad, 'precio', i.precio_clienta_usd)),
      extract(epoch from (a.plazo_pago_en - now())) / 3600
    into v_lineas, v_horas
    from apartado_items i join apartados a on a.id=i.apartado_id
    where a.token=v_token group by a.plazo_pago_en;
  if lux_interno.cotizacion_revendedor(r, v_lineas) is distinct from v_esperada
     or v_horas is distinct from (v_esperada->>'horas_pago')::numeric then
    raise exception using errcode='LUX01', message='Cambió el precio, la variante o el plazo. Revisa la nueva cotización.';
  end if;

  update lux_interno.operaciones_de_venta set resultado=to_jsonb(v_token)
   where ambito=v_ambito and solicitud=p_solicitud;
  return v_token;
end;
$$;
revoke all on function public.rv_confirmar_apartado_cotizado(uuid, jsonb) from public;
grant execute on function public.rv_confirmar_apartado_cotizado(uuid, jsonb) to anon, authenticated;


-- El mostrador conserva los cálculos locales para editar el carrito. Usa
-- el importe confirmado por el servidor para decidir si la escritura sigue.
create or replace function public.operar_venta_cotizada(p_operacion text, p_solicitud uuid, p_datos jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_resultado jsonb;
  v_previa boolean;
  v_total numeric;
  v_tasa numeric;
  v_venta bigint;
begin
  if not es_personal() then raise exception 'Hace falta una sesión de personal activo.'; end if;
  if p_operacion not in ('registrar_venta','vender_a_credito','vender_para_inventario','apartar_en_tienda')
      or p_solicitud is null then
    raise exception 'La operación no admite esta cotización.';
  end if;
  if jsonb_typeof(p_datos->'total_esperado') is distinct from 'number'
      or jsonb_typeof(p_datos->'tasa_esperada') is distinct from 'number' then
    raise exception 'Hace falta revisar el total antes de cobrar.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || p_solicitud::text, 91));
  v_previa := exists (select 1 from lux_interno.operaciones_de_venta
                       where ambito=auth.uid()::text and solicitud=p_solicitud);
  v_resultado := operar_venta(p_operacion,p_solicitud,p_datos);
  if v_previa then return v_resultado; end if;

  if p_operacion='apartar_en_tienda' then
    select total_usd into strict v_total from reservas where id=(v_resultado->>'id')::bigint;
    select tasa_bcv into v_tasa from tasas where vigente;
  else
    v_venta := case when p_operacion='vender_a_credito' then (v_resultado->>'venta_id')::bigint
                    else (v_resultado#>>'{}')::bigint end;
    select total_bs,tasa_bcv_usada into strict v_total,v_tasa from ventas where id=v_venta;
  end if;
  if v_total is distinct from (p_datos->>'total_esperado')::numeric
      or v_tasa is distinct from (p_datos->>'tasa_esperada')::numeric then
    raise exception using errcode='LUX01', message='Cambió el total o la tasa. Actualiza las piezas del carrito y vuelve a revisar el cobro.';
  end if;
  return v_resultado;
end;
$$;
revoke all on function public.operar_venta_cotizada(text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.operar_venta_cotizada(text,uuid,jsonb) to authenticated;


notify pgrst, 'reload schema';
commit;
