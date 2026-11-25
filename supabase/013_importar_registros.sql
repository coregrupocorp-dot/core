-- =====================================================================
-- CORE · Base de datos v13 · Copia de comprobantes y bancos a las tablas contables (aplicado el 25/11/2026)
--  Lee la tabla "registros" (colecciones comp, movs y cuentas) y COPIA a terceros, documentos y
--  movimientos_banco. No borra ni cambia nada de "registros": la plataforma sigue igual.
--  - importar_registros(grupo, empresa, desde, hasta): copia un rango. Se puede repetir: lo ya
--    copiado no se duplica (cada fila guarda el id de origen).
--  - cuadre_importacion(grupo, empresa, desde, hasta): compara origen y copia por mes
--    (cantidad, base, IGV, total; en bancos, cantidad, abonos y cargos).
--  Solo Finanzas CORE o el Administrador CORE pueden ejecutarlas.
--  Agrega al plan de referencia la cuenta 1061 Depósitos de ahorro (las 8 cuentas bancarias
--  cargadas de Grupo Graos son de ahorros).
--
-- Cómo se revierte la copia de un rango (no toca "registros"):
--   delete from public.movimientos_banco where grupo_id = '<grupo>' and empresa = '<emp>' and origen_ref is not null and fecha between '<desde>' and '<hasta>';
--   delete from public.documentos       where grupo_id = '<grupo>' and empresa = '<emp>' and origen_ref is not null and fecha between '<desde>' and '<hasta>';
-- Cómo se revierte el script:
--   drop function if exists public.importar_registros(text,text,date,date), public.cuadre_importacion(text,text,date,date);
--   drop index if exists public.documentos_origen_ref, public.movbanco_origen_ref;
--   alter table public.documentos drop column if exists origen_ref;
--   alter table public.movimientos_banco drop column if exists origen_ref, drop column if exists clasif, drop column if exists cuenta_ref;
--
-- Pegar completo en Supabase → SQL Editor → Run. Se puede volver a correr. Requiere 010 a 012.
-- =====================================================================

alter table public.documentos add column if not exists origen_ref text;
create unique index if not exists documentos_origen_ref on public.documentos(grupo_id, empresa, origen_ref) where origen_ref is not null;

alter table public.movimientos_banco add column if not exists origen_ref text;
alter table public.movimientos_banco add column if not exists clasif text;
alter table public.movimientos_banco add column if not exists cuenta_ref text;
create unique index if not exists movbanco_origen_ref on public.movimientos_banco(grupo_id, empresa, origen_ref) where origen_ref is not null;

-- ---------- Candados contra duplicados ----------
-- 1) Un comprobante de venta es único por empresa + tipo + serie + número (sin importar ceros a la izquierda).
create unique index if not exists documentos_unico_ventas on public.documentos
  (grupo_id, empresa, coalesce(tipo_cp, ''), upper(coalesce(serie, '')), coalesce(nullif(ltrim(numero, '0'), ''), '0'))
  where origen = 'sire_ventas';
-- 2) Un comprobante de compra es único por empresa + proveedor + tipo + serie + número.
create unique index if not exists documentos_unico_compras on public.documentos
  (grupo_id, empresa, coalesce(tercero_id::text, ''), coalesce(tipo_cp, ''), upper(coalesce(serie, '')), coalesce(nullif(ltrim(numero, '0'), ''), '0'))
  where origen = 'sire_compras';
-- 3) Un documento o movimiento se contabiliza una sola vez por regla (salvo que el asiento anterior esté anulado).
create unique index if not exists asientos_documento_unico on public.asientos (documento_id, coalesce(regla_id::text, ''))
  where documento_id is not null and estado <> 'anulado';
create unique index if not exists asientos_movimiento_unico on public.asientos (movimiento_id, coalesce(regla_id::text, ''))
  where movimiento_id is not null and estado <> 'anulado';

insert into public.plan_cuentas_base(codigo, nombre, naturaleza, nivel, movimiento)
values ('1061','Depósitos de ahorro','deudora',4,true)
on conflict (codigo) do update set nombre = excluded.nombre;

