## Tienda: existencias por talla y gestión de pedidos — 30 noviembre 2026

- Catálogo administrativo con foto subida o URL HTTPS, título, descripción, precio, unidades por talla y visibilidad. Edición visible también en móvil; buscador operativo. El total y la lista de tallas se derivan en base de datos. Una edición exige la versión actual del producto para no sobrescribir un pedido recibido mientras el formulario estaba abierto. Ocultar conserva las referencias de los pedidos y la imagen.
- Tienda pública y portal comparten selector de tallas; las agotadas no se pueden elegir. Carrito con disponibilidad actualizada, límite por talla, errores visibles y precios del servidor. Al enviar se reservan las unidades, sin realizar cargos automáticos. Clave de reintento persistida en la pestaña para que una respuesta perdida o doble envío no duplique el pedido ni el descuento de stock.
- Pedidos con búsqueda/filtro, desglose por talla, total del pedido y gestión de entrega/cancelación. Entregar no acredita un pago. Cancelar un pendiente sin cobros devuelve cada talla una sola vez; bloquea pedidos entregados, con abonos, o vinculados a cobros en curso. La cancelación no permite reabrir un pedido que ya liberó existencias.
- Migración `20261130175041_store_size_inventory`: catálogo y pedidos estaban vacíos; se exige catálogo vacío para no inventar una distribución de tallas. Se mantiene la capacidad existente de pedidos públicos con precios del servidor y bloqueos ordenados. Funciones de inventario y gestión administrativa SECURITY INVOKER, la gestión exige administrador y no permite ejecución anónima. La RPC pública de pedidos conserva su SECURITY DEFINER anterior y el aviso conocido del asesor, sin ampliar permisos sobre tablas. Se validaron RLS y permisos reales.
- Pruebas: PostgreSQL local de concurrencia (dos pedidos de la última talla: solo uno; dos reintentos: mismo pedido), esquema/RLS remoto con rollback completo, tallas inexistentes/agotadas, líneas duplicadas, producto oculto, edición obsoleta, devolución exacta y entrega sin falso cobro. Pruebas de acciones, validación y componentes renderizados en servidor, TypeScript, lint sin errores y compilación de producción correctos. Persisten avisos de lint sobre imágenes externas y sincronización inicial del carrito desde localStorage.
- Storage real: una cuenta temporal de familia no pudo subir la imagen; con rol administrativo sí, y la URL pública devolvió los mismos bytes. Imagen eliminada y sesión revocada/cuenta eliminada. Sin enviar correos ni usar Stripe. Los 224 pagos conservan digest `cfd2b6439617a7bb9944d3cd82f54633` antes y después de las pruebas. Sin productos ni pedidos ficticios persistidos. El navegador está desactivado en Work; se pidió habilitarlo y no se afirma una prueba visual interactiva.

## Excluir un Plus ya pagado al revisar una plaza — 30 noviembre 2026

- Nueva casilla «Cobrar Plan Plus · 50 €», visible cuando se solicitó Plus y situada junto a matrícula. Desmarcarla descuenta 50 € del primer total y explica «ya pagado; no se cobra». La protección automática para un Plus ya registrado se mantiene. Una actualización de revisión conserva la exclusión manual compatible.
- La acción administrativa valida `chargePlus`; la aceptación atómica recalcula la cuota sin crear un recibo Plus cuando se excluye. Conserva la petición original, administrador, fecha y motivo `already_paid_confirmed_by_admin`. No crea un ingreso ficticio ni cambia recibos anteriores. El correo de bienvenida refleja el importe y la exclusión; no se enviaron correos reales durante las pruebas.
- Migración `20261130171248_reviewed_plus_exemption` aplicada: SECURITY INVOKER, solo administración y sin ejecución anónima. Argumento opcional para compatibilidad con las pantallas anteriores durante el despliegue; validación de revisión, bloqueo e idempotencia conservados.
- Pruebas de cálculo, acción, recuperación de revisión y correo correctas; TypeScript, lint de archivos afectados y compilación de producción correctos. PostgreSQL local verifica recibos, permisos, rollback, prorrateo y exclusión Plus. Prueba sobre esquema/RLS real con las cuatro combinaciones matrícula/Plus, cifras exactas y auditoría, revertida íntegramente. Sin llamadas a Stripe ni entregas de correo. Los 224 pagos conservan digest `cfd2b6439617a7bb9944d3cd82f54633` antes y después. Navegador no disponible en Work; no se afirma verificación visual interactiva.

## Separar verificación de inscripción y acceso al portal — 25 noviembre 2026

- La cuenta Auth por sí sola ya no abre las rutas privadas `/portal/*`. Proxy y layout exigen correo verificado y tutor vinculado a un jugador; conservan jugadores históricos para consultar sus recibos. Las cuentas sin vínculo se redirigen a `/inscripcion/estado`, fuera del menú privado, para completar/consultar la solicitud. Se mantienen el acceso de trabajadores y la vista administrativa existente.
- Los dos botones públicos de recuperación del portal usan `/api/auth/request-code`: solo envía recuperación para un tutor con vínculo real y cuenta existente coincidente, o un trabajador/administrador con rol de base de datos y acceso no deshabilitado. No crea cuentas, tutores ni jugadores. Cuenta bloqueada, rol desconocido o correo no coincidente no reciben código. Respuesta genérica, origen mismo sitio, JSON y tamaño limitados, sin datos personales en logs. La recuperación legítima de invitaciones provisionadas sigue funcionando antes de confirmar el correo.
- La verificación del formulario público conserva su alta Auth previa porque las inscripciones conjuntas y torneos necesitan probar la titularidad del correo antes de enviar datos de menores. No equivale a acceder al portal. No se ha deshabilitado globalmente el registro Auth ni la recuperación directa del proveedor: la barrera de acceso al portal se comprueba también con sesiones preexistentes y enlaces directos. Las APIs de recibos de tienda conservan su autorización por pedido propio, sin exigir matrícula deportiva.
- Pruebas mock: desconocido, cuenta sin vínculo, familia, invitación, bloqueada, trabajador/administrador, metadata manipulada, rutas privadas directas, formulario público, respuesta sin revelar existencia y fallos de consulta. Regresiones Auth, alta conjunta, torneos, recibos, facturas y traducciones. No se envían códigos reales a familias en estas pruebas.
- Verificación RLS remota de solo lectura y ROLLBACK con la cuenta sin vínculo investigada: 0 jugadores, pagos, documentos, calendario, media y comunicados visibles. No se cambian políticas ni roles. 123 pagos preservados, digest `772385ed23e5054c91f50121acb51fa8`.

## Continuación de inscripción familiar — 25 noviembre 2026

- Las cuentas verificadas sin tutor o jugador activo ya no reciben «Cuenta no vinculada»: Inicio muestra «Completa tu inscripción» con un enlace al formulario existente. La cuenta de acceso puede preceder a la solicitud; no se crea un alumno vacío ni se considera una plaza confirmada por verificar el correo.
- Si ya existe una solicitud propia (Auth ID o correo verificado), se muestra recepción/revisión en vez de pedir duplicarla. Solicitudes aceptadas, cerradas o estados desconocidos sin jugador activo requieren revisión de Academy. Lecturas administrativas limitadas al campo `status`, identidad del servidor, correo verificado y comodines escapados. Fallos de consulta no se convierten en ausencia de inscripción. Sin cambios de RLS, permisos ni escrituras.
- El retorno tras verificar correo incorpora botón para abrir el formulario, comprueba sesión verificada y mantiene instrucciones para retomar el borrador en la pestaña original. Aclarado el primer paso de acceso. En el portal sin jugadores hay enlace permanente al estado de inscripción; no se abre firma de documentos sin jugador activo.
- Pruebas mock de estados, límites de identidad, errores, dashboard vacío y redirección del jugador existente, ES/CA/EN; regresiones de inscripción conjunta, traducciones y contraseña. Revisión visual local en Chrome móvil 375 px de inicio incompleto y solicitud recibida, sin cuentas reales. No se envía una inscripción, correo ni cobro durante las pruebas. La ruta temporal se retira antes de publicar.
- Baseline de esta tarea: 123 pagos, digest `772385ed23e5054c91f50121acb51fa8`. No se modifica la cuenta investigada ni se vincula a un menor sin identificar su inscripción.

## Pagos familiares: próximo vencimiento e historial — 25 noviembre 2026

- Se sustituye el saldo de temporada por el importe que vence ahora o en la siguiente fecha, con desglose por jugador. Cuota mensual visible, filtro familiar/por hijo sin navegación, historial con fecha real de pago y abonos parciales; futuras y opciones de tarjeta plegadas. Los importes sin fecha y cobros fallidos se señalan por separado. No se modifican contratos, recibos, cargos ni condiciones de baja.
- La preferencia por tarjeta no se presenta como suscripción activa: se exige un intento confirmado con calendario/suscripción del entorno correcto. Errores de consulta no se convierten en un saldo vacío. El selector global de jugador se oculta únicamente en Pagos porque esta pantalla incorpora su propio filtro.
- Descarga del recibo informativo conservada. Nueva ruta de factura Stripe exclusivamente de lectura, con Auth/RLS, correo verificado para pedidos, acceso a todos los recibos de una factura familiar, comprobación de entorno y documento emitido, redirección privada sin caché. Nunca crea/finaliza una factura ni cobra. Una factura agrupada no se entrega si incluye recibos ajenos al tutor.
- Pruebas simuladas de fechas, importes, parciales/anulados/reembolsados, estados de autorización, permisos de factura y ES/CA/EN; regresiones de cobros familiares y activación voluntaria correctas. Revisión visual e interacción en Chrome a 375 px, usando únicamente jugadores ficticios locales: familia 250 € próximo pago/150 € mensual; un jugador 125 €/75 €; futuro plegado y desplegable. Ruta temporal retirada. No se han realizado cobros ni envíos de correo reales en esta comprobación.
- Lecturas de producción antes/después: 123 pagos, digest `772385ed23e5054c91f50121acb51fa8`, intacto. Sin migraciones ni cambios de flags LIVE. La disponibilidad real del PDF depende de que exista una factura emitida y de los permisos del proveedor; la prueba de la nueva descarga usa Stripe simulado.

## Activación voluntaria de tarjeta desde Pagos — 24 noviembre 2026

- Las familias con plaza mensual y recibos futuros pueden abrir «Añadir tarjeta y activar mensualidades», también si eligieron efectivo. Se agrupan los recibos existentes de sus jugadores y se revisan importes, fechas y fin del periodo antes del consentimiento. El nuevo flujo solo guarda la tarjeta; el primer cobro se programa para el vencimiento mostrado. Matrícula, atrasos y otros conceptos quedan aparte. Los enlaces de alta ya existentes conservan su primer pago y desglose.
- API exclusiva de guardian autenticado con correo confirmado y origen válido; identidad y modo vienen del servidor. RPC SECURITY INVOKER solo para service_role, propietario/vínculos verificados y bloqueos en orden estable. No cambia recibos ni el acuerdo de efectivo al abrir la revisión. Reutiliza los enlaces existentes; protege frente a doble clic, pagos previos, historial manual, otros contratos y huecos de calendario. RLS comprueba los vínculos de todos los hijos también en estas nuevas agrupaciones.
- Administración → Uso del Portal Familias añade contador/filtro de cuentas familiares únicas y estado de mensualidades. Recuento del 24/11: 30 cuentas Auth con rol guardian (27 correos confirmados); 24 vinculadas a fichas de tutor y 6 aún sin vincular, que se incorporan al listado mediante lectura Auth administrativa sin crear fichas. Entre las vinculadas, 21 correos confirmados y 13 con visita registrada desde el 20/11; 2 administradores vinculados como tutores se excluyen. No confundir solicitudes de inscripción con cuentas familiares.
- Migración `20261124173004_parent_monthly_self_service.sql` aplicada por MCP. Permisos remotos confirmados: service_role sí, authenticated/anon no; sin nuevas alertas del asesor para las funciones cambiadas. Las pruebas SQL se ejecutaron exclusivamente en PostgreSQL local con fixtures y rollback: propietario, rol, importe, mensualidad pagada, familia con inicios distintos, duplicados, ajuste manual, huecos, aislamiento y reserva posterior. Las pruebas mock cubren API/origen/correo/flags, CTA, límites de consentimiento y Checkout setup sin ingreso inicial, fechas e importes de cada fase y finalización.
- Los 123 pagos reales conservan digest `5db9f97c0dfcd29526d8b969daa5c598` antes/después. Se mantienen 4 enlaces y 0 intentos: no se ha creado autorización real ni enviado correo, ni se han cambiado flags LIVE. Compilación/TypeScript y lint de cambios correctos; lint global conserva 3 errores previos en test-contact-archive, test-player-monthly-payments y test-player-payment-summary.
- Límite de verificación: Chrome no se pudo revisar porque Work tiene desactivado el uso del navegador. No se afirma comprobación visual en móvil ni un nuevo ciclo real de cobro; pruebas de proveedor simuladas. Guardar tarjeta requiere acción y consentimiento de cada familia.

## Recuperar una revisión desactualizada — 21 noviembre 2026

- La revisión mantiene la protección de versión: nunca acepta automáticamente importes o identidades que hayan cambiado. Si la comprobación detecta una versión antigua, vuelve a consultar la ficha, conserva fecha/matrícula compatibles, muestra el resumen actualizado y pide pulsar de nuevo «Aceptar plaza y enviar bienvenida». Los fallos de actualización conservan los campos y ofrecen reintento; una solicitud ya cerrada bloquea otra aceptación. Se previene el doble clic.
- Acción de actualización solo de lectura y exclusiva de administración. Sin migraciones ni cambios de flags Stripe. La aceptación existente sigue guardando la fecha y el desglose antes de preparar acceso/pago y enviar la bienvenida; actualizar la revisión no envía correo.
- SQL con dos familias ficticias en una transacción revertida: rechazo de versión antigua sin bienvenida, actualización y aceptación el 1/2/2027 en efectivo con/sin matrícula, cuatro mensualidades febrero–mayo, una bienvenida en cola y recibos pendientes. Los 21 pagos existentes conservan `cf174b6b8ec293e4653b62107e341555` antes y después. No se han aceptado solicitudes reales ni llamado a Stripe/Auth/proveedor de correo.
- Pruebas mock de permisos, revisión cerrada, recuperación de fecha/exenciones, doble clic y correo con fecha 1/2/2027 y 75 € sin matrícula. Navegador a 390 px con cambio concurrente simulado: el nuevo importe se muestra antes de aceptar, no se confirma automáticamente y una desconexión no pierde los cambios. No acredita una entrega real de correo; consultar Estado de correos después de la aceptación real.

## Desglose del Plus e instrucciones de efectivo — 21 noviembre 2026

- La revisión muestra siempre «Plus anual»: solicitado/pago único, no solicitado o previamente registrado. El cálculo existente suma 50 € únicamente si fue elegido y no consta ya registrado; no se prorratea ni se repite en mensualidades posteriores. Casos verificados: 75 + 30 = 105 €, con Plus 155 €; sin matrícula y con Plus 125 €; alta al 25 % con matrícula y Plus 98,75 €.
- Para solicitudes de Academia con efectivo, vista previa y bienvenida comparten instrucciones: llevar el saldo inicial pendiente el primer día de entrenamiento a partir de la incorporación indicada; WhatsApp para acordar entrega; solo se acredita cuando administración confirma el efectivo. Así no se exige acudir un día sin entrenamiento ni se anuncia un cobro por tarjeta a una familia que eligió efectivo.
- Tests mock cubren Plus/no Plus, primer mes parcial, meses posteriores, importes parcialmente abonados y ausencia de nueva petición de efectivo cuando ya está pagado. No se envían correos reales ni se crean/cambian pagos. Se conserva el flujo de tarjeta y no se modifican flags Stripe.
- Lectura de origen del tutor duplicado: las dos fichas de Liudmyla constan del 29/09/2026, separadas unos tres minutos; la segunda coincide con una invitación Auth. El duplicado precede a la solicitud de noviembre. No hay evidencia suficiente para atribuir la primera alta a una administradora concreta; no se ha eliminado ni fusionado ninguna ficha.

## Revisión de matrícula e incorporación — 21 noviembre 2026

- Antes de aceptar solicitudes estructuradas de Academia, administración abre «Revisar matrícula y fecha». Puede excluir matrícula para jugadores que ya pertenecen a Academy y escoger la fecha real de incorporación. La vista muestra porcentaje, cuota, matrícula, Plus y primer total; conserva el plan/grupos/precio solicitado.
- Prorrateo por fecha de inicio: 1–7 100 %, 8–15 75 %, 16–22 50 %, 23–fin 25 %. Mover del 22 de noviembre al 1 de diciembre elimina noviembre del calendario nuevo; diciembre se cobra completo y la siguiente mensualidad es enero. No hay backfill de inscripciones aceptadas ni actualización de recibos antiguos.
- Confirmación expresa del propietario: **cobrar el primer importe al completar Stripe**, aunque la incorporación sea futura. Se aclara en la revisión y bienvenida: ese pago cubre el mes inicial y no vuelve a cobrarse al empezar. Continúa el Checkout inicial combinado ya implantado; no se cambian flags LIVE ni contratos existentes.
- Migración `20261121154134_academy_request_review`: dos RPC SECURITY INVOKER, solo administración autenticada; revisión con token de versión, bloqueo transaccional y aceptación atómica con las protecciones existentes. Guarda fecha/cálculo originales y autor de revisión. Historial previo de Academia/matrícula evita recobrar matrícula; Plus previamente registrado no se duplica. Cierre, plan solapado, pagos anteriores, duplicados u horario no disponible siguen bloqueando aceptación.
- Verificación: 16 combinaciones prorrateo/matrícula, cambio de mes, último mes, exenciones, reutilización de jugador, revisión obsoleta, doble aceptación, error posterior con rollback íntegro, permisos; pruebas mock de acción y bienvenida sin envío. SQL del Checkout inicial conserva cobro único y mensualidades futuras. Oferta, gestión, suscripciones, TypeScript, lint afectado y build correctos.
- Prueba sobre esquema/RLS real con dos solicitudes sintéticas en **una transacción revertida**: matrícula sí/no, incorporación futura, recibos e inserción de bienvenida en cola. Sin Auth API, Stripe ni proveedor de correo. Los **21 pagos existentes** conservan digest `cf174b6b8ec293e4653b62107e341555`. No se ha probado una nueva entrega real de correo.
- Lectura de pendientes: 7 solicitudes estructuradas, 6 contextos revisables y 1 bloqueada por tutores duplicados preexistentes; 1 solicitud adicional requiere el circuito manual por no tener plan estructurado. No se fusionan tutores automáticamente. Advisors sin nuevas funciones SECURITY DEFINER; avisos anteriores ajenos a este cambio permanecen.
- Navegador local con datos ficticios: casilla de matrícula (75/105 €), incorporación 1 de diciembre, siguiente mensualidad 1 de enero y texto de cobro inmediato verificados. Captura en `auditoria-2026-11-21/revision-matricula-fecha.jpg` del workspace. Ruta de muestra retirada antes del build.

