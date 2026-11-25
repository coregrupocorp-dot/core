-- =====================================================================
-- CORE · Base de datos v14 · Motor contable por reglas (aplicado el 25/11/2026)
--  contabilizar(grupo, empresa, desde, hasta): convierte documentos y movimientos pendientes en asientos.
--   - Ventas (SIRE): facturas, boletas y notas de débito (R-01, R-02, R-04); notas de crédito (R-03).
--   - Compras (SIRE): con la cuenta del comprobante o la cuenta aprendida del proveedor (R-28).
--   - Bancos: con la cuenta asignada en el origen (R-27) o comisiones por glosa (R-12).
--   - No contabiliza y deja en la bandeja: compras sin cuenta, movimientos sin cuenta, pagos por cuenta
--     de empresas del grupo (R-19 inactiva) y comprobantes cuyo total no cuadra con base + IGV + no gravado.
--   - Nunca dos veces: usa los candados de 013 y solo toma lo que está en estado pendiente.
--   - Todo asiento nace en borrador y pasa a contabilizado solo si cuadra (disparador de 010).
--  Solo Finanzas CORE o el Administrador CORE.
-- Cómo se revierte un rango (antes de cerrar el mes):
--   delete from public.asientos where grupo_id = '<g>' and empresa = '<e>' and origen = 'regla' and fecha between '<desde>' and '<hasta>';
--   update public.documentos set estado = 'pendiente' where grupo_id = '<g>' and empresa = '<e>' and fecha between '<desde>' and '<hasta>';
--   update public.movimientos_banco set estado = 'pendiente' where grupo_id = '<g>' and empresa = '<e>' and fecha between '<desde>' and '<hasta>';
-- Cómo se revierte el script: drop function if exists public.contabilizar(text,text,date,date);
--   delete from public.reglas_contables where grupo_id is null and codigo in ('R-27','R-28');
-- =====================================================================

insert into public.reglas_contables(grupo_id, empresa, codigo, nombre, condicion, plantilla, prioridad, tipo, activa) values
(null,null,'R-27','Movimiento bancario con cuenta asignada en el origen',
 '{"origen":"banco","requiere":"cuenta_origen"}',
 '[{"cuenta":"{cuenta_banco}","lado":"D si abono / H si cargo","importe":"monto"},{"cuenta":"{cuenta_origen}","lado":"contraria","importe":"monto"}]',45,'base',true),
(null,null,'R-28','Compra con cuenta del comprobante o del proveedor (SIRE compras)',
 '{"origen":"sire_compras","tipo_cp":["01","03","08"],"requiere":"cuenta_origen o tercero.cuenta_gasto"}',
 '[{"cuenta":"{cuenta}","lado":"D","importe":"base_ng (boleta: total)"},{"cuenta":"40111","lado":"D","importe":"igv (no en boleta)"},{"cuenta":"4212","lado":"H","importe":"total"}]',15,'base',true)
on conflict (coalesce(grupo_id, ''), coalesce(empresa, ''), codigo) do update set
  nombre = excluded.nombre, condicion = excluded.condicion, plantilla = excluded.plantilla, prioridad = excluded.prioridad, activa = excluded.activa;

