# 05 · Integraciones

## Edge Functions (Supabase → Edge Functions)
| Función | Código | Qué hace | Seguridad |
| --- | --- | --- | --- |
| `usuarios` | `supabase/functions/usuarios/index.ts` | Invita (correo) o crea con contraseña temporal; asigna rol, grupo y empresas. `accion` `clave` / `correo` / `eliminar`: el administrador cambia la contraseña o el correo de un usuario, o lo elimina | Verifica con `es_admin()`; nunca crea `admin_core`; usa la llave secreta del entorno |
| `sire` | `supabase/functions/sire/index.ts` | `probar` (lista periodos), `exportar` (pide propuesta → ticket), `estado` (consulta ticket), `descargar` (zip en base64) | Solo admin; credenciales en Secrets; nunca devuelve token ni credenciales |
| `diagnostico` | `supabase/functions/diagnostico/index.ts` | Landing pública del Diagnóstico CORE 360°: `ruc` (datos públicos de SUNAT vía Decolecta → ApisTED → apis.net.pe, con caché), `lead` (guarda prospecto con consentimiento), `subir` / `doc_ok` (documento privado en el bucket `diag-documentos`). Tablas en `008_diagnostico.sql` | La llaman visitantes sin sesión: "Verify JWT" debe estar **desactivado**. Límite por IP y por día; secrets `DECOLECTA_TOKEN`, `APISTED_API_TOKEN`, `DIAG_ORIGENES`, `DIAG_LIMITE_DIA` |

Desplegar: Edge Functions → Deploy a new function → Via Editor → **escribir el nombre exacto antes de desplegar** (el editor propone uno al azar) → pegar el código → Deploy. "Verify JWT" activado. Para actualizar una función ya creada: abrirla → Code → reemplazar todo el código → Deploy.

## SUNAT · SIRE (API oficial)
- Token: `POST https://api-seguridad.sunat.gob.pe/v1/clientessol/{client_id}/oauth2/token/` con `grant_type=password`, `scope=https://api-sire.sunat.gob.pe`, `client_id`, `client_secret`, `username` = RUC + usuario SOL, `password` = clave SOL.
- Servicios: periodos (`…/rvierce/padron/web/omisos/{140000|080000}/periodos`), propuesta de ventas (`…/rvie/propuesta/web/propuesta/{AAAAMM}/exportapropuesta?codTipoArchivo=0`), propuesta de compras (`…/rce/propuesta/web/propuesta/{AAAAMM}/exportacioncomprobantepropuesta?codTipoArchivo=0&codOrigenEnvio=2`, **sin validar aún**), estado de ticket y descarga (`…/rvierce/gestionprocesosmasivos/web/masivo/…`). La función prueba `api-sire.sunat.gob.pe` y, si da 404, `apisire.sunat.gob.pe`.
- Secrets por RUC: `SIRE_<RUC>_ID`, `SIRE_<RUC>_SECRET`, `SIRE_<RUC>_USUARIO` (usuario secundario, sin RUC), `SIRE_<RUC>_CLAVE`.
- **Lecciones de la puesta en marcha (12/11/2026):**
  1. Las credenciales del SIRE salen de **Empresas → Credenciales de API SUNAT → Gestión Credenciales de API SUNAT** y deben tener la URI **"MIGE RCE y RVIE - SIRE"**. Las de "Consulta de Validez de Comprobante de Pago" son otro tipo y dan "cliente no autorizado".
  2. En Gestión aparece **una sola aplicación por RUC**; se usa esa con un usuario secundario propio.
  3. El usuario secundario necesita: Gestión de Ventas e Ingresos Electrónicos, Gestión de Compras, Reporte de Ventas y Gestión Credenciales de API SUNAT. **No** "Generación de Registros Electrónicos".
  4. Los campos de SUNAT no se pueden copiar: Inspeccionar → Console → `copy($0.value)`.
- Estado: **Noe Graos conectado y probado** (lista periodos). Faltan Jeni y Cerro, la descarga real de la propuesta y validar compras.

## Agentes programados (Claude, cuenta CORE)
| Agente | Id | Horario (Lima) | Lee | Escribe |
| --- | --- | --- | --- | --- |
| Vigía SUNAT · Grupo Graos | `trig_01L1ucxzDDbRDZx6VNWe5YKi` | L–S 7:40 y 15:40 | Gmail CORE (avisos de SUNAT), `00_CORE_SYNC/CORE_expedientes_graos.json` | `00_CORE_SYNC/CORE_alertas_SUNAT_<fecha>.json`, etiqueta Gmail `SUNAT/Procesado` |
| Sincronizador Drive → CORE | `trig_01GVUdwjFZH2ECGMc4k6aKWa` | lun y jue 18:47 | Drive `01_CLIENTES/<RUC>`, `00_CORE_SYNC/CORE_sync_config_graos.json`, repo `ingesta/` | `00_CORE_SYNC/CORE_actualizacion_<fecha>.json` + reporte (respaldo) y una fila en `cargas_pendientes` que se aprueba en Contabilidad › Bandeja (“Aprobar y contabilizar”); actualiza la config |

Ambos notifican al celular de la administradora. No tienen credenciales de Supabase: una persona importa sus archivos.

## Gmail y Avisos Electrónicos
- RUC de Jeni (10718655744) y Noe (10466735600) afiliados a Avisos Electrónicos con `core.grupocorp@gmail.com`. **Falta Cerro.**
- SUNAT no tiene API del buzón SOL: el correo solo avisa; el documento se descarga del buzón.
- Las comunicaciones "informativas" pueden no generar aviso por correo (caso del 13/11/2026).

## Google Drive (cuenta CORE)
- `01_CLIENTES/<NN>_<RUC>_<sigla>/` con subcarpetas 0_ONBOARDING, 1. TESORERIA, 2. CONTABILIDAD, 3. TRIBUTACION, 4. LABORAL, 5. LEGAL, 6. FINANZAS (compartida con el equipo y el cliente).
- `00_CORE_SYNC/` (privada): configuración y salidas de los agentes.