## Primer pago conjunto con tarjeta — 20 noviembre 2026

Nueva instrucción expresa del propietario: las altas nuevas con tarjeta pagan en una sola operación el primer mes (con el prorrateo aceptado), la matrícula aplicable y el Plus opcional. Las mensualidades posteriores contienen solo el precio mensual acordado. Esta instrucción sustituye la separación en efectivo del primer pago descrita en auditorías anteriores. Se mantiene la aceptación de plaza antes de enviar el enlace; enviar la inscripción no cobra nada.

- La aceptación prepara una solicitud vinculada al tutor, la inscripción y los recibos reales. La nueva clasificación `initial`/`recurring` conserva las solicitudes anteriores como mensuales. Rechaza recibos ya pagados, con abonos manuales, de otro tutor o asociados a otra operación; comprueba total inicial y calendario completo. La matrícula exenta y el Plus no elegido no se inventan ni se añaden. No se modifican inscripciones anteriores automáticamente.
- Checkout en modo pago presenta las líneas del primer mes, matrícula y Plus; cuando hay meses posteriores, autoriza guardar la tarjeta para esos cargos con `setup_future_usage=off_session`. El webhook firmado verifica sesión, PaymentIntent, cliente, entorno, moneda e importe antes de repartir el pago inicial atómicamente entre los recibos. Nunca marca las cuotas futuras pagadas por haber autorizado tarjeta.
- Después se programa una suscripción finita al precio mensual, con los vencimientos de los recibos y sin repetir matrícula/Plus. En el último mes solo hay pago inicial, sin suscripción posterior. Los reintentos conservan intento/sesión y claves de idempotencia; una sesión completada no abre otro Checkout. La pantalla de resultado diferencia pago inicial confirmado de mensualidades todavía en preparación.
- Formulario, bienvenida con enlace, correo de cobro, consentimiento del portal, desglose y confirmación actualizados. La bienvenida conserva la animación y el acceso familiar. Los enlaces de mensualidades anteriores conservan su comportamiento; el formulario manual de Finanzas continúa preparando únicamente mensualidades futuras.
- Migración aditiva `20261120153011_academy_initial_card_payment.sql` aplicada. RPC SECURITY INVOKER con búsqueda vacía, ejecutables solo por service_role; permisos comprobados en remoto. Asesor de seguridad sin referencias a las nuevas funciones. Digest antes/después de los 21 pagos: `cf174b6b8ec293e4653b62107e341555`, sin cambios.
- SQL local `scripts/test-initial-card-payment.sql`: fixtures revertidas para pago completo, matrícula exenta/sin Plus, último mes y TEST; permisos, propietario, importes, sesión, reparto, mensualidades futuras, idempotencia y cierre. También pasa la batería SQL anterior. No se han usado familias reales para pruebas de escritura.
- TypeScript y ESLint de todos los archivos afectados correctos. Pasan pruebas de suscripción/primer pago, Stripe/webhooks, resultado, correos y contabilidad. El lint global conserva errores ajenos en un test antiguo de portal y archivos temporales locales; no se presenta como limpio.
- Alcance de la comprobación: proveedores simulados y PostgreSQL local, sin nuevo cargo real, sin enviar un correo de prueba y sin validar un ciclo mensual real con este flujo. La aceptación del proveedor de correo y la recepción en el buzón son comprobaciones distintas. Los flags LIVE y mensualidades ya activos se conservan; la prueba anterior de 1 € no valida este nuevo primer pago conjunto.

## Activación autorizada de mensualidades y PWA — 20 noviembre 2026

El propietario ha autorizado expresamente activar las suscripciones para las nuevas inscripciones con tarjeta. Esta petición sustituye la restricción anterior de mantener desactivadas las mensualidades generales. Se ha cambiado únicamente `STRIPE_RECURRING_PAYMENTS_ENABLED` de Production a `true`; el flag LIVE y `academy_settings.payment_card_enabled=true` ya estaban activos. No se han modificado claves, precios, registros financieros ni suscripciones anteriores.

- Flujo conservado: inscripción sin cargo → aceptación por administración → cuenta del tutor y solicitud individual de mensualidades → correo de bienvenida con «Activar pago mensual con tarjeta» → tutor autenticado revisa importes/fechas y autoriza en Stripe. La primera cuota, matrícula y extras siguen en efectivo, como especifican formulario y correo. Elegir tarjeta por sí solo no autoriza cargos.
- El programa de mensualidades conserva importes/vencimientos y finaliza sin renovación. Si no quedan cuotas futuras, la opción es efectivo, o la preparación/vinculación falla, no se inventa un enlace. Los fallos de acceso/preparación se comunican a administración.
- Publicado `1fbc0a7`, despliegue `dpl_FKTA7rMvM94kjZQewSjUBiRgwGbv` READY. HTTP 200 en inscripción; datos de oferta publicados con `recurring_available=true` y sin el antiguo aviso de mensualidades desactivadas.
- TypeScript y lint de cambios correctos. Pruebas `test-accepted-subscription`, `test:notifications`, `test:stripe`, `test-checkout-result` y `test-payment-request-email` superadas. Cubren activación/bloqueo, efectivo/último mes, tutor y recibos exactos, correo con enlace, importes, firma, reintentos y programa finito. Son pruebas simuladas: en esta tarea no se ha creado una suscripción real, realizado un nuevo cargo ni enviado correos a familias. La prueba real de 1 € anterior sigue documentada por separado; no equivale a probar un ciclo mensual completo con una familia.
- Base consultada antes/después, sin pruebas de escritura: 21 pagos, digest `cf174b6b8ec293e4653b62107e341555`, sin cambios. Cero solicitudes de cobro existentes al activar; no se han reenviado invitaciones antiguas.
- PWA: acceso inicial `/portal`, identidad estable `/`, iconos 192/512 y maskable, metadatos Apple, ayuda ES/CA/EN en acceso y perfil, instalación nativa cuando el navegador la ofrece, actualizaciones del worker bajo acción explícita. La caché solo contiene `/offline.html`: nunca HTML privado, API, códigos, recibos o envíos. Recursos PWA públicos sin consulta Auth. La app requiere internet para trabajar con datos.
- Prueba real Chrome: botón abre el diálogo nativo de instalación (cancelado sin instalar en el equipo), service worker activado/en ejecución, vista de 390 px correcta, pérdida de conexión y recarga muestran la pantalla offline, y «Volver a intentar» recupera el portal tras restaurar conexión. Manifiesto/iconos accesibles y worker/HTML remoto idénticos al código. Chrome solo señala capturas opcionales ausentes para su diálogo enriquecido. No se ha probado instalación en un iPhone/Android físico ni se han añadido notificaciones push. `test:pwa` verifica aislamiento de caché, GET de navegación, exclusión de POST/pagos/proveedor y actualización explícita.

## Cuenta ficticia del portal y grupo — 20 noviembre 2026

A petición del propietario se conserva `padre@demo.test` (rol guardian) con el jugador ficticio Álex de prueba, ID `e32d7cda-d76f-4a87-bc51-c250add479b5`. Vinculado al grupo Domingo · Fútbol 7, categoría Alevín. Alta de demostración del 1/12/2026 al 31/5/2027 con plan privado inactivo «Academia · Demo sin cobros», precio cero, cobros online deshabilitados. Sin recibos, contratos Stripe ni correos. No modificar ni borrar esta cuenta automáticamente: el propietario la está usando para explorar.

Comprobación con la sesión de padre: una única ficha visible, inscripción activa en Mis actividades, 26 sesiones publicadas del 6/12/2026 al 30/5/2027, domingos 15:00–16:30 (Europe/Madrid). Se reutilizan las sesiones existentes del grupo sin reescribirlas. Los 21 pagos previos conservan el digest `13ac2fe6f6d8c3721523c18b62853160`. Corrección de hora en tarjeta de próximo evento y calendario (`b5f63f2`, `25cf92e`): hora explícita de Madrid, no UTC del servidor; hora sin truncar en celdas estrechas. TypeScript correcto y lint sin errores (tres avisos preexistentes).

## Formas de pago independientes por actividad — 20 noviembre 2026

Esta instrucción posterior del propietario sustituye la excepción de pago compartido para Academia + Campus descrita más abajo.

- Academia: tarjeta con Stripe o efectivo. Campus: transferencia o efectivo. Torneos: solo transferencia. El servidor valida cada elección aunque se soliciten dos o tres actividades; una transferencia de Campus nunca se aplica a Academia.
- La inscripción de Academia permite añadir interés en Campus y Torneos con selectores independientes. Se conserva la selección validada de plan/grupos de Academia y el mapa `requested_payments` en su snapshot existente. Las plazas adicionales se concretan por separado con Secretaría; aceptar Academia no las confirma ni crea cargos adicionales.
- Campus guarda su método en `campus_details.payment_choice`; el formulario propio admite efectivo. Torneos conserva transferencia como única opción. Los formularios antiguos de Campus/Torneos sin ese campo conservan su comportamiento anterior de transferencia.
- Se muestra el detalle en solicitudes, CRM, solicitudes del portal y en la ficha vinculada/aceptada. La consulta de la ficha está restringida a administración, relaciona cada inscripción de Campus mediante `campus_request_links` y solo lee las preferencias de pago del JSON. Los valores históricos desconocidos no se convierten en acuerdos nuevos.
- Confirmaciones de Campus en efectivo indican cómo coordinar la entrega, sin instrucciones bancarias. Las confirmaciones combinadas detallan los tres métodos y distinguen las plazas pendientes. Las formas solicitadas/acordadas no acreditan ingresos.
- Pruebas de código: matriz de métodos por actividad, combinaciones de una/dos/tres, persistencia separada, validación de propiedad, atomicidad, restricciones de esquemas, ficha/links/autorización y textos de correo con inserciones/correos simulados; oferta/prorrateos, torneos y gestión. TypeScript, build y lint sin errores (advertencias preexistentes).
- No hay migraciones ni modificaciones de registros financieros existentes, pruebas de escritura en producción, envíos reales de correo ni cambios en flags de Stripe. No se afirma una nueva comprobación de digest, aceptación del proveedor ni entrega de email de extremo a extremo.

## Revisión mensual y recordatorios de Karen — 20 noviembre 2026

Publicación funcional `16fb539`, Vercel `dpl_5uxQRBgoyRqumo2SmRQZtiXT6PnG`, READY (build remoto correcto). Navegador real: acceso autorizado, carga de datos, filtros de mes y pendientes, rechazo de recordatorios para cuotas futuras; captura `auditoria-2026-11-20/revision-cuotas-karen.jpg`. Sin cuotas vencidas elegibles en noviembre: no se afirma un envío real ni una validación manual real de efectivo desde UI; esos caminos se probaron con fixtures y proveedor simulado. Cuenta QA eliminada y sesiones revocadas. Digest final de 19 pagos conservado y cero recordatorios enviados. Flags de producción consultados: LIVE true preexistente, mensualidades generales false. Texto de gestión alineado en `d16885f`.

- Efectivo se valida registrando el cobro realmente recibido, con importe y fecha, mediante el ledger existente. El método acordado nunca convierte una cuota en pagada. Pantalla `/admin/finanzas/revision` con filtros de mes/método, saldos, incidencias Stripe, validación de efectivo y recordatorio.
- Avisos internos deduplicados: día 3 revisión de efectivo, día 7 repaso de pendientes, desde día 8 seguimiento. Comprobación diaria a las 07:15 UTC con fecha de Madrid. Si no hay cuotas vencidas pendientes, no se genera aviso. No envía correos automáticamente ni cambia pagos. Migraciones remotas `20261120092524_academy_payment_followup` y `20261120092751_academy_payment_review_schedule`; cron activo comprobado.
- Los fallos LIVE de Stripe generan aviso administrativo; se detecta también suscripción activa con última factura abierta e intento fallido. No se alteran calendarios, contratos ni flags: las mensualidades generales siguen desactivadas; esta tarea no modifica el piloto privado.
- Botón de recordatorio con selección del tutor y revisión explícita de efectivo/Stripe. El servidor vuelve a comprobar vínculo, email, vencimiento y saldo. Un aviso por tutor/recibo/día, registro con RLS, reserva transaccional y clave de idempotencia del proveedor. Correo suave con branding y aclaración de no pagar dos veces. Aceptación del proveedor no equivale a entrega en el buzón.
- Pruebas: suites Karen/pagos, Stripe y correos simulados; SQL local con fixtures revertidas (días 2/3/4/7/8, deduplicación, fallos TEST/LIVE, permisos y saldos obsoletos); TypeScript aislado sin errores. Comprobación remota de función en transacción revertida y permisos RPC. Asesor de seguridad sin nuevos avisos: persisten los ya documentados de funciones SECURITY DEFINER, tablas sin políticas y contraseñas filtradas.
- Baseline de esta tarea: 19 pagos anteriores, digest `d6eb9a036aa29d8fe1a96c3328f85151`, excluyendo únicamente el piloto privado preexistente. Los 8 registros adicionales respecto de la auditoría anterior ya existían al empezar esta tarea. Digest conservado tras migraciones y comprobación revertida; ningún correo real enviado ni cobro iniciado.

## Inscripción: efectivo/Stripe y solicitudes conjuntas — 20 noviembre 2026

- Academia sola muestra efectivo y tarjeta con Stripe. El servidor rechaza transferencias (incluidos formularios antiguos) con «Para Academia solo se acepta efectivo o tarjeta con Stripe.», sin exponer el error técnico del enum.
- La casilla explícita de interés en Campus permite una solicitud conjunta con efectivo, tarjeta o transferencia. Se guarda como nueva, identificada «Academia + Campus · pendiente de contacto», con el método solicitado en notas y sin `academy_details` facturables: requiere revisión manual. También se admiten lotes Academia/Campus, incluido un mismo jugador en actividades diferentes; sigue bloqueado duplicar la misma actividad.
- Se conserva la validación de actividad publicada, pertenencia de la ficha y consentimientos. No se modifican RPC, tablas, permisos ni flags de Stripe; no se activan mensualidades ni se cobran solicitudes.
- Verificación: `node scripts/test-enrollment-payment-options.cjs` cubre opciones de UI, error de transferencia, tres métodos conjuntos, revisión manual, duplicados y propiedad con inserciones/correos simulados. Pasan oferta/prorrateo, correo simulado, i18n, TypeScript y build. Lint afectado: sin errores, dos advertencias preexistentes de navegación. No se han realizado pruebas de base de datos ni envíos reales; no se afirma una nueva comprobación del digest ni entrega real de email.

## Formas de pago acordadas y estado mensual — 20 noviembre 2026

Publicación funcional `0103d21`, READY. Navegador real: ficha y listado de jugadores, selector Efectivo/Stripe y cambio de mes (diciembre del piloto muestra Pendiente) verificados. Correo renderizado con CTA y efectivo por WhatsApp; no se envió un correo real. QA sin cambios de acuerdos/pagos: sesiones revocadas y cuenta temporal eliminada. Capturas `auditoria-2026-11-20/ficha-formas-pago.jpg` y `correo-efectivo-stripe.jpg`. Digest histórico final conservado.

Regla actual del propietario: Academia admite efectivo o mensualidades por Stripe; Campus y Torneos, transferencia. Esta sección sustituye las alternativas de transferencia de Academia descritas en entradas anteriores.

- Correos de mensualidades con logo y CTA «Activar pago mensual con tarjeta», alternativa de efectivo por WhatsApp 691 17 96 00, sin IBAN. Correos de aceptación de Academia también corregidos; botón cuando existe solicitud de suscripción lista. Campus y Torneos conservan su IBAN y comprobación del justificante. No se envía un botón de una suscripción aún no preparada.
- Elección en inscripción y alta manual. Campo nullable `agreed_payment_method` separado del método histórico del recibo; sin backfill de datos antiguos. Guardado administrativo validado y atómico. Cash bloqueado mientras haya enlace/contrato LIVE abierto o suscripción pendiente de cerrar. La preferencia no activa Stripe ni acredita dinero.
- Ficha: tarjetas por actividad, selector Efectivo/Stripe para Academia, transferencia en Campus/Torneos y estado del mes seleccionable. Listado y dashboard: método acordado, mes y punto con texto. Verde solo para cuota íntegramente cobrada; parcial, pendiente, bonificado y sin cuota diferenciados. Sin vencidos no se presenta como prueba de mes pagado.
- Migración remota `20261120090827_academy_payment_preferences`, sin actualizar filas históricas. Nuevos recibos de Academia nacen pendientes y sin atribuir un método de cobro efectivo. Plan manual v3 conserva prorrateo, idempotencia y cola de avisos.
- Verificado: SQL local con fixtures revertidas (aceptación, límites prorrateo, alta manual, cambio de método, permisos, rechazo transferencia y suscripción abierta, recibos inalterados); transacción remota revertida con RLS real, alta ficticia, cambios efectivo/Stripe y digest de pagos conservado. 11 pagos históricos: `e9b3ce77d682aabd79e1097a68a22b23`.
- Tests de estados mensuales, correos/preview-envío simulado, notificaciones, gestión, prorrateo, pagos y Stripe; TypeScript, lint sin errores y build. No se han enviado correos reales ni iniciado cobros. No se modifican flags de Stripe; mensualidades LIVE generales siguen desactivadas, piloto privado preexistente intacto.

## Enlace de pago desde ficha y correo de marca — 20 noviembre 2026

Publicado `797ff9e` + `a2ba63c`; versión funcional Vercel `dpl_Dqp3xmMVuuoUPsCDs6rfF3honSqy`, READY. Base comprobada con fetch explícito `b1882d3`. Sin migración ni cambios de flags/pagos.

