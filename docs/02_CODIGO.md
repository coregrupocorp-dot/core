# 02 · Código

Repositorio: **github.com/coregrupocorp-dot/core** (privado, rama `main`).

## Estructura
```
app/                     Lo que se publica en Netlify
  index.html             Toda la interfaz (~415 KB): HTML + CSS + JS en un solo archivo
  supa.js                Capa Supabase: login, roles, permisos, adaptador de datos, administración
supabase/
  001_base.sql           Esquema base: grupos, perfiles, asignaciones, registros, storage, RLS v1
  002_autorizaciones.sql Maestro de autorizaciones: módulos, permisos, empresas por usuario, RLS v2
  functions/usuarios/    Edge Function: crear/invitar usuarios (solo admin)
  functions/sire/        Edge Function: conexión con el SIRE de SUNAT (solo admin)
ingesta/                 Python: convierte archivos del Drive (SIRE, PDT 621, bancos) en un JSON importable
tools/verificar.py       Control previo a publicar: sin RUC reales ni secretos en el código
docs/                    Esta documentación
.github/workflows/deploy.yml  Publicación automática
netlify.toml             Carpeta publicada (app) y cabeceras de seguridad
```

## Cómo está hecho el frontend
- **Sin framework ni compilación.** `index.html` tiene tres bloques `<script>`; se edita directamente. Para probar en local: `python3 -m http.server` dentro de `app/` (el login funcionará contra Supabase real).
- Origen: nació como prototipo dentro de Claude ("Core Version 1") que usaba una interfaz `window.claude.use('db'|'assets'|'downloads'|'sample')`. **`supa.js` implementa esa misma interfaz sobre Supabase**, por eso `index.html` casi no cambió al migrar.
- Piezas principales de `index.html`:
  - `COLS`: lista de 35 colecciones que se cargan (ver 06).
  - `NAV`: menú (secciones y módulos). El `id` de cada módulo coincide con la tabla `modulos` de la base.
  - `V`: objeto con una función por vista/módulo (`V.tesoreria`, `V.sunat`, …) que devuelve HTML.
  - `F`: definición de formularios por colección (campos, tipos, opciones). `openForm(col, obj)` abre el panel de edición.
  - `ACT`: acciones de botones (`data-act`).
  - `st`: estado global (vista actual, empresa, mes, filtros). `render()` redibuja todo.
  - `compose()`: une los datos de las colecciones con los valores por defecto.
  - `BASE`: plantilla del plan de ruta (fases, actividades, KPIs). El contenido propio de cada cliente se guarda en la colección `base` (doc `plan`) y `supa.js` lo aplica al cargar.
- `supa.js` (funciones clave): `login`, `entrar/entrar2` (perfil y grupos), `cargarAcceso` (permisos), `puede(modulo, accion)`, `permisosUI` (filtra menú, solo lectura, menú contraíble), `barra` (menú de usuario), `usuarios`/`matriz` (maestro de autorizaciones), `importar`, `paginaSire`, adaptador `db` (carga paginada de 1000 en 1000 y tiempo real), `assets` (Storage), `downloads`.
- Librería externa única: `@supabase/supabase-js@2.118.0` desde jsDelivr. Las versiones anteriores a 2.5x no aceptan las llaves `sb_publishable_`.

## Publicar
1. `git push` a `main` (o merge de un Pull Request).
2. GitHub Actions: verifica que no haya datos/secretos (`tools/verificar.py`), que Supabase responda y publica `app/` en Netlify (~1 minuto).
3. Recargar con Ctrl+F5.

Para cambios grandes: rama + Pull Request. No hay entorno de pruebas separado (ver 08).

## Historial relevante
- El historial de Git anterior al 13/11/2026 contiene un script retirado (`tools/construir.py`) con nombres y RUC del cliente usados como lista de control. No contiene datos financieros. Si el repo se abre a terceros, conviene limpiar el historial.
