-- CORE · Base de datos v17 (aplicado el 25/11/2026)
-- Libros contables y estados financieros leídos de los asientos del motor (solo lectura).
--  1. saldos_cuentas(grupo, empresa, desde, hasta): saldos antes del rango y movimientos por cuenta y mes dentro del rango,
--     con el nombre de cada cuenta. Con esto la pantalla arma el balance de comprobación, el estado de situación
--     financiera y el estado de resultados (mensual o acumulado).
--  2. libro_diario(grupo, empresa, desde, hasta, cuenta, pagina): asientos con sus líneas, 500 asientos por página.
--  3. libro_mayor(grupo, empresa, cuenta, desde, hasta): saldo inicial y movimientos de una cuenta (y sus subcuentas)
--     con saldo acumulado y el origen de cada movimiento.
-- Por ahora solo para Finanzas CORE y el Administrador CORE: el cliente verá los libros cuando CORE los valide y se habiliten en Permisos.
-- 4. Módulo nuevo "Estados financieros" en Finanzas (solo vista CORE por ahora: cliente = false).
-- Se puede volver a correr. Reversión: delete from public.modulos where id = 'estados'; drop function public.saldos_cuentas(text,text,date,date);
--   drop function public.libro_diario(text,text,date,date,text,int); drop function public.libro_mayor(text,text,text,date,date);

insert into public.modulos(id, nombre, seccion, orden, cliente) values ('estados', 'Estados financieros', 'Finanzas', 39, false)
on conflict (id) do update set nombre = excluded.nombre, seccion = excluded.seccion, orden = excluded.orden;