- Acceso visible «Enviar enlace de pago» junto a «Asignar plan» en la ficha del jugador. Abre el panel con ese jugador seleccionado, enlace de vuelta, selección de tutor, cuotas existentes y preparación del correo. No crea recibos nuevos; requiere plan/cuotas y cuenta del tutor vinculada. Los conceptos que no son mensualidades de Academia siguen por transferencia.
- Correo HTML con logo, azul/dorado, jugador/tutor, cuota mensual, número de cuotas, total, primer/último cobro, alternativa de transferencia y justificante por WhatsApp. CTA unificada: **Activar pago mensual con tarjeta**. El enlace estándar mantiene la revisión/autorización desde la cuenta del tutor y luego Stripe; no se anuncia falsamente un acceso directo sin login. El resultado posterior de Stripe continúa público.
- Vista previa del mismo HTML que enviará el servidor; destinatario y asunto visibles, confirmación integrada y prevención de envío repetido. Cancelación con diálogo de aplicación, sin confirmación nativa bloqueante. Plantilla privada del piloto también actualizada para futuros usos, sin reenviar ni intentar modificar el correo ya recibido.
- El servidor valida vínculo tutor/jugador, correo actual, jugador no archivado y cuotas pendientes sin historial manual, con importes/fechas coincidentes. Cuotas pagadas o modificadas requieren revisión. Escape de contenido en HTML; origen del enlace validado; vista previa limitada a administración/finanzas.
- **Mensualidades LIVE generales siguen desactivadas**: permite preparar/previsualizar, pero no enviar/cobrar. El endpoint también bloquea el envío; no es una mera desactivación visual.
- Verificación: nueva suite `test-payment-request-email.cjs` con proveedor simulado, igualdad preview/envío, doble clic, permisos/origen, flag desactivado, contenido e importes y tutor/cuotas obsoletos. Suites existentes de notificaciones y Stripe, TypeScript, lint afectado y build correctos. Ningún correo real enviado en esta tarea.
- Navegador real: cuenta administradora QA desechable, ficha del jugador ficticio existente, clic en nuevo acceso y jugador preseleccionado verificados. Correo renderizado localmente en móvil 390 px con datos de muestra, sin enviarlo. Vista previa HTTP anónima denegada 403. La cuenta QA y sus sesiones se retiraron, sin cambiar la cuenta del propietario.
- Captura: workspace `auditoria-2026-11-20/enviar-enlace-ficha.jpg`. Se conservan los 11 pagos históricos con digest `e9b3ce77d682aabd79e1097a68a22b23`. No se creó ninguna solicitud de cobro de prueba en producción.

## Retorno de Stripe sin inicio de sesión — 20 noviembre 2026, 09:26 CET

El propietario completó Checkout. La operación fue **autorización de tarjeta**, no un pago confirmado: contrato activo y schedule `sub_sched_1Udn2HGk8vSBcmVddapqXjSu`, suscripción `sub_1Udn2HGk8vSBcmVdBP1LPICl`, recibo de 1 € todavía pendiente. Consulta real de Stripe desde la nueva página: tarjeta autorizada, comienzo 20/11/2026, fin 20/12/2026, `end_behavior=cancel`. Falta acreditar `invoice.paid` y su reflejo en Academy; no se forzó ningún cobro, factura ni conciliación.

Corrección publicada `cdaffed`, Vercel `dpl_A9ga5AUYstVhfzhVcVvFM1wVDuYW`, READY:

- Nuevos Checkout de contratos Academy y solicitudes de mensualidades regresan a `/pago/resultado?session_id={CHECKOUT_SESSION_ID}`, fuera del portal protegido. Los enlaces ya creados conservan su retorno anterior; para este piloto ya completado se entregó al propietario el enlace de resultado de su sesión existente, sin repetir Checkout.
- Resultado consultado en servidor, vinculando sesión persistida, entorno, metadatos, cliente, contrato/schedule e importe. Autorización de tarjeta nunca equivale a cobro. Estados separados de pago confirmado, autorizado, procesando, atención, incompleto, caducado y finalizado. La consulta no escribe datos ni crea/intenta cargos.
- Acceso mediante identificador Stripe de alta entropía; no se acepta un UUID de contrato para consultar sin sesión. Respuesta mínima sin nombres, correos, tarjeta ni documentos financieros. Sin caché, sin indexación y sin referrer. Un identificador desconocido no dispara consultas a Stripe.
- Vista móvil azul/dorada con logo, importe, fin de suscripción, botón de actualizar, advertencia contra duplicar pagos y acceso opcional al portal. Ocho actualizaciones automáticas durante un minuto; después permite volver a consultar sin mantener un sondeo indefinido.
- Verificación: tests Stripe existentes, nueva suite de estados/vinculación/importe/privacidad sin escrituras, TypeScript, lint afectado y build correctos. HTTP anónimo 200 sin redirección, cabeceras privadas/no-referrer/noindex verificadas. Cancelación y sesión desconocida no presentan éxito. Navegador real a 390×844: resultado autorizado y botón de actualizar comprobados; captura guardada en el workspace `auditoria-2026-11-20/resultado-stripe-movil.jpg`.
- Los 11 pagos antiguos conservan `e9b3ce77d682aabd79e1097a68a22b23`. No se activaron mensualidades generales ni se modificó ningún registro financiero.

## Retirada autorizada del piloto de 1 € — 20 noviembre 2026

- Nueva instrucción del propietario: borrar su jugador demo. Antes de retirarlo se consulta el resultado de producción, que recupera Checkout, schedule y última factura directamente de Stripe: **1,00 € pagado**, fin **20/12/2026**, `end_behavior=cancel`. Academy registró `invoice.paid` a las 09:19:22 UTC (10:19 en España). La espera inicial de autorización ya terminó; no es un pago pendiente.
- `STRIPE_RECURRING_PAYMENTS_ENABLED=false` en Production. LIVE y tarjeta para recibos puntuales permanecen como estaban; no se activa la venta general de mensualidades.
- El launcher privado queda cerrado (410 para el propietario; 403 sin autorización/origen válido), sin llamadas a Stripe. La retirada no solicita otro cargo, devolución ni cambia el schedule del proveedor.
- Borrado revisado en transacción revertida: jugador demo, solicitud privada, matrícula, contrato técnico, asignaciones y plan/grupo privados sin otros usuarios. Se conservan en `payments` el recibo realmente pagado y el original cancelado, con importes, estados, fechas y referencia de factura intactos; solo se desvinculan del jugador y matrícula retirados.
- Copia privada del contexto de contrato/matrícula/colección/solicitud y recibos: `auditoria-2026-11-20/piloto-1euro-retirado.json`, en el workspace del propietario, fuera de Git. La factura original se conserva en Stripe. Nunca se borra la cuenta administradora de Roque.
- Webhook: tras validar firma y entorno, reconoce exclusivamente las repeticiones de la factura ya contabilizada (mismo ID, LIVE, EUR, pagada, 100 céntimos), el Checkout exacto ya terminado y el estado/finalización de esa única suscripción retirada. Una factura nueva, otro importe o cualquier otro contrato sigue la conciliación habitual. Así la retirada no provoca reintentos por un contrato demo inexistente ni duplica el euro.
- Pruebas de retiro, firma real simulada, importe/identidad/entorno, suscripciones finitas, TypeScript y lint correctos. Sin operaciones financieras reales de prueba nuevas. Baseline ajeno al piloto: 19 pagos, digest `d6eb9a036aa29d8fe1a96c3328f85151`; el procedimiento aborta si modifica cualquiera de ellos o los 16 jugadores reales.
- Retirada aplicada después del despliegue `a9520e7`, Vercel `dpl_Czn8dDfMdsSME9abB7J8tuiJCzmt` READY. Cero filas del jugador demo, 16 jugadores reales activos y cuenta de Roque aún administradora. Siguen 21 pagos: digest total nuevo `cf174b6b8ec293e4653b62107e341555` por la desvinculación autorizada de los dos recibos del piloto; digest de los otros 19 idéntico. Recibo de 1 € pagado y referencia `in_1Udn2HGk8vSBcmVdioT3OWbl` conservados. El estado cancelado del recibo original no representa otro cargo.

## Piloto LIVE autorizado por el propietario — 20 noviembre 2026 (histórico)

Nueva autorización expresa: una única suscripción LIVE de **1 € total, un mes, sin matrícula/extras ni renovación**, para `rokecordoba@gmail.com`. No habilita las mensualidades para el resto de familias. `STRIPE_RECURRING_PAYMENTS_ENABLED=false` se conserva.

- Fuente: fetch explícito de main, base `a78c693`; producción comparada `dpl_DZxWXaW25TQ6hChxq9bTfcdRcosJ`. Launcher limitado publicado en `b996471`, Vercel `dpl_9csDZz7eDnRqTULAqT595PgDraXf`, READY.
- Solicitud privada `9afa5f6f-1caf-4b78-89fc-40303eafc607`, creada por backend y aceptada mediante la RPC administrativa real `accept_academy_request`, con la sesión autorizada del propietario. **No es una prueba del formulario público ni de sus precios normales.** Plan inactivo, no publicado, y grupo privado de demostración. Jugador y teléfono son ficticios; la ficha de diciembre no representa entrenamientos reales.
- Jugador `0d5440c7-0b5b-454c-a515-4fe47fdb773e`, matrícula `4b868430-13ba-45e8-8495-07535a6d56bd`, tutor nuevo vinculado a la cuenta existente del propietario. No se cambió su rol ni contraseña. Sesiones administrativas de la comprobación cerradas con alcance local.
- Un recibo nuevo pendiente de 1 €: `ef24d010-287b-4f7d-98e0-cb73ee31872e`. Contrato privado `78b7e771-3b5c-4525-8baa-7dea137bd3e9`, LIVE, mensual, 100 céntimos, cero extras, un mes. Launcher exige administrador y la cuenta concreta del propietario, contrato fijo, origen exacto e importe/duración exactos; no acepta precios o destinatarios del cliente. Anónimo devuelve 403. No activa el catálogo público.
- Stripe aceptó Checkout LIVE `cs_live_cgybqR7iQwNTeIkI3I4hrTYIXTylrdnLonTJiihMuY0jKynfzdVrDUpf5q`, modo **setup**, todavía sin tarjeta ni cargo al preparar el enlace. El webhook existente crea, tras autorización, un schedule de una fase mensual con `end_behavior=cancel`. No se cobra ni se añade tarjeta guardada por parte del agente. La primera factura puede no cobrarse inmediatamente después de guardar la tarjeta.
- Correos realmente recibidos en Gmail INBOX: solicitud `1a1f804dc07e83d1` (Resend `01a1f804-da27-79e1-be9e-d4645eba0830`) y bienvenida `1a1f80702b21e3eb` (Resend `01a1f806-fea1-787c-b1f8-a4ee885892b3`). Bienvenida identificada como prueba, logo azul/dorado, botón directo a Stripe, total y fin explícitos, transferencia e instrucciones WhatsApp. Plantilla reproducible en `scripts/templates/owner-pilot-welcome.cjs`; envío asociado a la fila real de outbox `7bfc5070-139b-44ee-9508-9c58770c2fe7`. No sustituye todavía todas las bienvenidas del producto.
- Verificación: tests Stripe simulados, guardas del piloto, tests de correo, TypeScript, lint de archivos nuevos y build correctos. Logo público HTTP 200. No se certifica una revisión visual de todos los clientes de correo.
- Los **11 pagos anteriores** conservan el digest `e9b3ce77d682aabd79e1097a68a22b23`, excluyendo solo el nuevo jugador autorizado. No se modificaron importes, estados ni vínculos antiguos.

**Pendiente del propietario:** introducir tarjeta y autorizar en Checkout. Después comprobar schedule LIVE finito, factura de 1 € pagada, webhook y recibo en Academy, así como fin automático. Este piloto no acredita renovaciones, impagos, recuperación ni fin de temporada en mayo. No eliminar una factura/cobro real para limpiar la prueba. Retirar el launcher tras completar la validación; conservar la trazabilidad financiera. El plan privado sigue inactivo.

# Pagos — auditoría y diseño de implementación

## Cierre de pruebas de Karen — 19 noviembre 2026, última revisión

**Resultado:** el alta y la edición de nuevas fichas pueden utilizarse. No se declara que absolutamente todos los botones ni todos los proveedores estén certificados. Quedan configuración de negocio, revisión histórica y las limitaciones de comprobación visual indicadas abajo. Esta sección sustituye los pendientes técnicos anteriores que ya constan resueltos aquí.

### Correcciones publicadas

- `1aef473` y `9bfe966`; última versión funcional comprobada en el dominio público: Vercel `dpl_4AnstLYHuzbbr7PirHTbhQ6aw2rV`, READY.
- Alta de jugador, tutor principal y vínculo en una transacción. Reintento con la misma operación devuelve la misma ficha. El hermano reutiliza el tutor sin sobrescribirlo. Bloqueo de duplicados, incluidos archivados, correos ambiguos y fechas futuras. Un fallo no deja tutor/jugador huérfano.
- Edición de jugador y tutor también transaccional; comprueba que el tutor pertenece a la ficha. No cambia por esta vía el correo de un tutor con acceso Auth, para evitar que la ficha y su acceso diverjan. Los errores conservan los datos anteriores.
- Categoría vacía muestra «Por asignar». El botón de edición deja de ocultarse en móvil. Archivo con confirmación integrada y explicación de recuperación; no es una eliminación de historial.
- Grupos y destinatarios por grupo usan una consulta común que incluye el domingo, deduplica y excluye archivados y vinculaciones caducadas/canceladas. No se enviaron mensajes colectivos.
- Las plazas aceptadas de la campaña de Torneos aparecen en ficha, listado y filtros aunque la transferencia esté pendiente. Una solicitud sin aceptar no cuenta como plaza. La campaña deja de contar como vigente después del 3 de enero de 2027; el historial se conserva.
- Cambios explícitos de día/hora del grupo estructurado actualizan sus sesiones futuras automáticas dentro de la vigencia de las matrículas. Se conservan sesiones pasadas. Se bloquea la reprogramación si hay asistencia, modificaciones manuales o agenda antigua sin matrículas vinculadas. No se ha reconstruido ninguna agenda histórica durante esta entrega. El calendario se actualiza; el cambio de horario no envía por sí solo un aviso a las familias.
- Migraciones aplicadas sin backfill: `20261119214731`, `20261119214732`, `20261119215652`, `20261119215654`.

### Evidencia de pruebas

- 41 suites locales iniciales correctas, más la nueva `test-manual-player.sql`: **42 suites** de reglas, pagos, correo, oferta, roles, prorrateo, asistencia, recibos y altas. Suites afectadas repetidas tras los cambios. PostgreSQL aislado UTF8 y rollback; Stripe simulado. TypeScript, lint y build pasan; lint mantiene advertencias del repositorio, no se presenta como libre de advertencias.
- Diez verificaciones conectadas en rollback: alta manual atómica; Campus; reutilización del hijo; cola de correo; Torneos/justificante/ingreso idempotente; oferta pública con ocho límites de prorrateo; alta manual con ocho límites y dos grupos; privacidad de recibos; aforos/Plus; edición y reprogramación de agenda. El digest de pagos fue el original después de cada comprobación. `scripts/test-final-karen-rollback.sql` conserva el último escenario reproducible.
- API real con dos cuentas desechables: alta, reintento, segundo hermano con el mismo tutor, edición, rechazo de dorsal inválido y cambio de correo de acceso, archivo/restauración. La familia solo ve sus dos hijos de prueba, no ve pagos ajenos ni el registro interno de operaciones y tiene denegadas las RPC administrativas.
- Versión publicada: 15 rutas administrativas responden sin error; nueve accesos administrativos quedan denegados al tutor; dos rutas de actividades/inscripción familiar responden correctamente. Son pruebas HTTP de acceso/renderizado, no clics completos de todas sus pantallas.
- Navegador real en producción: login de administrador, alta completa con tutor, edición de categoría y talla y verificación de la ficha persistida. El diálogo nativo antiguo de archivo bloqueó el navegador de automatización. Se reemplazó por el diálogo integrado, pero **queda pendiente repetir visualmente archivo/restauración, sesión familiar y móvil**. Esos estados y permisos se comprobaron por API/SQL. La compilación aislada se retiró al terminar. No se oculta este límite ni se atribuye al usuario un fallo de la aplicación.
- Gmail: se releyeron las cuatro entregas anteriores, todas en INBOX con SPF/DKIM/DMARC correctos: solicitud `1a1f51b4ee76cc03`, confirmación de demostración `1a1f549306caf528`, invitación `1a1f5492ed33aa3d`, recuperación `1a1f54a4113405d5`. No son cuatro nuevos envíos en esta revisión. La confirmación sigue siendo una demostración renderizada sin matrícula financiera persistida; no acredita una aceptación con cobro real de extremo a extremo.
- Asesor de seguridad: no añade avisos para las nuevas funciones SECURITY INVOKER. Siguen las advertencias anteriores sobre funciones SECURITY DEFINER y contraseñas filtradas. No se ampliaron permisos para silenciarlas.

### Limpieza y conservación

Las dos cuentas y los dos jugadores de prueba, su tutor y sus operaciones se eliminaron. Cero usuarios `qa-final-*`/`qa-readiness-*` y cero filas en `manual_player_requests` al cerrar. Los usuarios de comprobación HTTP también se eliminaron. Se retiraron las credenciales temporales y se detuvieron los servidores locales.

| Datos originales | Filas finales | Digest final, igual al inicial |
| --- | ---: | --- |
| Pagos | 11 | `e9b3ce77d682aabd79e1097a68a22b23` |
| Jugadores | 16 | `c360e872784dfe3a6551eb46cf5f0812` |
| Tutores | 21 | `f58812a50087db64a251255b28d0c105` |
| Calendario | 7 | `5353fe35735ab612253526a3872d3d78` |

### Qué falta para cerrar la puesta en marcha

