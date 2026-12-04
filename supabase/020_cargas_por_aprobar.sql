-- 020 · Cargas por aprobar: el agente deja los datos del Drive en la plataforma como "por aprobar".
-- Nada llega a los datos del cliente hasta que un admin CORE aprueba la carga desde la Bandeja.
-- Se puede volver a correr.
-- Para revertir: drop function public.aprobar_carga(uuid, boolean); drop function public.rechazar_carga(uuid, text);
--   drop function public.carga_detalle(uuid); drop function public.cargas_lista(text); drop table public.cargas_pendientes;

create table if not exists public.cargas_pendientes (
  id          uuid primary key default gen_random_uuid(),
  grupo_id    text not null references public.grupos(id),
  creado      timestamptz not null default now(),
  origen      text not null default 'Drive · agente sincronizador',
  reporte     text,                                   -- reporte del agente (markdown)
  registros   jsonb not null,                         -- mismo bloque "registros" del formato core-migracion-1
  estado      text not null default 'pendiente' check (estado in ('pendiente','aprobada','rechazada')),
  revisado_por uuid,
  revisado    timestamptz,
  nota        text
);
create index if not exists cargas_pendientes_grupo on public.cargas_pendientes (grupo_id, estado, creado desc);

alter table public.cargas_pendientes enable row level security;
-- Solo el admin CORE puede ver las cargas. Nadie escribe directo: el agente inserta con la
-- conexión de servicio y la aprobación pasa por las funciones de abajo.
drop policy if exists cargas_admin_lee on public.cargas_pendientes;
create policy cargas_admin_lee on public.cargas_pendientes for select to authenticated using (public.es_admin());

-- Orden de avance para detectar retrocesos (lo que pasó en las cargas del 23/11 y 26/11).
create or replace function public.carga_rango(col text, d jsonb) returns int
language sql immutable set search_path = public as $$
  select case
    when col = 'multas' then array_position(array['Notificada','En evaluación','En acción','Presentado a SUNAT','Cerrada'], d->>'etapa')
    when col = 'fisca'  then array_position(array['Recibido','En preparación','Presentado','Cerrado sin observación','Con observación / multa'], d->>'estado')
    else null end
$$;

-- Lista de cargas del grupo (para la Bandeja).
create or replace function public.cargas_lista(p_grupo text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'Solo el administrador CORE puede ver las cargas.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'creado', creado, 'origen', origen, 'estado', estado,
            'total', (select sum(jsonb_array_length(v)) from jsonb_each(registros) e(k, v) where jsonb_typeof(v) = 'array'),
            'revisado', revisado) order by creado desc)
          from public.cargas_pendientes where grupo_id = p_grupo and creado > now() - interval '60 days'), '[]'::jsonb);
end $$;

