-- =====================================================================
-- CORE · Base de datos v8 · Diagnóstico CORE 360° (landing pública de captación)
--  Ya aplicado en Supabase (creado el ~21/11/2026 como "003_diagnostico.sql", fuera del repositorio).
--  Este script lo documenta tal como está en la base, reconstruido el 24/11/2026. Se puede volver a correr.
--  Lo usa solo la Edge Function `diagnostico` (con la llave secreta). Nadie del navegador lee estas tablas:
--  por eso tienen RLS activo y ninguna política (bloqueo total para anon y authenticated).
-- =====================================================================

-- Caché de datos públicos de SUNAT por RUC (30 días; 1 día si el dato es parcial)
create table if not exists public.diag_ruc_cache (
  ruc        text primary key,
  data       jsonb not null,
  consultado timestamptz not null default now()
);

-- Prospectos que completan el diagnóstico (Ley 29733: solo con consentimiento)
create table if not exists public.diag_leads (
  id             uuid primary key default gen_random_uuid(),
  creado         timestamptz not null default now(),
  estado         text not null default 'nuevo',
  origen         text,
  campana        text,
  ruc            text,
  razon_social   text,
  nombre         text,
  empresa        text,
  whatsapp       text,
  email          text,
  cargo          text,
  contabilidad   text,
  consentimiento boolean not null default false,
  indice         integer,
  libertad       numeric,
  ruta           text,
  respuestas     jsonb,
  resultado      jsonb,
  sunat          jsonb,
  duracion_seg   integer,
  ip_hash        text
);
create index if not exists diag_leads_creado_idx on public.diag_leads (creado desc);
create index if not exists diag_leads_ruc_idx    on public.diag_leads (ruc);
create index if not exists diag_leads_ip_idx     on public.diag_leads (ip_hash, creado);

-- Documentos que sube el prospecto (bucket privado diag-documentos)
create table if not exists public.diag_documentos (
  id      uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.diag_leads (id) on delete cascade,
  path    text not null,
  nombre  text,
  creado  timestamptz not null default now()
);

-- Contador diario de consultas nuevas a los proveedores de datos de SUNAT
create table if not exists public.diag_uso (
  dia       date primary key,
  consultas integer not null default 0
);

alter table public.diag_ruc_cache  enable row level security;
alter table public.diag_leads      enable row level security;
alter table public.diag_documentos enable row level security;
alter table public.diag_uso        enable row level security;

create or replace function public.diag_contar(p_dia date) returns integer
language sql security definer set search_path = public as $$
  insert into public.diag_uso (dia, consultas) values (p_dia, 1)
  on conflict (dia) do update set consultas = public.diag_uso.consultas + 1
  returning consultas;
$$;
revoke execute on function public.diag_contar(date) from public, anon, authenticated;
grant execute on function public.diag_contar(date) to service_role;

-- Bucket privado: PDF, Excel o imagen, máximo 10 MB
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('diag-documentos', 'diag-documentos', false, 10485760,
        array['application/pdf', 'application/vnd.ms-excel',
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;