1. **Configuración confirmada por el negocio:** los 12 grupos publicados siguen sin entrenador, aforo ni intervalo de años configurados. No se han inventado. El funcionamiento del entrenador requiere asignarlo al grupo; la validación automática de edad/aforo requiere esos valores.
2. **Histórico, con el propietario:** 16 jugadores sin categoría, cero matrículas operativas de Academia, cinco grupos de correos duplicados y diez tutores sin usuario. Los ocho pagos antiguos de Academia sin concepto/mes requieren revisión. «Sin vencidos» no significa que se hayan generado todas las cuotas. Ningún dato antiguo se ha reasignado ni conciliado por inferencia.
3. **Stripe mensual:** continúa desactivado por instrucción del propietario. No se ejecutaron operaciones Stripe ni cambios de flags en esta revisión. El último ensayo de ciclo TEST sigue bloqueado por `more_permissions_required`; falta verificar alta, renovación, fallo, recuperación y final de mayo antes de habilitarlo. El flag general LIVE preexistente se conserva y no debe confundirse con mensualidades activas.
4. **Validación visual pendiente:** repetir los clics citados al resolver el bloqueo del navegador. No se certifican todos los flujos de documentos, métricas, gamificación, gastos o trabajadores con esta pasada. Las suites prueban sus reglas/permisos donde corresponde; no equivalen a todas las interacciones visuales.
5. **Mejoras restantes:** revisión de la pantalla antigua de solicitudes, persistencia de borradores al cambiar de actividad, limitación de abuso de formularios públicos, revisión individual de avisos de seguridad, catalán de los componentes nuevos y bienvenida animada. Recordatorios y reintentos de correo siguen siendo acciones de administración; no se ha añadido un servicio automático de seguimiento.

Para empezar: Jugadores → Nuevo jugador → ficha y tutor → asignación de actividad y revisión de tarifa. Aceptar una plaza no acredita haber recibido dinero. Las fichas antiguas con advertencias se revisan antes de asignarles cuotas nuevas.

## Corrección solicitada por Karen — 19 noviembre 2026, noche

Esta sección actualiza los pendientes de alta manual, domingo y correo de la auditoría de la tarde. No depura datos anteriores ni activa suscripciones.

- Alta manual: incorporación con fecha completa; 1–7 = 100 %, 8–15 = 75 %, 16–22 = 50 %, 23–fin = 25 %. Misma regla pública; próximas mensualidades el día 1 hasta mayo. Revisión con primera cuota, matrícula/Plus separados, calendario y total antes de confirmar. El plan de dos sesiones exige grupo entre semana y domingo. Bloqueos de edad/aforo, plan obsoleto, solapamiento, matrícula duplicada y pagos históricos ambiguos; reintento idempotente. RPC anterior conservada por compatibilidad, interfaz nueva usa `assign_family_plan_v2`.
- Domingo: ambos grupos forman parte del acceso del entrenador y el calendario familiar. Pase de lista usa una única lista autorizada por sesión; rechaza jugador ajeno y fecha equivocada. Nuevas asignaciones generan solo las sesiones que faltan durante su vigencia; no reconstruyen la agenda de jugadores antiguos ni alteran eventos existentes. Cambios posteriores de horarios siguen requiriendo revisar las sesiones ya generadas; no se migran agendas automáticamente en esta entrega.
- Alta manual: confirmación en la cola al crear la plaza; acceso familiar antes del envío; fallo de correo no aparenta que la asignación falló. La bandeja «Estado de correos» identifica «Alta manual de Academia» y permite reintentos. Sin tutor principal único, se avisa a Karen para revisión; no se infiere destinatario entre duplicados.
- Academia/Campus: el mensaje diferencia invitación enviada, cuenta existente y acceso pendiente de revisión. Instrucciones de transferencia y datos de la plaza dentro del propio correo, con logo azul/dorado; sin depender de abrir una bienvenida externa. La autorización de plaza nunca acredita el pago.
- Pruebas locales: límites de prorrateo, céntimos, extras, segundo grupo obligatorio, grupos invertidos, versión obsoleta, aforo, idempotencia, cola, RLS entrenador/familia, bajas y asistencia. PostgreSQL local UTF8, BEGIN/ROLLBACK. Suites Karen, notificaciones, oferta y eventos correctas. Lint: cero errores, 268 advertencias preexistentes; TypeScript y build correctos.
- Prueba conectada `scripts/test-karen-production-rollback.sql`: ocho límites de prorrateo manual contra esquema/RLS reales, dos grupos, sesiones de domingo, cola única, solapamiento y cuotas hasta mayo. Todo revertido, sin enviar mensajes desde esa transacción.
- Entrega real a Gmail INBOX: confirmación de demostración `1a1f549306caf528` (Resend `01a1f549-2cd6-7cec-95f4-6d7585bf520b`) e invitación `1a1f5492ed33aa3d`, ambas con SPF/DKIM/DMARC correctos. La confirmación usa el renderizador real con datos aislados, claramente marcada PRUEBA, sin inscripción/recibos persistidos. No se presenta como una aceptación financiera real de extremo a extremo.
- Recuperación real recibida: `1a1f54a4113405d5`. Invitación y recuperación consumidas solo para una cuenta QA nueva en alias del buzón autorizado; verificados destino correcto de establecer contraseña, creación/cambio, inicio de sesión por contraseña y revocación global. Cuenta habitual del dueño intacta.
- Stripe: no se han ejecutado operaciones ni modificado configuración. `STRIPE_RECURRING_PAYMENTS_ENABLED=false`; el flag general LIVE ya estaba `true` en el baseline de producción y se conserva, no se activa en esta tarea. No confundir la bandera general preexistente con habilitar las mensualidades.
- Migraciones publicadas: `20261119193027`, `20261119193029`, `20261119193030`. Sin backfill. Revisión del asesor: única nueva función pública SECURITY DEFINER `get_session_players`, intencionalmente limitada a nombre/id, con auth + acceso explícito a la sesión y revocación anónima. Las advertencias anteriores no se ocultan; referencia: https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable .
- Baseline preservado: pagos 11 / `e9b3ce77d682aabd79e1097a68a22b23`; jugadores 16 / `c360e872784dfe3a6551eb46cf5f0812`; tutores 21 / `f58812a50087db64a251255b28d0c105`; membresías 0; calendario 7 / `5353fe35735ab612253526a3872d3d78`. Verificados de nuevo tras la limpieza visual final: mismos recuentos y digests; cero cuentas QA de esta tarea.

### Cierre y publicación

- Publicado `6c2f74d` en `dpl_7YwXvwvvuXsbqBkGqWLC4CaXS7GY`, READY, comprobado también desde `www.academycostabrava.com`.
- Prueba conectada adicional en rollback con entrenador y familia QA: acceso al jugador del domingo, lista por sesión, inserción de asistencia, rechazo de fecha incorrecta, calendario/nombre del grupo para su familia, denegación de lista completa a la familia y ausencia de pagos visibles al entrenador. Todo revertido; no se alteró ningún trabajador existente.
- Revisión visual de producción: plan de 140 €, martes + domingo, fecha 23/11/2026 → 35 € (25 %) + 30 € de matrícula = 65 € iniciales; siguientes seis cuotas de 140 €, final mayo, total 905 €. Botón de revisión bloqueado sin domingo. No se pulsó confirmación: la persistencia se verificó en rollback.
- Captura: `auditoria-2026-11-19/alta-manual-prorrateo.jpg` en el workspace del propietario. Ficha y dos cuentas QA eliminadas después de revocar sesiones; PostgreSQL temporal detenido. Configuración temporal y enlaces de autenticación retirados del disco.

## Auditoría funcional integral — 19 noviembre 2026, tarde

Esta revisión complementa la anterior: una ruta HTTP correcta no equivale a haber pulsado todos sus botones. No se certifica todavía el ciclo completo de suscripción ni todas las entregas de correo.

### Evidencia y alcance

- Base comparada mediante fetch explícito de `origin/main`: `820445ac3e7787358cfe7d27abd59ef3573bb191`, producción `dpl_8QRm4nC5o3ZsFCRiS77t5dPFTEKC`. Se trabaja en la copia activa, sin desplegar snapshots históricos.
- Suites Node correctas: `test:karen`, `test:events`, `test:notifications`, `test:offering`, `test:management`, `test:stripe`. Stripe simulado no acredita aceptación del proveedor.
- Quince scripts SQL en PostgreSQL local aislado, con rollback: acceso, asistencia, solicitudes de cobro, separación reserva/pago, checkout y fuentes comerciales, oferta conectada, eventos, planes familiares, duplicados de tutor, cargos, entrenadores, justificantes, repartos manuales y correcciones. No operan sobre pagos reales.
- Siete comprobaciones conectadas en transacciones revertidas: oferta/prorrateo, Campus, reutilización de inscripción, cola de correos, eventos, RLS de recibos y disponibilidad/aforo. Digest verificado tras cada prueba.
- 42 rutas autenticadas sin error de servidor: 28 de administración y 14 de familias. Esto verifica acceso/renderizado HTTP; no es cobertura de todas las interacciones.
- Recorrido visual real: validación del formulario público de Academia; dos grupos y resumen de primera cuota; Campus, pack completo, hermano y talla; acceso/cierre de sesión familiar; hijo existente en Campus/Torneos; limpieza de datos y consentimientos al cambiar de hijo; tarifas y solapamientos de torneos; pagos familiares sin cuotas inventadas.
- Recorrido administrativo real: alta de jugador ficticio, reutilización de tutor existente por email, ficha y accesos de asignación/pagos, cuadro de cobro sin recibos (confirmación bloqueada), búsqueda y revisión de solicitud, inscripción administrativa de Campus con tutor precargado, finanzas/gastos y validación obligatoria. No se confirmó un cobro desde la interfaz ni se creó un trabajador real.
- Edición real de las descripciones de los planes de 75/140 € desde Gestión de Academia: se sustituye el texto antiguo «mes parcial sujeto a revisión/sin prorrateo» por los cuatro tramos confirmados. Comprobado en la landing pública. Importes y condiciones económicas existentes intactos.

### Solicitud, correo y cobro de demostración

- POST real `/api/enrollment`, solicitud `ce069ff5-22d0-4f5c-9e07-b97aa5dc5df0`, identificada expresamente como PRUEBA AUDITORÍA. Correo autorizado a `rokecordoba@gmail.com`.
- Entrega real comprobada en Gmail INBOX: mensaje `1a1f51b4ee76cc03`, 19/11/2026 18:39:29 UTC, proveedor `01a1f51b-4b0b-7ba9-b9e7-b050ad0d3d4e`. SPF, DKIM y DMARC correctos. HTML con logo, azul/dorado y selección de Academia; informa de solicitud recibida y de que todavía no hay plaza ni cobro confirmado. No exige entrar al portal para leer esos datos.
- La misma solicitud se aceptó dentro de BEGIN/ROLLBACK: vínculo jugador–tutor, membresía, primera cuota del 25 % de 75 € = 18,75 €, registro de transferencia ficticia e idempotencia al repetir aceptación/cobro. Todo revertido; la prueba no ingresó dinero. La matrícula de 30 € es un concepto separado: el presupuesto inicial de la solicitud era 48,75 €.
- Esta entrega verifica el correo de solicitud recibida. Las plantillas/colas de aceptación y acceso se probaron en código y rollback; no se afirma recepción real de esos otros mensajes ni establecimiento real de contraseña en esta auditoría.
- Stripe TEST real: diagnóstico `98c595d0-705b-43d9-b379-f50dac4172d5`, operación `create_test_clock`, rechazado por `StripePermissionError / more_permissions_required`. No se creó reloj, cliente ni suscripción. Falta habilitar permisos TEST y repetir alta, renovación, fallo, recuperación y fin en mayo. No se activó LIVE.

### Correcciones pequeñas incluidas

- Dashboard: «Jugadores registrados» muestra las fichas existentes y distingue en el subtítulo cuántos tienen plaza vigente/próxima; cero vinculaciones ya no aparenta cero jugadores registrados.
- Inscripción: transferencia seleccionada inicialmente; mensualidades con tarjeta identificadas como petición pendiente de activación mientras la configuración no permita cobros recurrentes. No se promete un cargo automático habilitado.
- Ficha/pagos: «asignar plan para crear cuotas pendientes» sustituye la afirmación equívoca de generar una suscripción.
- Buscador global: se corrige el filtrado adicional de resultados remotos que ocultaba jugadores existentes; resultados con identidad explícita, control de respuestas obsoletas, exclusión de archivados y título accesible del diálogo. Accesos de solicitudes/gestión actualizados al menú nuevo. La búsqueda de la tabla por tutor también se verificó.

### Pendientes priorizados: no son solo Stripe

1. **P1 — Domingo en asistencia/calendario.** La aceptación guarda ambos grupos en `academy_group_assignments`, pero el pase de lista (`coach/session/[id]`) filtra por `children.team_id`. Hay que integrar el grupo secundario en permisos, convocatorias, calendario y asistencia y probarlo con un entrenador de cada grupo.
2. **P1 — Alta manual coherente.** El asignador manual mantiene meses completos y pide crear el primer mes parcial aparte. Unificarlo con el prorrateo de solicitudes y con la elección explícita de ambos grupos; actualmente Karen puede obtener resultados distintos según la entrada utilizada.
3. **P1 — Depuración histórica supervisada.** Antes de los fixtures de esta auditoría: 16 fichas (incluye demo antiguo) sin vinculación operativa, categorías por asignar, 5 grupos de correos de tutor duplicados y 10 tutores sin usuario Auth asociado. No asignar actividad, fusionar tutores ni crear cuentas por inferencia. Revisar con el negocio jugador por jugador.
4. **P1 — Suscripciones y correos completos.** Resolver el bloqueo de permisos TEST y verificar el ciclo real; completar recepción de aceptación, acceso familiar y recuperación, además del correo de solicitud ya entregado. No basta con que el proveedor acepte el envío.
5. **P2 — Simplificación pendiente.** Revisar una solicitud de Academia sigue abriendo la pantalla antigua de leads y consultas, con ruido comercial. Cambiar de Academia a Campus/Torneos desde el formulario general abandona el borrador. Separar las entradas con claridad o preservar los datos.
6. **P2 — Configuración de negocio.** Aforos y años de grupos no definidos en todas las fichas; discrepancia de viernes entre PDF y web registrada en la sección previa; distinguir el teléfono general 654139429 del de justificantes 691179600. Confirmar propósito, no sustituir números sin criterio.
7. **P2 — Idiomas y bienvenida.** Los nuevos componentes de selección/actividades contienen texto español fijo; completar catalán. El correo transaccional auditado es estático con marca, no la animación GIF/sobre planteada anteriormente.
8. **P2 — Seguridad preventiva.** Asesor de salud sin incidencias. Persisten avisos SECURITY DEFINER anónimos (perfil público por token y pedido de tienda) y funciones autenticadas que requieren revisión individual de permisos; no todos implican exposición. Protección de contraseñas filtradas desactivada. Añadir limitación de abuso a formularios públicos; honeypot y límites de la cola no equivalen a rate limiting de solicitudes. No se han ampliado permisos para resolver avisos.

### Integridad y validación final

- Baseline financiero: 11 pagos, digest `e9b3ce77d682aabd79e1097a68a22b23`. Conservado en todas las comprobaciones conectadas y después de editar textos de oferta.
- TypeScript, build, suites de oferta/gestión y catálogo conectado correctos tras los cambios; lint completo sin errores (273 advertencias acumuladas, seis en payments-list).
- Publicación verificada: `23d3df2` en `dpl_EUrdbBjy7AhXzMFC8p5BxKZprUS6`, seguida del buscador `ba6f100` en `dpl_EnaEndckogu9t9o6fk5G6maVyyRz`, ambas READY con el dominio público. Contador y disponibilidad de pagos observados en producción.
- Ajuste final del buscador publicado en `7e9f2bf` / `dpl_CcBrNcMjHp4PipmiZkuZNkqdYqyU`, READY y dominio asignado. Verificado visualmente: encuentra los dos jugadores QA, abre la ficha y ya no muestra «sin resultados» junto a los resultados.
- Limpieza completada: sesiones QA revocadas globalmente; eliminados los dos usuarios temporales, dos jugadores ficticios, tutor de prueba y solicitud/outbox etiquetados. Consulta final: cero fixtures de esos IDs y los 11 pagos con el digest original. Se conserva el demo histórico y el correo efectivamente recibido en Gmail. PostgreSQL local de esta auditoría detenido.
- Captura del dashboard durante la prueba: `auditoria-2026-11-19/dashboard.jpg` en el workspace del propietario; muestra 18 fichas porque incluye los dos jugadores QA ya eliminados. Captura adicional `buscador.jpg`.


## Dashboard visual y portal de actividades — 19 noviembre 2026

- Inicio administrativo con marca azul marino/dorado, tarjetas de plazas únicas, solicitudes, vencimientos y cobrado; buscador de jugador/tutor, filtros por actividad y categoría, próximos pasos y resumen de gastos. El selector mensual cambia el resumen económico; no reconstruye un balance histórico de deuda (usa saldos actuales con corte de vencimiento).
- Navegación principal reducida a Inicio, Jugadores, Solicitudes, Gestión de Academia, Cobros y finanzas y Trabajadores. Las herramientas anteriores siguen disponibles en «Más herramientas»; archivo/restauración conservados en Jugadores → Archivo y herramientas.
- Bandeja única de solicitudes con accesos a la revisión existente de cada rama. Aceptar no marca pagos como cobrados. Justificantes y «esperando pago» de esta bandeja corresponden a Torneos; los recibos aceptados de Academia/Campus se gestionan en Finanzas.
- La ficha del jugador abre en información general y acerca la asignación de plan, Campus, equipos de Torneos y pagos. Alta manual pide nombre/correo/teléfono del tutor y reutiliza su ficha por correo, sin sobrescribirla. Después dirige a elegir actividad. **El asignador manual de planes sigue siendo el anterior de meses completos**; se explicita el primer mes parcial por separado. El prorrateo automático acordado pertenece al flujo de solicitud/aceptación de Academia, no se ha reescrito la contabilidad manual.
- Portal «Mis actividades»: ofrece Academia, Campus y Torneos; muestra inscripciones y solicitudes enviadas con una cuenta verificada. Campus reutiliza hijo, tutor y contacto, y pide nuevas autorizaciones. Cambiar de hijo limpia campos y consentimientos. El servidor valida propiedad del hijo, normaliza identidad/email y rechaza una solicitud existente; las solicitudes públicas antiguas no se atribuyen retroactivamente por coincidencia de correo.
- Comprobación visual interactiva de componentes reales con datos ficticios: escritorio/móvil, búsqueda por tutor, filtro Campus y justificantes. Lectura real del loader: 16 jugadores, 12 solicitudes, relaciones correctas y proyección sin datos médicos. Pruebas simuladas de saldos parciales, abonos anulados, céntimos, cuotas futuras, fechas ausentes, propiedad del hijo, duplicados, versión obsoleta y origen ajeno. No envían correos ni crean pagos.
- Sin cambios de esquema, registros de pago, acceso de trabajadores ni activación Stripe LIVE. Siguen pendientes los ensayos completos del proveedor, entrega efectiva de correos a buzón y las revisiones históricas indicadas abajo. Publicado código `7ad9350` en `dpl_FMWv3dpVBjh28ydk4wRZ3bWAHMBh` (READY), con dominio `www.academycostabrava.com`. Quince rutas administrativas HTTP 200 con administrador; nueve accesos administrativos rechazados a familia; portal de actividades y formulario Campus HTTP 200 con familia autenticada. Cuatro rutas públicas verificadas. Cuenta temporal revocada/eliminada, cero cuentas QA restantes. Los 11 pagos conservan el digest `e9b3ce77d682aabd79e1097a68a22b23`. TypeScript, build, lint sin errores y suites `test:karen`, `test:events`, `test:notifications`, `test:offering` y `test:management` correctas.

