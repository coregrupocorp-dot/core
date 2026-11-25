-- =====================================================================
-- CORE · Base de datos v10 · Contabilidad automática (aplicado el 25/11/2026)
--  Agrega tablas propias para la contabilidad. No modifica ni borra nada de lo existente:
--  la plataforma actual sigue leyendo la tabla "registros" como hoy.
--
--  Qué agrega:
--   - Maestros: terceros (clientes y proveedores en un solo registro), centros_costo, plan_cuentas.
--   - Entradas: documentos (SIRE, planilla, liquidaciones, activos…), movimientos_banco.
--   - Motor: reglas_contables, sugerencias_ia (propuestas que no tocan los libros), observaciones.
--   - Contabilidad: asientos, asiento_lineas, periodos (abierto/cerrado con huella).
--   - Control: bitacora (quién hizo qué y cuándo).
--   - perfiles.aprueba_cierre: el permiso "Finanzas CORE" para aprobar y reabrir cierres.
--
--  Seguridad:
--   - RLS en todas las tablas. Ver: las mismas reglas de empresa, plan y permiso que "registros"
--     (colecciones existentes: asientos, pcge, comp, movs, terceros, ccs).
--   - Escribir: solo Administrador CORE y Equipo CORE con área Finanzas asignado al cliente.
--     El motor automático escribe desde el servidor (service_role), nunca desde el navegador.
--   - Reglas, sugerencias, observaciones y bitácora: solo Equipo CORE de Finanzas y Administrador.
--   - Un asiento "contabilizado" debe cuadrar (debe = haber); la base lo rechaza si no.
--   - Un mes cerrado no admite asientos nuevos ni cambios. Cerrar y reabrir solo con
--     cerrar_periodo / reabrir_periodo (Finanzas CORE o Administrador), y queda en la bitácora.
--   - La IA nunca escribe asientos: solo filas en sugerencias_ia.
--
--  Cómo se revierte (borra solo lo que agrega este script; los datos de "registros" no se tocan):
--   drop table if exists public.bitacora, public.asiento_lineas, public.asientos, public.observaciones,
--     public.sugerencias_ia, public.reglas_contables, public.movimientos_banco, public.documentos,
--     public.periodos, public.plan_cuentas, public.centros_costo, public.terceros cascade;
--   drop function if exists public.es_core_finanzas(text), public.puede_cerrar(text), public.grupos_core_finanzas(),
--     public.cerrar_periodo(text,text,int,int),
--     public.reabrir_periodo(text,text,int,int,text), public.verifica_cuadre(), public.bloquea_cerrado(),
--     public.registra_bitacora() cascade;
--   alter table public.perfiles drop column if exists aprueba_cierre;
--
-- Pegar completo en Supabase → SQL Editor → Run. Se puede volver a correr. Requiere 001 a 009.
-- =====================================================================

-- ---------- Permiso "Finanzas CORE" ----------
alter table public.perfiles add column if not exists aprueba_cierre boolean not null default false;

