<?php

namespace App\Modules\Orders;

use App\Modules\Integrations\N8n;
use App\Modules\Invoices\InvoiceLines;
use App\Modules\Lookup\RucLookup;
use App\Modules\Notifications\Notifier;
use App\Modules\Payments\PaymentController;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

class OrderService
{
    /** Estados que liberan la reserva de stock sin consumirla. */
    public const RELEASED = ['CANCELLED', 'EXPIRED'];

    /** The customer sent a Yape proof: the stock is set aside while staff check it. */
    public const REVIEW = 'PAYMENT_REVIEW';

    /**
     * @param  array|null  $billing  Datos ya validados con BillingData; se guardan como copia del momento de compra.
     * @param  array|null  $delivery  Datos ya validados con DeliveryData; el costo se calcula aquí, no lo envía el cliente.
     * @param  string|null  $idempotencyKey  Repetir la misma clave devuelve el pedido ya creado en vez de crear otro.
     * @param  string|null  $seller  Personal que registra una venta directa (canal STORE); null en la web.
     */
    public function create(string $customer, array $items, ?array $billing = null, ?array $delivery = null, ?string $idempotencyKey = null, ?string $seller = null): array
    {
        $hash = hash('sha256', json_encode([$this->canonicalItems($items), $billing, $delivery]));
        if ($idempotencyKey && ($existing = $this->findByKey($customer, $idempotencyKey))) {
            return $this->replay($existing, $hash);
        }
        try {
            return $this->insert($customer, $items, $billing, $delivery, $idempotencyKey, $hash, $seller);
        } catch (UniqueConstraintViolationException $e) {
            // Otra petición con la misma clave ganó la carrera: su transacción ya reservó el stock.
            $existing = $idempotencyKey ? $this->findByKey($customer, $idempotencyKey) : null;
            if (! $existing) {
                throw $e;
            }

            return $this->replay($existing, $hash);
        }
    }