## Gestión conectada — 19 noviembre 2026

### Oferta publicada y solicitud

- Gestión de Academia (`/admin/gestion`) reúne Academia, Campus y Torneos. Cada rama separa **oferta/horarios**, **solicitudes** y **participantes**; Finanzas conserva el registro de cobros.
- Academia: 12 grupos recuperados de web y dossier, incluidos porteros y domingos; los dos planes vigentes (75/140 €), matrícula de 30 € para nuevos jugadores y Plus anual opcional de 50 €. Los viernes conservan 17:30–19:00, horario web previamente confirmado; el PDF original dice 17:00–18:30. El PDF es un documento estático y no se regenera al editar el gestor. No se inventan aforos ni años exactos de cada categoría: se dejan pendientes en las fichas de grupos y secretaría comprueba edad/nivel.
- Fuente de Academia: `teams` y `membership_plans`, también utilizados por la operativa. Campus: programa estructurado en la misma edición de `campuses`. Torneos de Navidad: programa y precios en `event_campaign_settings`. Las páginas públicas y los formularios leen estas fuentes; el formulario rechaza una versión que haya cambiado antes de enviarse.
- Campus Navidad 2026–2027 publicado con las fechas, semanas, horarios, porteros, nacidos 2013–2022 y tarifas facilitados. Nuevas ediciones con programa se crean desde Gestión; las ediciones antiguas se conservan. El descuento de hermano sigue requiriendo comprobación administrativa.
- Academia guarda la selección de plan, grupo, domingo adicional, fecha de incorporación, Plus y forma de pago en un snapshot calculado en servidor. Campus guarda programa/precio solicitado; Torneos conserva su catálogo solicitado para revisar precios sin sustituirlos por tarifas futuras. Los textos editoriales generales, fotografías y PDF no forman parte de este editor de oferta.

### Familia, aceptación y pagos

1. La familia consulta la oferta, elige y envía. Academia y Campus no exigen cuenta previa. Torneos conserva la verificación de correo existente para vincular con seguridad jugador/documentación; por tanto, el acceso inicial todavía no es idéntico en las tres ramas.
2. Correo de **solicitud recibida**, sin afirmar plaza ni cobro. Administración ve la selección concreta.
3. Aceptar Academia crea/reutiliza jugador y tutor, asigna grupo principal, conserva ambos grupos si hay domingo, crea membresía y recibos pendientes en una transacción. Reintentar no duplica recibos. Duplicados de tutor/jugador, solapamientos o cuotas históricas ambiguas bloquean la aceptación.
4. Primera cuota confirmada por el propietario: días **1–7 = 100 %; 8–15 = 75 %; 16–22 = 50 %; 23–fin = 25 %**. Se redondea a céntimos. Las cuotas siguientes vencen el día 1 y terminan en mayo; el día 5 es el límite operativo de seguimiento, no un segundo cobro. Matrícula y Plus separados, sin repetirlos cuando ya constan.
5. La aceptación solicita el acceso familiar: reutiliza una cuenta cuyo email ya está verificado o envía invitación para crear contraseña. Nunca envía contraseña ni restablece la de una cuenta existente. Errores se comunican al administrador y requieren revisión/reintento del acceso; no se deshace una plaza ya aceptada.
6. Correo de **plaza aceptada** con jugador, elección y siguientes pasos. Campus/Torneos: transferencia, importe revisado y WhatsApp 691 17 96 00. Academia: primer pago/matrícula/Plus por transferencia; si se solicitan mensualidades, se prepara la autorización finita sobre recibos futuros cuando el proveedor esté habilitado. Aprobar, invitar y autorizar tarjeta no registran ingresos.
7. Stripe queda reservado a suscripciones de mensualidades de Academia. Nuevos cobros únicos por tarjeta, Campus, Torneos y adaptador antiguo quedan cerrados; se mantienen webhooks y cancelaciones para reconciliar intentos anteriores. No se modifica el histórico ni se cancelan contratos reales automáticamente.

### Comprobaciones y pendientes reales

- Publicado código `b8f23c0` en `dpl_BmqLmvqBd2u1pQfo5f3nm1hBFrG9`, estado READY y dominio `www.academycostabrava.com`. Doce rutas administrativas, incluidos los cuatro accesos de Gestión, responden correctamente con administrador; siete accesos administrativos rechazados a familia. Cuenta QA revocada/eliminada. Comprobaciones HTTP/servidor, sin revisión visual interactiva en esta entrega (navegador no disponible).
- Migración `20261119165354_connected_business_offering`: aditiva salvo admitir aforo pendiente (`NULL`) en grupos. RLS administrativa para asignaciones de grupos; función de vinculación Auth solo servidor. Snapshots de precio protegidos frente a escrituras públicas.
- Refuerzo `20261119170735_protect_campus_quote_and_status_updates`: protege también `campus_details` frente a escritura directa pública, sin impedir cambios autorizados que conservan las condiciones. Probado localmente y con ROLLBACK conectado; 11 pagos y digest `e9b3ce77d682aabd79e1097a68a22b23` intactos después de la verificación final. No se enviaron correos ni se hicieron cargos de prueba.
- Tests de cálculo (ocho límites de tramo, céntimos, mayo sin junio, versiones, precios de Campus/Torneos), PostgreSQL local y prueba conectada con ROLLBACK: membresía, dos grupos, recibos, idempotencia, rechazo de precio falsificado y conservación íntegra de pagos existentes. Lectura real del catálogo: 12 grupos, 2 planes, 1 campus y 3 torneos.
- Pruebas de correos personalizados: abonos parciales/vencidos, exclusión de mensualidades futuras del primer pago, activación de tarjeta pendiente y solicitudes cuyo estado ya cambió; solo simuladas, sin red. Formularios y landing de Academia/Campus/Torneos comprobados por HTTP, con horario/tarifa publicados.
- TypeScript, lint sin errores, compilación y suites anteriores de pagos, familias, actividades, correo y Stripe simulado correctas. Estas pruebas no acreditan entrega de correo al buzón ni cobro de tarjeta.
- **Mensualidades LIVE todavía desactivadas**: sigue pendiente el ciclo completo TEST (primera cuota, siguiente, fallo y finalización); el último diagnóstico del proveedor rechazó la creación de Test Clock por permisos de clave. La solicitud puede guardar la preferencia de tarjeta, pero el correo explica que no hay cobro automático aún. No afirmar que solo queda cambiar un interruptor.
- **Histórico por revisar**: 16 jugadores sin vinculaciones operativas antes de esta entrega; 21 tutores con cinco grupos de correos duplicados, diez sin cuenta y dos contactos incompletos. Ocho recibos antiguos de cuatro jugadores carecen de mes/concepto suficiente. No se infieren datos ni se asignan nuevas cuotas a esas familias.
- **Operativa de segundo grupo**: se guardan ambos vínculos y se incluyen en el listado administrativo de grupos. Las pantallas heredadas de entrenadores, asistencia y calendario que dependen de `children.team_id` necesitan una revisión separada antes de afirmar cobertura completa del segundo grupo. El horario de la oferta no genera automáticamente sesiones de calendario ni envía avisos de cambio a familias ya inscritas.
- **Ediciones antiguas y torneos nuevos fuera de campaña** conservan sus gestores operativos; la automatización de alta completa descrita corresponde a las nuevas solicitudes de Academia y los programas/formularios específicos conectados en esta entrega. Solicitudes antiguas sin elección estructurada requieren revisión manual.
- Seguridad: sin avisos nuevos para los objetos de esta entrega. Persisten avisos anteriores de funciones públicas, compartición y Auth; véanse [RPC públicas](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable) y [protección de contraseñas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). No se cambiaron cuentas de trabajadores ni políticas del proveedor.

## Recibos para familias y organización mensual — 19 noviembre 2026

- El propietario confirma que quiere recibos para las familias y una administración clara por meses. Sustituye el requisito anterior de implementar facturación fiscal en esta entrega.
- Descarga privada de PDF desde el historial de cada familia y filtro por mes cubierto/vencimiento. Los pagos guardados son la fuente del recibo, generado bajo demanda: no se crea un archivo fiscal inmutable ni se envía automáticamente. Incluye estado, importes, abonos, anulaciones e indicación de IVA incluido, sin aumentar precios.
- La consulta familiar usa RLS. Para tienda, se comprueba el correo confirmado de Auth contra el comprador del pedido antes de leer el recibo con privilegios de servidor. No se amplían políticas ni se ofrece acceso de servicio a recibos de otros jugadores.
- Finanzas → Recibos del mes incluye todas las procedencias, incluso cargos sin matrícula/plan: academia, campus, torneos, tienda y otros. Selector mensual, búsqueda, filtros de procedencia/estado, abonado y pendiente por recibo, descarga PDF y exportación CSV del filtro. Paginación de lectura para no truncar meses con más de 500 recibos. La vista general distingue dinero recibido durante el mes de recibos que vencen ese mes.
- Pruebas: propiedad, acceso denegado, comprador confirmado/no confirmado, parcial/anulado/Stripe, consulta de todas las procedencias, paginación y errores. RLS conectada con fixtures y ROLLBACK demuestra aislamiento entre familias y pérdida de acceso al retirar el vínculo. TypeScript, lint, suites financieras/familiares, i18n y build correctos; PDF inspeccionado visualmente. Navegador con cuenta QA y respuestas sintéticas verifica filtros, CSV, escritorio y móvil; las consultas reales de lectura también responden correctamente.
- No se crean ni modifican pagos reales. Digest comprobado: 11 pagos, `e9b3ce77d682aabd79e1097a68a22b23`. Cuentas temporales revocadas y eliminadas. Las limitaciones del proveedor Stripe y la falta de prueba de recepción real de correo descritas abajo siguen vigentes.

## Solicitudes de cobro desde administración — 19 noviembre 2026

- Nuevo flujo `/admin/finanzas/solicitudes`: crear recibos mediante el editor existente, seleccionar tutor y recibos, preparar pago único o mensualidades finitas y compartir enlace por correo/copia/WhatsApp. Visible también en pagos de cada jugador y en el portal del tutor designado. Manual: `docs/ADMIN-BILLING.md`.
- No se usa el adaptador antiguo que sustituye recibos: las solicitudes nuevas conservan importes, descuentos, vencimientos y referencias de los recibos seleccionados. Cobro transaccional sobre esos recibos solamente tras confirmación válida. No hay backfill ni cambios en pagos existentes.
- Nuevas tablas con RLS y RPC de escritura exclusivas de service_role. Tutor exacto y vínculo con el jugador comprobados en servidor/base, protección contra origen externo, total alterado, cobro duplicado y solapamiento con otro Checkout/abono manual. Bloqueos ordenados y cancelación en dos fases.
- Suscripción: autorización de tarjeta en Checkout setup; primera cuota en el primer vencimiento, mensualidades iguales/consecutivas, fin automático. Matrícula/extras independientes. La aceptación no se contabiliza como pago. Cancelar no borra recibos ni produce devolución automática.
- Migraciones aditivas aplicadas: `20261119100055_admin_billing_requests`, `20261119102115_billing_request_lock_order`. Asesor de seguridad sin nuevos avisos para estos objetos; permanecen los avisos anteriores.
- Pruebas locales: PostgreSQL 17 desechable con rollback (propiedad, RLS, snapshot, duplicados, modo TEST, bloqueos), SDK Stripe simulado, TypeScript, lint y build Preview. Pruebas conectadas: acceso admin, rechazo anónimo/familia/origen ajeno; tutor ajeno no abre ni acepta; pago único y suscripción crean/reutilizan/caducan Checkout TEST sin tarjeta. Resend acepta el correo al buzón oficial `delivered@resend.dev`, reenvío idempotente; no demuestra bandeja real.
- Reloj TEST: tres intentos, incluido uno posterior a que el usuario comunicase activar el permiso, rechazados en `create_test_clock` con `StripePermissionError / more_permissions_required`. No se ha validado todavía primera factura, siguiente cuota, fallo y fin en el proveedor. La ruta de diagnóstico requiere admin y Preview, y devuelve 404 en Production. No se han cambiado los flags de ventas: pago único LIVE conserva la activación previa; mensualidades LIVE siguen desactivadas.
- Fixtures y cuentas QA eliminados, sesiones revocadas. El histórico se compara antes/después de cada prueba conectada; 11 pagos existentes conservados. No se ha realizado ningún cargo real.
- Publicado y verificado: commit `1eac1ab`, despliegue `dpl_H4wc2MjmHGUkvTAN1yuonxSDQSwn`, dominio `www.academycostabrava.com`. API administrativa devuelve `cardEnabled=true`, `recurringEnabled=false`, `emailConfigured=true`. En producción se comprueba creación/reintento/cancelación de ambas solicitudes con fixtures, sin abrir Checkout LIVE. Listado con recibos/tutor, pantalla del tutor y rechazo de otra familia correctos. Ocho rutas administrativas 200, familia rechazada de finanzas; diagnóstico Test Clock 404 en Production. Digest final de los 11 pagos: `e9b3ce77d682aabd79e1097a68a22b23`; cero solicitudes/cuentas QA residuales. Build local y suites `test:karen`, `test:payments`, `test:stripe` correctos.

Esta sección añade el flujo administrativo; no afirma que las mensualidades LIVE ni la facturación fiscal estén listas. El permiso pendiente corresponde a la clave TEST desplegada en Preview.

## Titular, IVA y muestras — 19 noviembre 2026

- Titular y NIF facilitados por el propietario guardados en los ajustes de producción (sin duplicar sus identificadores en este repositorio). Nombre comercial: Academy Costa Brava. El propietario indica no añadir dirección; permanece vacía.
- Tipo confirmado por el propietario: 21 % siempre incluido en el precio final. `invoice_tax_rate=21`, `prices_include_vat=true`. No se añade IVA a los importes actuales ni se alteran pagos existentes. Aviso público en español, catalán e inglés.
- Tres muestras a la dirección personal confirmada: confirmación de correo, recuperación y recepción de solicitud. Resend aceptó los tres mensajes; consulta del estado de entrega devuelve 401 con esta clave. No se ha confirmado recepción en bandeja, ni completado un alta o una recuperación real. IDs de proveedor: `01a1f350-5eee-71db-8388-73c280c67fa1`, `01a1f350-5eee-720f-b90f-f009f0bfb3e7`, `01a1f350-5eee-713f-b0cc-22987d07baa3`.
- La facturación fiscal automática y el archivo mensual por familia NO están implementados. El PDF actual se genera bajo demanda y es un comprobante informativo, accesible a los roles de finanzas; no es una factura fiscal. Las familias ven pagos y administración dispone de finanzas por mes y resumen por jugador/mes. No confundir eventos `invoice.paid` de Stripe con un archivo de facturas fiscales en Academy.
- Para completar el flujo que pide el propietario faltan emisión/numeración fiscal, desglose de impuestos, datos fiscales de emisor/destinatario, conservación del documento emitido, acceso de cada familia y vista de facturas por mes para administración. La dirección del emisor sigue siendo un dato necesario para factura completa, aunque no se publique en la web. Referencia: https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/folleto-actividades-economicas/5-impuesto-sobre-valor-anadido/5_10-facturas/5_10_2-requisitos.html

## Decisiones de entrega — 19 noviembre 2026, posteriores a la prueba de webhook

El propietario confirma remitente `info@academycostabrava.com`, respuesta/contacto `costabravaacademy@gmail.com`, campus sin límite de plazas, Plus opcional de 50 € en un pago anual y ausencia de tarifa de pago anual completo. Se conserva la cuota de 75 €/mes y el plan existente de dos sesiones de 140 €/mes. No se crean ni modifican recibos existentes.

- Petición expresa nueva de activar cobros LIVE: configurados `STRIPE_LIVE_PAYMENTS_ENABLED=true` y `STRIPE_RECURRING_PAYMENTS_ENABLED=false` en Production. El pago es por recibo aprobado; las suscripciones automáticas siguen pendientes de fechas de temporada y prueba completa con Test Clock. No se ha realizado un cargo real.
- Activación comprobada en producción: commit `46032a7`, despliegue `dpl_25LpTzQmw1ZrKLGKwfWofpT62fyA`, dominio `www.academycostabrava.com`. `payment_card_enabled=true`; diagnóstico autenticado muestra «Pagos con tarjeta activados» y suscripciones pendientes. La clave restringida sigue sin acreditar `charges_enabled`; no confundir los interruptores habilitados y API disponible con un cargo completo aceptado por Stripe.
- Verificación posterior: ocho rutas administrativas 200; familia sin acceso a dashboard/finanzas/inscripciones; páginas públicas 200 y camping 404. Plus anual presente en HTML publicado. QA revocado y eliminado (0 cuentas residuales); 11 pagos con el mismo digest.
- Migración `20261119100957_campus_unlimited_capacity`: opción explícita `capacity_unlimited`; cero sin esa opción sigue significando capacidad no confirmada. El campus de Navidad está configurado sin límite y conserva estado borrador; abrirlo es una acción administrativa independiente.
- Plus se selecciona como 0/50 en nuevas asignaciones y se crea una sola vez; la base impide duplicarlo en la misma temporada (o periodo anual para planes sin temporada). No se asignan planes a alumnos existentes.
- Seguridad: el propietario mantiene el plan actual, sin contratar Pro ni cambiar los controles. Persisten las observaciones anteriores de Auth/RPC; no equivale a una auditoría cerrada. El trigger de aforo conserva sus permisos revocados a clientes.
- Pruebas locales de pagos, familias, Stripe simulado, notificaciones, actividades e i18n superadas. TypeScript, lint (advertencias preexistentes, cero errores) y build correctos. Pruebas SQL `test-delivery-readiness.sql` y `test-season-readiness.sql` con ROLLBACK verifican aforo limitado/ilimitado, Plus anual sin duplicados, tarifa mensual y fin de temporada.
- Integridad comprobada tras pruebas: 11 pagos, digest `e9b3ce77d682aabd79e1097a68a22b23` sin cambios.
- Muestras de correo solicitadas: dirección escrita con `.con`; pendiente confirmar destinatario antes de enviar. Muestras no equivalen a un alta/recuperación completa ni a recepción en bandeja. Datos del titular para aviso legal siguen pendientes.

