# CORE · Reglas para Claude Code

Plataforma de gestión de CORE para pymes peruanas (finanzas, tributos, legal y operaciones).
Antes de cambiar algo, lee `docs/00_LEEME.md` y `docs/08_PENDIENTES.md`. El contexto de negocio está en el proyecto "CORE PLATAFORMA" de Claude (`claude/CONTEXTO_CORE.md`).

## Regla principal: siempre esperar confirmación
- **Nada se aplica sin la confirmación explícita de Flor Mio (responsable funcional):** ni push a `main`, ni merge, ni cambios en Supabase (SQL, migraciones, Edge Functions, secretos), ni cambios en Netlify.
- Las consultas de solo lectura (leer código, ver la estructura, revisar alertas) sí se hacen sin preguntar.
- Antes de pedir confirmación, se muestra qué cambia, por qué y cómo revertirlo.

## Flujo de trabajo (simple, acordado con Flor)
1. Antes de empezar: traer la última versión de GitHub para no pisar el trabajo de otra persona.
2. Proponer el cambio por el chat en lenguaje sencillo: qué cambia, qué verán los usuarios y cómo se revierte.
3. Esperar el "sí" de Flor. Recién entonces hacer el cambio, probarlo y correr `python3 tools/verificar.py`.
4. Publicar: push a `main`. Ojo: se publica en producción en ~1 minuto.
5. Al cerrar la sesión: actualizar `docs/` si cambió algo y avisar qué hay que actualizar en `CONTEXTO_CORE.md`.

## Datos y secretos (no negociable)
- Ningún dato de clientes en el repositorio: ni RUC reales, ni montos, ni nombres de trabajadores, ni JSON, PDF o Excel de clientes. Lo bloquean `.gitignore` y `tools/verificar.py`: no desactivarlos.
- Ninguna contraseña, token, clave SOL ni la llave `service_role` en código, documentos o chats. Van en Secrets de Supabase o de GitHub.
- La llave publicable `sb_publishable_…` de `app/supa.js` es pública por diseño.
- Datos personales: Ley 29733.

## Base de datos (Supabase, proyecto `core`, sa-east-1)
- Los cambios van en un script nuevo numerado `supabase/00N_<tema>.sql`, que se puede volver a correr. Nunca se edita un script ya aplicado.
- Todo lo que exista en Supabase debe existir también en el repositorio: tablas, funciones y Edge Functions. Nada se crea solo desde el panel.
- La seguridad real está en RLS, no en la pantalla. Toda tabla nueva lleva RLS y políticas, y se revisan las alertas de seguridad después de cada cambio.
- Toda función `security definer` lleva `set search_path = public` y se le quita `execute` al rol `anon` si no es pública.

## Código
- `app/index.html` (interfaz) y `app/supa.js` (login, roles, permisos, datos). Sin compilación ni framework.
- `NAV` define el menú. El `id` de cada módulo debe coincidir con la tabla `modulos`.
- Proteger la propiedad intelectual: la metodología y los cálculos de valor no se escriben en la página si pueden vivir en el servidor (ver `007_metodologia_privada.sql`).
- Textos de la interfaz en español peruano, claros, sin jerga técnica.
- Probar con "Ver como" en cada rol (Gerente cliente y Colaborador cliente) antes de proponer un cambio de permisos o de menú.
