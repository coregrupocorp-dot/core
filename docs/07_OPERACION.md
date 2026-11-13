# 07 · Operación

## Tareas frecuentes
| Tarea | Cómo |
| --- | --- |
| Publicar un cambio | Push a `main` → GitHub Actions → Netlify (~1 min). Ver la corrida en GitHub → Actions |
| Importar datos | Plataforma → Administración CORE → Importar datos → elegir JSON de `00_CORE_SYNC` |
| Crear usuario | Administración CORE → Usuarios y permisos → Nuevo usuario |
| Nuevo cliente/empresa | Administración CORE → Clientes y empresas |
| Probar SUNAT | Administración CORE → Conexión SUNAT → Probar conexión |
| Cambio de base de datos | Nuevo script `00N_….sql` en `supabase/`, correr en SQL Editor, commit |
| Ejecutar un agente fuera de horario | Claude → tareas programadas → ejecutar |

## Vencimientos de credenciales
| Credencial | Dónde vive | Vence | Qué hacer |
| --- | --- | --- | --- |
| `NETLIFY_AUTH_TOKEN` | GitHub → Settings → Secrets | 10/02/2027 (token de 90 días) | Crear uno nuevo en Netlify → User settings → Applications y reemplazar el secreto antes de esa fecha |
| Credencial SIRE de cada RUC | Supabase → Secrets | Sin vencimiento conocido; se invalida si alguien regenera la clave en SUNAT | Copiar la nueva y reemplazar `SIRE_<RUC>_SECRET` |
| Clave SOL de usuarios secundarios | Supabase → Secrets | Cuando se cambie en SUNAT | Reemplazar `SIRE_<RUC>_CLAVE` |

## Diagnóstico rápido
| Síntoma | Causa probable |
| --- | --- |
| "No hay conexión… Failed to fetch" al ingresar | Dirección de Supabase mal escrita o proyecto pausado (el plan gratuito pausa proyectos inactivos) |
| Se queda "Ingresando…" | Error al cargar el perfil; ahora se muestra el motivo |
| "No responde la función …" | La Edge Function no existe con ese nombre exacto |
| "cliente no autorizado" (SIRE) | Credencial que no es de Gestión SIRE, clave mal copiada o usuario distinto |
| La publicación falla en "Verificar que no haya datos" | Se coló un RUC real o un secreto en el código |
| Un usuario no ve datos | Falta asignación de grupo/empresas o permisos de módulo |