    private function insert(string $customer, array $items, ?array $billing, ?array $delivery, ?string $idempotencyKey, string $hash, ?string $seller): array
    {
        return DB::transaction(function () use ($customer, $items, $billing, $delivery, $idempotencyKey, $hash, $seller) {
            $id = (string) Str::uuid();
            $total = '0.00';
            $rate = Tax::rate();
            $taxable = '0.00';
            $tax = '0.00';
            $details = [];
            // Stable lock order prevents deadlocks between overlapping carts.
            usort($items, fn ($a, $b) => strcmp($a['productId'], $b['productId']));
            foreach ($items as $line) {
                $p = DB::table('products')->where('id', $line['productId'])->lockForUpdate()->first();
                // Se verifica que haya stock, pero no se reserva: solo un pago confirmado lo descuenta,
                // así un pedido sin pagar nunca deja a otro cliente sin poder comprar.
                abort_unless($p && $p->active && $p->stock - $p->reserved >= $line['quantity'], 409, $p ? "Sin stock suficiente de {$p->name}" : 'Producto sin stock');
                $gross = bcmul((string) $p->price, (string) $line['quantity'], 2);
                $total = bcadd($total, $gross, 2);
                abort_if(bccomp($total, '999999999999.99', 2) > 0, 422, 'Total de pedido excedido');
                [$base, $igv] = Tax::split($gross, $rate);
                $taxable = bcadd($taxable, $base, 2);
                $tax = bcadd($tax, $igv, 2);
                $details[] = ['id' => (string) Str::uuid(), 'order_id' => $id, 'product_id' => $p->id, 'sku' => $p->sku, 'name' => $p->name, 'quantity' => $line['quantity'], 'unit_price' => $p->price,
                    'line_total' => $gross, 'taxable_amount' => $base, 'tax_amount' => $igv];
            }
            $deliveryCost = $delivery ? DeliveryData::cost($delivery['method']) : '0.00';
            $total = bcadd($total, $deliveryCost, 2);
            abort_if(($billing['documentType'] ?? null) === '0' && ! BillingData::anonymousAllowed($total), 422, 'Desde S/ 700 la boleta requiere el documento del cliente.');
            [$base, $igv] = Tax::split($deliveryCost, $rate);
            DB::table('orders')->insert(['id' => $id, 'customer_id' => $customer, 'status' => 'PAYMENT_PENDING', 'total' => $total,
                'tax_rate' => $rate, 'taxable_amount' => bcadd($taxable, $base, 2), 'tax_amount' => bcadd($tax, $igv, 2),
                'delivery_method' => $delivery['method'] ?? null, 'delivery_cost' => $deliveryCost,
                'contact_name' => $delivery['contactName'] ?? null, 'contact_phone' => $delivery['contactPhone'] ?? null,
                'delivery_address' => $delivery['address'] ?? null, 'delivery_district' => $delivery['district'] ?? null,
                'delivery_agency' => $delivery['agency'] ?? null, 'delivery_department' => $delivery['department'] ?? null,
                'delivery_city' => $delivery['city'] ?? null, 'recipient_document' => $delivery['recipientDocument'] ?? null,
                'delivery_reference' => $delivery['reference'] ?? null,
                'idempotency_key' => $idempotencyKey, 'request_hash' => $idempotencyKey ? $hash : null,
                'channel' => $seller ? 'STORE' : 'WEB', 'seller_id' => $seller,
                'billing_type' => $billing['type'] ?? null, 'billing_document_type' => $billing['documentType'] ?? null,
                'billing_document_number' => $billing['documentNumber'] ?? null, 'billing_name' => $billing['name'] ?? null,
                'billing_address' => $billing['address'] ?? null, 'expires_at' => self::paymentDeadline(),
                // Verificación del RUC al comprar; no bloquea la compra si la consulta no está disponible.
                'billing_verification' => ($billing['documentType'] ?? null) === '6' && ($check = app(RucLookup::class)->verify($billing['documentNumber'])) ? json_encode($check) : null,
                'created_at' => now(), 'updated_at' => now()]);
            DB::table('order_details')->insert($details);
            $this->record($id, $seller ?? $customer, $seller ? 'STORE_SALE' : 'CREATED', null, 'PAYMENT_PENDING');
            // Se resuelve aquí: Notifier también depende de este servicio.
            app(Notifier::class)->queue($id, 'ORDER_CREATED');
            app(N8n::class)->emit('order.created', $id, N8n::order($id));

            return $this->get($id);
        }, 3);
    }

    private function findByKey(string $customer, string $key): ?object
    {
        return DB::table('orders')->where('customer_id', $customer)->where('idempotency_key', $key)->first();
    }

    /** Un reintento idéntico recupera el pedido; reutilizar la clave con otro contenido es un error del cliente. */
    private function replay(object $order, string $hash): array
    {
        abort_unless(hash_equals((string) $order->request_hash, $hash), 422, 'La clave de idempotencia ya se usó con otro pedido');

        return $this->get($order->id) + ['replayed' => true];
    }

    private function canonicalItems(array $items): array
    {
        $lines = array_map(fn ($line) => [(string) $line['productId'], (int) $line['quantity']], $items);
        sort($lines);

        return $lines;
    }

    /**
     * Plazo para pagar una compra; luego el intento vence solo. No reserva stock (eso solo ocurre
     * al pagar). null si ORDER_PAYMENT_MINUTES es 0 (sin vencimiento).
     */
    public static function paymentDeadline(): ?\DateTimeInterface
    {
        $minutes = (int) config('commerce.orders.payment_minutes');

        return $minutes > 0 ? now()->addMinutes($minutes) : null;
    }