-- ---------- Funciones de apoyo ----------
-- ¿Es Administrador, o Equipo CORE con área Finanzas asignado a este cliente?
create or replace function public.es_core_finanzas(g text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.mi_rol() = 'admin_core'
      or (public.mi_rol() = 'equipo_core' and public.asignado(g)
          and exists (select 1 from perfiles p where p.id = auth.uid() and p.activo
                      and (p.todas_areas or 'finanzas' = any(p.areas))))
$$;

-- ¿Puede aprobar o reabrir el cierre? Administrador, o Equipo CORE de Finanzas con permiso de cierre.
create or replace function public.puede_cerrar(g text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.mi_rol() = 'admin_core'
      or (public.es_core_finanzas(g)
          and exists (select 1 from perfiles p where p.id = auth.uid() and p.aprueba_cierre))
$$;

-- Clientes donde el usuario es Administrador o Equipo CORE de Finanzas (se calcula una vez por consulta).
create or replace function public.grupos_core_finanzas() returns text[]
language sql stable security definer set search_path = public as $$
  select case
    when public.mi_rol() = 'admin_core' then (select coalesce(array_agg(id), '{}') from grupos)
    when public.mi_rol() = 'equipo_core' and exists (select 1 from perfiles p where p.id = auth.uid() and p.activo
                                                    and (p.todas_areas or 'finanzas' = any(p.areas)))
      then (select coalesce(array_agg(a.grupo_id), '{}') from asignaciones a where a.usuario_id = auth.uid())
    else '{}'::text[] end
$$;

-- ---------- Maestros ----------
create table if not exists public.terceros (
  id             uuid primary key default gen_random_uuid(),
  grupo_id       text not null references public.grupos(id) on delete cascade,
  empresa        text not null,                          -- id de la empresa (registro 'cfg' del cliente)
  tipo_doc       text not null default '6',              -- 6 = RUC, 1 = DNI, 4 = carné de extranjería…
  num_doc        text not null,
  razon_social   text not null,
  es_cliente     boolean not null default false,
  es_proveedor   boolean not null default false,
  estado_sunat   text,                                   -- ACTIVO, BAJA DE OFICIO…
  condicion_sunat text,                                  -- HABIDO, NO HABIDO…
  validado_en    timestamptz,
  cuenta_cobrar  text,
  cuenta_pagar   text,
  costo          text check (costo in ('fijo','variable')),
  creado         timestamptz not null default now(),
  unique (grupo_id, empresa, tipo_doc, num_doc)
);

create table if not exists public.centros_costo (
  grupo_id  text not null references public.grupos(id) on delete cascade,
  empresa   text not null,
  codigo    text not null,
  nombre    text not null,
  activo    boolean not null default true,
  primary key (grupo_id, empresa, codigo)
);

create table if not exists public.plan_cuentas (
  grupo_id      text not null references public.grupos(id) on delete cascade,
  empresa       text not null,
  codigo        text not null check (codigo ~ '^[0-9]{2,8}$'),
  nombre        text not null,
  naturaleza    text not null check (naturaleza in ('deudora','acreedora')),
  nivel         smallint not null,
  movimiento    boolean not null default true,          -- false = cuenta de agrupación
  destino_debe  text,
  destino_haber text,
  activa        boolean not null default true,
  primary key (grupo_id, empresa, codigo)
);

-- ---------- Periodos ----------
create table if not exists public.periodos (
  grupo_id     text not null references public.grupos(id) on delete cascade,
  empresa      text not null,
  anio         smallint not null,
  mes          smallint not null check (mes between 0 and 13),   -- 0 apertura, 13 cierre del ejercicio
  modulo       text not null default 'contabilidad',
  estado       text not null default 'abierto' check (estado in ('abierto','cerrado')),
  cerrado_por  uuid references public.perfiles(id),
  cerrado_en   timestamptz,
  huella       text,
  primary key (grupo_id, empresa, anio, mes, modulo)
);

-- ---------- Entradas ----------
create table if not exists public.documentos (
  id           uuid primary key default gen_random_uuid(),
  grupo_id     text not null references public.grupos(id) on delete cascade,
  empresa      text not null,
  origen       text not null check (origen in ('sire_ventas','sire_compras','planilla','liquidacion','activo','almacen','banco','manual','importado')),
  tipo_cp      text,                                     -- 01 factura, 03 boleta, 02 recibo por honorarios…
  serie        text,
  numero       text,
  fecha        date not null,
  tercero_id   uuid references public.terceros(id),
  moneda       text not null default 'PEN' check (moneda in ('PEN','USD')),
  tipo_cambio  numeric(10,4),
  base         numeric(14,2) not null default 0,
  igv          numeric(14,2) not null default 0,
  no_gravado   numeric(14,2) not null default 0,
  total        numeric(14,2) not null default 0,
  estado_sunat text,                                     -- aceptado, anulado, no habido…
  sustento     text,                                     -- ruta del archivo en Storage
  datos        jsonb not null default '{}'::jsonb,       -- fila original tal como llegó
  estado       text not null default 'pendiente' check (estado in ('pendiente','contabilizado','observado','anulado')),
  creado       timestamptz not null default now()
);
create unique index if not exists documentos_unico on public.documentos(grupo_id, empresa, origen, coalesce(tipo_cp,''), coalesce(serie,''), coalesce(numero,''), coalesce(tercero_id::text,''))
  where origen in ('sire_ventas','sire_compras');
create index if not exists documentos_periodo on public.documentos(grupo_id, empresa, fecha);

create table if not exists public.movimientos_banco (
  id           uuid primary key default gen_random_uuid(),
  grupo_id     text not null references public.grupos(id) on delete cascade,
  empresa      text not null,
  cuenta       text not null,                            -- cuenta contable del banco (ej. 1041)
  fecha        date not null,
  glosa        text not null default '',
  operacion    text,
  monto        numeric(14,2) not null,                   -- positivo = abono, negativo = cargo
  documento_id uuid references public.documentos(id),
  estado       text not null default 'pendiente' check (estado in ('pendiente','conciliado','observado')),
  creado       timestamptz not null default now()
);
create index if not exists movbanco_periodo on public.movimientos_banco(grupo_id, empresa, fecha);

-- ---------- Motor ----------
create table if not exists public.reglas_contables (
  id         uuid primary key default gen_random_uuid(),
  grupo_id   text references public.grupos(id) on delete cascade,   -- null = regla base para todos
  empresa    text,
  codigo     text not null,
  nombre     text not null,
  condicion  jsonb not null,                             -- {origen, tipo_cp, tercero, glosa…}
  plantilla  jsonb not null,                             -- líneas: [{cuenta, lado, importe: 'base'|'igv'|'total'…}]
  prioridad  smallint not null default 100,
  tipo       text not null default 'base' check (tipo in ('base','aprendida')),
  activa     boolean not null default true,
  creada_por uuid references public.perfiles(id),
  creada_en  timestamptz not null default now()
);

create table if not exists public.sugerencias_ia (
  id             uuid primary key default gen_random_uuid(),
  grupo_id       text not null references public.grupos(id) on delete cascade,
  empresa        text not null,
  documento_id   uuid references public.documentos(id) on delete cascade,
  movimiento_id  uuid references public.movimientos_banco(id) on delete cascade,
  propuesta      jsonb not null,                         -- asiento propuesto
  confianza      numeric(5,2) not null check (confianza between 0 and 100),
  razon          text not null,
  modelo         text,
  estado         text not null default 'pendiente' check (estado in ('pendiente','confirmada','cambiada','descartada')),
  resuelta_por   uuid references public.perfiles(id),
  resuelta_en    timestamptz,
  creado         timestamptz not null default now()
);

create table if not exists public.observaciones (
  id            uuid primary key default gen_random_uuid(),
  grupo_id      text not null references public.grupos(id) on delete cascade,
  empresa       text not null,
  anio          smallint not null,
  mes           smallint not null,
  documento_id  uuid references public.documentos(id) on delete cascade,
  movimiento_id uuid references public.movimientos_banco(id) on delete cascade,
  asiento_id    uuid,
  tipo          text not null,
  mensaje       text not null,
  gravedad      text not null default 'revisar' check (gravedad in ('revisar','critico')),
  estado        text not null default 'pendiente' check (estado in ('pendiente','resuelta')),
  resuelta_por  uuid references public.perfiles(id),
  resuelta_en   timestamptz,
  creado        timestamptz not null default now()
);

-- ---------- Contabilidad ----------
create table if not exists public.asientos (
  id            uuid primary key default gen_random_uuid(),
  grupo_id      text not null references public.grupos(id) on delete cascade,
  empresa       text not null,
  anio          smallint not null,
  mes           smallint not null check (mes between 0 and 13),
  fecha         date not null,
  cuo           text not null,                           -- código único de operación (correlativo)
  glosa         text not null,
  origen        text not null check (origen in ('regla','ia_confirmada','manual','apertura','cierre')),
  regla_id      uuid references public.reglas_contables(id),
  documento_id  uuid references public.documentos(id),
  movimiento_id uuid references public.movimientos_banco(id),
  estado        text not null default 'borrador' check (estado in ('borrador','contabilizado','anulado')),
  creado_por    uuid default auth.uid(),
  creado_en     timestamptz not null default now(),
  aprobado_por  uuid references public.perfiles(id),
  unique (grupo_id, empresa, anio, mes, cuo)
);
create index if not exists asientos_periodo on public.asientos(grupo_id, empresa, anio, mes);

create table if not exists public.asiento_lineas (
  id            uuid primary key default gen_random_uuid(),
  asiento_id    uuid not null references public.asientos(id) on delete cascade,
  grupo_id      text not null,
  empresa       text not null,
  orden         smallint not null default 1,
  cuenta        text not null,
  debe          numeric(14,2) not null default 0 check (debe >= 0),
  haber         numeric(14,2) not null default 0 check (haber >= 0),
  debe_me       numeric(14,2) not null default 0,
  haber_me      numeric(14,2) not null default 0,
  tercero_id    uuid references public.terceros(id),
  centro_costo  text,
  glosa         text,
  check (not (debe > 0 and haber > 0))
);
create index if not exists lineas_asiento on public.asiento_lineas(asiento_id);
create index if not exists lineas_cuenta on public.asiento_lineas(grupo_id, empresa, cuenta);
alter table public.observaciones drop constraint if exists observaciones_asiento_fk;
alter table public.observaciones add constraint observaciones_asiento_fk foreign key (asiento_id) references public.asientos(id) on delete cascade;

-- ---------- Control ----------
create table if not exists public.bitacora (
  id        bigint generated always as identity primary key,
  grupo_id  text,
  empresa   text,
  usuario   uuid default auth.uid(),
  accion    text not null,
  tabla     text not null,
  registro  text,
  antes     jsonb,
  despues   jsonb,
  fecha     timestamptz not null default now()
);
create index if not exists bitacora_grupo on public.bitacora(grupo_id, empresa, fecha);

-- ---------- Reglas de integridad ----------
-- 1) Un asiento contabilizado debe cuadrar. Se revisa al terminar la transacción (cabecera + líneas).
create or replace function public.verifica_cuadre() returns trigger
language plpgsql security definer set search_path = public as $$
declare a uuid; est text; d numeric; h numeric; n int;
begin
  if tg_table_name = 'asientos' then
    if tg_op = 'DELETE' then a := old.id; else a := new.id; end if;
  else
    if tg_op = 'DELETE' then a := old.asiento_id; else a := new.asiento_id; end if;
  end if;
  select estado into est from asientos where id = a;
  if est is distinct from 'contabilizado' then return null; end if;
  select coalesce(sum(debe),0), coalesce(sum(haber),0), count(*) into d, h, n from asiento_lineas where asiento_id = a;
  if n < 2 or d <> h or d = 0 then
    raise exception 'El asiento % no cuadra: debe % y haber % (% líneas).', a, d, h, n;
  end if;
  return null;
end $$;
drop trigger if exists cuadre_asiento on public.asientos;
create constraint trigger cuadre_asiento after insert or update on public.asientos
  deferrable initially deferred for each row execute function public.verifica_cuadre();
drop trigger if exists cuadre_lineas on public.asiento_lineas;
create constraint trigger cuadre_lineas after insert or update or delete on public.asiento_lineas
  deferrable initially deferred for each row execute function public.verifica_cuadre();

-- 2) Un mes cerrado no admite cambios en sus asientos ni en sus líneas.
create or replace function public.bloquea_cerrado() returns trigger
language plpgsql security definer set search_path = public as $$
declare g text; e text; y int; m int;
begin
  if tg_table_name = 'asientos' then
    if tg_op = 'DELETE' then g := old.grupo_id; e := old.empresa; y := old.anio; m := old.mes;
    else g := new.grupo_id; e := new.empresa; y := new.anio; m := new.mes; end if;
    if tg_op = 'UPDATE' and (old.anio, old.mes) is distinct from (new.anio, new.mes)
       and exists (select 1 from periodos p where p.grupo_id = g and p.empresa = e and p.anio = old.anio and p.mes = old.mes
                   and p.modulo = 'contabilidad' and p.estado = 'cerrado') then
      raise exception 'No se puede mover un asiento fuera de un periodo cerrado.';
    end if;
  else
    select a.grupo_id, a.empresa, a.anio, a.mes into g, e, y, m from asientos a
     where a.id = case when tg_op = 'DELETE' then old.asiento_id else new.asiento_id end;
  end if;
  if exists (select 1 from periodos p where p.grupo_id = g and p.empresa = e and p.anio = y and p.mes = m
             and p.modulo = 'contabilidad' and p.estado = 'cerrado') then
    raise exception 'El periodo %-% está cerrado: no admite cambios. Reabrirlo requiere Finanzas CORE.', y, lpad(m::text, 2, '0');
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists cerrado_asientos on public.asientos;
create trigger cerrado_asientos before insert or update or delete on public.asientos
  for each row execute function public.bloquea_cerrado();
