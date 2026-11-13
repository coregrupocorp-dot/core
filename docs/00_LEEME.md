# CORE · Plataforma de gestión · Traspaso técnico

Actualizado: 13/11/2026 · Responsable funcional: Flor Mio (CORE)

CORE es una plataforma web para que la consultora CORE gestione las finanzas, tributos, operaciones y temas legales de sus clientes (pymes peruanas), y para que cada cliente vea su propia información. El primer cliente es **Grupo Graos** (3 RUC del sector avícola).

## Por dónde empezar (primer día)
1. Leer este archivo y **01_ARQUITECTURA** (15 min).
2. Pedir acceso a: GitHub (repo `coregrupocorp-dot/core`), Supabase (proyecto `core`), Netlify (sitio `core-gestion`). Ver **09_ACCESOS**.
3. Clonar el repo y abrir `app/index.html` y `app/supa.js`. No hay paso de compilación.
4. Entrar a https://core-gestion.netlify.app con un usuario de prueba (lo crea la administradora).
5. Leer **08_PENDIENTES** antes de proponer cambios: ahí está lo que falta y la deuda técnica conocida.

## Índice
| Archivo | Qué contiene |
| --- | --- |
| 01_ARQUITECTURA | Componentes, cómo se conectan y por qué se eligió así |
| 02_CODIGO | Estructura del repo, cómo está hecho el frontend y cómo publicar |
| 03_BASE_DE_DATOS | Tablas, reglas de seguridad (RLS), funciones y scripts SQL |
| 04_USUARIOS_Y_PERMISOS | Roles, empresas por usuario, permisos por módulo, vistas |
| 05_INTEGRACIONES | Funciones del servidor, SUNAT SIRE, Gmail, Drive y agentes |
| 06_DATOS_Y_MIGRACION | Colecciones, formato de importación, ingesta desde Drive |
| 07_OPERACION | Publicar, importar, renovar tokens, diagnosticar fallas |
| 08_PENDIENTES | Hoja de ruta, dominio/hosting, deuda técnica y riesgos |
| 09_ACCESOS | Cuentas, dueños y cómo dar acceso (sin contraseñas) |
| 10_SEGURIDAD | Reglas de datos personales y secretos |

## Reglas de oro
- **El código vive en GitHub.** El Drive solo guarda documentación y una copia de referencia.
- **Ningún dato de clientes va al repositorio** (ni JSON, ni PDF, ni Excel). El `.gitignore` y `tools/construir.py` lo impiden; no los desactives.
- **Ninguna contraseña, token o clave va en documentos, chats ni código.** Se comparten por un gestor de contraseñas y se guardan en Secrets de Supabase o de GitHub.
- Todo `push` a `main` se publica solo en producción. Para cambios grandes, trabajar en una rama y abrir un Pull Request.