    /** Historial del pedido: quién hizo qué y cuándo (actor null = sistema). */
    public function record(string $order, ?string $actor, string $type, ?string $from = null, ?string $to = null, ?string $reference = null): void
    {
        DB::table('order_events')->insert(['order_id' => $order, 'actor_id' => $actor, 'type' => $type, 'from_status' => $from, 'to_status' => $to, 'reference' => $reference, 'created_at' => now()]);
    }

    /**
     * Productos del pedido que hoy no tienen stock suficiente (nombres). Se consulta antes de
     * cobrar, para no llevar al cliente a pagar algo que otro ya compró.
     */
    public function shortages(string $id): array
    {
        return DB::table('order_details')->join('products', 'products.id', '=', 'order_details.product_id')
            ->where('order_details.order_id', $id)
            ->whereRaw('products.stock - products.reserved < order_details.quantity')
            ->orderBy('order_details.name')->pluck('order_details.name')->all();
    }

    /**
     * Vence los pedidos impagos cuyo plazo para pagar terminó. Cada pedido se procesa con su propio bloqueo,
     * así que un pago confirmado o una cancelación simultánea gana o pierde sin liberar dos veces.
     */
    public function expireDue(): int
    {
        $expired = 0;
        $due = DB::table('orders')->where('status', 'PAYMENT_PENDING')->whereNotNull('expires_at')->where('expires_at', '<=', now())->orderBy('expires_at')->limit(500)->pluck('id');
        foreach ($due as $id) {
            try {
                $this->transition($id, 'EXPIRED');
                $expired++;
            } catch (HttpException $e) {
                // Otro proceso ya lo pagó, canceló o venció.
                if ($e->getStatusCode() !== 409) {
                    throw $e;
                }
            }
        }

        return $expired;
    }

