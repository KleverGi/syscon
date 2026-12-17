<?php

namespace App\Modules\Invoices;

use App\Modules\Orders\Tax;
use BaconQrCode\Common\ErrorCorrectionLevel;
use BaconQrCode\Renderer\Image\SvgImageBackEnd;
use BaconQrCode\Renderer\ImageRenderer;
use BaconQrCode\Renderer\RendererStyle\RendererStyle;
use BaconQrCode\Writer;
use Dompdf\Dompdf;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * Archivos de un comprobante: la representación impresa (PDF), el XML y el CDR. El PDF se arma
 * con las mismas líneas e importes guardados que el XML y declara siempre su estado: un borrador,
 * un rechazo o un documento aceptado por el servicio de pruebas no tienen valor tributario.
 */
class InvoiceFiles
{
    /** Ancho del ticket: papel térmico de 80 mm, en puntos. */
    public const TICKET_WIDTH = 226.77;

    public const TITLES = ['01' => 'Factura electrónica', '03' => 'Boleta de venta electrónica', '07' => 'Nota de crédito electrónica', '08' => 'Nota de débito electrónica'];

    /** Estado que se imprime en el documento; null solo para un comprobante válido de producción. */
    public static function warning(object $invoice): ?string
    {
        return match (true) {
            $invoice->status === 'REJECTED' => 'Rechazado por SUNAT — sin valor tributario',
            $invoice->status === 'VOIDED' => 'Anulado ante SUNAT — sin valor tributario',
            $invoice->status === 'VOIDING' => 'En anulación ante SUNAT',
            $invoice->status === 'PENDING_CHECK' => 'Pendiente de confirmación de SUNAT',
            $invoice->status !== 'ACCEPTED' => 'Borrador — no enviado a SUNAT, sin valor tributario',
            self::testing() => 'Documento de prueba — sin valor tributario',
            default => null,
        };
    }

    /** El envío apunta al servicio beta de SUNAT: lo aceptado ahí es solo una prueba. */
    public static function testing(): bool
    {
        return str_contains(strtolower((string) config('commerce.sunat.endpoint')), 'beta');
    }

    public static function filename(object $invoice, string $extension): string
    {
        $ruc = (string) config('commerce.sunat.ruc') ?: 'SYSCON';

        return $ruc.'-'.$invoice->type.'-'.$invoice->serial_number.'.'.$extension;
    }

    public function pdf(object $invoice): Response
    {
        $pdf = $this->dompdf();
        $pdf->loadHtml($this->html($invoice), 'UTF-8');
        $pdf->setPaper('A4');
        $pdf->render();

        return $this->file($pdf->output(), 'application/pdf', self::filename($invoice, 'pdf'), true);
    }

    /**
     * La misma representación impresa en formato ticket, para impresoras térmicas de 80 mm. El alto
     * se ajusta al contenido: se arma una vez en un papel largo para medirlo y otra con su alto real.
     */
    public function ticket(object $invoice): Response
    {
        $html = $this->html($invoice, 'invoices.ticket');
        $bottom = 0.0;
        $measure = $this->dompdf();
        $measure->setCallbacks([['event' => 'end_frame', 'f' => function ($frame) use (&$bottom) {
            $box = $frame->get_padding_box();
            $bottom = max($bottom, $box['y'] + $box['h']);
        }]]);
        $measure->loadHtml($html, 'UTF-8');
        $measure->setPaper([0, 0, self::TICKET_WIDTH, 3000]);
        $measure->render();
        $pdf = $this->dompdf();
        $pdf->loadHtml($html, 'UTF-8');
        // Margen inferior de la página (5 mm ≈ 14 pt) más un poco de aire para cortar el papel.
        $pdf->setPaper([0, 0, self::TICKET_WIDTH, max(200, ceil($bottom) + 30)]);
        $pdf->render();

        return $this->file($pdf->output(), 'application/pdf', self::filename($invoice, 'ticket.pdf'), true);
    }

