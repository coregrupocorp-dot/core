# 08 · Pendientes, deuda técnica y riesgos

Prioridad: **Crítica** = bloquea el uso · **Alta** = importante · **Media** = mejora.

## 1. Para que los clientes entren (inmediato)
| # | Pendiente | Prioridad | Detalle |
| --- | --- | --- | --- |
| 1.1 | ~~Desplegar la Edge Function `usuarios` con ese nombre~~ | Hecho | Verificado el 24/11/2026 |
| 1.2 | Quitar la **protección de Netlify** | Crítica | Project configuration → Access & security → Public. Hoy solo entran cuentas de Netlify |
| 1.3 | Corregir el nombre de la administradora | Media | Su perfil tiene un correo como nombre |
| 1.4 | Probar un usuario gerente limitado a 1 empresa | Crítica | Comprobar en incógnito que no vea las otras |

## 2. Dominio, hosting y correo
| # | Pendiente | Prioridad | Detalle |
| --- | --- | --- | --- |
| 2.1 | Comprar el dominio de CORE | Alta | `.pe` con un registrador acreditado ante NIC.pe o `.com` con cualquier registrador. Hoy se usa `core-gestion.netlify.app` |
| 2.2 | Conectar el dominio a Netlify | Alta | Netlify → Domain management → Add domain → DNS (Netlify DNS o CNAME) → HTTPS automático |
| 2.3 | Actualizar URLs en Supabase | Alta | Authentication → URL Configuration: Site URL y Redirect URLs (`https://<dominio>/**`) |
| 2.4 | Correo propio para invitaciones | Alta | Supabase usa un remitente genérico con pocos envíos por hora. Configurar SMTP propio (Authentication → SMTP) con `notificaciones@<dominio>` |
| 2.5 | Revisar planes | Alta | Supabase gratuito puede pausar proyectos inactivos y tiene límites de respaldo y tamaño; Netlify gratuito tiene límites de uso. Confirmar en las páginas de precios antes del segundo cliente |
| 2.6 | Dominio "ecreea" | Media | Decidir si se redirige al nuevo dominio o se da de baja |

## 3. Integraciones
| # | Pendiente | Prioridad | Detalle |
| --- | --- | --- | --- |
| 3.1 | SIRE: probar descarga real de propuesta (ventas y compras) | Alta | El endpoint de compras no está validado |
| 3.2 | SIRE: conectar Jeni y Cerro | Alta | Usuario secundario + credencial de Gestión + 4 secrets por RUC. Falta el usuario secundario de Cerro |
| 3.3 | SIRE automático | Alta | Que la ingesta use la propuesta del SIRE en vez de archivos subidos (elimina el error "ventas que son compras") |
| 3.4 | Avisos Electrónicos de Cerro | Alta | Afiliar `core.grupocorp@gmail.com` |
| 3.5 | Consulta de validez de comprobantes | Media | Ya existe la credencial "CORE" en Consulta de Validez; validar facturas de proveedores |
| 3.6 | Agentes con escritura directa | Media | Hoy dejan archivos para importar. Evaluar un usuario técnico con permisos mínimos o Edge Functions programadas |
| 3.7 | Credencial de Gavipo | Alta | La clave de la app SIRE del RUC de Noe (registrada por el proveedor Gavipo) se expuso en capturas; coordinar su regeneración y actualizar el secret |

## 4. Producto (funcional)
| # | Pendiente | Prioridad |
| --- | --- | --- |
| 4.1 | Libros obligatorios según régimen en Contabilidad (RMT ≤300 UIT: RV, RC, Diario simplificado; 300–500: + Diario y Mayor; 500–1700: + Inventarios y Balances; RER: RV y RC) | Alta |
| 4.2 | Plan contable a 5 dígitos según PCGE oficial (necesita el documento oficial) | Alta |
| 4.3 | Conciliador por saldos (proveedores por mes, clientes con factura, boletas agregadas) | Alta |
| 4.4 | Funciones de IA (fase 2): requiere llave de API propia en una Edge Function; hoy `sample` devuelve null | Media |
| 4.5 | Lista de control mensual por empresa (qué documentos llegaron) | Media |