    public function get(string $id): array
    {
        $o = DB::table('orders')->where('id', $id)->first();
        abort_unless($o, 404, 'Pedido no encontrado');

        $billing = $o->billing_type === null ? null : ['type' => $o->billing_type, 'documentType' => $o->billing_document_type, 'documentNumber' => $o->billing_document_number, 'name' => $o->billing_name, 'address' => $o->billing_address,
            'verification' => $o->billing_verification ? json_decode($o->billing_verification, true) : null];

        $deliveryCost = bcadd((string) ($o->delivery_cost ?? '0'), '0', 2);
        $delivery = $o->delivery_method === null ? null : ['method' => $o->delivery_method, 'cost' => $deliveryCost, 'contactName' => $o->contact_name, 'contactPhone' => $o->contact_phone, 'address' => $o->delivery_address, 'district' => $o->delivery_district, 'reference' => $o->delivery_reference,
            'agency' => $o->delivery_agency ?? null, 'department' => $o->delivery_department ?? null, 'city' => $o->delivery_city ?? null,
            'recipientDocument' => $o->recipient_document ?? null,
            'tracking' => $o->shipping_tracking ?? null, 'shippedAt' => self::iso($o->shipped_at ?? null)];
        // El código solo lo ve el cliente (OrderController::show lo quita para el personal).
        $pickup = $o->delivery_method === DeliveryData::PICKUP && ($o->pickup_until ?? null) ? ['code' => $o->pickup_code, 'until' => self::iso($o->pickup_until),
            'pickedUpAt' => self::iso($o->picked_up_at), 'overdue' => $o->status === 'PAID' && now()->greaterThan($o->pickup_until)] : null;

        $lines = DB::table('order_details')->where('order_id', $id)->orderBy('product_id')->get();
        $images = DB::table('products')->whereIn('id', $lines->pluck('product_id'))->pluck('image_url', 'id');
        // Pago aprobado (el último), para el detalle de la compra: medio, monto, referencia y fecha.
        $paid = DB::table('payments')->where('order_id', $id)->where('status', 'APPROVED')->orderByDesc('confirmed_at')->orderByDesc('updated_at')->first();
        $payment = $paid ? ['provider' => $paid->provider, 'method' => $paid->method, 'amount' => bcadd((string) $paid->amount, '0', 2),
            'reference' => $paid->operation_number ?: $paid->external_reference, 'paidAt' => self::iso($paid->confirmed_at ?? $paid->updated_at)] : null;

        // Boleta o factura vigente de la compra (aceptada y no anulada), para descargarla desde Mis compras.
        $receipt = DB::table('invoices')->where('order_id', $id)->whereIn('type', ['01', '03'])->where('status', 'ACCEPTED')
            ->whereNotExists(fn ($q) => $q->from('invoices as notes')->whereColumn('notes.referenced_serial_number', 'invoices.serial_number')
                ->where('notes.type', '07')->whereIn('notes.note_code', InvoiceLines::ANNULMENTS)->where('notes.status', 'ACCEPTED'))
            ->orderByDesc('created_at')->first(['id', 'type', 'serial_number']);

        return ['id' => $o->id, 'customerId' => $o->customer_id, 'status' => $o->status, 'channel' => $o->channel ?? 'WEB', 'subtotal' => bcsub((string) $o->total, $deliveryCost, 2), 'total' => bcadd((string) $o->total, '0', 2),
            // Antes de pagar por Yape, el cliente ve si algo ya se agotó.
            'unavailable' => $o->status === 'PAYMENT_PENDING' ? $this->shortages($id) : [],
            'paymentMethods' => DB::table('payments')->where('order_id', $id)->where('status', 'APPROVED')->distinct()->pluck('provider')->all(),
            'manualPayment' => ($manual = DB::table('payments')->where('order_id', $id)->where('provider', 'MANUAL')->orderByDesc('attempt')->first()) ? PaymentController::view($manual) : null,
            'taxes' => ['rate' => bcadd((string) $o->tax_rate, '0', 4), 'taxableAmount' => bcadd((string) $o->taxable_amount, '0', 2), 'taxAmount' => bcadd((string) $o->tax_amount, '0', 2)], 'billing' => $billing, 'delivery' => $delivery, 'pickup' => $pickup, 'createdAt' => self::iso($o->created_at), 'expiresAt' => $o->status === 'PAYMENT_PENDING' ? self::iso($o->expires_at) : null, 'paidWith' => $payment, 'receipt' => $receipt ? ['id' => $receipt->id, 'type' => $receipt->type, 'serialNumber' => $receipt->serial_number] : null, 'details' => $lines->map(fn ($d) => ['productId' => $d->product_id, 'sku' => $d->sku, 'name' => $d->name, 'image' => $images[$d->product_id] ?? null, 'quantity' => $d->quantity, 'unitPrice' => bcadd((string) $d->unit_price, '0', 2),
                'lineTotal' => bcadd((string) $d->line_total, '0', 2), 'taxableAmount' => bcadd((string) $d->taxable_amount, '0', 2), 'taxAmount' => bcadd((string) $d->tax_amount, '0', 2)])->all()];
    }

    /**
     * Entrega en tienda: el vendedor verifica el código que muestra el cliente (y su DNI) y la compra
     * pagada pasa a recogida, con fecha y vendedor. Un código errado no cambia nada.
     */
    public function pickUp(string $id, string $code, string $actor): array
    {
        return DB::transaction(function () use ($id, $code, $actor) {
            $o = DB::table('orders')->where('id', $id)->lockForUpdate()->first();
            abort_unless($o && $o->delivery_method === DeliveryData::PICKUP, 404, 'Compra con retiro en tienda no encontrada');
            abort_if($o->status === 'DELIVERED', 409, 'Esta compra ya fue recogida');
            abort_unless($o->status === 'PAID' && $o->pickup_code, 409, 'La compra aún no está lista para recoger');
            abort_unless(hash_equals($o->pickup_code, $code), 422, 'El código de retiro no coincide');
            DB::table('orders')->where('id', $id)->update(['status' => 'DELIVERED', 'picked_up_at' => now(), 'picked_up_by' => $actor, 'updated_at' => now()]);
            $this->record($id, $actor, 'PICKED_UP', 'PAID', 'DELIVERED', 'Recogido en tienda');
            app(Notifier::class)->queue($id, 'ORDER_DELIVERED');

            return $this->get($id);
        }, 3);
    }