    /**
     * El ticket como página para imprimir desde el navegador: 80 mm de ancho y sin márgenes de
     * página, así la tienda fija el papel al tamaño exacto del ticket (Chrome no ajusta un PDF al
     * rollo: lo pone en el papel por defecto de la impresora).
     */
    public function receipt(object $invoice): Response
    {
        return response($this->html($invoice, 'invoices.ticket', ['screen' => true]), 200, [
            'Content-Type' => 'text/html; charset=UTF-8',
            'Content-Disposition' => 'inline; filename="'.self::filename($invoice, 'html').'"',
            'Content-Security-Policy' => "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function dompdf(): Dompdf
    {
        return new Dompdf(['isRemoteEnabled' => false, 'defaultFont' => 'DejaVu Sans', 'fontCache' => storage_path('framework/cache'), 'tempDir' => sys_get_temp_dir()]);
    }

    /** HTML de la representación impresa (A4 o ticket), antes de convertirlo a PDF. */
    public function html(object $invoice, string $view = 'invoices.pdf', array $extra = []): string
    {
        $lines = DB::table('invoice_lines')->where('invoice_id', $invoice->id)->orderBy('line_number')->get();
        $signed = DB::table('xml_documents')->where('invoice_id', $invoice->id)->value('signed_xml');

        return view($view, array_merge([
            'invoice' => $invoice, 'lines' => $lines, 'title' => self::TITLES[$invoice->type],
            'warning' => self::warning($invoice), 'hash' => $invoice->status === 'ACCEPTED' ? self::digest($signed) : null,
            'qr' => $invoice->status === 'ACCEPTED' ? self::qr($invoice) : null, 'words' => AmountInWords::soles((string) $invoice->total),
            'issued' => Carbon::parse($invoice->created_at)->setTimezone('America/Lima'),
            'percent' => rtrim(rtrim(bcmul((string) $invoice->tax_rate, '100', 2), '0'), '.'),
            'reason' => $invoice->note_code ? (($invoice->type === '07' ? InvoiceLines::CREDIT_REASONS : InvoiceLines::DEBIT_REASONS)[$invoice->note_code] ?? null) : null,
            'unitValue' => fn ($line) => Tax::unitValue((string) $line->unit_price, (string) $invoice->tax_rate),
            'issuer' => ['ruc' => (string) config('commerce.sunat.ruc'), 'name' => (string) config('commerce.sunat.legal_name'), 'address' => (string) config('commerce.sunat.address')],
            'screen' => false,
        ], $extra))->render();
    }

    /** XML firmado si ya se envió; si no, el XML generado del borrador. */
    public function xml(object $invoice): Response
    {
        $doc = DB::table('xml_documents')->where('invoice_id', $invoice->id)->first();
        abort_unless($doc, 404, 'XML no generado');

        return $this->file($doc->signed_xml ?? $doc->generated_xml, 'application/xml', self::filename($invoice, 'xml'), false);
    }

    /** Constancia de recepción (ZIP) tal como la devolvió SUNAT. */
    public function cdr(object $invoice): Response
    {
        $zip = DB::table('cdr_responses')->where('invoice_id', $invoice->id)->value('zip_base64');
        abort_unless($zip, 404, 'El comprobante no tiene CDR');

        return $this->file((string) base64_decode($zip, true), 'application/zip', 'R-'.self::filename($invoice, 'zip'), false);
    }

    /**
     * Contenido del código QR de la representación impresa (Anexo B, aspectos técnicos):
     * RUC | tipo | serie | número | IGV | total | fecha de emisión | tipo y número de documento del
     * adquirente |. El valor resumen y la firma solo van en el PDF417, no en el QR.
     */
    public static function qrText(object $invoice): string
    {
        [$series, $number] = explode('-', $invoice->serial_number, 2);

        return implode('|', [config('commerce.sunat.ruc'), $invoice->type, $series, $number, bcadd((string) $invoice->tax_amount, '0', 2), bcadd((string) $invoice->total, '0', 2),
            Carbon::parse($invoice->created_at)->setTimezone('America/Lima')->toDateString(), $invoice->customer_document_type, $invoice->customer_document_number]).'|';
    }

    /** QR en SVG como data URI para el PDF: UTF-8 y corrección de errores nivel Q, como pide SUNAT. */
    private static function qr(object $invoice): string
    {
        $svg = (new Writer(new ImageRenderer(new RendererStyle(140, 1), new SvgImageBackEnd)))->writeString(self::qrText($invoice), 'UTF-8', ErrorCorrectionLevel::Q());

        return 'data:image/svg+xml;base64,'.base64_encode($svg);
    }

    /** Valor resumen (DigestValue) de la firma, que la representación impresa muestra. */
    private static function digest(?string $signed): ?string
    {
        if (! $signed || ! preg_match('#<(?:ds:)?DigestValue>([^<]+)</(?:ds:)?DigestValue>#', $signed, $m)) {
            return null;
        }

        return trim($m[1]);
    }

    private function file(string $bytes, string $type, string $name, bool $inline): Response
    {
        return response($bytes, 200, [
            'Content-Type' => $type,
            'Content-Disposition' => ($inline ? 'inline' : 'attachment').'; filename="'.$name.'"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
