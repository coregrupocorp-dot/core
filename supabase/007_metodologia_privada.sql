-- =====================================================================
-- CORE · Base de datos v7 · Metodología privada (plan de ruta)
--  - El plan de ruta de cada cliente (registros: coleccion 'base', id 'plan') deja de leerse directo.
--    Solo el Administrador y el Equipo CORE lo leen completo.
--  - Los usuarios del cliente lo reciben con la función base_plan(grupo): solo las áreas que alguna
--    de sus empresas tiene contratadas (Finanzas, Legal, Operaciones). Las demás no viajan al navegador.
--  - La página ya no trae la metodología escrita adentro.
-- Pegar completo en Supabase → SQL Editor → Run. Se puede volver a correr. Requiere 001 a 006.
-- =====================================================================

-- 1) Nadie del cliente puede leer el plan completo directamente (política restrictiva: se suma a las existentes).
drop policy if exists reg_base_solo_core on public.registros;
create policy reg_base_solo_core on public.registros as restrictive for select to authenticated
  using (coleccion <> 'base' or public.mi_rol() in ('admin_core', 'equipo_core'));

-- 2) Plan de ruta filtrado por las áreas contratadas.
create or replace function public.base_plan(p_grupo text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r rol_core; b jsonb; emps text[]; planes jsonb; e text; plan jsonb; areas text[] := '{}'; libre boolean := false;
        mods jsonb := '{"Finanzas":["tesoreria","flujo","prestamos","tributos","sunat","contabilidad"],"Legal":["legal"],"Operaciones":["inventario","costos","activos","flota"]}'::jsonb;
        ar text; k text; out jsonb;
begin
  r := public.mi_rol();
  if r not in ('admin_core', 'equipo_core', 'gerente_cliente', 'colaborador_cliente') then return null; end if;
  if r <> 'admin_core' and not public.asignado(p_grupo) then return null; end if;
  select data into b from registros where grupo_id = p_grupo and coleccion = 'base' and id = 'plan';
  if b is null then return null; end if;
  if r in ('admin_core', 'equipo_core') then return b; end if;

  select gr.planes into planes from grupos gr where gr.id = p_grupo;
  select case when a.empresas is null or cardinality(a.empresas) = 0
              then (select coalesce(array_agg(rg.id), '{}') from registros rg where rg.grupo_id = p_grupo and rg.coleccion = 'cfg' and rg.data ? 'ruc')
              else a.empresas end
    into emps from asignaciones a where a.usuario_id = auth.uid() and a.grupo_id = p_grupo limit 1;
  if emps is null or cardinality(emps) = 0 then libre := true; end if;
  foreach e in array coalesce(emps, '{}') loop
    plan := planes -> e;
    if plan is null or jsonb_typeof(plan) <> 'array' then libre := true; exit; end if;
    for ar in select jsonb_object_keys(mods) loop
      if exists (select 1 from jsonb_array_elements_text(mods -> ar) m where plan ? m) then areas := areas || ar; end if;
    end loop;
  end loop;
  if libre then return b; end if;

  out := b;
  foreach k in array array['fases', 'acts', 'docs', 'kpis', 'fugas'] loop
    if jsonb_typeof(b -> k) = 'array' then
      out := jsonb_set(out, array[k], coalesce((select jsonb_agg(x) from jsonb_array_elements(b -> k) x
                                                where coalesce(x ->> 'area', '') = '' or (x ->> 'area') = any(areas)), '[]'::jsonb));
    end if;
  end loop;
  return out;
end $$;

revoke all on function public.base_plan(text) from public, anon;
grant execute on function public.base_plan(text) to authenticated;