## 4b. Contabilidad automática (desde 25/11/2026)
| # | Pendiente | Prioridad | Detalle |
| --- | --- | --- | --- |
| 4b.1 | ~~Definir "Finanzas CORE" por permiso~~ | Hecho | 011 (25/11/2026): Equipo CORE con permiso editar en Contabilidad |
| 4b.2 | Activar `aprueba_cierre` a los usuarios de Finanzas CORE | Alta | Falta definir quiénes |
| 4b.3 | ~~Paso 2: plan de cuentas y 26 reglas base~~ | Hecho | 012 (25/11/2026). Pendiente: completar el plan contra el PCGE oficial (4.2) y confirmar cuentas de relacionadas para activar R-19 |
| 4b.8 | Corregir cuentas del prototipo (AFP 407, vacaciones 4115, CTS 4151) | Baja | Solo el mockup del lienzo; la base ya usa las correctas |
| 4b.4 | ~~Paso 3: copiar `registros` a las tablas contables~~ | Hecho | 25/11/2026: 13,379 comprobantes, 25,219 movimientos y 357 terceros de Grupo Graos (empresas A, B y C), cuadre 100% por mes y 0 duplicados. Faltan en origen: comprobantes ene–jun y nov; bancos oct–nov; la empresa C no tiene bancos cargados; A sin compras en julio y B sin ventas en julio |
| 4b.9 | Paso 4: motor contable `contabilizar()` y primera pantalla | Alta | 014 y 015 aplicados el 25/11/2026: 34,586 asientos de Grupo Graos, debe = haber (S/ 68,383,624.71), 0 descuadrados. Redondeo hasta S/ 0.10 a 6599/7599; "no gravado" duplicado de julio en A corregido (1,315 comprobantes, en bitácora). Quedan 3 comprobantes observados reales. Bandeja contable publicada el 25/11/2026 (016 + pestaña en Contabilidad, solo Administrador CORE) |
| 4b.10 | Cerro Haylillas (empresa C) sin bancos | Alta | Ventas por S/ 4.45 M quedan en 1212 sin cobrar y compras por S/ 5.11 M en 4212 sin pagar. Falta saber cómo cobra y paga (otra cuenta, caja o empresas del grupo: A y B tienen 388 pagos "por cuenta de empresas del grupo" por S/ 8.84 M) |
| 4b.11 | Libros, estados financieros y terceros (vista CORE) | Hecho | 25/11/2026: Contabilidad › Libros (5.1, 6.1, 3.17 con Desde–Hasta y CSV), Finanzas › Estados financieros (provisional) y Maestros › Clientes y proveedores con cuenta de compras. Falta TXT del PLE (al cerrar meses) y abrirlos al cliente cuando CORE los valide |
| 4b.12 | ~~Unificar cuentas por cobrar y por pagar a 5 dígitos~~ | Hecho | 018 (25/11/2026): 12121 y 42121; 388 pagos por cuenta de empresas del grupo contabilizados en 17911; la alerta de tributos en 641 era el ITF (gasto, PCGE 6412) y se retiró. Botón "Traer lo nuevo y contabilizar" en la Bandeja |
| 4b.13 | Tesorería › Conciliación y Compras › Liquidaciones de gastos | Alta | Siguiente paquete. Conciliación depende de extractos oct–nov y de cómo opera Cerro Haylillas |
| 4b.14 | Cerro Haylillas: cuenta bancaria propia y contrato de mandato o cuenta corriente con Noe Graos y Jeni Peña | Media | Recomendación aceptada, atender luego. Hoy cobra en la cuenta de Noe (quizá también Jeni) y ambas pagan por ella: riesgo de que SUNAT atribuya esos ingresos a Noe |
| 4b.15 | Movimientos entre empresas del grupo (Cerro Haylillas, Noe, Jeni) | Media | Se extraerán del sistema interno de Pollitos de Oro. Decisiones del 25/11/2026: relacionadas en 17911 (por cobrar) y 47 (por pagar); tributos pagados se reclasifican de 641 a cuentas 40 |
| 4b.16 | Descargas SIRE ene–jun y nov 2026 y extractos oct–nov | Alta | Flor las descarga y las archiva en Drive (carpetas por empresa `0N_<RUC>_<sigla>`); CORE las lee desde Drive, muestra el cuadre y carga con autorización |
| 4b.5 | Validar descarga de compras del SIRE | Alta | Endpoint programado y no probado |
| 4b.6 | Reglas especiales: pagos por cuenta de empresas del grupo (388), notas de crédito (313), "cobro supuesto" sin abono | Media | Van a cuentas de relacionadas / reversión / pendiente de cobro |
| 4b.7 | Régimen de Grupo Graos en 2026 | Alta | Confirmar si alguna empresa superó 1,700 UIT (S/ 9,350,000): pasa a Régimen General desde ese mes |