Esta sección sustituye las decisiones de negocio y autorización de activación previas; la evidencia del webhook sin cobro y los límites de prueba siguen vigentes.

## Estado más reciente — 19 noviembre 2026

Credenciales LIVE y webhook guardados en Vercel Production; lectura y creación/caducidad de Checkout verificadas. Prueba real de entrega sin cobro superada: `checkout.session.expired`, evento `evt_1UdS3bGk8vSBcmVd9xHkmJys`, recibido y firmado correctamente el 19/11/2026 a las 09:55:08 UTC. No acredita un cobro completo ni el ciclo de suscripción. Los nuevos pagos con tarjeta y las mensualidades automáticas siguen desactivados. La clave restringida no permite consultar el estado de activación de la cuenta Stripe. Los 11 pagos existentes mantienen el digest `e9b3ce77d682aabd79e1097a68a22b23`; usuario QA eliminado y sesión revocada. Esta actualización sustituye las afirmaciones antiguas sobre ausencia de credenciales/entrega LIVE, no los pendientes de negocio y seguridad siguientes.

## Cierre operativo — 18 noviembre 2026, segunda revisión

- Catálogo cargado desde el dossier: una sesión semanal 75 €/mes, dos sesiones 140 €/mes, matrícula 30 € solo nuevos jugadores. Temporada 15/09/2026–31/05/2027. Se respeta el horario web confirmado por el dueño: 17:30–19:00.
- Planes de temporada fija: las altas tardías generan solo meses completos restantes hasta mayo, no nueve meses desde cualquier fecha. Septiembre parcial queda fuera de automatización, sin inventar prorrateo. No se han asignado planes ni generado recibos para alumnos existentes.
- Modalidades online del nuevo catálogo desactivadas. La tarifa anual total y la periodicidad del Plus +50 € no aparecen definidas; no se inventan. El asistente permite un extra individual único expresamente acordado, por defecto 0.
- Contactos, temporada y cuenta bancaria confirmados cargados en ajustes. No se presupone que el titular bancario sea la identidad fiscal de la empresa.
- Corregido `ON CONFLICT(key)` de ajustes: el índice parcial anterior no era compatible con el upsert de PostgREST. Índice único normal, mantiene múltiples NULL del legado; no se cambia contenido histórico.
- Campus Navidad preparado como borrador: fechas, horario, ubicación y tarifas por semanas/pack. Aforo 0 significa pendiente; no se puede publicar con aforo 0. Eliminado el valor 30 inventado por defecto en el editor.
- SMTP de Auth comprobado: `smtp.resend.com`, remitente `info@academycostabrava.com`; confirmación de correo requerida. OTP reducido de 86400 a 1800 segundos y verificado por lectura posterior. La protección de contraseñas filtradas devuelve HTTP 402: exige Supabase Pro. No se contrata ningún plan.
- Migraciones: `20261118182118_academy_season_readiness`, `20261118182158_settings_upsert_key`. Datos confirmados reproducibles con `scripts/seed-confirmed-2026-27.sql` (idempotente, no sobrescribe ajustes existentes no vacíos).
- Prueba conectada `scripts/test-season-readiness.sql` con ROLLBACK: noviembre→mayo, 7 cuotas de 75 € + matrícula 30 €, total 555 €, reintento sin duplicados, rechazo de septiembre parcial/junio, rechazo no-admin, upsert y bloqueo de campus sin aforo. También repetidas las pruebas SQL de actividades, campus, reutilización de hijos y cola de correo.
- TypeScript, ESLint, build y suites `test:karen`, `test:events`, `test:stripe`, `test:notifications`, actividades e i18n: correctas. Las pruebas Stripe con SDK simulado NO acreditan el ciclo completo del proveedor.
- Integridad: 11 pagos, digest `e9b3ce77d682aabd79e1097a68a22b23`, igual al inicio. Stripe Production sigue sin claves ni activación. No se crea cuenta de trabajador.

Pendientes reales: aforo; identidad fiscal/NIF/dirección; buzón controlado para probar alta y recuperación con recepción real; decisión sobre Supabase Pro; periodicidad del Plus y cualquier tarifa de pago anual que se quiera ofrecer. Stripe TEST aún necesita prueba completa de primera factura, siguiente cuota, fallo y fin con Test Clock, y diseño de fechas para el catálogo de temporada fija antes de permitir suscripciones. Las claves Preview existentes son sensibles/no recuperables por la API de Vercel; no se copian a producción ni se muestran.

Esta sección sustituye los pendientes desactualizados de las auditorías históricas siguientes.

Comprobación posterior al despliegue `dpl_3wuZjsav1EtVL623TY8L4sjjVBip` (commit `4ec2190`): dominios Academy apuntando a la nueva versión; academia/torneos/formulario campus HTTP 200, camping 404 y webhook LIVE 503 por estar desactivado. Ocho rutas administrativas devuelven 200 con usuario QA autenticado; la misma cuenta como familia no accede a dashboard/finanzas/inscripciones de torneos. Usuario temporal eliminado. Diagnóstico en Preview: lectura Stripe TEST de Checkout y recursos de suscripción correcta. No se confirmó ninguna factura. El plugin Stripe está disponible y se ha sugerido conectarlo para continuar en TEST, todavía no conectado. Digest final de los 11 pagos: sin cambios; no quedan cuentas QA de estas pruebas.

## Recuperación del 18 de noviembre de 2026

La publicación anterior procedía de una copia local antigua. Se ha recuperado `origin/main` (9204450), conservando la gestión completa de torneos/campus, formularios, planes familiares y traducciones, además de la muestra de bienvenida de la copia publicada. Camping no forma parte de Academy.

Las tres fichas antiguas de Navidad se redirigen a la campaña completa y no se duplican como «Próximamente». No se eliminan sus registros ni su historial administrativo. `/camping` devuelve 404 y no figura en navegación/sitemap.

- Pruebas actuales: `test:karen`, `test:events`, `test:stripe`, `test:notifications`, `test-admin-activities.cjs`, `test-i18n.cjs`, TypeScript, ESLint sin errores y build correcto. Auditoría npm de dependencias de producción: 0 vulnerabilidades.
- Pruebas en la base conectada, todas dentro de BEGIN/ROLLBACK y con datos ficticios: solicitudes de torneos, reutilización de hijos, gestión administrativa, asignación de campus y nueva cola de correos. No se envían emails desde SQL. Se comprueba el digest de los 11 pagos existentes antes/después: sin cambios.
- Nueva cola privada de notificaciones transaccionales y panel `/admin/actividades/correos`. Solo administradores pueden leer destinatarios; el envío requiere servicio de servidor. Reintentos con bloqueo, límite por destinatario, idempotencia y sin reenvío histórico. No se envían salud/documentos. Una aceptación por Resend no equivale a entrega final.
- Las pruebas SQL que requieren un PostgreSQL local vacío no se han repetido en esta sesión: solo está instalado el cliente libpq, no el servidor. Nunca ejecutarlas contra producción.

Pendiente, no confundir con funciones ya verificadas:

