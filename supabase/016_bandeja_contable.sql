-- CORE · Base de datos v16 (aplicado el 25/11/2026)
-- Bandeja de contabilización (pantalla de Finanzas CORE / Administrador CORE).
--  1. bandeja_contable(grupo): resumen en una sola llamada (solo lectura): avance por empresa, asientos por mes,
--     observaciones pendientes, proveedores sin cuenta y movimientos de banco sin cuenta.
--  2. asignar_cuenta_proveedor(tercero, cuenta): guarda la cuenta de compras del proveedor (el motor la aprende)
--     y vuelve a correr el motor para esa empresa, así sus comprobantes pendientes se contabilizan al instante.
-- Ambas exigen Finanzas CORE o Administrador CORE; el rol anon no las puede ejecutar.
-- Se puede volver a correr. Reversión: drop function public.bandeja_contable(text); drop function public.asignar_cuenta_proveedor(uuid, text);

create or replace function public.bandeja_contable(p_grupo text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_core_finanzas(p_grupo) then raise exception 'Solo Finanzas CORE o el Administrador CORE ven la bandeja.'; end if;
  return jsonb_build_object(
    'por_empresa', coalesce((
      select jsonb_agg(x order by x.empresa) from (
        select e.empresa,
          (select count(*) from asientos a where a.grupo_id = p_grupo and a.empresa = e.empresa and a.estado = 'contabilizado') asientos,
          (select coalesce(sum(l.debe), 0) from asiento_lineas l join asientos a on a.id = l.asiento_id
            where a.grupo_id = p_grupo and a.empresa = e.empresa and a.estado = 'contabilizado') debe,
          (select coalesce(sum(l.haber), 0) from asiento_lineas l join asientos a on a.id = l.asiento_id
            where a.grupo_id = p_grupo and a.empresa = e.empresa and a.estado = 'contabilizado') haber,
          (select count(*) from documentos d where d.grupo_id = p_grupo and d.empresa = e.empresa) docs,
          (select count(*) from documentos d where d.grupo_id = p_grupo and d.empresa = e.empresa and d.estado = 'contabilizado') docs_ok,
          (select count(*) from documentos d where d.grupo_id = p_grupo and d.empresa = e.empresa and d.estado = 'pendiente') docs_pend,
          (select count(*) from documentos d where d.grupo_id = p_grupo and d.empresa = e.empresa and d.estado = 'observado') docs_obs,
          (select count(*) from movimientos_banco m where m.grupo_id = p_grupo and m.empresa = e.empresa) movs,
          (select count(*) from movimientos_banco m where m.grupo_id = p_grupo and m.empresa = e.empresa and m.estado = 'conciliado') movs_ok,
          (select count(*) from movimientos_banco m where m.grupo_id = p_grupo and m.empresa = e.empresa and m.estado = 'pendiente') movs_pend,
          (select count(*) from observaciones o where o.grupo_id = p_grupo and o.empresa = e.empresa and o.estado = 'pendiente') obs,
          (select count(*) from observaciones o where o.grupo_id = p_grupo and o.empresa = e.empresa and o.estado = 'pendiente' and o.gravedad = 'critico') obs_crit,
          (select min(d.fecha) from documentos d where d.grupo_id = p_grupo and d.empresa = e.empresa) desde,
          (select max(d.fecha) from documentos d where d.grupo_id = p_grupo and d.empresa = e.empresa) hasta
        from (select distinct empresa from documentos where grupo_id = p_grupo
              union select distinct empresa from movimientos_banco where grupo_id = p_grupo) e) x), '[]'::jsonb),
    'por_mes', coalesce((
      select jsonb_agg(x order by x.empresa, x.anio, x.mes) from (
        select a.empresa, a.anio, a.mes, count(distinct a.id) asientos, sum(l.debe) debe, sum(l.haber) haber
          from asientos a join asiento_lineas l on l.asiento_id = a.id
         where a.grupo_id = p_grupo and a.estado = 'contabilizado'
         group by 1, 2, 3) x), '[]'::jsonb),
    'observaciones', coalesce((
      select jsonb_agg(x order by x.gravedad desc, x.anio, x.mes, x.empresa) from (
        select o.id, o.empresa, o.anio, o.mes, o.tipo, o.mensaje, o.gravedad,
               d.serie, d.numero, d.fecha, d.total, t.razon_social razon
          from observaciones o
          left join documentos d on d.id = o.documento_id
          left join terceros t on t.id = d.tercero_id
         where o.grupo_id = p_grupo and o.estado = 'pendiente'
         order by o.gravedad desc, o.anio, o.mes
         limit 300) x), '[]'::jsonb),
    'proveedores_sin_cuenta', coalesce((
      select jsonb_agg(x order by x.total desc) from (
        select d.empresa, t.id tercero_id, t.num_doc ruc, coalesce(t.razon_social, 'Sin proveedor') razon,
               count(*) n, sum(abs(d.total)) total, min(d.fecha) desde, max(d.fecha) hasta
          from documentos d left join terceros t on t.id = d.tercero_id
         where d.grupo_id = p_grupo and d.estado = 'pendiente' and d.origen = 'sire_compras'
         group by 1, 2, 3, 4) x), '[]'::jsonb),
    'movimientos_sin_cuenta', coalesce((
      select jsonb_agg(x order by x.empresa, x.n desc) from (
        select m.empresa, coalesce(nullif(m.clasif, ''), 'Sin clasificar') clasif, count(*) n,
               sum(case when m.monto > 0 then m.monto else 0 end) abonos,
               sum(case when m.monto < 0 then -m.monto else 0 end) cargos
          from movimientos_banco m
         where m.grupo_id = p_grupo and m.estado = 'pendiente'
         group by 1, 2) x), '[]'::jsonb));
end $$;

create or replace function public.asignar_cuenta_proveedor(p_tercero uuid, p_cuenta text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t record; desde date; hasta date;
begin
  select * into t from terceros where id = p_tercero;
  if not found then raise exception 'Proveedor no encontrado.'; end if;
  if not public.es_core_finanzas(t.grupo_id) then raise exception 'Solo Finanzas CORE o el Administrador CORE asignan cuentas.'; end if;
  p_cuenta := trim(coalesce(p_cuenta, ''));
  if p_cuenta !~ '^[0-9]{4,8}$' then raise exception 'La cuenta debe tener entre 4 y 8 dígitos.'; end if;
  if left(p_cuenta, 1) not in ('2','3','6') then raise exception 'Para compras usa una cuenta de existencias (2), activo (3) o gasto (6).'; end if;
  -- Vale la cuenta si ella o su cuenta padre (3 dígitos o más) está en el plan de la empresa o en el plan base.
  if not exists (select 1 from generate_series(3, length(p_cuenta)) n
                  where exists (select 1 from plan_cuentas where grupo_id = t.grupo_id and empresa = t.empresa and codigo = left(p_cuenta, n))
                     or exists (select 1 from plan_cuentas_base where codigo = left(p_cuenta, n))) then
    raise exception 'La cuenta % no pertenece al plan de cuentas.', p_cuenta;
  end if;
  insert into bitacora(grupo_id, empresa, accion, tabla, registro, antes, despues)
  values (t.grupo_id, t.empresa, 'asignar_cuenta_proveedor', 'terceros', t.id::text,
          jsonb_build_object('cuenta_gasto', t.cuenta_gasto), jsonb_build_object('cuenta_gasto', p_cuenta));
  update terceros set cuenta_gasto = p_cuenta where id = t.id;
  select min(fecha), max(fecha) into desde, hasta from documentos
   where tercero_id = t.id and estado = 'pendiente';
  if desde is null then return jsonb_build_object('asientos', 0); end if;
  return public.contabilizar(t.grupo_id, t.empresa, desde, hasta);
end $$;

revoke execute on function public.bandeja_contable(text) from public, anon;
grant execute on function public.bandeja_contable(text) to authenticated, service_role;
revoke execute on function public.asignar_cuenta_proveedor(uuid, text) from public, anon;
grant execute on function public.asignar_cuenta_proveedor(uuid, text) to authenticated, service_role;