drop trigger if exists cerrado_lineas on public.asiento_lineas;
create trigger cerrado_lineas before insert or update or delete on public.asiento_lineas
  for each row execute function public.bloquea_cerrado();

-- 3) Bitácora de cambios en asientos, reglas y observaciones.
create or replace function public.registra_bitacora() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into bitacora(grupo_id, empresa, accion, tabla, registro, antes, despues)
  values (coalesce(new.grupo_id, old.grupo_id), coalesce(new.empresa, old.empresa), lower(tg_op), tg_table_name,
          coalesce(new.id, old.id)::text,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
drop trigger if exists bit_asientos on public.asientos;
create trigger bit_asientos after insert or update or delete on public.asientos for each row execute function public.registra_bitacora();
drop trigger if exists bit_reglas on public.reglas_contables;
create trigger bit_reglas after insert or update or delete on public.reglas_contables for each row execute function public.registra_bitacora();
drop trigger if exists bit_observaciones on public.observaciones;
create trigger bit_observaciones after update or delete on public.observaciones for each row execute function public.registra_bitacora();

-- ---------- Cierre y reapertura ----------
-- Cierra el mes: exige permiso de cierre, cero pendientes y todos los asientos contabilizados.
-- Sella el mes con una huella encadenada (SHA-256) de sus asientos y la huella del mes anterior.
create or replace function public.cerrar_periodo(p_grupo text, p_emp text, p_anio int, p_mes int) returns text
language plpgsql security definer set search_path = public as $$
declare pend int; borr int; previa text; txt text; h text;
begin
  if not public.puede_cerrar(p_grupo) then raise exception 'Solo Finanzas CORE o el Administrador CORE aprueban el cierre.'; end if;
  select count(*) into pend from observaciones where grupo_id = p_grupo and empresa = p_emp and anio = p_anio and mes = p_mes and estado = 'pendiente';
  select pend + count(*) into pend from sugerencias_ia s join documentos d on d.id = s.documento_id
   where s.grupo_id = p_grupo and s.empresa = p_emp and s.estado = 'pendiente'
     and extract(year from d.fecha) = p_anio and extract(month from d.fecha) = p_mes;
  if pend > 0 then raise exception 'Quedan % pendientes en la bandeja de contabilización.', pend; end if;
  select count(*) into borr from asientos where grupo_id = p_grupo and empresa = p_emp and anio = p_anio and mes = p_mes and estado = 'borrador';
  if borr > 0 then raise exception 'Quedan % asientos en borrador.', borr; end if;
  select huella into previa from periodos where grupo_id = p_grupo and empresa = p_emp and modulo = 'contabilidad'
     and (anio, mes) < (p_anio, p_mes) and estado = 'cerrado' order by anio desc, mes desc limit 1;
  select string_agg(a.cuo || '|' || a.fecha || '|' || l.cuenta || '|' || l.debe || '|' || l.haber, ';' order by a.cuo, l.orden, l.id)
    into txt from asientos a join asiento_lineas l on l.asiento_id = a.id
   where a.grupo_id = p_grupo and a.empresa = p_emp and a.anio = p_anio and a.mes = p_mes and a.estado = 'contabilizado';
  h := encode(sha256(convert_to(coalesce(previa, '') || '#' || coalesce(txt, ''), 'UTF8')), 'hex');
  insert into periodos(grupo_id, empresa, anio, mes, modulo, estado, cerrado_por, cerrado_en, huella)
  values (p_grupo, p_emp, p_anio, p_mes, 'contabilidad', 'cerrado', auth.uid(), now(), h)
  on conflict (grupo_id, empresa, anio, mes, modulo)
  do update set estado = 'cerrado', cerrado_por = auth.uid(), cerrado_en = now(), huella = h;
  insert into bitacora(grupo_id, empresa, accion, tabla, registro, despues)
  values (p_grupo, p_emp, 'cerrar', 'periodos', p_anio || '-' || lpad(p_mes::text, 2, '0'), jsonb_build_object('huella', h));
  return h;
end $$;

-- Reabre un mes cerrado. Exige motivo y queda en la bitácora con la huella que tenía.
create or replace function public.reabrir_periodo(p_grupo text, p_emp text, p_anio int, p_mes int, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare h text;
begin
  if not public.puede_cerrar(p_grupo) then raise exception 'Solo Finanzas CORE o el Administrador CORE reabren un periodo.'; end if;
  if coalesce(length(trim(p_motivo)), 0) < 10 then raise exception 'Indica el motivo de la reapertura.'; end if;
  select huella into h from periodos where grupo_id = p_grupo and empresa = p_emp and anio = p_anio and mes = p_mes and modulo = 'contabilidad';
  update periodos set estado = 'abierto' where grupo_id = p_grupo and empresa = p_emp and anio = p_anio and mes = p_mes and modulo = 'contabilidad';
  insert into bitacora(grupo_id, empresa, accion, tabla, registro, antes, despues)
  values (p_grupo, p_emp, 'reabrir', 'periodos', p_anio || '-' || lpad(p_mes::text, 2, '0'),
          jsonb_build_object('huella', h), jsonb_build_object('motivo', p_motivo));
end $$;

-- ---------- Seguridad por fila (RLS) ----------
do $$
declare t text;
begin
  foreach t in array array['terceros','centros_costo','plan_cuentas','periodos','documentos','movimientos_banco',
                           'reglas_contables','sugerencias_ia','observaciones','asientos','asiento_lineas','bitacora'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_ver', t);
  end loop;
end $$;

-- Ver: mismas reglas de empresa, plan y permiso que "registros". El perfil de acceso se calcula una sola vez por consulta.
create policy terceros_ver on public.terceros for select to authenticated
  using (public.acceso_ok((select public.mi_acceso()), grupo_id, 'terceros', null, jsonb_build_object('emp', empresa), 'ver')
         or grupo_id = any((select public.grupos_core_finanzas())::text[]));
create policy centros_costo_ver on public.centros_costo for select to authenticated
  using (public.acceso_ok((select public.mi_acceso()), grupo_id, 'ccs', null, jsonb_build_object('emp', empresa), 'ver')
         or grupo_id = any((select public.grupos_core_finanzas())::text[]));
create policy plan_cuentas_ver on public.plan_cuentas for select to authenticated
  using (public.acceso_ok((select public.mi_acceso()), grupo_id, 'pcge', null, jsonb_build_object('emp', empresa), 'ver')
         or grupo_id = any((select public.grupos_core_finanzas())::text[]));
create policy periodos_ver on public.periodos for select to authenticated
  using (public.acceso_ok((select public.mi_acceso()), grupo_id, 'asientos', null, jsonb_build_object('emp', empresa), 'ver')
         or grupo_id = any((select public.grupos_core_finanzas())::text[]));
create policy documentos_ver on public.documentos for select to authenticated
  using (public.acceso_ok((select public.mi_acceso()), grupo_id, 'comp', null, jsonb_build_object('emp', empresa), 'ver')
         or grupo_id = any((select public.grupos_core_finanzas())::text[]));
create policy movimientos_banco_ver on public.movimientos_banco for select to authenticated
  using (public.acceso_ok((select public.mi_acceso()), grupo_id, 'movs', null, jsonb_build_object('emp', empresa), 'ver')
         or grupo_id = any((select public.grupos_core_finanzas())::text[]));
create policy asientos_ver on public.asientos for select to authenticated
  using (public.acceso_ok((select public.mi_acceso()), grupo_id, 'asientos', null, jsonb_build_object('emp', empresa), 'ver')
         or grupo_id = any((select public.grupos_core_finanzas())::text[]));
create policy asiento_lineas_ver on public.asiento_lineas for select to authenticated
  using (public.acceso_ok((select public.mi_acceso()), grupo_id, 'asientos', null, jsonb_build_object('emp', empresa), 'ver')
         or grupo_id = any((select public.grupos_core_finanzas())::text[]));
-- Solo CORE: reglas, sugerencias, observaciones y bitácora
create policy reglas_contables_ver on public.reglas_contables for select to authenticated
  using ((grupo_id is null and (select public.mi_rol()) in ('admin_core','equipo_core')) or grupo_id = any((select public.grupos_core_finanzas())::text[]));
create policy sugerencias_ia_ver on public.sugerencias_ia for select to authenticated using (grupo_id = any((select public.grupos_core_finanzas())::text[]));
create policy observaciones_ver on public.observaciones for select to authenticated using (grupo_id = any((select public.grupos_core_finanzas())::text[]));
create policy bitacora_ver on public.bitacora for select to authenticated using (grupo_id = any((select public.grupos_core_finanzas())::text[]));

-- Escribir (crear, cambiar, borrar): Administrador y Equipo CORE de Finanzas.
-- Periodos y bitácora no tienen política de escritura: solo cambian con las funciones de cierre y los disparadores.
-- Sugerencias de IA: CORE solo las resuelve (cambiar estado); las crea el motor desde el servidor.
-- Reglas base (sin cliente): solo el Administrador. Reglas de un cliente: quien puede aprobar cierres.
do $$
declare t text; op text; cond text;
begin
  foreach t in array array['terceros','centros_costo','plan_cuentas','documentos','movimientos_banco','observaciones','asientos','asiento_lineas','sugerencias_ia','reglas_contables'] loop
    cond := case t when 'reglas_contables' then 'case when grupo_id is null then public.es_admin() else public.puede_cerrar(grupo_id) end'
                   else 'grupo_id = any((select public.grupos_core_finanzas())::text[])' end;
    foreach op in array array['insert','update','delete'] loop
      execute format('drop policy if exists %I on public.%I', t || '_' || op, t);
      continue when t = 'sugerencias_ia' and op <> 'update';
      if op = 'insert' then
        execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || '_' || op, t, cond);
      elsif op = 'update' then
        execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || '_' || op, t, cond, cond);
      else
        execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || '_' || op, t, cond);
      end if;
    end loop;
  end loop;
end $$;

-- ---------- Permisos de las funciones (regla 009: nada para anon) ----------
do $$
declare f text;
begin
  foreach f in array array['public.es_core_finanzas(text)', 'public.puede_cerrar(text)', 'public.grupos_core_finanzas()',
                           'public.cerrar_periodo(text,text,int,int)', 'public.reabrir_periodo(text,text,int,int,text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  foreach f in array array['public.verifica_cuadre()', 'public.bloquea_cerrado()', 'public.registra_bitacora()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