1. Catálogo mensual, matrícula y temporada resueltos en la segunda revisión (arriba). Siguen pendientes aforo y datos fiscales; no inventar tarifas trimestrales/anuales ni periodicidad Plus.
2. Resend probado con su buzón oficial de pruebas: envío aceptado desde `info@academycostabrava.com`. También se ha probado POST real al formulario de campus → solicitud guardada → correo aceptado y registrado, con datos ficticios, sin plaza/pago, limpiados después. Esto no prueba una bandeja de entrada real. Sigue pendiente una dirección controlada por el usuario para alta/recuperación de cuenta y recepción real; verificar SMTP de Supabase. [Buzones de prueba de Resend](https://resend.com/changelog/sending-test-emails).
3. Auth: OTP de 30 minutos aplicado y SMTP comprobado en la segunda revisión. Protección de contraseñas filtradas bloqueada por plan gratuito; exige Pro, sin contratarlo. [Guía de seguridad](https://supabase.com/docs/guides/platform/going-into-prod#security).
4. Stripe LIVE sigue desactivado, sin cambios en claves, flags ni pagos. El ciclo real TEST de mensualidades, fallos y finalización continúa pendiente antes de activarlo; ver `STRIPE-PRODUCTION.md`.
5. Los avisos de funciones SECURITY DEFINER intencionales y optimizaciones de índices requieren revisión independiente; no se han eliminado permisos funcionales ni índices a ciegas. [Asesor de base de datos](https://supabase.com/docs/guides/database/database-linter).

No se ha creado el acceso especial del responsable de torneos, ni se ha cambiado la web separada de Costa Brava Cup.

Estado actualizado: integración recuperada y adaptada en `feat/stripe-production`. Consulta `STRIPE-PRODUCTION.md` para el estado de noviembre y las comprobaciones pendientes. El resto del archivo conserva la auditoría histórica de septiembre.

## Estado actual — integración comercial del 14 de septiembre

Esta sección sustituye las listas pendientes del archivo histórico que figura debajo.

Implementado:

- Portal Familias → Pagos: botón de Stripe para recibos propios de campus aprobado, participación de torneo, tienda y otros recibos. Importe y propiedad resueltos en servidor. Retorno al mismo dominio y confirmación exclusivamente por webhook.
- Academia: pago completo o autorización de tarjeta seguida de una programación mensual finita, `end_behavior=cancel`, de 1–60 meses según el plan del dueño. La matrícula se añade una sola vez. El precio/duración queda congelado en el contrato y se compara con la oferta que aceptó la familia para rechazar cambios durante la compra.
- Una autorización no se registra como pago. Cada `invoice.paid` registra una cuota; facturas duplicadas no duplican ingresos. Eventos de fallo/autorización pendiente y cambios/bajas de suscripción actualizan un estado separado consultando Stripe para tolerar eventos fuera de orden.
- Familias y administración ven contratos y número de cobros confirmados. Un contrato iniciado se puede retomar sin abrir otro. Si hay un contrato activo no se ofrece pagar de nuevo los recibos antiguos.
- Se puede cancelar un intento abierto: primero se caduca la sesión en Stripe y después se libera en la web. Volver atrás o cerrar una pestaña no se interpreta como cancelación ni como pago.
- Confirmar un jugador en un torneo genera su recibo individual al precio vigente; los recibos anteriores por equipo se conservan para conciliación, sin reescribir el histórico.
- Stock agregado por producto (incluidas líneas repetidas), bloqueos ordenados, devolución del stock una sola vez al cancelar un pedido no pagado. Capacidad de campus validada bajo bloqueo en base de datos.
- Ledger TEST separado: ninguna confirmación test marca recibos reales pagados. Claves solo servidor y cobros LIVE bloqueados salvo activación explícita en producción.
- Migraciones aplicadas: `20260914193102_receipt_checkout_ledger`, `20260914193103_academy_checkout_contracts`, `20260914193104_tournament_player_receipts`, `20260914193109_store_order_stock_safety`.

Verificado:

- `npm run test:payments`: cinco suites, incluyendo contrato Stripe con SDK simulado, matrícula única, fin de programación, firmas, modo, idempotencia y fallos. No son pagos reales ni sustituyen una prueba end-to-end de Stripe.
- PostgreSQL 17 local vacío, pruebas con rollback: `scripts/test-commercial-checkout.sql` y `scripts/test-commercial-sources.sql`. Incluyen propiedad, RLS real de authenticated, duplicados, conservación del histórico, precio inmutable, duración, stock y plazas. Nunca ejecutar estos fixtures en producción.
- TypeScript, ESLint de archivos modificados y build Next.js correctos.
- Prueba de integración `scripts/test-preview-checkouts.cjs`: familia temporal autenticada, plan no publicado, recibo TEST y contratos privados. Apertura real de Checkout de recibo, pago completo y modo setup mensual; segundo clic reutiliza sesión, cancelación real en Stripe y recibo original pendiente. Perfiles/plan/recibos temporales eliminados. NO se proporcionó tarjeta ni se confirmó una factura: esta prueba no acredita el ciclo mensual completo.
- Lectura de Checkout, precios, clientes, suscripciones y programaciones comprobada en Preview. El webhook TEST existente conserva su URL y firma y ahora escucha nueve eventos: los cuatro de Checkout, `invoice.paid`, `invoice.payment_failed`, `invoice.payment_action_required`, `customer.subscription.updated` y `customer.subscription.deleted`.
- Asesor Supabase: no nuevas funciones de cobro expuestas a clientes. `receipt_checkout_events` no tiene políticas de cliente deliberadamente: solo service_role. Persisten avisos anteriores de RPC públicas y Auth; no se alteraron invitaciones ni accesos de trabajadores.

Pendiente antes de habilitar ventas:

1. Prueba real en entorno TEST del checkout comercial de cada módulo, incluyendo retorno autenticado, rechazo, abandono y confirmación.
2. Prueba de mensualidades con tarjeta TEST y Test Clock: primera factura, cuota siguiente, cuota fallida y finalización sin cobro extra. Verificar permisos de ESCRITURA de la clave restringida; que una consulta de lectura funcione no demuestra escritura.
3. Resolver incidencias de tarjeta y cambios de medio de pago desde Stripe; todavía no hay autoservicio de cambio de tarjeta en el portal. Reembolsos, ajustes y cancelaciones deben conciliarlos administración: no se ha implementado el flujo completo de devolución automática en cada módulo.
4. Tienda mantiene reserva de stock al crear el pedido. La cancelación impagada lo libera, pero no existe aún caducidad automática de pedidos abandonados. Los pedidos públicos requieren acceso del comprador al portal para pagar; no hay checkout público inmediato anónimo.
5. Revisar avisos Auth previos (caducidad OTP y protección de contraseñas filtradas) antes de entregar: [seguridad de producción](https://supabase.com/docs/guides/platform/going-into-prod#security). La tienda pública conserva una RPC intencionalmente anónima; endurecer anti-abuso antes de una campaña pública: [revisión SECURITY DEFINER](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable).
6. El dueño valida precios, duración, condiciones y políticas comerciales. Solo después: claves y webhook LIVE independientes, despliegue de producción y activación explícita. No se han habilitado ni hecho cobros reales.

### Operativa para el dueño

- Ajustes → Planes: habilitar pago completo y/o mensualidades, precio de cada opción, matrícula y duración. Las opciones online existentes siguen desactivadas hasta decisión del dueño; no se han inventado tarifas.
- Academia: asignar jugador a su grupo y plan. La familia revisa y acepta una modalidad en Pagos. No cambiar manualmente recibos de una membresía con contrato Stripe activo.
- Campus: aprobar la plaza; la familia paga el recibo desde Pagos. Aprobar no registra dinero recibido.
- Torneos: configurar precio por jugador y confirmar convocados. Los recibos históricos por equipo no se convierten automáticamente a individuales; revisarlos antes de emitir otra obligación.
- Tienda: se crea pedido/recibo pendiente; familias registradas lo pagan desde Pagos. Los pedidos impagados cancelados liberan stock; envío y pago son estados distintos.
- Conexión Stripe: diagnóstico y seguimiento de contratos, cobros confirmados e incidencias. Cobros LIVE todavía bloqueados.

## Archivo histórico — diagnóstico y avances anteriores

Las menciones a “pendiente” en las secciones siguientes reflejan su fecha, no sustituyen el estado actual de arriba.

## Correcciones verificadas (14 de septiembre)

- Migración `20260914163603_separate_booking_from_payment.sql` aplicada: confirmar campus/equipo o enviar un pedido ya no implica cobro. Se mantiene la acción explícita de marcar un pedido pagado y la gestión financiera manual.
- El trigger no recalcula importes ni métodos de recibos existentes al editar una inscripción. Conserva pagos, fallos y reembolsos; borrar el origen conserva el recibo sin referencia. No se reescribe el histórico.
- Prueba aislada PostgreSQL 17: `scripts/test-booking-payment-separation.sql`, siempre contra una base local vacía; rollback final. Verifica confirmación, cambio de tarifa, cancelación, devolución, envío y permisos del trigger.
- Acceso «Conexión Stripe» en menús de administración de escritorio y móvil. Tras volver de Checkout, la página espera el webhook y actualiza el estado sin crear otra sesión. La evidencia de confirmación proviene del ledger, no de la URL.
- `npm run test:payments` agrupa las cuatro suites de reglas, tarifas, retorno y firma del webhook. ESLint vuelve a ejecutar los scripts CommonJS sin errores de configuración.
- Siguen pendientes los adaptadores comerciales y sus pruebas completas indicados abajo. Esta entrega no habilita ventas ni demuestra todavía una suscripción mensual completa.

## Confirmación automática de pruebas (13 de septiembre)

- `/api/stripe/webhook` implementado, solo test; devuelve 503 sin secreto o para live. No es todavía un adaptador para pedidos/recibos reales.
- Verifica firma sobre cuerpo original, límite de 1 MB, modo, propósito y vínculo exacto sesión/intento/importe/moneda. No guarda datos de tarjeta ni payloads completos.
- Ledger aislado `stripe_test_attempts` + `stripe_test_events`. Escrituras y RPC exclusivas de service_role; el administrador solo puede leer sus intentos con su sesión normal.
- Una sesión activa por administrador y clave de idempotencia persistente por intento. Los avisos duplicados no repiten la confirmación y un aviso de expiración tardío no revierte un pago.
- La pantalla `/admin/stripe` diferencia consulta directa a Stripe de confirmación automática guardada. La URL de retorno no marca nada como pagado.
- Pruebas: `node scripts/test-stripe-webhook.cjs` (firma, límites, reintentos y entorno) y `scripts/test-stripe-ledger.sql` (transacción revertida, duplicados y permisos). Ambas pasan. Asesor de seguridad sin nuevos avisos para estos objetos.
- Destino snapshot TEST `Academy TEST — Checkout` creado (`we_1UFJ0wGk8vSBcmVd6SsPNwY3`), API 2024-11-20.acacia, cuenta propia. Eventos: checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed, checkout.session.expired. `STRIPE_WEBHOOK_SECRET` guardado como Secret exclusivamente en Preview.
- Entrega real del evento TEST Stripe → webhook → ledger comprobada el 13/09 a las 20:10:28 UTC: intento `ba7e9983-41ee-4553-a033-3f57c3d96ca5`, estado `paid`, 100 céntimos EUR, evento `checkout.session.completed`. No es un cobro real ni una validación de mensualidades. No activar ventas. Documentación: https://docs.stripe.com/webhooks
- Preview desplegada con la firma: https://academycb-e4kedwtvo-roques-projects-bd4f7acb.vercel.app . Build correcto; POST con `vercel curl` autorizado devuelve `Missing signature`, confirmando que el handler carga la configuración y rechaza peticiones sin firma. Esto NO acredita aún una entrega firmada desde Stripe.
- Alias de la rama actualizado: https://academycb-git-feat-stripe-previ-bc1b74-roques-projects-bd4f7acb.vercel.app . El destino Stripe usa este alias y `/api/stripe/webhook`, con credencial Automation Bypass independiente autorizada por el usuario. La protección global y la credencial anterior permanecen sin cambios. No documentar el valor ni la URL con su query secreta. Mantener este alias actualizado al desplegar por CLI. Revocar el bypass al finalizar las pruebas. Referencia: https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation
- La primera prueba mostró un fallo de retorno: se usaba VERCEL_URL (host inmutable) en lugar del alias donde estaba la sesión. Corregido usando Origin validado contra el alias exacto del proyecto y su despliegue actual, sin ampliar cookies entre dominios ni permitir otros hosts Vercel. Sesiones pendientes de otro dominio no se reutilizan; el pago ya confirmado no se altera. Prueba `node scripts/test-stripe-return-origin.cjs` correcta. Pendiente repetición visual del retorno con una sesión nueva.

## Hallazgos comprobados

- La clave de pruebas funciona en Preview para lectura de Checkout. No se ha verificado todavía una compra completa.
- `place_store_order` calcula precios en base de datos y bloquea productos, pero descuenta stock antes del pago. No hay liberación automática por abandono. Además, validar cada línea antes de descontar permite que varias líneas del mismo producto superen juntas el stock; agrupar cantidades por producto antes de validar, bloquear siempre por ID.
- El portal Pagos muestra pedidos como tarjeta aunque su método sea manual, llama “Total abonado” a importes pendientes y reduce cancelados/reembolsados/fallidos a “Pendiente”.
- Campus tiene comprobación de capacidad separada de la inserción: dos altas simultáneas pueden superar el límite.
- Corregido el 14/09: los triggers ya no convierten campus/equipo confirmado en pagado; no se reclasificó retrospectivamente el histórico.
- Torneos tiene jugadores y equipos; el trigger financiero actual factura `tournament_teams`, no `tournament_players`. Hace falta definir unidad de precio.
- El portal muestra cuotas por hijo y pedidos por email; el nuevo pago debe comprobar relación real tutor-hijo o propietario del pedido en servidor, no confiar en IDs recibidos del cliente.
- El webhook y ledger técnico TEST ya existen; todavía falta conectarlos a las obligaciones de pago de cada módulo. El regreso a la web no debe marcar un pago como abonado.

## Experiencia prevista

| Área | Acción | Condición |
| --- | --- | --- |
| Tienda | Revisar pedido → Pagar con tarjeta | Precio calculado en servidor, stock reservado y caducidad |
| Academia | Pago completo o mensualidades autorizadas | Precio completo, cuota y duración configurables; sin renovación automática |
| Campus | Solicitar plaza → aprobación → Pagar inscripción | Mantener el flujo de aprobación; no cobrar solicitudes sin plaza |
| Torneos | Convocatoria aprobada → Pagar participación | Precio por jugador |
| Familias / Pagos | Pagar, ver estado y justificante | Solo operaciones propias; indicar hijo, concepto, vencimiento |
| Administración | Estado, referencia Stripe, conciliación | Nunca confundir matrícula confirmada con dinero recibido |

## Núcleo de seguridad preparado

- SDK Stripe fijado a versión exacta; claves solo servidor.
- Conversión estricta de euros a céntimos, sin aceptar totales del navegador.
- Clave de pruebas fuera de producción; producción requiere clave real, webhook y activación explícita.
- Clave de idempotencia basada en un intento persistente, no en cada clic.
- Verificación de firma del cuerpo original del webhook, antigüedad y modo test/live.
- Comprobación del ID de sesión, intento, moneda, importe y estado paid antes de procesar.
- Estos helpers no están conectados a botones de cobro público hasta terminar el registro transaccional.

## Pendiente de implementación y pruebas

1. Registro de intentos/eventos con restricciones únicas, bloqueo del recibo y una sesión activa por obligación.
2. Separación de pagos de pruebas: nunca actualizar recibos reales ni contabilidad real con un evento test.
3. Reservas atómicas de stock/plazas y liberación idempotente al caducar; cancelación visual no equivale a sesión expirada.
4. Webhook firmado con confirmación transaccional; duplicados, concurrencia, eventos fuera de orden y fallo temporal de base de datos.
5. Verificado el 14/09: separación de confirmación deportiva/envío y cobro, y conservación de historial. Pendiente extender el modelo a obligaciones Stripe por jugador.
6. Botones, estados y conciliación en cada módulo, sin duplicar ingresos de pedidos y ledger.
7. Pruebas: éxito, tarjeta rechazada, abandono, doble clic, importe manipulado, tutor ajeno, sin stock, última plaza, firma falsa, evento duplicado, cambio de precio, pago tardío y reembolso.
8. Entrega firmada Stripe → Preview → ledger técnico verificada el 13/09. Falta repetir el retorno visual y probar los futuros adaptadores comerciales. No desactivar globalmente la protección de Preview.
9. Validación final por el negocio antes de configurar claves reales y habilitar producción.

## Decisiones confirmadas por el propietario

- Academia: pago completo y/o mensualidad recurrente, con opciones, importes y duración de 1 a 60 meses configurables por el dueño. Sin renovación automática.
- El pago completo puede tener descuento frente a la suma de cuotas. Matrícula una sola vez, añadida al primer pago.
- Guardar precio, duración, modalidad y matrícula como snapshot del contrato. Editar el plan no modifica contratos ya aceptados.
- Torneos: precio por jugador.
- Mantener aprobación previa de nuevas solicitudes. No se cambia a matrícula automática sin autorización explícita.

## Avance de configuración de planes

- Nuevas opciones en Ajustes → Planes, sin sustituir la configuración manual anterior.
- Opciones online desactivadas por defecto: no inferir precios ni activar planes existentes.
- Validación de importes y duración en servidor y restricciones adicionales en base de datos.
- `academyPriceSnapshot` prepara un snapshot inmutable y calcula matrícula inicial y total; pendiente persistirlo en contratos y conectarlo a Stripe.
- `node scripts/test-academy-pricing.cjs` prueba límites, importes, matrícula única y cambio de precio sin modificar un snapshot anterior.
- Referencia para limitar la suscripción: https://docs.stripe.com/billing/subscriptions/subscription-schedules (`end_behavior=cancel`). Esta programación aún no está conectada.
- Migración aplicada y reconciliada con historial remoto: `20260913172823_configurable_academy_checkout_prices.sql`. Prueba SQL en transacción revertida: guardado válido y rechazo de decimales, precio ausente y duración excesiva.
- Asesor de seguridad: no se añaden tablas ni permisos. Persisten avisos anteriores sobre funciones SECURITY DEFINER públicas, OTP superior a una hora y protección de contraseñas filtradas desactivada; revisar antes de entrega. Referencias: https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable y https://supabase.com/docs/guides/platform/going-into-prod#security . No se cambian invitaciones ni permisos ajenos a estos planes.
## 19/11/2026 — Prueba privada de entrega LIVE sin cobro

- A petición del propietario se añade `/admin/stripe` → «Probar webhook sin cobrar».
- Solo administradores con sesión vigente; POST requiere mismo origen y JSON. Acceso anónimo y familias rechazado. Claves y URL de Checkout nunca se envían al navegador.
- Crea una sesión técnica de 1 € sin cliente ni tarjeta, la caduca inmediatamente y reutiliza el intento durante cinco minutos. No crea registros financieros, inscripciones, facturas ni suscripciones en Academy. Si una interrupción impide caducarla, Stripe la caduca automáticamente en menos de una hora; no se expone su URL.
- El webhook verifica la firma y el entorno antes de procesar `academy_webhook_delivery_probe_v1`. Solo acepta caducidad sin pago; guarda la referencia del evento en los metadatos de esa sesión aislada de Stripe. La pantalla no considera verificada una mera respuesta de la API.
- No modifica los flags de activación LIVE ni de mensualidades. No añade tablas ni migraciones.
- Pruebas locales: firmas, acceso, origen, duplicados, caducidad y reintentos con Stripe simulado; suites de pagos, TypeScript, lint de archivos modificados y build.
- Baseline previo y posterior: 11 pagos; digest `e9b3ce77d682aabd79e1097a68a22b23`. Sin cambios financieros ni usuarios QA residuales.
- Código `389679e`, primer despliegue verificado `dpl_DFLBhYnomYwpp4G9PLJETg8zTQBe`. Sesión aislada `cs_live_agkSyo8R2Vr9xxKUjz3xELINFlbrtWC3PcvXtykCKkHULyQLN87BBiVn5l`, caducada sin pago; evento firmado `evt_1UdS3bGk8vSBcmVd9xHkmJys` recibido a las 09:55:08 UTC. La clave admite crear, caducar y actualizar metadatos de Checkout. La entrega real prueba que el secreto del destino coincide con el desplegado.
- Accesos reales comprobados: anónimo y tutor reciben 403 en la API; POST desde otro origen recibe 403 incluso con sesión de administrador. Cuenta QA cerrada globalmente y eliminada.


## 20/11/2026 — Acceso de familias con código y contraseña propia

- Academia exige aceptar privacidad y condiciones en el formulario. La autorización de imágenes de Academia se decide y firma aparte en Portal Familias; una inscripción no equivale a permiso de publicación. Campus y torneos tienen sus propios selectores de imagen. No se han cambiado consentimientos existentes.
- La aceptación destaca el email real de la familia, el correo separado con código de bienvenida y la creación obligatoria de contraseña. Las familias con cuenta existente conservan sus credenciales. Recuperación y reenvío utilizan código al mismo email.
- `/portal/codigo`: verifica OTP de invitación/recuperación y conserva la sesión temporal cifrada en cookie HttpOnly de diez minutos, limitada a la API. No emite una sesión de portal hasta guardar una contraseña válida. Valida mismo origen, OTP de un uso, sesión no revocada, contraseña y retorno interno. Tras guardar, revoca la sesión temporal e inicia sesión normal. Los enlaces antiguos siguen funcionando.
- Configuración de Auth preparada para cambiar solo asuntos y HTML de invitación/recuperación, manteniendo OTP de 8 dígitos y 30 minutos. No cambia SMTP, roles, RLS, Stripe ni pagos.
- Validación local: TypeScript, lint de archivos afectados, build de producción y suites de acceso, notificaciones y correo de cobro. Prueba real de Auth con cuenta desechable: OTP incorrecto/reutilizado rechazado, portal bloqueado antes de contraseña, acceso posterior por contraseña y recuperación que invalida la contraseña anterior. Cuenta eliminada al terminar; sin inscripciones ni movimientos financieros.
- Correo de aceptación y pantalla de código revisados visualmente en escritorio y móvil (390 px). La prueba de Auth usa `generateLink`, sin enviar invitaciones a familias. La recepción real en un buzón no se ha comprobado.
- Baseline antes de las pruebas: 21 pagos; digest `13ac2fe6f6d8c3721523c18b62853160`. Verificación final del despliegue, plantillas y digest se registra al completarla.
- Asesor de seguridad: siguen los avisos existentes de funciones SECURITY DEFINER ejecutables, tres tablas RLS sin políticas y protección de contraseñas filtradas desactivada. Este cambio no añade tablas ni amplía permisos. Referencias: https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable y https://supabase.com/docs/guides/auth/password-security .
- Publicación verificada: código `27397a8`, despliegue Vercel `dpl_9rmdm7U4tE3pYDdNbDJjGPGAuQn8` READY. La reconstrucción local tras integrar los cambios concurrentes se quedó sin disco; el build de Vercel de esta revisión terminó correctamente. TypeScript, lint y pruebas locales sí pasaron sobre la revisión integrada.
- Supabase aceptó las dos plantillas; una lectura posterior confirmó exactamente ambos asuntos/HTML, OTP de 8 dígitos y 1.800 segundos. Sin cambios de SMTP ni otros ajustes de Auth.
- Prueba del flujo completo repetida en `www.academycostabrava.com`: ocho comprobaciones reales de invitación, bloqueo previo a contraseña, inicio de sesión y recuperación superadas; cuenta desechable eliminada y cero cuentas `qa-code-%@example.invalid` residuales. No se ha verificado entrega a un buzón real.
- Digest final idéntico al inicial: 21 pagos; `13ac2fe6f6d8c3721523c18b62853160`.

## 20/11/2026 — Confirmación de contraseña y repetición en móvil

- El propietario confirmó recepción del correo al abrir el flujo real. Los registros Auth muestran verificación correcta a las 09:46:47 UTC, contraseña guardada a las 09:47:03 y login por contraseña a las 09:47:04. Vercel devolvió 200 al primer guardado y 401 a un segundo envío a las 09:47:23; no consta navegación al portal entre ambos. No se ha determinado por qué ese navegador no completó la primera navegación.
- La pantalla conserva ahora un estado terminal «Contraseña guardada», limpia las contraseñas, impide repetir el envío y ofrece un enlace normal para entrar además del intento de navegación automática. Un fallo de navegación no se convierte en un mensaje de fallo de contraseña. El aviso de verificación usada/caducada indica cómo entrar si la contraseña ya se guardó.
- Tras guardar la contraseña, excepciones de inicio de sesión automático o consulta del rol devuelven éxito con acceso al login; no invitan a repetir una operación ya completada.
- Regresión: pruebas de API con fallo posterior al guardado; componente con navegación bloqueada, doble envío y limpieza de contraseña. Reproducción real con cuenta desechable y sesión previa: recuperación y nuevo acceso correctos; cuenta eliminada. Sin modificar la contraseña del propietario durante el diagnóstico.
- Baseline financiero: 21 pagos; digest `13ac2fe6f6d8c3721523c18b62853160`. Asesores revisados: avisos previos de funciones SECURITY DEFINER, RLS sin políticas y protección de contraseñas filtradas, sin cambios de esquema ni permisos.

## 20/11/2026 — Confirmación visible antes de entrar

- El propietario confirma que el segundo intento completó el acceso. Revisión del recorrido: el estado de éxito anterior navegaba automáticamente tras 700 ms, demasiado rápido para leerlo.
- Se mantiene ahora una pantalla final hasta pulsar «Entrar en mi portal»: check verde, título «¡Contraseña guardada!», confirmación explícita, email verificado y acceso con la contraseña elegida. Textos coherentes en ES/CA/EN; botón previo «Guardar mi contraseña».
- Pruebas de API y componente superadas: código obligatorio, contraseña válida, recuperación, errores/reintentos, bloqueo de doble envío y éxito persistente sin temporizador de navegación. TypeScript y lint correctos. No se cambian Auth, plantillas de correo, cuentas ni registros financieros.

## 20/11/2026 — Bienvenida animada aprobada

- Tras aprobar el propietario la muestra enviada a su correo, se incorpora el mismo GIF a los correos personalizados de aceptación: Academia (solicitud y asignación manual), Campus y participación aceptada de torneos. Los avisos iniciales, cancelaciones y comunicaciones generales conservan su presentación habitual.
- Archivo público versionado `/email/bienvenida-academy-v1.gif`; SHA-256 `e1c935c49e338755e6556a242b47d2b93d0e953033434124ff9c6459fcdddeb7`, idéntico a la muestra aprobada. Logo original, sobre y pelota; 6 segundos, texto alternativo y tamaño adaptable.
- La bienvenida mantiene el destinatario real, instrucciones del portal según estado de acceso, datos de plaza, importes, vencimientos y acciones de pago existentes. No cambia cuentas, pagos, activación Stripe ni envía de nuevo mensajes históricos.
- Pruebas simuladas verifican el GIF en el payload de aceptación, ausencia en recepción y fallback, escape HTML, datos de acceso y de pago, exclusión de etiquetas de muestra e idempotencia del envío. TypeScript, lint y suites de notificaciones, acceso y correo de cobro correctos. Sin nuevos envíos a familias durante las pruebas.


## 21/11/2026 — Completar solicitudes antiguas sin volver a registrar a la familia

- Solicitudes de Academia sin plan: botón «Completar plan» en Solicitudes y en la lista anterior. Permite elegir plan, grupo y domingo cuando corresponda, incorporación, efectivo/tarjeta, matrícula y Plus opcional. Los datos, notas, consentimientos y fecha originales permanecen intactos.
- Guardar prepara un borrador y abre la revisión existente; no acepta, crea jugador/tutor, genera recibos ni envía bienvenida. Karen puede volver a «Cambiar plan, grupos o pago» antes de aceptar. Los planes elegidos originalmente por familias y las solicitudes ya aceptadas no se pueden sobrescribir mediante este flujo.
- Cálculo independiente en servidor/SQL, precios y horarios vigentes, edad/grupos, temporada, revisión concurrente y permisos de administrador. La aceptación posterior conserva la validación de plazas, duplicados y recibos existentes. Prorrateo por incorporación: 1–7 100 %, 8–15 75 %, 16–22 50 %, 23–fin 25 %. Matrícula y Plus son conceptos separados.
- Migración aplicada: `20261121160648_complete_legacy_academy_request.sql`, funciones SECURITY INVOKER y comprobación explícita de administrador; sin permisos para anon/PUBLIC. Asesores antes/después sin avisos nuevos atribuibles al cambio; permanecen avisos históricos ajenos.
- Pruebas: `test:request-completion`, `test:request-review`, `test:management`; fixture PostgreSQL local y `test-academy-request-completion-rollback.sql` contra esquema real con rol authenticated/RLS. Borrador sin movimientos, rechazo de precios manipulados, cambios concurrentes, edad/grupo/pago incorrecto; aceptación posterior con recibos y outbox esperado. Toda la fixture de base de datos se revierte con ROLLBACK. No se llamó a Stripe, Auth ni al proveedor de correo; no se afirma entrega real de email.
- Comprobación visual con datos ficticios: plan de dos sesiones, grupo del domingo, efectivo, matrícula exenta y Plus: 140 + 0 + 50 = 190 €. Captura en `auditoria-2026-11-21/completar-plan-solicitud.jpg` del workspace del propietario. Ruta de muestra retirada antes de publicar.
- Yassin permanece pendiente y sin plan asignado; la nueva pantalla permite a Karen introducir las condiciones acordadas. No se acepta ni envía un correo real en esta tarea. Baseline de pagos antes/después de pruebas: 21 registros, digest `cf174b6b8ec293e4653b62107e341555`. No se cambian flags Stripe ni pagos anteriores.

## 21/11/2026 — Reutilización de fichas en solicitudes

- Revisión y aceptación reutilizan tutores/jugadores coincidentes y bloquean identidades dudosas. Consolidados tres tutores duplicados inequívocos, con respaldo privado; caso pendiente de Karen conservado sin cambios.
- Ver [auditoría de identidad y consolidación](ENROLLMENT-IDENTITY-AUDIT.md) para alcance, pruebas y recuperación. Ninguna solicitud real aceptada ni correo enviado en estas pruebas.
- Pagos antes/después: 21 filas, digest `cf174b6b8ec293e4653b62107e341555`, sin cambios de Stripe.


## 21/11/2026 — Pago familiar conjunto para nuevos envíos de hermanos

- El nuevo RPC `submit_family_enrollment` agrupa únicamente las nuevas solicitudes de Academia con tarjeta incluidas en un mismo envío (2–6 jugadores). Reintentos son idempotentes; no agrupa retroactivamente envíos anteriores, recibos, enlaces ni suscripciones existentes. Campus, torneos y efectivo quedan fuera.
- Karen revisa cada plaza con su fecha, matrícula y Plus. La primera aceptación espera a los demás hermanos sin emitir enlace individual. Al resolver todas las plazas, se prepara un solo enlace con los aceptados con tarjeta. La vista «Pagos familiares · hermanos» en Solicitudes muestra las plazas y permite reintentar preparación/enviar correo después de resolver incidencias o rechazos.
- Un Checkout suma primeras cuotas, matrícula y Plus y muestra las líneas por hijo. Se cobra al completarlo. Los recibos posteriores se agrupan por fecha: un solo cobro mensual, con fases si las incorporaciones o importes difieren; fin definido y sin renovación. Cada cobro se reparte de forma atómica entre los recibos individuales de los hijos.
- Conserva el ledger por jugador y las protecciones de importes, propiedad y reintentos. Solo el tutor designado y vinculado a todos los hijos puede consultar/autorizar. Se impiden pagos individuales paralelos de plazas agrupadas y cambios en solicitudes después de preparar el enlace. Una historia de cobros o enlaces anteriores bloquea el agrupamiento para revisión; no se reescribe.
- Migración remota: `20261121183737_family_academy_billing.sql`. Dos tablas nuevas con RLS; funciones de escritura solo service_role, autorización de administrador en preparación; helper privado de lectura de vínculos. Asesores sin avisos nuevos de las funciones/tablas familiares. Flags de Stripe intactos.
- Validación: `test:family-billing`, suites de activación/correo individual, solicitudes y formulario conjunto; TypeScript, lint y build. PostgreSQL local: agregado 152,50 € inicial, 75 € primer mes posterior y 215 € siguiente; pertenencia de ambos hijos, congelación de condiciones, reintentos y reparto de una factura entre dos recibos. Mismo fixture con ledger LIVE local, íntegramente revertido, sin API Stripe.
- `test-family-billing-rollback.sql` en esquema real: dos solicitudes nuevas, aprobación individual con prorrateo/matrícula/Plus, cuenta sintética, un enlace, cobro TEST simulado y RLS; todo revertido con ROLLBACK. No se invocó Auth API, Stripe ni proveedor de correo. No se afirma aceptación de una nueva sesión por Stripe ni entrega real de email en esta tarea.
- Baseline real antes/después: 84 pagos, digest `1c8fe1bf41f1e648276b7fb715f78d6a`; 4 enlaces (`6866a20c9911de9fa421949f9a844887`), 21 líneas (`523af3f2fe02ba86c5296cd73b106d28`), cero intentos. Sin fixtures persistentes.
- Vista comprobada con datos ficticios del componente real; captura `/Users/roque/Desktop/WEB manu/auditoria-2026-11-21/pago-familiar-conjunto.jpg`. Ruta temporal retirada antes de publicar.

## 2026-11-25 — Eliminar consultas generales desde Solicitudes web

- Se añade Eliminar junto a Archivar/Restaurar en la bandeja de consultas generales, tanto activas como archivadas. Diálogo con nombre/email, cancelación y aviso de borrado irreversible; la tarjeta se retira solo tras éxito del servidor.
- Acción limitada a administradores, UUID validado, sesión del usuario y RLS existente. Solo borra una fila de `contact_messages`; se verificó que no existen referencias entrantes ni triggers propios en esta tabla. No elimina solicitudes de inscripción, jugadores, tutores, vinculaciones o pagos.
- Validación: suite `test-contact-archive.cjs` ampliada con borrado activo/archivado, permisos, ID inválido, fila inexistente y error de base de datos; lint de componente/acciones y build completo correctos.
- `test-contact-delete-rollback.sql`: prueba con fila ficticia y rollback, denegación a no administrador y borrado permitido a administrador. Consultas reales conservadas y digest de los 182 pagos idéntico antes/después: `79ec4f91aff18b0527a34398316ec583`. No se eliminó ninguna consulta real.


## 2026-11-25 — Precios públicos de Artena, Donosti y Pirineos

- Publicados los totales aprobados: Donosti 1.025 € (6 × 150 € + 125 €, o 2 × 512,50 €); Pirineos 599 € (5 × 100 € + 99 €, o 2 × 299,50 €). Sin descuento por dos pagos en estas dos citas. Artena conserva la propuesta de 450 € + vuelo (4 × 112,50 €), o 2 × 215 € con ahorro de 20 €.
- Cuota destacada, número de mensualidades, última cuota, total y alojamiento en tarjetas y fichas; ES/CA/EN. Catálogo visible junto al inicio de Torneos y acceso «Ver torneos» en la portada. La presentación de cuotas se oculta si administración cambia el precio base, para evitar ofertas desfasadas.
- Datos publicados mediante `scripts/publish-tournament-prices-20261125.sql`, transacción con digest de pagos antes/después. Artena corrige fechas al 24–27/03/2027 manteniendo el ID de su único evento de calendario. Pirineos se incorpora sin fechas; no se atribuye un mes sin confirmar. Donosti mantiene 5–11/07/2027.
- Alcance: información comercial y contacto. Las tres convocatorias conservan «Próximamente». El formulario actual solo admite los torneos de Navidad; no se ha activado inscripción ni cobro automático a plazos para estas tres citas. Antes de abrirlas hay que integrar su selección y calendario de vencimientos.
- Pruebas de sumas en céntimos, última mensualidad, descuento de Artena y protección ante cambios de precio; i18n, TypeScript, lint de archivos cambiados y build correctos. Ficha Donosti comprobada en Chrome a 375 px. Los 182 pagos existentes conservan digest `79ec4f91aff18b0527a34398316ec583`; sin cobros, envíos de correo ni cambios de flags Stripe.

- Confirmación posterior del propietario: Pirineos, 24–27/06/2027. Se actualizan sus fechas, calendario y agrupación en Verano; se elimina «Fechas por confirmar». El periodo de verano pasa a mostrar junio–julio.


## 25/11/2026 — Inscripciones de torneos 2027 por transferencia

- Por indicación del propietario, Artena, Donosti y Pirineos pasan de contacto a solicitud de plaza: formulario propio, correo verificado, jugador nuevo o ficha familiar existente, modalidad de cuotas, consentimientos y decisión expresa de imagen. Pirineos: 24–27/06/2027. Se conservan los seis planes y totales comerciales aprobados; la instantánea se valida en servidor y SQL.
- Bandeja `/admin/torneos/solicitudes`, accesible desde Solicitudes y navegación de actividades: revisar condiciones, contactar, tramitar, descartar y aceptar. La aceptación reutiliza fichas inequívocas, vincula al torneo y crea un único recibo pendiente por el total elegido, sin vencimiento inventado, sin marcar ingreso ni iniciar Stripe. Administración acuerda las fechas y los datos bancarios y registra las transferencias recibidas mediante finanzas.
- Recepción y aceptación utilizan la cola de correos existente con reintentos/idempotencia. Recepción: pendiente de revisión, no transferir todavía. Bienvenida: plaza aceptada, GIF aprobado, acceso familiar y plan exacto; administración contactará para la transferencia. No se reutiliza la cuenta bancaria de Navidad ni se afirma que el dinero esté cobrado.
- Migraciones remotas `20261125172633_academy_travel_tournament_requests.sql` y `20261125173428_travel_request_verified_identity.sql`: funciones SECURITY INVOKER; envío reservado a service_role después de auth.getUser/correo verificado en servidor; aceptación exige administrador y RLS. Sin ampliar SELECT sobre auth.users. Asesores antes/después revisados, sin avisos nuevos sobre estos objetos; persisten avisos históricos.
- Pruebas: seis combinaciones, sumas en céntimos, correo sin verificar, datos manipulados, hijo ajeno, permisos, cambios de oferta/revisión, doble envío y doble aceptación. Fixture SQL con rollback verifica recibo pendiente correcto y único, vínculo, aislamiento familiar y un evento de correo de cada tipo. Baseline de 182 pagos y digest `79ec4f91aff18b0527a34398316ec583` conservados. No se llamó a Stripe, Auth ni proveedor de correo durante la fixture; las pruebas de correo usan proveedor simulado, no acreditan recepción en una bandeja real.
- TypeScript, build y regresiones de Navidad, notificaciones, facturación familiar, gestión, precios e idiomas correctos. Componentes reales revisados en Chrome a 375×667 con datos ficticios: formulario, cambio 450→430 € en Artena y revisión de administración. Ruta temporal retirada antes de publicar. No se envían solicitudes ni correos a familias reales como prueba.


## 26/11/2026 — Inscripción: validación visible en móvil

- Incidencia comunicada por Marta: el botón de envío aparentemente no permite continuar. Consulta de solo lectura: cuenta con email verificado e inicio de sesión el 25/11; ninguna solicitud guardada para su email. La captura no muestra el campo que bloqueó su intento, por lo que no se atribuye una causa individual no comprobada.
- Reproducción en el formulario publicado: la validación nativa impide llegar a onSubmit y desplaza el primer campo incompleto debajo de la cabecera fija. Se añade comprobación explícita de las mismas restricciones nativas y un resumen persistente, situado debajo de la cabecera, con nombre de jugador/campo, motivo y botón para enfocar cada control en el centro. Se mantienen todos los campos obligatorios, consentimientos y validación de servidor.
- Los errores del servidor y la confirmación de éxito reciben foco y desplazamiento visible. Bloqueo síncrono de doble toque; creación de identificador y serialización dentro de try/finally para evitar que un fallo de preparación deje el botón bloqueado. El borrador solo se limpia después de éxito confirmado.
- API conjunta: registros de recepción, rechazo y guardado, y fallo inesperado con categoría/estado. Vocabulario cerrado, sin nombres, emails, cuerpos ni errores sin filtrar. No se añaden datos personales a telemetría.
- Pruebas de componente con proveedor simulado: campos incompletos (incluida fecha), exclusión de controles deshabilitados, acceso al campo, doble toque, error de servidor, fallo de preparación y éxito. API: origen, tamaño, JSON, rechazo, excepción y éxito; no datos personales en logs. Regresión de inscripción conjunta, idiomas y registros operativos. TypeScript y build; lint sin errores (aviso previo de efecto de migración de borrador).
- Vista real de componentes locales a 375×667: aviso persistente con encabezado visible y enlace al campo sin quedar tapado. Fixture y variables temporales retiradas antes de publicar. Sin inscripciones, correos ni pagos reales creados como prueba; no se confirma una entrega real de correo ni el envío de Marta hasta que ella vuelva a intentarlo. Baseline de pagos: 182, digest `79ec4f91aff18b0527a34398316ec583`.


## 27/11/2026 — Incorporaciones anteriores y conciliación de cobros

- El formulario y el servidor admiten fechas pasadas dentro de la temporada del plan (actual: 15/09/2026–31/05/2027). Se mantienen la validación de fecha real, temporada, tarifa, grupos, versión de oferta y revisión administrativa. La fecha declarada no acredita un pago.
- Las nuevas plazas con incorporación anterior al día del alta, tanto desde solicitudes como desde asignación manual, requieren revisión de cobros. La protección se establece en PostgreSQL, no desde un campo manipulable del formulario. No se marca retroactivamente ninguna plaza existente ni se altera ningún recibo previo.
- En «Actividad y forma de pago» de la ficha del jugador, Karen abre los recibos, registra lo ya cobrado con importe, fecha y método reales, deja los saldos restantes pendientes y confirma la revisión con una nota y una casilla explícita. Se conservan autor, fecha y nota; reintentar no sobrescribe la revisión. Confirmar no cobra, no salda recibos ni envía enlaces. Un cambio posterior del inicio a una fecha pasada exige nueva revisión.
- Mientras falta esa revisión, bloqueados en base de datos los nuevos enlaces/intentos de tarjeta individuales, familiares, de recibos, de autoservicio y contratos antiguos, además de los recordatorios de pago. Los cobros manuales siguen disponibles para conciliar. Después, Finanzas prepara las mensualidades futuras a partir de recibos pendientes sin historial manual; los saldos antiguos/parciales conservan gestión manual. No se activa Stripe ni se altera su configuración.
- Formulario, resumen conjunto, revisión administrativa y correos informan de la conciliación pendiente. El portal separa «Importes por revisar» de vencimientos/deuda confirmada y conserva los cobros ya registrados en el historial. La aceptación con revisión pendiente no incluye CTA de cobro ni instrucciones para repetir el primer pago.
- Pruebas: nueva suite `test:enrollment-history`, oferta, revisión, pagos, facturación familiar, inscripción conjunta, validación visible e idiomas. Rollback contra esquema real: alta 15/09, nueve cuotas, prorrateo 75 %, matrícula exenta y Plus único, reintento sin duplicación, bloqueo de las cuatro vías de tarjeta y recordatorios, denegación al tutor, registro por RPC de un cobro ficticio fechado en septiembre, confirmación administrativa sin alterar recibos, y preparación de mensualidades futuras excluyendo cuotas pagadas/antiguas/extras. No llamadas a Auth API, Stripe ni proveedor de correo; no se afirma entrega en un buzón real.
- Vista móvil de los componentes reales a 375×667 con datos ficticios: fecha pasada y aviso, confirmación deshabilitada hasta completar nota/casilla, saldo «pendiente de revisión». Ruta y variables temporales retiradas antes de publicar.
- Baseline y cierre de la prueba: 218 pagos; digest `33723ab3d72ffc801564b75643c2f84a`. Toda la prueba se revierte; ningún cobro ni revisión real se ha registrado en nombre de Karen.
- Migración aplicada: `20261127182200_retrospective_enrollment_review.sql`. Prueba de rollback repetida tras aplicar con el mismo resultado. Build/TypeScript correctos; lint sin errores y con el aviso previo del efecto de migración del borrador.

## 30/11/2026 — Calendario familiar, sesiones y configuración pública

- Auditoría 27–30/11: 42 respuestas 500 al consultar `calendar_events`; 34 aperturas de ficha fallidas registradas en Vercel. El fallo se reproduce con el rol de una familia afectada: la consulta supera cinco segundos dentro de las funciones de autorización.
- La migración `optimize_family_calendar_permissions` calcula una vez los eventos de los hijos del usuario autenticado en una función privada con `search_path` vacío y sin argumentos de identidad. Mantiene el predicado anterior de grupos/fechas, categoría, campus y torneos. No permite ejecución anónima ni cambia permisos de escritura. Las comprobaciones constantes de rol se calculan una vez y la rama de entrenador se omite para familias.
- Prueba transaccional con rollback: mismos IDs visibles para 11 identidades (familias, incluidos dos casos afectados, roles internos y un usuario ajeno). Máximo medido 34,503 ms. Tras aplicar: consulta real de familia afectada devuelve 26 eventos en 32,088 ms. Son tiempos SQL, no una promesa de velocidad total en todos los móviles.
- La ficha conserva su contenido si el calendario falla: aviso y botón para reintentar; no se representa un fallo como «Sin eventos». Calendario paginado con aviso equivalente. Evento operativo `portal.calendar_failed` sin datos personales.
- Proxy conserva las cookies renovadas/eliminadas en todas las redirecciones para evitar repetir tokens obsoletos. La configuración pública usa un cliente anónimo, sin cookies del visitante y limitado por RLS a `is_public=true`.
- Fotos privadas: se elimina la consulta a `profiles.avatar_url`, columna inexistente; se conservan las comprobaciones RLS de imágenes de jugadores/trabajadores antes de descargar.
- Pruebas locales: calendario vacío/éxito/fallo de red/fallo de segunda página sin resultados parciales; cookies caducadas y renovadas en cada redirección; configuración pública anónima; acceso familiar y fotos privadas. Build/TypeScript correctos. Asesor de seguridad no señala la nueva función; mantiene avisos previos sobre funciones públicas y protección de contraseñas filtradas.
- 218 pagos, digest antes/después `33723ab3d72ffc801564b75643c2f84a`. No cambios en solicitudes, jugadores, pagos, Stripe ni envíos de correos. Un código caducado o una contraseña incorrecta seguirán rechazándose; se conserva la recuperación existente.