create or replace function public.importar_registros(p_grupo text, p_emp text, p_desde date, p_hasta date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n_ter int; n_doc int; n_mov int; t_comp int; t_movs int; c_doc int; c_mov int;
begin
  if not public.es_core_finanzas(p_grupo) then raise exception 'Solo Finanzas CORE o el Administrador CORE importan datos.'; end if;
  if p_desde > p_hasta then raise exception 'La fecha inicial es posterior a la final.'; end if;

  -- 1) Terceros: un registro por documento de identidad, con su rol (cliente y/o proveedor)
  insert into terceros(grupo_id, empresa, tipo_doc, num_doc, razon_social, es_cliente, es_proveedor)
  select p_grupo, p_emp,
         case length(x.ruc) when 11 then '6' when 8 then '1' else '0' end,
         x.ruc, coalesce(nullif(x.razon, ''), x.ruc), x.cli, x.prov
    from (select r.data->>'ruc' ruc, max(r.data->>'razon') razon,
                 bool_or(r.data->>'lado' = 'V') cli, bool_or(r.data->>'lado' = 'C') prov
            from registros r
           where r.grupo_id = p_grupo and r.coleccion = 'comp' and r.data->>'emp' = p_emp
             and (r.data->>'fecha')::date between p_desde and p_hasta
             and r.data->>'ruc' ~ '^[0-9]{8}([0-9]{3})?$'
           group by 1) x
  on conflict (grupo_id, empresa, tipo_doc, num_doc) do update
    set es_cliente = terceros.es_cliente or excluded.es_cliente,
        es_proveedor = terceros.es_proveedor or excluded.es_proveedor;
  get diagnostics n_ter = row_count;

  -- 2) Documentos (comprobantes del SIRE)
  select count(*) into t_comp from registros r
   where r.grupo_id = p_grupo and r.coleccion = 'comp' and r.data->>'emp' = p_emp
     and (r.data->>'fecha')::date between p_desde and p_hasta;
  insert into documentos(grupo_id, empresa, origen, tipo_cp, serie, numero, fecha, tercero_id, moneda,
                         base, igv, no_gravado, total, datos, estado, origen_ref)
  select p_grupo, p_emp,
         case r.data->>'lado' when 'V' then 'sire_ventas' else 'sire_compras' end,
         left(r.data->>'tipo', 2), r.data->>'serie', r.data->>'num', (r.data->>'fecha')::date,
         t.id, coalesce(nullif(r.data->>'moneda', ''), 'PEN'),
         coalesce((r.data->>'base')::numeric, 0), coalesce((r.data->>'igv')::numeric, 0),
         coalesce((r.data->>'noGrav')::numeric, 0), coalesce((r.data->>'total')::numeric, 0),
         r.data, 'pendiente', r.id
    from registros r
    left join terceros t on t.grupo_id = p_grupo and t.empresa = p_emp and t.num_doc = r.data->>'ruc'
   where r.grupo_id = p_grupo and r.coleccion = 'comp' and r.data->>'emp' = p_emp
     and (r.data->>'fecha')::date between p_desde and p_hasta
  on conflict do nothing;
  get diagnostics n_doc = row_count;

  -- 3) Movimientos bancarios (abono positivo, cargo negativo)
  select count(*) into t_movs from registros r
   where r.grupo_id = p_grupo and r.coleccion = 'movs' and r.data->>'emp' = p_emp
     and (r.data->>'fecha')::date between p_desde and p_hasta;
  insert into movimientos_banco(grupo_id, empresa, cuenta, fecha, glosa, monto, estado, origen_ref, clasif, cuenta_ref)
  select p_grupo, p_emp,
         case when c.data->>'tipo' ilike '%ahorro%' then '1061'
              when c.data->>'tipo' ilike '%detrac%' or c.data->>'banco' ilike '%naci%' then '107'
              else '1041' end,
         (r.data->>'fecha')::date, coalesce(r.data->>'concepto', ''),
         case when r.data->>'tipo' = 'Egreso' then -abs((r.data->>'monto')::numeric) else abs((r.data->>'monto')::numeric) end,
         'pendiente', r.id, r.data->>'clasif', r.data->>'cuenta'
    from registros r
    left join registros c on c.grupo_id = p_grupo and c.coleccion = 'cuentas' and c.id = r.data->>'cuenta'
   where r.grupo_id = p_grupo and r.coleccion = 'movs' and r.data->>'emp' = p_emp
     and (r.data->>'fecha')::date between p_desde and p_hasta
  on conflict do nothing;
  get diagnostics n_mov = row_count;

  -- Comprobantes repetidos en el origen: se copian una sola vez y cada repetido queda como observación crítica
  insert into observaciones(grupo_id, empresa, anio, mes, documento_id, tipo, mensaje, gravedad)
  select p_grupo, p_emp, extract(year from (r.data->>'fecha')::date), extract(month from (r.data->>'fecha')::date), d.id,
         'Comprobante duplicado',
         'El comprobante ' || coalesce(r.data->>'serie', '') || '-' || coalesce(r.data->>'num', '') || ' (' || coalesce(r.data->>'tipo', '') ||
         ') aparece repetido en el origen (registro ' || r.id || '). Se copió una sola vez y no se contabilizará dos veces.', 'critico'
    from registros r
    left join terceros t on t.grupo_id = p_grupo and t.empresa = p_emp and t.num_doc = r.data->>'ruc'
    left join documentos d on d.grupo_id = p_grupo and d.empresa = p_emp
         and d.origen = case r.data->>'lado' when 'V' then 'sire_ventas' else 'sire_compras' end
         and coalesce(d.tipo_cp, '') = coalesce(left(r.data->>'tipo', 2), '')
         and upper(coalesce(d.serie, '')) = upper(coalesce(r.data->>'serie', ''))
         and coalesce(nullif(ltrim(d.numero, '0'), ''), '0') = coalesce(nullif(ltrim(r.data->>'num', '0'), ''), '0')
         and (d.origen = 'sire_ventas' or coalesce(d.tercero_id::text, '') = coalesce(t.id::text, ''))
   where r.grupo_id = p_grupo and r.coleccion = 'comp' and r.data->>'emp' = p_emp
     and (r.data->>'fecha')::date between p_desde and p_hasta
     and not exists (select 1 from documentos x where x.grupo_id = p_grupo and x.empresa = p_emp and x.origen_ref = r.id)
     and not exists (select 1 from observaciones o where o.grupo_id = p_grupo and o.empresa = p_emp
                     and o.tipo = 'Comprobante duplicado' and o.mensaje like '%(registro ' || r.id || ')%');

  -- Lo que quedó sin copiar se informa aquí y en el cuadre
  select count(*) into c_doc from documentos where grupo_id = p_grupo and empresa = p_emp and origen_ref is not null and fecha between p_desde and p_hasta;
  select count(*) into c_mov from movimientos_banco where grupo_id = p_grupo and empresa = p_emp and origen_ref is not null and fecha between p_desde and p_hasta;

  insert into bitacora(grupo_id, empresa, accion, tabla, registro, despues)
  values (p_grupo, p_emp, 'importar', 'documentos/movimientos_banco', p_desde || ' a ' || p_hasta,
          jsonb_build_object('terceros', n_ter, 'documentos_nuevos', n_doc, 'documentos_origen', t_comp,
                             'movimientos_nuevos', n_mov, 'movimientos_origen', t_movs,
                             'documentos_sin_copiar', t_comp - c_doc, 'movimientos_sin_copiar', t_movs - c_mov));
  return jsonb_build_object('terceros', n_ter, 'documentos_nuevos', n_doc, 'documentos_origen', t_comp,
                            'movimientos_nuevos', n_mov, 'movimientos_origen', t_movs,
                            'documentos_sin_copiar', t_comp - c_doc, 'movimientos_sin_copiar', t_movs - c_mov);
