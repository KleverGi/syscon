<?php

return [
    'jwt_secret' => env('JWT_SECRET', ''), 'service_token' => env('SERVICE_TOKEN', ''),
    // Direcciones o redes (CIDR) desde donde se aceptan las rutas /internal/ además del X-Service-Token.
    // Por defecto solo el mismo servidor; vacío desactiva la restricción por red.
    'internal_allowed_ips' => array_values(array_filter(array_map('trim', explode(',', (string) env('INTERNAL_ALLOWED_IPS', '127.0.0.1,::1'))))),
    // Días no laborables decretados que se suman a los feriados nacionales (Y-m-d, separados por comas).
    'extra_holidays' => env('EXTRA_HOLIDAYS', ''),
    // Precios de referencia: comprobar que el dominio no apunte a una red interna (los tests lo apagan).
    'pricing_check_dns' => env('PRICING_CHECK_DNS', true),
    'supplier_hosts' => array_filter(array_map('trim', explode(',', strtolower(env('SUPPLIER_ALLOWED_HOSTS', ''))))),
    // Cuenta genérica para ventas directas sin cliente registrado (no recibe correos ni inicia sesión).
    'walk_in_email' => env('WALK_IN_EMAIL', 'mostrador@syscon.local'),
    'admin_email' => env('ADMIN_EMAIL'), 'admin_password' => env('ADMIN_PASSWORD'),
    // Entrega: retiro en tienda (gratis) o envío a provincia por agencia de transporte, con el flete
    // pagado en destino. No hay envío a domicilio.
    'delivery' => [
        'pickup_address' => env('PICKUP_ADDRESS', ''), 'pickup_hours' => env('PICKUP_HOURS', ''),
        'agency' => (bool) env('AGENCY_SHIPPING', true),
        'agencies' => env('SHIPPING_AGENCIES', 'Shalom,Olva Courier,Marvisur,Cruz del Sur Cargo'),
    ],
    // Minutos para pagar una compra; luego el intento vence solo. No reserva stock. 0 = sin vencimiento.
    // pickup_days: plazo para recoger una compra con retiro en tienda; vencido, el panel la señala y
    // la compra sigue guardada. pickup_reminder_days: cuántos días antes del plazo se recuerda al cliente.
    'orders' => ['payment_minutes' => (int) env('ORDER_PAYMENT_MINUTES', 20), 'pickup_days' => (int) env('ORDER_PICKUP_DAYS', 30),
        'pickup_reminder_days' => (int) env('ORDER_PICKUP_REMINDER_DAYS', 3)],
    // Texto que ve el cliente en su solicitud de pago manual (cuentas, CCI, a quién avisar).
    // Web de la tienda: los correos enlazan al detalle del pedido ({web_url}/pedido/{id}).
    'web_url' => env('WEB_URL', ''),
    // Automatizaciones con n8n: URL de producción de un nodo Webhook; vacía desactiva el envío.
    // N8N_WEBHOOK_TOKEN viaja en la cabecera X-Syscon-Token (credencial "Header Auth" en n8n).
    'n8n' => ['url' => (string) env('N8N_WEBHOOK_URL', ''), 'token' => (string) env('N8N_WEBHOOK_TOKEN', ''), 'timeout' => (int) env('N8N_TIMEOUT', 5)],
    // Pago manual con comprobante (Yape a la cuenta de la tienda, verificado por el personal). Apagado por
    // defecto desde el 01/12/2026: la tienda online cobra todo con Mercado Pago, sin verificación manual.
    // y un administrador lo verifica. No hay pago en persona en la web (eso va por Caja / Venta directa).
    'payments' => ['manual' => (bool) env('MANUAL_PAYMENTS', false),
        'manual_instructions' => str_replace('\\n', "\n", (string) env('MANUAL_PAYMENT_INSTRUCTIONS', '')),
        // Pasarela simulada para pruebas: nunca activarla en producción.
        'sandbox' => ['enabled' => (bool) env('PAYMENT_SANDBOX', false), 'secret' => (string) env('PAYMENT_SANDBOX_SECRET', '')],
        // Mercado Pago Checkout Pro: se habilita con el Access Token de producción (APP_USR-…); para pruebas, el de una cuenta vendedora de prueba.
        // Public Key de la misma aplicación: la usa la tienda para tokenizar Yape (celular + código de aprobación).
        'mercadopago' => ['access_token' => (string) env('MERCADOPAGO_ACCESS_TOKEN', ''), 'webhook_secret' => (string) env('MERCADOPAGO_WEBHOOK_SECRET', ''),
            'public_key' => (string) env('MERCADOPAGO_PUBLIC_KEY', ''),
            // Solo para pruebas de Yape: credenciales TEST- de la cuenta real (vacías = las de arriba).
            'yape_public_key' => (string) env('MERCADOPAGO_YAPE_PUBLIC_KEY', ''), 'yape_access_token' => (string) env('MERCADOPAGO_YAPE_ACCESS_TOKEN', ''),
            'api_url' => env('MERCADOPAGO_API_URL', 'https://api.mercadopago.com')]],
    // Los precios del catálogo y el envío incluyen IGV; esta tasa separa base e impuesto de cada venta.
    // Consulta de RUC: migo (proveedor real, necesita token), fake (datos de prueba) o none.
    'ruc_lookup' => ['driver' => env('RUC_LOOKUP_DRIVER', 'none'), 'token' => (string) env('RUC_LOOKUP_TOKEN', ''),
        'url' => env('RUC_LOOKUP_URL', 'https://api.migo.pe/api/v2/ruc')],
    'tax' => ['igv_rate' => env('IGV_RATE', '0.18')],
    'sunat' => [
        'ruc' => env('SUNAT_RUC', ''), 'legal_name' => env('SUNAT_LEGAL_NAME', 'SYSCON'),
        'user' => env('SUNAT_SOL_USER', ''), 'password' => env('SUNAT_SOL_PASSWORD', ''),
        'certificate' => env('SUNAT_CERTIFICATE_PATH', ''), 'certificate_password' => env('SUNAT_CERTIFICATE_PASSWORD', ''),
        'endpoint' => env('SUNAT_ENDPOINT', 'https://e-beta.sunat.gob.pe/ol-ti-itcpfegem-beta/billService'),
        // Código del establecimiento anexo que emite (0000: domicilio fiscal).
        'establishment_code' => env('SUNAT_ESTABLISHMENT_CODE', '0000'),
        // Consulta de CDR (getStatusCdr) para conciliar sin reenviar; SUNAT solo la ofrece en producción.
        'consult_endpoint' => env('SUNAT_CONSULT_ENDPOINT', ''),
        // Días calendario, desde el día siguiente a la emisión, para enviar a SUNAT (vacío: sin límite).
        // Factura y sus notas (serie F): la fecha de emisión o hasta 3 días calendario siguientes (RS 097-2012,
        // art. 12.1 c, modificado por RS 000003-2023, vigente desde el 06/01/2023; antes 1 día por RS 193-2020).
        // Boleta y sus notas (serie B): hasta el 7.º día calendario siguiente (plazo del resumen diario).
        // Fuera de plazo el comprobante no tiene validez y se pierde el número.
        'send_max_days' => ['F' => env('SUNAT_FACTURA_SEND_MAX_DAYS', '3'), 'B' => env('SUNAT_BOLETA_SEND_MAX_DAYS', '7')],
        // Emisión automática: al confirmarse el pago se crea y envía la boleta o factura que el cliente
        // eligió al comprar (comando invoices:issue, cada minuto). Solo pedidos pagados en los últimos
        // auto_issue_days días, para no facturar pedidos antiguos al activarla.
        'auto_issue' => (bool) env('SUNAT_AUTO_ISSUE', false),
        'auto_issue_days' => (int) env('SUNAT_AUTO_ISSUE_DAYS', 1),
        // Domicilio fiscal que figura en la representación impresa.
        'address' => env('SUNAT_ADDRESS', ''),
    ],
];