## 5. Deuda técnica
| # | Tema | Riesgo | Propuesta |
| --- | --- | --- | --- |
| 5.1 | `index.html` de 415 KB en un archivo | Difícil de mantener y revisar | Separar en módulos JS por vista sin cambiar comportamiento |
| 5.2 | Se cargan todos los registros del grupo al entrar (~8 MB, 35 mil filas) | Lento con más clientes y meses | Carga por empresa/mes bajo demanda; índices sobre `data->>'emp'` y fecha |
| 5.3 | `supa.js` modifica la interfaz con `MutationObserver` | Frágil ante cambios del HTML | Integrar permisos y menú dentro de `render()` |
| 5.4 | Sin entorno de pruebas | Cada push va a producción | Proyecto Supabase de pruebas + sitio de previsualización por rama |
| 5.5 | Sin pruebas automáticas | Regresiones silenciosas | Pruebas de RLS en SQL y pruebas de interfaz con Playwright |
| 5.6 | Adjuntos protegidos por grupo, no por empresa | Un usuario limitado a B podría abrir un adjunto de A si tiene la ruta | Guardar en `grupo/empresa/…` y política por empresa |
| 5.7 | "Descargar" solo se controla en pantalla | Quien ve puede copiar | Aceptado; documentado |
| 5.8 | Datos de negocio en JSON sin esquema | Errores de tipeo en campos | Validación por colección al importar |
| 5.9 | Columnas v1 (`areas`, `coleccion_area`, `puede_ver/puede_editar`) sin uso | Confusión | Retirar en un script 00N |
| 5.10 | Respaldos | Pérdida de datos | Exportación periódica de `registros` a almacenamiento privado (sin pasar por GitHub) |

## 5b. Seguridad de Supabase (24/11/2026)
| # | Pendiente | Prioridad | Detalle |
| --- | --- | --- | --- |
| 5b.1 | Activar la protección contra contraseñas filtradas | Alta | Supabase → Authentication → Policies/Passwords → "Leaked password protection" |
| 5b.2 | Landing del diagnóstico: "Verify JWT" de la función `diagnostico` está **activado** | Alta | Los visitantes sin sesión reciben error; `diag_ruc_cache` y `diag_leads` están vacías. Desactivarlo en Edge Functions → diagnostico → Settings |
| 5b.3 | Alertas aceptadas | — | `acceso_ok` sin search_path (por rendimiento) y funciones de permisos llamables con sesión (las necesitan las políticas) |

## 6. Cumplimiento
- Ley 29733 (datos personales): evaluar inscripción del banco de datos ante la Autoridad Nacional de Protección de Datos Personales, cláusula de tratamiento de datos en el contrato con clientes y registro de accesos.
- Autorización escrita de cada cliente para usar su credencial SIRE y su usuario secundario.

## Contabilidad Grupo Graos (04/12/2026, después del 021)
| # | Tema | Prioridad | Detalle |
|---|---|---|---|
| 4c.1 | Diferencia de efectivo en aperturas | Alta | 59112: Noe S/ 40,526.46 y Jeni S/ 19,011.20 (bancos > efectivo de la DJ 2025). Confirmar con estados de cuenta de diciembre 2025 y caja |
| 4c.2 | Estados de cuenta faltantes | Alta | Interbank Noe ene–mar 2026, Confianza Noe julio 2026, BCP …20 Jeni ene–jun 2026; todos los bancos oct–nov 2026 |
| 4c.3 | Cobranzas y pagos de Cerro por cuentas de Noe | Alta | Confirmado por Flor. Control mensual cobros vs ventas en la Bandeja. Reclasificar a 17913 con datos del sistema de Pollitos. Contrato de mandato pendiente (4b.14) |
| 4c.4 | Cuenta de la titular 46993 | Media | S/ 101,900 de Noe Concepción Graos: definir aporte o devolución de retiros |
| 4c.5 | Egresos sin cuenta | Alta | ~3,271 movimientos ("Otros gastos" S/ 6.5 M) y 55 proveedores sin cuenta: hasta resolverlos el mayor de cada banco no cuadra con su estado de cuenta |
| 4c.6 | Saldos de relacionadas al cierre | Media | 17912/17913/17914 se reclasifican a 17 o 47 según saldo; revisar precios de transferencia (art. 32-A LIR) si son préstamos |
