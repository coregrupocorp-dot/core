# 09 · Accesos (sin contraseñas)

| Servicio | Cuenta dueña | Qué hay ahí | Cómo dar acceso a la programadora |
| --- | --- | --- | --- |
| GitHub `coregrupocorp-dot/core` | Cuenta GitHub de CORE (correo core.grupocorp@gmail.com) | Código y GitHub Actions | Settings → Collaborators → Add people (rol Write). Activar 2FA |
| Netlify, sitio `core-gestion` | Equipo "core" (Gmail de CORE) | Publicación, dominio | Team settings → Members → Invite (rol Developer) |
| Supabase, proyecto `core` | Organización CORE (Gmail de CORE vía GitHub) | Base, Auth, Storage, Functions, Secrets | Organization → Team → Invite (rol Developer; Owner solo si administrará facturación) |
| Google Drive | core.grupocorp@gmail.com | `01_CLIENTES`, `00_CORE_SYNC`, esta documentación | Compartir solo la carpeta de documentación. `00_CORE_SYNC` y `01_CLIENTES` tienen datos de clientes: solo si el trabajo lo requiere |
| Gmail CORE | core.grupocorp@gmail.com | Avisos de SUNAT | No compartir; lo leen los agentes |
| Claude (tareas programadas) | Cuenta de Flor | Vigía y Sincronizador | No transferible; documentado en 05 |
| SUNAT SOL | Cada cliente | Usuarios secundarios COREFIN2 (Noe) y similares | Nunca compartir claves; viven en Supabase Secrets |

Contraseñas y tokens: compartir con un gestor de contraseñas (bóveda compartida), nunca por chat o correo.
