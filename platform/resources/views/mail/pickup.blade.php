{{-- Código de retiro, plazo y dirección de la oficina, para los correos de retiro en tienda. --}}
@if($order['pickup'])
    <p style="padding:12px;background:#f4f6fa;border-radius:8px;">Código de retiro:<br><strong style="font-size:24px;letter-spacing:4px;">{{ $order['pickup']['code'] }}</strong>
        @if($order['pickup']['until'] && ! $order['pickup']['overdue'])
            <br><span style="font-size:13px;color:#59616e;">Recógela hasta el {{ \Illuminate\Support\Carbon::parse($order['pickup']['until'])->setTimezone('America/Lima')->format('d/m/Y') }}.</span>
        @endif
    </p>
@endif
@if($pickupAt['address'] !== '')
    <p style="margin-bottom:0;"><strong>Dónde:</strong> {{ $pickupAt['address'] }}</p>
@endif
@if($pickupAt['hours'] !== '')
    <p style="margin-top:4px;"><strong>Horario:</strong> {{ $pickupAt['hours'] }}</p>
@endif