    /** Compra pagada que espera su retiro, buscada por el código que muestra el cliente. */
    public function findForPickup(string $code): ?string
    {
        return DB::table('orders')->where('pickup_code', $code)->where('delivery_method', DeliveryData::PICKUP)->where('status', 'PAID')->value('id');
    }

    public static function pickupDays(): int
    {
        return max(1, (int) config('commerce.orders.pickup_days', 30));
    }

    /**
     * Recordatorios de retiro: uno cuando faltan pocos días para el plazo y otro al vencer. Pasado el
     * plazo la compra sigue guardada en la oficina y se entrega igual con el código; nunca se cancela
     * sola, porque ya está pagada. Cada aviso se envía una sola vez por compra.
     */
    public function remindPickups(): int
    {
        $soon = now()->addDays(max(1, (int) config('commerce.orders.pickup_reminder_days', 3)));
        $orders = DB::table('orders')->where('delivery_method', DeliveryData::PICKUP)->where('status', 'PAID')
            ->where('channel', 'WEB')->whereNotNull('pickup_until')->where('pickup_until', '<=', $soon)->get(['id', 'pickup_until']);
        $count = 0;
        foreach ($orders as $o) {
            $stage = now()->greaterThan($o->pickup_until) ? 'overdue' : 'soon';
            $before = DB::table('notifications')->where('order_id', $o->id)->where('type', 'PICKUP_REMINDER')->where('reference', $stage)->exists();
            if (! $before) {
                app(Notifier::class)->queue($o->id, 'PICKUP_REMINDER', $stage);
                $count++;
            }
        }

        return $count;
    }

    /** Seis dígitos al azar, distintos de los de las otras compras que esperan su retiro. */
    private static function pickupCode(): string
    {
        do {
            $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        } while (DB::table('orders')->where('pickup_code', $code)->where('status', 'PAID')->exists());

        return $code;
    }

    public static function iso(mixed $value): ?string
    {
        return $value ? date(DATE_ATOM, strtotime((string) $value)) : null;
    }

