-- =====================================================================
-- CORE · Base de datos v4 · Módulos contratados por cliente
--  - grupos.modulos: lista de módulos que el cliente tiene habilitados (null = todos).
--  - Ningún usuario del cliente (Gerente, Colaborador ni Equipo CORE) puede leer ni escribir
--    datos de módulos que el cliente no tenga, aunque su permiso personal lo diga.
--  - El Administrador CORE no tiene límite.
-- Se edita desde la plataforma: Administración CORE → Clientes y empresas → Módulos del cliente.
-- Pegar completo en Supabase → SQL Editor → Run. Se puede volver a correr.
-- Requiere haber corrido antes 001, 002 y 003. Si se vuelve a correr 002 o 003, correr este después.
-- =====================================================================

alter table public.grupos add column if not exists modulos text[];   -- null = todos los módulos

-- Perfil de acceso: igual que en 003, más "gm" = {grupo: [colecciones permitidas]} para los clientes con módulos limitados.
create or replace function public.mi_acceso() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r rol_core; g jsonb; gm jsonb; ver text[]; ed text[];
begin
  r := public.mi_rol();
  if r = 'admin_core' then return jsonb_build_object('admin', true, 'rol', r); end if;
  if r = 'pendiente' then return jsonb_build_object('admin', false, 'rol', r, 'g', '{}'::jsonb, 'gm', '{}'::jsonb, 'ver', '[]'::jsonb, 'edit', '[]'::jsonb); end if;
  select coalesce(jsonb_object_agg(a.grupo_id, case when a.empresas is null or cardinality(a.empresas) = 0 then 'null'::jsonb else to_jsonb(a.empresas) end), '{}'::jsonb)
    into g from asignaciones a where a.usuario_id = auth.uid();
  select coalesce(jsonb_object_agg(gr.id, to_jsonb(
           coalesce((select array_agg(distinct mc.coleccion) from modulo_coleccion mc where mc.modulo = any(gr.modulos)), '{}'::text[])
           || array['cfg','base','eventos'])), '{}'::jsonb)
    into gm
    from grupos gr join asignaciones a on a.grupo_id = gr.id and a.usuario_id = auth.uid()
   where gr.modulos is not null;
  if r = 'gerente_cliente' and not exists (select 1 from permisos p where p.usuario_id = auth.uid()) then
    return jsonb_build_object('admin', false, 'rol', r, 'g', g, 'gm', gm, 'ver', 'null'::jsonb, 'edit', 'null'::jsonb);
  end if;
  select coalesce(array_agg(distinct mc.coleccion) filter (where p.ver or p.editar), '{}'),
         coalesce(array_agg(distinct mc.coleccion) filter (where p.editar), '{}')
    into ver, ed
    from permisos p join modulo_coleccion mc on mc.modulo = p.modulo
   where p.usuario_id = auth.uid();
  ver := ver || array['cfg','base','eventos'];        -- datos generales del cliente: siempre visibles
  return jsonb_build_object('admin', false, 'rol', r, 'g', g, 'gm', gm, 'ver', to_jsonb(ver), 'edit', to_jsonb(ed));
end $$;

-- ¿El perfil de acceso permite este registro? Agrega el límite de módulos del cliente ("gm").
create or replace function public.acceso_ok(acc jsonb, g text, col text, rid text, d jsonb, modo text) returns boolean
language sql immutable as $$
  select case
    when coalesce((acc->>'admin')::boolean, false) then true
    when not (coalesce(acc->'g', '{}'::jsonb) ? g) then false
    else
      ( jsonb_typeof(acc->'g'->g) is distinct from 'array'
        or coalesce(d->>'emp', case when col = 'cfg' then rid end) is null
        or (acc->'g'->g) ? coalesce(d->>'emp', case when col = 'cfg' then rid end) )
      and ( jsonb_typeof(acc->'gm'->g) is distinct from 'array' or (acc->'gm'->g) ? col )
      and ( case when modo = 'ver'
                 then jsonb_typeof(acc->'ver') is distinct from 'array' or (acc->'ver') ? col
                 else jsonb_typeof(acc->'edit') is distinct from 'array' or (acc->'edit') ? col end )
  end
$$;

grant execute on function public.mi_acceso(), public.acceso_ok(jsonb,text,text,text,jsonb,text) to authenticated;
