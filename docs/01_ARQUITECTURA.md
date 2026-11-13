# 01 · Arquitectura

![Arquitectura](img/arquitectura.png)

## Componentes
| Pieza | Servicio | Para qué | Dónde se configura |
| --- | --- | --- | --- |
| Frontend | Netlify, sitio `core-gestion` (https://core-gestion.netlify.app) | Sirve `app/` como sitio estático: `index.html` (toda la interfaz) y `supa.js` (login, roles y acceso a datos) | `netlify.toml`, panel de Netlify |
| Publicación | GitHub Actions (`.github/workflows/deploy.yml`) | Cada push a `main` verifica que Supabase responda y publica en Netlify | Secrets del repo: `NETLIFY_AUTH_TOKEN`, `NETLIFY_SITE_ID` |
| Autenticación | Supabase Auth | Ingreso con correo y contraseña o enlace mágico. Registro público **desactivado**: solo CORE crea usuarios | Supabase → Authentication |
| Base de datos | Supabase Postgres (región sa-east-1, São Paulo) | Una tabla genérica `registros` (documentos JSON por cliente y colección) + tablas de control de acceso. Seguridad por filas (RLS) | `supabase/001_base.sql`, `supabase/002_autorizaciones.sql` |
| Archivos | Supabase Storage, bucket privado `archivos` | Adjuntos; ruta `grupo/fecha/ts-nombre`; se abren con URL firmada de 5 minutos | `001_base.sql` |
| Funciones del servidor | Supabase Edge Functions `usuarios` y `sire` | Operaciones que necesitan la llave secreta: crear usuarios y conectarse al SIRE de SUNAT | `supabase/functions/*` + Secrets |
| Agentes | Tareas programadas de Claude (cuenta CORE) | Vigía SUNAT (lee avisos del Gmail) y Sincronizador (lee el Drive). Dejan archivos de actualización en Drive `00_CORE_SYNC` | Claude → tareas programadas |
| Fuentes | Google Drive `01_CLIENTES/<NN>_<RUC>_<sigla>/`, Gmail de CORE, SUNAT | Documentos que sube el cliente/equipo, avisos electrónicos, API SIRE | — |

## Decisiones de diseño (y por qué)
1. **Una sola tabla `registros` con JSON** en vez de una tabla por entidad. Motivo: el prototipo usaba una base de documentos (colecciones). Se migró sin reescribir los ~35 módulos. Costo: no hay integridad referencial ni índices por campo; los cálculos se hacen en el navegador.
2. **Seguridad en el servidor (RLS)**, no en la pantalla. El navegador solo recibe filas permitidas por grupo, empresa y módulo (ver 03 y 04). La interfaz oculta botones, pero el bloqueo real lo hace Postgres.
3. **Sin backend propio.** Netlify sirve archivos estáticos; lo que necesita secretos va en Edge Functions. Menos piezas que mantener.
4. **Agentes que escriben archivos, no la base.** Los agentes no tienen credenciales de Supabase; generan un JSON que una persona importa. Es más lento pero nadie guarda llaves en un agente y siempre hay una revisión humana.
5. **Supabase en São Paulo** por latencia desde Perú.

## Flujo típico de datos
1. El cliente o el equipo sube estados de cuenta, SIRE y PDT al Drive del RUC.
2. El Sincronizador (lun y jue 18:47) los lee, valida (RUC, ventas vs compras, saldos, PDT vs SIRE) y deja `CORE_actualizacion_<fecha>.json` + reporte en `00_CORE_SYNC`.
3. La administradora entra a **Administración CORE → Importar datos** y carga el archivo. El importador hace `upsert` por lotes de 500 (no duplica).
4. Los usuarios ven la información en tiempo real (Supabase Realtime filtrado por grupo).