end $$;

create or replace function public.cuadre_importacion(p_grupo text, p_emp text, p_desde date, p_hasta date)
returns table(fuente text, mes text, detalle text, n_origen bigint, n_copia bigint,
              importe1_origen numeric, importe1_copia numeric, importe2_origen numeric, importe2_copia numeric,
              total_origen numeric, total_copia numeric, cuadra boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_core_finanzas(p_grupo) then raise exception 'Solo Finanzas CORE o el Administrador CORE ven el cuadre.'; end if;
  return query
  with o as (
    select to_char((r.data->>'fecha')::date, 'YYYY-MM') m, case r.data->>'lado' when 'V' then 'ventas' else 'compras' end l,
           count(*) n, sum((r.data->>'base')::numeric) b, sum((r.data->>'igv')::numeric) i, sum((r.data->>'total')::numeric) t
      from registros r
     where r.grupo_id = p_grupo and r.coleccion = 'comp' and r.data->>'emp' = p_emp
       and (r.data->>'fecha')::date between p_desde and p_hasta
     group by 1, 2),
  c as (
    select to_char(d.fecha, 'YYYY-MM') m, case d.origen when 'sire_ventas' then 'ventas' else 'compras' end l,
           count(*) n, sum(d.base) b, sum(d.igv) i, sum(d.total) t
      from documentos d
     where d.grupo_id = p_grupo and d.empresa = p_emp and d.origen_ref is not null and d.fecha between p_desde and p_hasta
     group by 1, 2)
  select 'comprobantes', coalesce(o.m, c.m), coalesce(o.l, c.l), coalesce(o.n, 0), coalesce(c.n, 0),
         coalesce(o.b, 0), coalesce(c.b, 0), coalesce(o.i, 0), coalesce(c.i, 0), coalesce(o.t, 0), coalesce(c.t, 0),
         coalesce(o.n, 0) = coalesce(c.n, 0) and coalesce(o.b, 0) = coalesce(c.b, 0)
           and coalesce(o.i, 0) = coalesce(c.i, 0) and coalesce(o.t, 0) = coalesce(c.t, 0)
    from o full join c on o.m = c.m and o.l = c.l
  union all
  select 'bancos', coalesce(o2.m, c2.m), 'abonos / cargos', coalesce(o2.n, 0), coalesce(c2.n, 0),
         coalesce(o2.a, 0), coalesce(c2.a, 0), coalesce(o2.g, 0), coalesce(c2.g, 0), coalesce(o2.a - o2.g, 0), coalesce(c2.a - c2.g, 0),
         coalesce(o2.n, 0) = coalesce(c2.n, 0) and coalesce(o2.a, 0) = coalesce(c2.a, 0) and coalesce(o2.g, 0) = coalesce(c2.g, 0)
    from (select to_char((r.data->>'fecha')::date, 'YYYY-MM') m, count(*) n,
                 sum(case when r.data->>'tipo' = 'Egreso' then 0 else abs((r.data->>'monto')::numeric) end) a,
                 sum(case when r.data->>'tipo' = 'Egreso' then abs((r.data->>'monto')::numeric) else 0 end) g
            from registros r
           where r.grupo_id = p_grupo and r.coleccion = 'movs' and r.data->>'emp' = p_emp
             and (r.data->>'fecha')::date between p_desde and p_hasta
           group by 1) o2
    full join (select to_char(m.fecha, 'YYYY-MM') m, count(*) n,
                      sum(greatest(m.monto, 0)) a, sum(greatest(-m.monto, 0)) g
                 from movimientos_banco m
                where m.grupo_id = p_grupo and m.empresa = p_emp and m.origen_ref is not null and m.fecha between p_desde and p_hasta
                group by 1) c2 on o2.m = c2.m
  order by 1, 2, 3;
end $$;

revoke execute on function public.importar_registros(text,text,date,date), public.cuadre_importacion(text,text,date,date) from public, anon;
grant execute on function public.importar_registros(text,text,date,date), public.cuadre_importacion(text,text,date,date) to authenticated, service_role;
