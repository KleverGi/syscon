<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"></head>
<body style="margin:0;padding:24px;background:#f4f6fa;font-family:Arial,Helvetica,sans-serif;color:#111c2d;">
@php($money = fn ($v) => 'S/ '.number_format((float) $v, 2, '.', ','))
@php($short = strtoupper(substr($order['id'], 0, 8)))
@php($method = $order['delivery']['method'] ?? null)
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:10px;padding:28px;">
    <p style="margin:0 0 18px;font-size:18px;font-weight:bold;color:#00265d;">{{ config('commerce.sunat.legal_name') ?: config('app.name') }}</p>

    @if($kind === 'ORDER_CREATED')
        <h1 style="font-size:20px;margin:0 0 12px;">Completa el pago de tu compra {{ $short }}</h1>
        <p>Tu compra se convierte en pedido cuando confirmamos el pago. Los productos no quedan reservados: se asignan a quien pague primero.</p>
        @if($order['expiresAt'])
            <p>Paga antes del <strong>{{ \Illuminate\Support\Carbon::parse($order['expiresAt'])->setTimezone('America/Lima')->format('d/m/Y H:i') }}</strong>; después la compra vence.</p>
        @endif
    @elseif($kind === 'PAYMENT_CONFIRMED' && $method === 'PICKUP')
        <h1 style="font-size:20px;margin:0 0 12px;">Tu compra {{ $short }} está lista para recoger</h1>
        <p>Confirmamos tu pago. Recoge tu compra en nuestra oficina mostrando este código y el DNI de quien retira{{ $order['delivery']['contactName'] ? ' ('.$order['delivery']['contactName'].')' : '' }}.</p>
        @include('mail.pickup')
    @elseif($kind === 'PAYMENT_CONFIRMED')
        <h1 style="font-size:20px;margin:0 0 12px;">Confirmamos el pago de tu pedido {{ $short }}</h1>
        @if($method === 'AGENCY')
            <p>Ya estamos preparando tu pedido para enviarlo por <strong>{{ $order['delivery']['agency'] }}</strong> a {{ $order['delivery']['city'] }}. Te escribiremos con el número de guía cuando lo despachemos.</p>
        @else
            <p>Ya estamos preparando tu pedido. Te avisaremos cuando tu comprobante esté disponible.</p>
        @endif
    @elseif($kind === 'ORDER_SHIPPED')
        <h1 style="font-size:20px;margin:0 0 12px;">Enviamos tu pedido {{ $short }}</h1>
        <p>Tu pedido salió por <strong>{{ $order['delivery']['agency'] }}</strong> hacia {{ $order['delivery']['city'] }}, {{ $order['delivery']['department'] }}.</p>
        @if($order['delivery']['tracking'])
            <p style="padding:12px;background:#f4f6fa;border-radius:8px;">Número de guía o clave de envío:<br><strong style="font-size:20px;letter-spacing:1px;">{{ $order['delivery']['tracking'] }}</strong></p>
        @endif
        <p>Recógelo en la agencia de destino con el DNI de {{ $order['delivery']['contactName'] ?: 'quien retira' }}. El flete se paga en la agencia al recoger.</p>
    @elseif($kind === 'ORDER_DELIVERED')
        <h1 style="font-size:20px;margin:0 0 12px;">Entregamos tu pedido {{ $short }}</h1>
        <p>{{ $method === 'PICKUP' ? 'Registramos el retiro de tu compra en nuestra oficina.' : 'Registramos la entrega de tu pedido.' }} Gracias por comprar con nosotros. Si algo no está bien, escríbenos o usa el Libro de Reclamaciones.</p>
    @elseif($kind === 'PICKUP_REMINDER')
        @if($stage === 'overdue')
            <h1 style="font-size:20px;margin:0 0 12px;">Seguimos guardando tu compra {{ $short }}</h1>
            <p>Pasó la fecha sugerida para recogerla, pero tu compra está pagada y sigue guardada en nuestra oficina. Puedes recogerla cuando quieras con este código y el DNI de quien retira.</p>
        @else
            <h1 style="font-size:20px;margin:0 0 12px;">Recuerda recoger tu compra {{ $short }}</h1>
            <p>Tu compra te espera en nuestra oficina. Recógela con este código y el DNI de quien retira.</p>
        @endif
        @include('mail.pickup')
    @else
        <h1 style="font-size:20px;margin:0 0 12px;">Tu {{ mb_strtolower($title) }} {{ $invoice->serial_number }} está disponible</h1>
        <p>Adjuntamos la representación impresa en PDF. También puedes descargarla, con su XML, desde el detalle de tu pedido.</p>
        @if($warning)
            <p style="padding:8px;border:1px solid #b00020;color:#b00020;font-weight:bold;">{{ $warning }}</p>
        @endif
    @endif

    <table style="width:100%;border-collapse:collapse;margin:18px 0;font-size:14px;">
        @foreach($order['details'] as $line)
            <tr>
                <td style="padding:6px 0;border-bottom:1px solid #e5e8ee;">{{ $line['quantity'] }} × {{ $line['name'] }}</td>
                <td style="padding:6px 0;border-bottom:1px solid #e5e8ee;text-align:right;">{{ $money($line['lineTotal'] ?? $line['unitPrice'] * $line['quantity']) }}</td>
            </tr>
        @endforeach
        @if(($order['delivery']['method'] ?? null) === 'AGENCY')
            <tr><td style="padding:6px 0;">Envío por {{ $order['delivery']['agency'] }} a {{ $order['delivery']['city'] }}</td><td style="padding:6px 0;text-align:right;">Pago en destino</td></tr>
        @endif
        @if(($order['delivery']['cost'] ?? '0.00') !== '0.00')
            <tr><td style="padding:6px 0;">Envío</td><td style="padding:6px 0;text-align:right;">{{ $money($order['delivery']['cost']) }}</td></tr>
        @endif
        <tr>
            <td style="padding:8px 0;font-weight:bold;">{{ $invoice ? 'Total del comprobante' : 'Total' }}</td>
            <td style="padding:8px 0;text-align:right;font-weight:bold;">{{ $money($invoice ? $invoice->total : $order['total']) }}</td>
        </tr>
    </table>

    @if($link)
        <p><a href="{{ $link }}" style="display:inline-block;padding:12px 20px;background:#00265d;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;">Ver mi pedido</a></p>
    @endif
    <p style="font-size:12px;color:#59616e;margin-top:24px;">Recibes este correo porque realizaste una compra con esta dirección. Precios con IGV incluido.</p>
</div>
</body>
</html>
