-- =====================================================================
-- CORE · Base de datos v6 · Plan de módulos por empresa (RUC)
--  - grupos.planes = {"A": ["inicio","tesoreria",...], "B": [...]}: módulos que tiene cada empresa del cliente.
--    Empresa que no aparece = todos los módulos.
--  - Ningún usuario (Gerente, Colaborador, Equipo CORE) lee ni escribe datos de una empresa en módulos que esa
--    empresa no tiene en su plan, aunque su permiso personal lo diga. El Administrador CORE no tiene límite.
--  - Datos sin empresa (comunes al cliente): se permiten si al menos una de las empresas a las que entra
--    el usuario tiene ese módulo.
--  - Reemplaza el plan por cliente de 004 (grupos.modulos deja de usarse).
-- Se edita desde la plataforma: Administración CORE → Clientes y empresas → botón "Módulos" de cada empresa.
-- Pegar completo en Supabase → SQL Editor → Run. Se puede volver a correr.
-- Requiere 001 a 004. Si se vuelve a correr 002, 003 o 004, correr este después.
-- =====================================================================

alter table public.grupos add column if not exists planes jsonb not null default '{}'::jsonb;

-- Perfil de acceso: "ge" = {grupo: {empresa: [colecciones]}} para las empresas con plan;
--                   "gu" = {grupo: [colecciones]} para datos sin empresa (solo si todas sus empresas tienen plan).
create or replace function public.mi_acceso() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r rol_core; g jsonb; ver text[]; ed text[];
        a record; e text; emps text[]; plan jsonb; cols text[]; uni text[]; libre boolean;
        ge jsonb := '{}'::jsonb; gu jsonb := '{}'::jsonb;
begin
  r := public.mi_rol();
  if r = 'admin_core' then return jsonb_build_object('admin', true, 'rol', r); end if;
  if r = 'pendiente' then return jsonb_build_object('admin', false, 'rol', r, 'g', '{}'::jsonb, 'ver', '[]'::jsonb, 'edit', '[]'::jsonb); end if;
  select coalesce(jsonb_object_agg(x.grupo_id, case when x.empresas is null or cardinality(x.empresas) = 0 then 'null'::jsonb else to_jsonb(x.empresas) end), '{}'::jsonb)
    into g from asignaciones x where x.usuario_id = auth.uid();

  for a in select x.grupo_id, x.empresas, gr.planes from asignaciones x join grupos gr on gr.id = x.grupo_id where x.usuario_id = auth.uid() loop
    emps := case when a.empresas is null or cardinality(a.empresas) = 0
              then (select coalesce(array_agg(rg.id), '{}') from registros rg where rg.grupo_id = a.grupo_id and rg.coleccion = 'cfg' and rg.data ? 'ruc')
              else a.empresas end;
    libre := cardinality(emps) = 0;
    uni := array['cfg','base','eventos'];
    foreach e in array emps loop
      plan := a.planes -> e;
      if plan is null or jsonb_typeof(plan) <> 'array' then
        libre := true;
      else
        select coalesce(array_agg(distinct mc.coleccion), '{}') into cols
          from modulo_coleccion mc where mc.modulo in (select jsonb_array_elements_text(plan));
        cols := cols || array['cfg','base','eventos'];
        ge := jsonb_set(ge, array[a.grupo_id], coalesce(ge -> a.grupo_id, '{}'::jsonb) || jsonb_build_object(e, to_jsonb(cols)));
        uni := uni || cols;
      end if;
    end loop;
    if not libre then gu := gu || jsonb_build_object(a.grupo_id, to_jsonb(uni)); end if;
  end loop;

  if r = 'gerente_cliente' and not exists (select 1 from permisos p where p.usuario_id = auth.uid()) then
    return jsonb_build_object('admin', false, 'rol', r, 'g', g, 'ge', ge, 'gu', gu, 'ver', 'null'::jsonb, 'edit', 'null'::jsonb);
  end if;
  select coalesce(array_agg(distinct mc.coleccion) filter (where p.ver or p.editar), '{}'),
         coalesce(array_agg(distinct mc.coleccion) filter (where p.editar), '{}')
    into ver, ed
    from permisos p join modulo_coleccion mc on mc.modulo = p.modulo
   where p.usuario_id = auth.uid();
  ver := ver || array['cfg','base','eventos'];        -- datos generales del cliente: siempre visibles
  return jsonb_build_object('admin', false, 'rol', r, 'g', g, 'ge', ge, 'gu', gu, 'ver', to_jsonb(ver), 'edit', to_jsonb(ed));
end $$;

-- ¿El perfil de acceso permite este registro? Empresa, plan de la empresa (o del cliente si el dato no es de una empresa) y permiso personal.
create or replace function public.acceso_ok(acc jsonb, g text, col text, rid text, d jsonb, modo text) returns boolean
language sql immutable as $$
  select case
    when coalesce((acc->>'admin')::boolean, false) then true
    when not (coalesce(acc->'g', '{}'::jsonb) ? g) then false
    else
      ( jsonb_typeof(acc->'g'->g) is distinct from 'array'
        or coalesce(d->>'emp', case when col = 'cfg' then rid end) is null
        or (acc->'g'->g) ? coalesce(d->>'emp', case when col = 'cfg' then rid end) )
      and ( case
              when coalesce(d->>'emp', case when col = 'cfg' then rid end) is not null
                then jsonb_typeof(acc->'ge'->g->coalesce(d->>'emp', case when col = 'cfg' then rid end)) is distinct from 'array'
                     or (acc->'ge'->g->coalesce(d->>'emp', case when col = 'cfg' then rid end)) ? col
              else jsonb_typeof(acc->'gu'->g) is distinct from 'array' or (acc->'gu'->g) ? col
            end )
      and ( case when modo = 'ver'
                 then jsonb_typeof(acc->'ver') is distinct from 'array' or (acc->'ver') ? col
                 else jsonb_typeof(acc->'edit') is distinct from 'array' or (acc->'edit') ? col end )
  end
$$;

grant execute on function public.mi_acceso(), public.acceso_ok(jsonb,text,text,text,jsonb,text) to authenticated;
