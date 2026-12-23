# Avisos de pago de las familias

En el Portal Familias, abre Pagos y localiza el recibo del jugador. «Ya he realizado el pago» permite comunicar un abono total o parcial. Indica el importe aplicado a ese recibo. Si una transferencia cubre dos cuotas, reparte su importe entre ambas. Admite PDF, JPG y PNG de hasta 3 MB. Evita adjuntar extractos bancarios completos.

En Finanzas, abre «Pagos por verificar». La lista incluye todos los meses. Contrasta cada aviso con la caja, el banco o el TPV antes de confirmar. Si hay un pago por varias cuotas, comprueba que la suma de las partes coincide con lo recibido. La aplicación no consulta los movimientos de caja o banco. Si ya hay un ingreso registrado por otra vía, no lo vuelvas a registrar. Revisa el historial y rechaza el aviso duplicado indicando el motivo.

- El aviso no modifica el recibo. Al confirmar se aplica un abono al recibo original. El saldo parcial queda abierto. Wise se contabiliza como transferencia y se identifica en el historial de avisos.
- Si corriges importe, fecha o método, indica el motivo. El historial conserva la declaración inicial, la decisión y ambas identidades con sus fechas. El motivo del rechazo se muestra al tutor que envió el aviso.
- La revisión se limita a recibos vinculados al jugador de Academia, Campus, Torneos y otros conceptos. Los pedidos de tienda y los cobros vinculados a Stripe tienen su propio circuito. Ante un pago duplicado fuera del sistema, comprueba ambos movimientos por separado.
- Un aviso bloquea los recordatorios del recibo y la apertura de nuevos cobros mientras se revisa. No puede retirar mensajes ya enviados ni cancelar un cargo autorizado fuera de esta revisión.
- Para anular un abono confirmado se conserva el proceso existente de administración en Abonos / historial. La anulación queda reflejada también en el historial de avisos.

## Comprobaciones

Usa scripts/test-report-concurrency.sh con PostgreSQL local y ejecuta con Node los tests test-payment-report-actions.cjs, test-family-payments-overview.cjs, test-player-monthly-payments.cjs y test-karen-reminders.cjs. El archivo scripts/test-family-payment-reports.sql requiere una transacción con reversión completa, usuarios ficticios y comprobación de la integridad de pagos antes y después. No registrar pagos de prueba en fichas reales.