    /** @param string|null $actor Usuario que pide el cambio; null cuando lo hace el sistema. */
    public function transition(string $id, string $target, ?string $actor = null, ?string $reference = null): array
    {
        return DB::transaction(function () use ($id, $target, $actor, $reference) {
            $o = DB::table('orders')->where('id', $id)->lockForUpdate()->first();
            abort_unless($o, 404, 'Pedido no encontrado');
            if ($target === 'PAID' && $o->status === 'PAID') {
                return $this->get($id);
            }
            // Retiro en tienda: no se prepara ni se envía; de pagado pasa a recogido (pickUp, con código).
            $next = $o->delivery_method === DeliveryData::PICKUP
                ? ['PAYMENT_PENDING' => 'PAID', 'PAID' => 'DELIVERED']
                : ['PAYMENT_PENDING' => 'PAID', 'PAID' => 'PROCESSING', 'PROCESSING' => 'SHIPPED', 'SHIPPED' => 'DELIVERED'];
            $allowed = ($next[$o->status] ?? null) === $target
                || (in_array($target, self::RELEASED, true) && $o->status === 'PAYMENT_PENDING')
                // Comprobante enviado; luego se aprueba (PAID), se rechaza (vuelve a pendiente) o se cancela.
                || ($o->status === 'PAYMENT_PENDING' && $target === self::REVIEW)
                || ($o->status === self::REVIEW && in_array($target, ['PAID', 'PAYMENT_PENDING', 'CANCELLED'], true));
            abort_unless($allowed, 409, 'Transición de pedido inválida');
            $lines = DB::table('order_details')->where('order_id', $id)->orderBy('product_id')->get();
            $reviewed = $o->status === self::REVIEW;
            if ($target === self::REVIEW || ($target === 'PAID' && ! $reviewed)) {
                // Sin pago no hay reserva: el stock se aparta al recibir el comprobante y se descuenta
                // al confirmar el pago. Nunca se aparta ni se vende lo que no hay.
                $short = [];
                foreach ($lines as $d) {
                    $p = DB::table('products')->where('id', $d->product_id)->lockForUpdate()->first();
                    if (! $p || $p->stock - $p->reserved < $d->quantity) {
                        $short[] = $d->name;
                    }
                }
                abort_if($short !== [], 409, ($target === 'PAID' ? 'Sin stock suficiente para confirmar el pago: ' : 'Ya no hay stock suficiente de: ').implode(', ', $short));
            }
            foreach ($lines as $d) {
                $units = (int) $d->quantity;
                $change = match (true) {
                    $target === self::REVIEW => ['reserved' => DB::raw("reserved + $units")],
                    $target === 'PAID' && $reviewed => ['reserved' => DB::raw("reserved - $units"), 'stock' => DB::raw("stock - $units")],
                    $target === 'PAID' => ['stock' => DB::raw("stock - $units")],
                    $reviewed => ['reserved' => DB::raw("reserved - $units")], // rechazado o cancelado: se libera
                    default => null,
                };
                if ($change) {
                    DB::table('products')->where('id', $d->product_id)->update($change + ['updated_at' => now()]);
                }
            }
            // En verificación no vence; si se rechaza, vuelve a tener plazo para pagar.
            $expires = match (true) {
                $target === self::REVIEW => ['expires_at' => null],
                $reviewed && $target === 'PAYMENT_PENDING' => ['expires_at' => self::paymentDeadline()],
                default => [],
            };
            $pickup = $target === 'PAID' && $o->delivery_method === DeliveryData::PICKUP && ($o->channel ?? 'WEB') === 'WEB'
                ? ['pickup_code' => self::pickupCode(), 'pickup_until' => now()->addDays(self::pickupDays())] : [];
            $shipped = $target === 'SHIPPED' ? ['shipped_at' => now(), 'shipping_tracking' => $reference] : [];
            DB::table('orders')->where('id', $id)->update(['status' => $target, 'updated_at' => now()] + $expires + $pickup + $shipped);
            if (in_array($target, self::RELEASED, true)) {
                // Una solicitud de pago pendiente o en verificación ya no puede confirmarse.
                DB::table('payments')->where('order_id', $id)->whereIn('status', ['PENDING', 'IN_REVIEW'])->update(['status' => 'CANCELLED', 'updated_at' => now()]);
            }
            $event = match (true) {
                $target === 'EXPIRED' => 'EXPIRED',
                $target === 'PAID' => 'PAYMENT_CONFIRMED',
                $target === self::REVIEW => 'PAYMENT_SUBMITTED',
                $reviewed && $target === 'PAYMENT_PENDING' => 'PAYMENT_REJECTED',
                default => 'STATUS_CHANGED',
            };
            $this->record($id, $actor, $event, $o->status, $target, $reference);
            if ($target === 'PAID') {
                app(Notifier::class)->queue($id, 'PAYMENT_CONFIRMED');
                app(N8n::class)->emit('order.paid', $id, N8n::order($id));
            }
            // Avisos del envío; una venta en mostrador se entrega en el acto y no los necesita.
            if (in_array($target, ['SHIPPED', 'DELIVERED'], true) && ($o->channel ?? 'WEB') === 'WEB') {
                app(Notifier::class)->queue($id, $target === 'SHIPPED' ? 'ORDER_SHIPPED' : 'ORDER_DELIVERED');
            }

            return $this->get($id);
        }, 3);
    }
}
