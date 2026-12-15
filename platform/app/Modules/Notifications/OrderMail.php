<?php

namespace App\Modules\Notifications;

use App\Modules\Invoices\InvoiceFiles;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Attachment;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/** Correo al cliente sobre su pedido; el texto depende del tipo de aviso. */
class OrderMail extends Mailable
{
    /** @param  string|null  $stage  Recordatorio de retiro: 'soon' (faltan pocos días) u 'overdue' (plazo vencido). */
    public function __construct(public string $kind, public array $order, public ?object $invoice, private ?string $pdf, public ?string $stage = null) {}

    public function envelope(): Envelope
    {
        $short = strtoupper(substr($this->order['id'], 0, 8));

        return new Envelope(subject: match ($this->kind) {
            'ORDER_CREATED' => "Completa el pago de tu compra $short",
            'PAYMENT_CONFIRMED' => ($this->order['delivery']['method'] ?? null) === 'PICKUP' ? "Tu compra $short está lista para recoger" : "Pago confirmado del pedido $short",
            'ORDER_SHIPPED' => "Enviamos tu pedido $short",
            'ORDER_DELIVERED' => "Entregamos tu pedido $short",
            'PICKUP_REMINDER' => $this->stage === 'overdue' ? "Seguimos guardando tu compra $short" : "Recuerda recoger tu compra $short",
            default => InvoiceFiles::TITLES[$this->invoice->type].' '.$this->invoice->serial_number." · pedido $short",
        });
    }

    public function content(): Content
    {
        $web = rtrim((string) config('commerce.web_url'), '/');

        return new Content(view: 'mail.order', with: [
            'kind' => $this->kind, 'order' => $this->order, 'invoice' => $this->invoice, 'stage' => $this->stage,
            'pickupAt' => ['address' => trim((string) config('commerce.delivery.pickup_address')), 'hours' => trim((string) config('commerce.delivery.pickup_hours'))],
            'title' => $this->invoice ? InvoiceFiles::TITLES[$this->invoice->type] : null,
            'warning' => $this->invoice ? InvoiceFiles::warning($this->invoice) : null,
            'link' => $web !== '' ? $web.'/pedido/'.$this->order['id'] : null,
        ]);
    }

    public function attachments(): array
    {
        return $this->pdf === null ? [] : [Attachment::fromData(fn () => $this->pdf, InvoiceFiles::filename($this->invoice, 'pdf'))->withMime('application/pdf')];
    }
}