-- Detalle de una carga: compara cada registro con lo que ya está en la plataforma.
create or replace function public.carga_detalle(p_carga uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c record; r jsonb;
begin
  if not public.es_admin() then raise exception 'Solo el administrador CORE puede revisar cargas.'; end if;
  select * into c from public.cargas_pendientes where id = p_carga;
  if not found then raise exception 'Carga no encontrada.'; end if;
  with x as (
    select e.k col, d, d->>'id' rid, g.data actual
    from jsonb_each(c.registros) e(k, v)
    cross join lateral jsonb_array_elements(case when jsonb_typeof(e.v) = 'array' then e.v else '[]' end) d
    left join public.registros g on g.grupo_id = c.grupo_id and g.coleccion = e.k and g.id = d->>'id'
  ), y as (
    select col, rid, d, actual,
      case when actual is null then 'nuevo'
           when actual = d then 'igual'
           when public.carga_rango(col, d) < public.carga_rango(col, actual) then 'retrocede'
           else 'cambia' end tipo
    from x
  )
  select jsonb_build_object(
    'carga', jsonb_build_object('id', c.id, 'grupo', c.grupo_id, 'creado', c.creado, 'estado', c.estado, 'reporte', c.reporte),
    'resumen', (select jsonb_object_agg(col, t) from (select col, jsonb_object_agg(tipo, n) t from (select col, tipo, count(*) n from y group by 1,2) a group by col) b),
    -- detalle solo de lo que no es "igual" ni comprobante/movimiento masivo
    'cambios', coalesce((select jsonb_agg(jsonb_build_object('col', col, 'id', rid, 'tipo', tipo,
        'antes', case col when 'multas' then actual->>'etapa' when 'fisca' then actual->>'estado' end,
        'despues', case col when 'multas' then d->>'etapa' when 'fisca' then d->>'estado' end,
        'texto', coalesce(d->>'pide', d->>'causa', d->>'razon', d->>'glosa', ''))
        order by (tipo = 'retrocede') desc, col, rid)
      from y where tipo <> 'igual' and (col not in ('comp','movs') or tipo = 'retrocede')), '[]'::jsonb)
  ) into r from (select 1) z;
  return r;
end $$;

-- Aprobar: copia a "registros". Por defecto NO aplica los retrocesos.
create or replace function public.aprobar_carga(p_carga uuid, p_incluir_retrocesos boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c record; n int := 0; omitidos int := 0;
begin
  if not public.es_admin() then raise exception 'Solo el administrador CORE puede aprobar cargas.'; end if;
  select * into c from public.cargas_pendientes where id = p_carga for update;
  if not found then raise exception 'Carga no encontrada.'; end if;
  if c.estado <> 'pendiente' then raise exception 'Esta carga ya fue %.', c.estado; end if;

  with x as (
    select e.k col, d, d->>'id' rid
    from jsonb_each(c.registros) e(k, v), jsonb_array_elements(case when jsonb_typeof(e.v) = 'array' then e.v else '[]' end) d
    where e.k ~ '^[a-z0-9_]+$' and coalesce(d->>'id','') <> ''
  ), ok as (
    select x.* from x left join public.registros g on g.grupo_id = c.grupo_id and g.coleccion = x.col and g.id = x.rid
    where p_incluir_retrocesos or g.data is null
       or coalesce(public.carga_rango(x.col, x.d) >= public.carga_rango(x.col, g.data), true)
  ), ins as (
    insert into public.registros (grupo_id, coleccion, id, data)
    select c.grupo_id, col, rid, d from ok
    on conflict (grupo_id, coleccion, id) do update set data = excluded.data, actualizado = now(), actualizado_por = auth.uid()
    returning 1
  )
  select (select count(*) from ins), (select count(*) from x) - (select count(*) from ok) into n, omitidos;

  update public.cargas_pendientes set estado = 'aprobada', revisado_por = auth.uid(), revisado = now(),
    nota = case when omitidos > 0 then omitidos || ' registro(s) no aplicados porque retrocedían de estado.' end
  where id = p_carga;
  insert into public.bitacora (grupo_id, accion, tabla, registro, despues)
  values (c.grupo_id, 'aprobar_carga', 'cargas_pendientes', p_carga::text, jsonb_build_object('aplicados', n, 'omitidos', omitidos));
  return jsonb_build_object('aplicados', n, 'omitidos', omitidos);
end $$;

create or replace function public.rechazar_carga(p_carga uuid, p_nota text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'Solo el administrador CORE puede rechazar cargas.'; end if;
  update public.cargas_pendientes set estado = 'rechazada', revisado_por = auth.uid(), revisado = now(), nota = p_nota
  where id = p_carga and estado = 'pendiente';
  insert into public.bitacora (grupo_id, accion, tabla, registro, despues)
  select grupo_id, 'rechazar_carga', 'cargas_pendientes', p_carga::text, jsonb_build_object('nota', p_nota)
  from public.cargas_pendientes where id = p_carga;
end $$;

revoke execute on function public.cargas_lista(text), public.carga_detalle(uuid),
  public.aprobar_carga(uuid, boolean), public.rechazar_carga(uuid, text), public.carga_rango(text, jsonb) from anon, public;
grant execute on function public.cargas_lista(text), public.carga_detalle(uuid),
  public.aprobar_carga(uuid, boolean), public.rechazar_carga(uuid, text) to authenticated;