create or replace function public.contabilizar(p_grupo text, p_emp text, p_desde date, p_hasta date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n_as int := 0; n_obs int := 0; n_cta int := 0; n_aprend int := 0; rr record;
begin
  if not public.es_core_finanzas(p_grupo) then raise exception 'Solo Finanzas CORE o el Administrador CORE contabilizan.'; end if;
  if exists (select 1 from periodos p where p.grupo_id = p_grupo and p.empresa = p_emp and p.modulo = 'contabilidad' and p.estado = 'cerrado'
             and make_date(p.anio, greatest(p.mes, 1), 1) between date_trunc('month', p_desde) and p_hasta) then
    raise exception 'El rango incluye un mes cerrado.';
  end if;

  -- 1) Aprender la cuenta de compras de cada proveedor (la más usada en sus comprobantes con cuenta)
  update terceros t set cuenta_gasto = x.cta
    from (select tercero_id, (array_agg(c order by n desc))[1] cta
            from (select tercero_id, datos->>'cuenta' c, count(*) n from documentos
                   where grupo_id = p_grupo and empresa = p_emp and origen = 'sire_compras'
                     and datos->>'cuenta' ~ '^[0-9]{4,8}$' and tercero_id is not null
                   group by 1, 2) z group by 1) x
   where t.id = x.tercero_id and t.cuenta_gasto is null;
  get diagnostics n_aprend = row_count;

  -- 2) Documentos: armar líneas según el tipo
  create temp table if not exists _mc (ref_doc uuid, ref_mov uuid, fecha date, regla text, glosa text, lineas jsonb) on commit drop;
  truncate _mc;

  -- 2a) Comprobante cuyo total no cuadra: observación y fuera del motor
  insert into observaciones(grupo_id, empresa, anio, mes, documento_id, tipo, mensaje, gravedad)
  select p_grupo, p_emp, extract(year from d.fecha), extract(month from d.fecha), d.id, 'Total no cuadra',
         'El comprobante ' || coalesce(d.serie,'') || '-' || coalesce(d.numero,'') || ' tiene total ' || abs(d.total) ||
         ' y base + IGV + no gravado = ' || (abs(d.base) + abs(d.igv) + abs(d.no_gravado)) || '. Revisar otros tributos (ICBPER, ISC) o el registro.', 'revisar'
    from documentos d
   where d.grupo_id = p_grupo and d.empresa = p_emp and d.fecha between p_desde and p_hasta and d.estado = 'pendiente'
     and d.origen in ('sire_ventas','sire_compras')
     and abs(abs(d.total) - (abs(d.base) + abs(d.igv) + abs(d.no_gravado))) >= 0.01;
  get diagnostics n_obs = row_count;
  update documentos d set estado = 'observado'
   where d.grupo_id = p_grupo and d.empresa = p_emp and d.fecha between p_desde and p_hasta and d.estado = 'pendiente'
     and d.origen in ('sire_ventas','sire_compras')
     and abs(abs(d.total) - (abs(d.base) + abs(d.igv) + abs(d.no_gravado))) >= 0.01;

  -- 2b) Ventas
  insert into _mc(ref_doc, fecha, regla, glosa, lineas)
  select d.id, d.fecha,
         case d.tipo_cp when '01' then 'R-01' when '03' then 'R-02' when '08' then 'R-04' else 'R-03' end,
         case when d.tipo_cp = '07' then 'Nota de crédito ' else 'Venta ' end || coalesce(d.serie,'') || '-' || coalesce(d.numero,''),
         case when d.tipo_cp = '07' then jsonb_build_array(
                jsonb_build_object('c','7091','d',abs(d.base)+abs(d.no_gravado),'h',0),
                jsonb_build_object('c','40111','d',abs(d.igv),'h',0),
                jsonb_build_object('c','1212','d',0,'h',abs(d.total)))
              else jsonb_build_array(
                jsonb_build_object('c','1212','d',abs(d.total),'h',0),
                jsonb_build_object('c','40111','d',0,'h',abs(d.igv)),
                jsonb_build_object('c','7011','d',0,'h',abs(d.base)+abs(d.no_gravado))) end
    from documentos d
   where d.grupo_id = p_grupo and d.empresa = p_emp and d.fecha between p_desde and p_hasta and d.estado = 'pendiente'
     and d.origen = 'sire_ventas' and d.tipo_cp in ('01','03','07','08') and abs(d.total) > 0;

  -- 2c) Compras con cuenta (del comprobante o aprendida del proveedor)
  insert into _mc(ref_doc, fecha, regla, glosa, lineas)
  select d.id, d.fecha, case when d.tipo_cp = '07' then 'R-07' else 'R-28' end,
         case when d.tipo_cp = '07' then 'Nota de crédito recibida ' else 'Compra ' end || coalesce(d.serie,'') || '-' || coalesce(d.numero,''),
         case when d.tipo_cp = '07' then jsonb_build_array(
                jsonb_build_object('c','4212','d',abs(d.total),'h',0),
                jsonb_build_object('c',x.cta,'d',0,'h',abs(d.base)+abs(d.no_gravado)),
                jsonb_build_object('c','40111','d',0,'h',abs(d.igv)))
              when d.tipo_cp = '03' then jsonb_build_array(
                jsonb_build_object('c',x.cta,'d',abs(d.total),'h',0),
                jsonb_build_object('c','4212','d',0,'h',abs(d.total)))
              else jsonb_build_array(
                jsonb_build_object('c',x.cta,'d',abs(d.base)+abs(d.no_gravado),'h',0),
                jsonb_build_object('c','40111','d',abs(d.igv),'h',0),
                jsonb_build_object('c','4212','d',0,'h',abs(d.total))) end
    from documentos d
    left join terceros t on t.id = d.tercero_id
    cross join lateral (select coalesce(nullif(d.datos->>'cuenta',''), t.cuenta_gasto) cta) x
   where d.grupo_id = p_grupo and d.empresa = p_emp and d.fecha between p_desde and p_hasta and d.estado = 'pendiente'
     and d.origen = 'sire_compras' and d.tipo_cp in ('01','03','07','08') and abs(d.total) > 0
     and x.cta ~ '^[0-9]{4,8}$';

  -- 3) Bancos con cuenta del origen o comisión por glosa (excepto pagos por cuenta de empresas del grupo)
  insert into _mc(ref_mov, fecha, regla, glosa, lineas)
  select m.id, m.fecha, case when x.cta is null then 'R-12' else 'R-27' end,
         left(coalesce(nullif(m.glosa,''), m.clasif, 'Movimiento bancario'), 120),
         case when m.monto > 0 then jsonb_build_array(
                jsonb_build_object('c',m.cuenta,'d',m.monto,'h',0),
                jsonb_build_object('c',coalesce(x.cta,'6391'),'d',0,'h',m.monto))
              else jsonb_build_array(
                jsonb_build_object('c',coalesce(x.cta,'6391'),'d',-m.monto,'h',0),
                jsonb_build_object('c',m.cuenta,'d',0,'h',-m.monto)) end
    from movimientos_banco m
    left join registros r on r.grupo_id = p_grupo and r.coleccion = 'movs' and r.id = m.origen_ref
    cross join lateral (select nullif(r.data->>'cuentaC','') cta) x
   where m.grupo_id = p_grupo and m.empresa = p_emp and m.fecha between p_desde and p_hasta and m.estado = 'pendiente'
     and m.monto <> 0
     and coalesce(m.clasif,'') <> 'Pagos por cuenta de empresas del grupo'
     and (x.cta ~ '^[0-9]{4,8}$' or (x.cta is null and m.monto < 0 and m.glosa ~* '(COMISION|COM\.|PORTE|MANT\.? ?CTA)'));

  -- 4) Cuentas usadas que no están en el plan de la empresa: se agregan para completar
  if not exists (select 1 from plan_cuentas where grupo_id = p_grupo and empresa = p_emp) then
    insert into plan_cuentas(grupo_id, empresa, codigo, nombre, naturaleza, nivel, movimiento)
    select p_grupo, p_emp, codigo, nombre, naturaleza, nivel, movimiento from plan_cuentas_base on conflict do nothing;
  end if;
  insert into plan_cuentas(grupo_id, empresa, codigo, nombre, naturaleza, nivel, movimiento)
  select distinct p_grupo, p_emp, l->>'c', 'Cuenta usada en el origen · nombre por completar',
         case when left(l->>'c',1) in ('1','2','3','6','9') then 'deudora' else 'acreedora' end, length(l->>'c'), true
    from _mc, jsonb_array_elements(lineas) l
  on conflict (grupo_id, empresa, codigo) do nothing;
  get diagnostics n_cta = row_count;

  -- 5) Asientos en borrador, líneas y paso a contabilizado (el disparador exige cuadre)
  with base as (
    select _mc.*, extract(year from fecha)::int y, extract(month from fecha)::int m,
           row_number() over (partition by extract(year from fecha), extract(month from fecha) order by fecha, regla, coalesce(ref_doc, ref_mov)) rn
      from _mc),
  ofs as (
    select y, m, coalesce((select max(nullif(regexp_replace(a.cuo, '^.*-', ''), '')::int) from asientos a
                            where a.grupo_id = p_grupo and a.empresa = p_emp and a.anio = b.y and a.mes = b.m and a.cuo ~ '^[0-9]{2}-[0-9]+$'), 0) o
      from (select distinct y, m from base) b),
  ins as (
    insert into asientos(grupo_id, empresa, anio, mes, fecha, cuo, glosa, origen, regla_id, documento_id, movimiento_id, estado)
    select p_grupo, p_emp, b.y, b.m, b.fecha, lpad(b.m::text, 2, '0') || '-' || lpad((o.o + b.rn)::text, 5, '0'), b.glosa, 'regla',
           (select id from reglas_contables rc where rc.grupo_id is null and rc.codigo = b.regla), b.ref_doc, b.ref_mov, 'borrador'
      from base b join ofs o on o.y = b.y and o.m = b.m
    on conflict do nothing
    returning id, documento_id, movimiento_id)
  insert into asiento_lineas(asiento_id, grupo_id, empresa, orden, cuenta, debe, haber)
  select ins.id, p_grupo, p_emp, l.ord::smallint, l.v->>'c', round((l.v->>'d')::numeric, 2), round((l.v->>'h')::numeric, 2)
    from ins
    join _mc on (_mc.ref_doc = ins.documento_id) or (_mc.ref_mov = ins.movimiento_id)
    cross join lateral jsonb_array_elements(_mc.lineas) with ordinality l(v, ord)
   where (l.v->>'d')::numeric <> 0 or (l.v->>'h')::numeric <> 0;

  update asientos a set estado = 'contabilizado'
   where a.grupo_id = p_grupo and a.empresa = p_emp and a.estado = 'borrador' and a.origen = 'regla'
     and a.fecha between p_desde and p_hasta;
  get diagnostics n_as = row_count;

  update documentos d set estado = 'contabilizado'
   where d.grupo_id = p_grupo and d.empresa = p_emp and d.estado = 'pendiente'
     and exists (select 1 from asientos a where a.documento_id = d.id and a.estado = 'contabilizado');
  update movimientos_banco m set estado = 'conciliado'
   where m.grupo_id = p_grupo and m.empresa = p_emp and m.estado = 'pendiente'
     and exists (select 1 from asientos a where a.movimiento_id = m.id and a.estado = 'contabilizado');

  -- 6) Observaciones resumidas por mes (una por tema, sin repetir)
  for rr in
    select extract(year from m.fecha)::int y, extract(month from m.fecha)::int mm, count(*) n, sum(abs(m.monto)) s
      from movimientos_banco m
     where m.grupo_id = p_grupo and m.empresa = p_emp and m.fecha between p_desde and p_hasta and m.estado = 'pendiente'
       and m.clasif = 'Pagos por cuenta de empresas del grupo'
     group by 1, 2
  loop
    insert into observaciones(grupo_id, empresa, anio, mes, tipo, mensaje, gravedad)
    select p_grupo, p_emp, rr.y, rr.mm, 'Pagos de empresas del grupo',
           rr.n || ' pagos por cuenta de empresas del grupo (S/ ' || to_char(rr.s, 'FM999G999G990D00') ||
           ') esperan que Finanzas CORE confirme la cuenta de relacionadas (el origen sugiere 17911).', 'revisar'
     where not exists (select 1 from observaciones o where o.grupo_id = p_grupo and o.empresa = p_emp and o.anio = rr.y and o.mes = rr.mm
                       and o.tipo = 'Pagos de empresas del grupo' and o.estado = 'pendiente');
  end loop;
  for rr in
    select a.anio y, a.mes mm, count(*) n
      from asientos a join asiento_lineas l on l.asiento_id = a.id
     where a.grupo_id = p_grupo and a.empresa = p_emp and a.fecha between p_desde and p_hasta and l.cuenta like '641%' and l.debe > 0
     group by 1, 2
  loop
    insert into observaciones(grupo_id, empresa, anio, mes, tipo, mensaje, gravedad)
    select p_grupo, p_emp, rr.y, rr.mm, 'Tributos llevados a gasto',
           rr.n || ' pagos de tributos se registraron en la cuenta 641 (gasto) según el origen. Si son IGV, renta o aportes, deben cancelar las cuentas por pagar 40.', 'critico'
     where not exists (select 1 from observaciones o where o.grupo_id = p_grupo and o.empresa = p_emp and o.anio = rr.y and o.mes = rr.mm
                       and o.tipo = 'Tributos llevados a gasto' and o.estado = 'pendiente');
  end loop;

  insert into bitacora(grupo_id, empresa, accion, tabla, registro, despues)
  values (p_grupo, p_emp, 'contabilizar', 'asientos', p_desde || ' a ' || p_hasta,
          jsonb_build_object('asientos', n_as, 'observaciones_total', n_obs, 'cuentas_agregadas', n_cta, 'proveedores_con_cuenta_aprendida', n_aprend));
  return jsonb_build_object('asientos', n_as, 'observados_por_total', n_obs, 'cuentas_agregadas_al_plan', n_cta,
    'proveedores_con_cuenta_aprendida', n_aprend,
    'documentos_pendientes', (select count(*) from documentos where grupo_id = p_grupo and empresa = p_emp and fecha between p_desde and p_hasta and estado = 'pendiente'),
    'movimientos_pendientes', (select count(*) from movimientos_banco where grupo_id = p_grupo and empresa = p_emp and fecha between p_desde and p_hasta and estado = 'pendiente'));
end $$;

revoke execute on function public.contabilizar(text,text,date,date) from public, anon;
grant execute on function public.contabilizar(text,text,date,date) to authenticated, service_role;
