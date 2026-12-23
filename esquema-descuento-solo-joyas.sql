-- =====================================================================
-- EL DESCUENTO POR CANTIDAD Y LAS OFERTAS, SOLO DE LAS JOYAS (#84)
--
-- Depende de: esquema-tipos-de-producto.sql (#83). Se puede correr otra vez
-- sin daño. No toca ningún dato.
--
-- Decisión del dueño del 22/12/2026: los relojes, las carteras y los
-- perfumes van a su etiqueta. No cuentan para los tramos (6, 12, 20 piezas)
-- ni los reciben, y no entran solos en la Selección, la pareja, "Complétalo"
-- ni el escote. Lo dice `tipos_producto.con_descuento`. Siguen igual: el
-- regateo, el descuento fijo de una clienta, lo que el dueño mete a mano en
-- la Selección y las ofertas de la casa que él arma.
--
-- Reemplaza cuatro funciones con su misma firma: `tramo_de_carrito` (de
-- esquema-dijes.sql), `seleccion_de_hoy` y `emitir_oferta` (de
-- esquema-landing-y-ofertas.sql) y `admin_respaldo` (de esquema-perfumes.sql,
-- que gana las dos tablas del #83). Un pedido ya hecho no cambia: su precio
-- está congelado.
--
-- DEBERÍA DAR
--     select tramo_de_carrito('[{"modelo_id": <un perfume>, "cantidad": 6}]');
--       -- piezas 0, descuento 0
-- =====================================================================

-- ---------------------------------------------------------------------
-- LOS DESCUENTOS, SOLO DE LAS JOYAS. Tres funciones con su firma de
-- siempre; lo único nuevo es `categoria_con_descuento`.
-- ---------------------------------------------------------------------

-- La de esquema-dijes.sql.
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
         coalesce(sum((l->>'cant')::int) filter (where l->>'armado' = 'base'), 0)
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

-- La de esquema-landing-y-ofertas.sql.
create or replace function seleccion_de_hoy()
returns setof bigint
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_pct  numeric := cifra_oferta('seleccion_pct');
  v_dias numeric := cifra_oferta('seleccion_dias_sin_venta');
  v_hoy  date    := (now() at time zone 'America/Caracas')::date;
  v_ids  bigint[];
begin
  if v_pct is null or v_dias is null or v_pct <= 0 or v_pct >= 100 then
    return;
  end if;

  select array_agg(b.id) into v_ids
    from (select m.id, s.accion,
                 coalesce(u.ultima, l.liberado_en,
                          (l.fecha_llegada::timestamp at time zone 'America/Caracas'),
                          m.creado_en) as desde
            from modelos m
            left join lotes l on l.id = m.lote_id
            left join seleccion_manual s on s.modelo_id = m.id
            left join (select i.modelo_id, max(v.fecha) as ultima
                         from venta_items i
                         join ventas v on v.id = i.venta_id
                        where not v.anulada
                          and v.devolucion_de is null
                          and i.cantidad > 0
                        group by i.modelo_id) u on u.modelo_id = m.id
           where m.activo
             and m.armado is distinct from 'dije'
             and not coalesce(l.en_camino, false)
             and s.accion is distinct from 'sacar'
             -- Solo lo que entra en descuentos; lo que el dueño metió a mano, sí.
             and (s.accion = 'meter' or categoria_con_descuento(m.categoria))) b
   where b.accion = 'meter'
      or v_hoy - (b.desde at time zone 'America/Caracas')::date > v_dias;

  if v_ids is null then
    return;
  end if;

  return query
  select p.modelo_id
    from pisos_oferta(v_ids) p
   where p.lista is not null
     and p.libre >= 1
     and not p.en_camino
     and precio_oferta_con(p.lista, v_pct) >= p.piso
   order by p.modelo_id;
end;
$fn$;
revoke all on function seleccion_de_hoy() from public, anon, authenticated;

-- La de esquema-landing-y-ofertas.sql.
create or replace function emitir_oferta(p_origen text, p_modelos bigint[], p_ref bigint, p_visitante uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $fn$
declare
  v_origen    text    := lower(btrim(coalesce(p_origen, '')));
  v_hoy       date    := (now() at time zone 'America/Caracas')::date;
  v_desde_hoy timestamptz;
  v_dias      numeric := cifra_oferta('oferta_dias_validez');
  v_tope_dia  numeric := cifra_oferta('oferta_codigos_dia_max');
  v_pct       numeric;
  v_modelos   bigint[];
  v_ref       bigint;
  v_error     text;
  v_id        bigint;
  v_total     numeric;
  v_lista     jsonb;
  v_sel       bigint[];
  v_elegido   jsonb;
begin
  v_desde_hoy := v_hoy::timestamp at time zone 'America/Caracas';

  if not ofertas_abiertas() then
    raise exception 'Las ofertas no están disponibles en este momento.';
  end if;
  if p_visitante is null then
    raise exception 'No pudimos darte el código. Recarga la página e intenta otra vez.';
  end if;
  if v_origen not in ('dos_vistas', 'complemento', 'escote', 'combo', 'estuche', 'regalo', 'seleccion', 'casa') then
    raise exception 'Esa oferta no existe.';
  end if;

  -- Un visitante a la vez: dos toques seguidos no le dan dos códigos ni se
  -- saltan el tope del día.
  perform pg_advisory_xact_lock(hashtext('oferta:' || p_visitante::text));

  if v_origen in ('dos_vistas', 'complemento', 'escote') then
    v_pct := cifra_oferta('oferta_pareja_pct');
    if v_pct is null or (v_origen = 'dos_vistas' and cifra_oferta('oferta_mirada_segundos') is null) then
      raise exception 'Esta oferta no está disponible en este momento.';
    end if;
    if p_modelos is null
       or array_position(p_modelos, null) is not null
       or cardinality(p_modelos) not between 2 and 4
       or (select count(distinct x) from unnest(p_modelos) x) <> cardinality(p_modelos) then
      raise exception 'Esta oferta es para 2 a 4 piezas distintas.';
    end if;
    -- Las ofertas automáticas son de las joyas (dueño, 22/12/2026).
    if exists (select 1 from modelos m where m.id = any(p_modelos) and not categoria_con_descuento(m.categoria)) then
      raise exception 'Esta oferta es solo para joyas.';
    end if;
    v_modelos := p_modelos;

  elsif v_origen in ('combo', 'regalo') then
    select c.pct, c.modelos into v_pct, v_modelos from combos_vigentes() c where c.combo_id = p_ref;
    if not found then
      raise exception 'Ese combo ya no está disponible: mira los de esta semana.';
    end if;
    v_ref := p_ref;

  elsif v_origen = 'casa' then
    select c.pct, c.modelos into v_pct, v_modelos from casas_vigentes() c where c.oferta_id = p_ref;
    if not found then
      raise exception 'Esa oferta ya terminó o ya no está disponible.';
    end if;
    v_ref := p_ref;

  elsif v_origen = 'seleccion' then
    v_pct := cifra_oferta('seleccion_pct');
    if p_modelos is null or cardinality(p_modelos) <> 1 or p_modelos[1] is null
       or not exists (select 1 from seleccion_ensenada() s(id) where s.id = p_modelos[1]) then
      raise exception 'Esa pieza no está en la selección de hoy.';
    end if;
    v_modelos := p_modelos;

  else
    -- El estuche: uno al día por visitante. Si ya lo abrió hoy y su código
    -- sigue sirviendo, ese; si ya lo usó, mañana otro.
    select c.id into v_id
      from ofertas_codigos c
     where c.visitante = p_visitante and c.origen = 'estuche' and c.emitido_en >= v_desde_hoy
     order by c.id desc
     limit 1;
    if v_id is not null then
      if estado_codigo(v_id) = 'emitido' then
        return codigo_json(v_id);
      end if;
      raise exception 'Ya abriste tu estuche hoy. Vuelve mañana por otro.';
    end if;

    -- Al azar: mitad y mitad entre un combo y una pieza de la selección que
    -- se enseña hoy (si hay de los dos), y después uno de ellos.
    select jsonb_agg(jsonb_build_object('id', c.combo_id, 'pct', c.pct, 'modelos', to_jsonb(c.modelos)))
      into v_lista
      from combos_vigentes() c;
    v_sel := array(select s.id from seleccion_ensenada() s(id));
    if v_lista is null and cardinality(v_sel) = 0 then
      raise exception 'Hoy el estuche está vacío. Vuelve mañana.';
    end if;
    if v_lista is not null and (cardinality(v_sel) = 0 or random() < 0.5) then
      v_elegido := v_lista -> floor(random() * jsonb_array_length(v_lista))::integer;
      v_ref     := (v_elegido ->> 'id')::bigint;
      v_pct     := (v_elegido ->> 'pct')::numeric;
      v_modelos := array(select x::bigint from jsonb_array_elements_text(v_elegido -> 'modelos') x);
    else
      v_ref     := null;
      v_pct     := cifra_oferta('seleccion_pct');
      v_modelos := array[v_sel[1 + floor(random() * cardinality(v_sel))::integer]];
    end if;
  end if;

  -- Cada pieza: activa, con precio, libre, aguanta el porcentaje, y cada
  -- dije con su base.
  v_error := piezas_que_fallan(v_modelos, v_pct);
  if v_error is not null then
    raise exception '%', v_error;
  end if;

  if v_origen = 'regalo' then
    select sum(precio_oferta_con(p.lista, v_pct)) into v_total from pisos_oferta(v_modelos) p;
    if cifra_oferta('regalo_tope_usd') is null or v_total > cifra_oferta('regalo_tope_usd') then
      raise exception 'Ese combo no está en Para regalar.';
    end if;
  end if;

  -- La misma oferta otra vez: el mismo código, si sigue sirviendo.
  if v_origen <> 'estuche' then
    select c.id into v_id
      from ofertas_codigos c
     where c.visitante = p_visitante
       and c.origen = v_origen
       and c.ref_id is not distinct from v_ref
       and c.pct = v_pct
       and (select array_agg(i.modelo_id order by i.modelo_id) from ofertas_codigo_items i where i.codigo_id = c.id)
           = (select array_agg(x order by x) from unnest(v_modelos) x)
       and estado_codigo(c.id) = 'emitido'
     order by c.id desc
     limit 1;
    if v_id is not null then
      return codigo_json(v_id);
    end if;
  end if;

  -- El tope del día por visitante, y un freno técnico para todos (como el
  -- de las visitas): nadie llena la tabla cambiando de número.
  if (select count(*) from ofertas_codigos c
       where c.visitante = p_visitante and c.emitido_en >= v_desde_hoy) >= v_tope_dia then
    raise exception 'Hoy ya pediste muchos códigos en este teléfono. Los que tienes siguen sirviendo; mañana puedes pedir más.';
  end if;
  if (select count(*) from ofertas_codigos c where c.emitido_en >= v_desde_hoy) >= 20000 then
    raise exception 'Hoy no podemos dar más códigos. Escríbenos por WhatsApp y te ayudamos.';
  end if;

  insert into ofertas_codigos (codigo, origen, ref_id, pct, visitante, vence_en)
  values (codigo_oferta_nuevo(), v_origen, v_ref, v_pct, p_visitante,
          now() + v_dias::double precision * interval '1 day')
  returning id into v_id;

  insert into ofertas_codigo_items (codigo_id, modelo_id, cantidad, orden, precio_lista_usd, precio_oferta_usd)
  select v_id, x.id, 1, x.n, p.lista, precio_oferta_con(p.lista, v_pct)
    from unnest(v_modelos) with ordinality as x(id, n)
    join pisos_oferta(v_modelos) p on p.modelo_id = x.id;

  return codigo_json(v_id);
end;
$fn$;
revoke all on function emitir_oferta(text, bigint[], bigint, uuid) from public, anon, authenticated;
grant execute on function emitir_oferta(text, bigint[], bigint, uuid) to anon, authenticated;

-- El respaldo gana las dos tablas (la de esquema-perfumes.sql).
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
                     'perfume_ficha_acordes', 'perfume_ficha_notas',
                     'tipos_producto', 'producto_fichas') then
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
