<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>{{ $title }} {{ $invoice->serial_number }}</title>
<style>
    /* Ticket para impresora térmica de 80 mm (72 mm imprimibles). */
@if($screen)
    /* Desde el navegador: el papel lo fija la tienda al alto del ticket; sin márgenes de página. */
    @page { size: 80mm 297mm; margin: 0; }
    html { width: 80mm; }
    body { width: 72mm; margin: 0; padding: 3mm 4mm 5mm; }
@else
    @page { margin: 4mm 4mm 5mm; }
@endif
    body { font-family: 'DejaVu Sans', Arial, Helvetica, sans-serif; font-size: 7.5pt; color: #000; line-height: 1.3; }
    .center { text-align: center; }
    .issuer { font-size: 9pt; font-weight: bold; }
    .type { margin-top: 4px; font-size: 8.5pt; font-weight: bold; text-transform: uppercase; }
    .serial { font-size: 9.5pt; font-weight: bold; }
    .rule { border-top: 1px dashed #000; margin: 5px 0; }
    .warning { margin: 4px 0; padding: 3px; border: 1px solid #000; font-weight: bold; text-align: center; text-transform: uppercase; font-size: 7pt; }
    table { width: 100%; border-collapse: collapse; }
    td { padding: 1px 0; vertical-align: top; }
    .num { text-align: right; white-space: nowrap; }
    .label { width: 34%; font-weight: bold; }
    .line-name { padding-top: 3px; }
    .line-calc td { padding-bottom: 2px; }
    .total td { font-size: 9pt; font-weight: bold; padding-top: 2px; }
    .foot { font-size: 6.5pt; }
    small { font-size: 6.5pt; }
</style>
</head>
<body>
@php($money = fn ($v) => 'S/ '.number_format((float) $v, 2, '.', ','))
@php($documents = ['1' => 'DNI', '4' => 'C.E.', '6' => 'RUC', '7' => 'Pasaporte'])
<div class="center">
    <div class="issuer">{{ $issuer['name'] }}</div>
    <div>RUC {{ $issuer['ruc'] ?: '—' }}</div>
    @if($issuer['address'])<div>{{ $issuer['address'] }}</div>@endif
    <div class="type">{{ $title }}</div>
    <div class="serial">{{ $invoice->serial_number }}</div>
</div>

@if($warning)
    <div class="warning">{{ $warning }}</div>
@endif

<div class="rule"></div>
<table>
    <tr><td class="label">Fecha</td><td>{{ $issued->format('d/m/Y H:i') }}</td></tr>
    <tr><td class="label">{{ $invoice->type === '01' || $invoice->customer_document_type === '6' ? 'Razón social' : 'Cliente' }}</td><td>{{ $invoice->customer_name }}</td></tr>
    <tr><td class="label">{{ $documents[$invoice->customer_document_type] ?? 'Documento' }}</td><td>{{ $invoice->customer_document_number }}</td></tr>
    @if($invoice->type === '01')
        <tr><td class="label">Pago</td><td>Contado</td></tr>
    @endif
    @if($invoice->referenced_serial_number)
        <tr><td class="label">Modifica</td><td>{{ $invoice->referenced_serial_number }}</td></tr>
        <tr><td class="label">Motivo</td><td>{{ $invoice->note_code }}@if($reason) · {{ $reason }}@endif</td></tr>
    @endif
</table>

<div class="rule"></div>
<table>
    @foreach($lines as $line)
        <tr><td colspan="2" class="line-name">{{ $line->description }}</td></tr>
        <tr class="line-calc">
            <td>{{ $line->quantity }} × {{ number_format((float) $line->unit_price, 2, '.', ',') }}</td>
            <td class="num">{{ number_format((float) $line->line_total, 2, '.', ',') }}</td>
        </tr>
    @endforeach
</table>

<div class="rule"></div>
<table>
    <tr><td>Op. gravada</td><td class="num">{{ $money($invoice->taxable_amount) }}</td></tr>
    <tr><td>IGV ({{ $percent }}%)</td><td class="num">{{ $money($invoice->tax_amount) }}</td></tr>
    <tr class="total"><td>TOTAL</td><td class="num">{{ $money($invoice->total) }}</td></tr>
</table>
<div><strong>Son:</strong> {{ $words }}</div>

@if($qr)
    <div class="center" style="margin-top:6px;"><img src="{{ $qr }}" width="92" height="92" alt="Código QR"></div>
@endif

<div class="rule"></div>
<div class="foot center">
    @if($warning)
        Este documento no es una representación impresa válida de un comprobante electrónico.
    @else
        Representación impresa de la {{ mb_strtolower($title) }}.
    @endif
    @if($hash)
        <br>Resumen: {{ $hash }}
    @endif
    <br>Precios con IGV. ¡Gracias por su compra!
</div>
</body>
</html>