create or replace function public.saldos_cuentas(p_grupo text, p_emp text, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_core_finanzas(p_grupo) then raise exception 'Solo Finanzas CORE o el Administrador CORE ven los libros por ahora.'; end if;
  return jsonb_build_object(
    'plan', coalesce((select jsonb_object_agg(codigo, nombre order by prio) from (
        select codigo, nombre, 1 prio from plan_cuentas_base
        union all select codigo, nombre, case when nombre like 'Cuenta usada en el origen%' then 0 else 2 end
          from plan_cuentas where grupo_id = p_grupo and empresa = p_emp) z), '{}'::jsonb),
    'inicial', coalesce((select jsonb_agg(x) from (
        select l.cuenta, sum(l.debe) debe, sum(l.haber) haber
          from asiento_lineas l join asientos a on a.id = l.asiento_id
         where a.grupo_id = p_grupo and a.empresa = p_emp and a.estado = 'contabilizado' and a.fecha < p_desde
         group by 1) x), '[]'::jsonb),
    'meses', coalesce((select jsonb_agg(x) from (
        select l.cuenta, to_char(a.fecha, 'YYYY-MM') ym, sum(l.debe) debe, sum(l.haber) haber
          from asiento_lineas l join asientos a on a.id = l.asiento_id
         where a.grupo_id = p_grupo and a.empresa = p_emp and a.estado = 'contabilizado' and a.fecha between p_desde and p_hasta
         group by 1, 2) x), '[]'::jsonb),
    'cerrados', coalesce((select jsonb_agg(anio || '-' || lpad(mes::text, 2, '0')) from periodos
         where grupo_id = p_grupo and empresa = p_emp and modulo = 'contabilidad' and estado = 'cerrado'), '[]'::jsonb));
end $$;

create or replace function public.libro_diario(p_grupo text, p_emp text, p_desde date, p_hasta date, p_cuenta text default null, p_pagina int default 0)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare tam constant int := 500;
begin
  if not public.es_core_finanzas(p_grupo) then raise exception 'Solo Finanzas CORE o el Administrador CORE ven los libros por ahora.'; end if;
  p_cuenta := nullif(trim(coalesce(p_cuenta, '')), '');
  return (
    with sel as (
      select a.id, a.fecha, a.cuo, a.glosa, a.origen, rc.codigo regla, d.tipo_cp, d.serie, d.numero, t.num_doc, t.razon_social
        from asientos a
        left join reglas_contables rc on rc.id = a.regla_id
        left join documentos d on d.id = a.documento_id
        left join terceros t on t.id = d.tercero_id
       where a.grupo_id = p_grupo and a.empresa = p_emp and a.estado = 'contabilizado' and a.fecha between p_desde and p_hasta
         and (p_cuenta is null or exists (select 1 from asiento_lineas l where l.asiento_id = a.id and l.cuenta like p_cuenta || '%'))),
    tot as (select count(*) n from sel),
    pag as (select * from sel order by fecha, cuo limit tam offset greatest(p_pagina, 0) * tam)
    select jsonb_build_object(
      'total_asientos', (select n from tot),
      'pagina', greatest(p_pagina, 0), 'por_pagina', tam,
      'debe', (select coalesce(sum(l.debe), 0) from asiento_lineas l where l.asiento_id in (select id from sel)),
      'haber', (select coalesce(sum(l.haber), 0) from asiento_lineas l where l.asiento_id in (select id from sel)),
      'asientos', coalesce((select jsonb_agg(jsonb_build_object(
          'fecha', p.fecha, 'cuo', p.cuo, 'glosa', p.glosa, 'origen', p.origen, 'regla', p.regla,
          'doc', case when p.serie is not null then coalesce(p.tipo_cp, '') || ' ' || p.serie || '-' || coalesce(p.numero, '') end,
          'ruc', p.num_doc, 'razon', p.razon_social,
          'lineas', (select jsonb_agg(jsonb_build_array(l.cuenta, l.debe, l.haber) order by l.orden) from asiento_lineas l where l.asiento_id = p.id))
          order by p.fecha, p.cuo) from pag p), '[]'::jsonb)));
end $$;

create or replace function public.libro_mayor(p_grupo text, p_emp text, p_cuenta text, p_desde date, p_hasta date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare si numeric;
begin
  if not public.es_core_finanzas(p_grupo) then raise exception 'Solo Finanzas CORE o el Administrador CORE ven los libros por ahora.'; end if;
  p_cuenta := trim(coalesce(p_cuenta, ''));
  if p_cuenta !~ '^[0-9]{2,8}$' then raise exception 'Escribe el código de la cuenta (2 a 8 dígitos).'; end if;
  select coalesce(sum(l.debe - l.haber), 0) into si
    from asiento_lineas l join asientos a on a.id = l.asiento_id
   where a.grupo_id = p_grupo and a.empresa = p_emp and a.estado = 'contabilizado' and a.fecha < p_desde and l.cuenta like p_cuenta || '%';
  return jsonb_build_object('cuenta', p_cuenta, 'saldo_inicial', si,
    'movimientos', coalesce((select jsonb_agg(x order by x.fecha, x.cuo, x.orden) from (
        select a.fecha, a.cuo, a.glosa, l.orden, l.cuenta, l.debe, l.haber, rc.codigo regla,
               case when d.serie is not null then coalesce(d.tipo_cp, '') || ' ' || d.serie || '-' || coalesce(d.numero, '') end doc,
               t.razon_social razon, m.glosa banco
          from asiento_lineas l join asientos a on a.id = l.asiento_id
          left join reglas_contables rc on rc.id = a.regla_id
          left join documentos d on d.id = a.documento_id
          left join terceros t on t.id = d.tercero_id
          left join movimientos_banco m on m.id = a.movimiento_id
         where a.grupo_id = p_grupo and a.empresa = p_emp and a.estado = 'contabilizado'
           and a.fecha between p_desde and p_hasta and l.cuenta like p_cuenta || '%'
         order by a.fecha, a.cuo, l.orden
         limit 20000) x), '[]'::jsonb));
end $$;

revoke execute on function public.saldos_cuentas(text,text,date,date) from public, anon;
grant execute on function public.saldos_cuentas(text,text,date,date) to authenticated, service_role;
revoke execute on function public.libro_diario(text,text,date,date,text,int) from public, anon;
grant execute on function public.libro_diario(text,text,date,date,text,int) to authenticated, service_role;
revoke execute on function public.libro_mayor(text,text,text,date,date) from public, anon;
grant execute on function public.libro_mayor(text,text,text,date,date) to authenticated, service_role;
