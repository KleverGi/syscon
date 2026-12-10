<?php

namespace App\Modules\Payments;

use App\Modules\Integrations\N8n;
use App\Modules\Orders\OrderService;
use App\Support\Api;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class PaymentController
{
    public function __construct(private OrderService $orders, private MercadoPago $mercadoPago, private GatewayPayments $gateway, private SavedCards $savedCards) {}

    public function store(Request $r)
    {
        $data = $r->validate(['orderId' => 'required|uuid', 'provider' => 'required|in:MANUAL,'.implode(',', GatewayPayments::PROVIDERS)]);
        abort_if($data['provider'] !== 'MANUAL' && ! GatewayPayments::enabled($data['provider']), 422, 'Medio de pago no disponible');
        abort_if($data['provider'] === 'MANUAL' && ! config('commerce.payments.manual'), 422, 'Medio de pago no disponible');

        $p = DB::transaction(function () use ($r, $data) {
            $o = DB::table('orders')->where('id', $data['orderId'])->lockForUpdate()->first();
            abort_unless($o, 404, 'Pedido no encontrado');
            abort_unless($o->customer_id === $r->user()->id, 403, 'Pedido ajeno');
            abort_unless($o->status === 'PAYMENT_PENDING', 409, 'Pedido no pendiente');
            abort_if($data['provider'] === MercadoPago::YAPE && ! MercadoPago::yapeAllows((string) $o->total), 422, self::YAPE_TOO_HIGH);
            // Sin reservas: antes de cobrar se revisa que aún haya stock de todo el pedido.
            $short = $this->orders->shortages($o->id);
            abort_if($short !== [], 409, 'Se agotó: '.implode(', ', $short).'. Actualiza tu carrito y vuelve a comprar.');
            // Pasarela: un intento rechazado no se reutiliza, se abre otro. Manual: una solicitud por pedido.
            $existing = DB::table('payments')->where('order_id', $o->id)->where('provider', $data['provider']);
            $p = $data['provider'] === 'MANUAL' ? $existing->first() : $existing->where('status', 'PENDING')->first();
            if (! $p) {
                $id = (string) Str::uuid();
                DB::table('payments')->insert(['id' => $id, 'order_id' => $o->id, 'customer_id' => $o->customer_id, 'provider' => $data['provider'], 'status' => 'PENDING',
                    'attempt' => (int) DB::table('payments')->where('order_id', $o->id)->where('provider', $data['provider'])->max('attempt') + 1, 'amount' => $o->total, 'created_at' => now(), 'updated_at' => now()]);
                $p = DB::table('payments')->where('id', $id)->first();
                $this->orders->record($o->id, $r->user()->id, 'PAYMENT_REQUESTED', null, null, $id);
            }

            return $p;
        }, 3);
        // La preferencia se crea fuera de la transacción para no bloquear el pedido mientras responde
        // Mercado Pago; si falla, el pago queda pendiente sin enlace y el siguiente intento la vuelve a pedir.
        if ($p->provider === MercadoPago::PROVIDER && $p->status === 'PENDING' && ! $p->payment_url) {
            try {
                $url = $this->mercadoPago->createPreference($p, DB::table('orders')->where('id', $p->order_id)->first());
            } catch (PaymentGatewayUnavailable $e) {
                Log::warning('No se pudo crear la preferencia de Mercado Pago', ['payment' => $p->id, 'error' => $e->getMessage()]);
                abort(502, 'Mercado Pago no respondió; intenta de nuevo en unos minutos.');
            }
            DB::table('payments')->where('id', $p->id)->update(['payment_url' => $url, 'updated_at' => now()]);
            $p = DB::table('payments')->where('id', $p->id)->first();
        }

        return Api::ok('Pago creado', self::view($p));
    }

    public function show(Request $r, string $id)
    {
        $p = DB::table('payments')->where('id', $id)->first();
        abort_unless($p, 404, 'Pago no encontrado');
        abort_unless($p->customer_id === $r->user()->id || in_array('payments:confirm', $r->user()->permissions(), true), 403, 'Pago ajeno');

        return Api::ok('Pago', self::view($p));
    }

    private const YAPE_TOO_HIGH = 'Yape permite pagos de hasta S/ 2000. Paga con tarjeta.';

    /** Medios de pago que el checkout puede ofrecer. */
    public function methods()
    {
        return Api::ok('Medios de pago', ['manual' => (bool) config('commerce.payments.manual'), 'gateways' => array_values(array_filter(GatewayPayments::PROVIDERS, fn ($p) => GatewayPayments::enabled($p))),
            // La Public Key es pública por diseño: la tienda la usa para tokenizar Yape en el navegador.
            'mercadoPagoPublicKey' => MercadoPago::yapeEnabled() ? MercadoPago::publicKey() : null]);
    }

    /**
     * Yape directo: la tienda ya convirtió el celular y el código de aprobación en un token de Mercado
     * Pago (el código nunca llega aquí). Se cobra al instante: aprobado confirma la compra igual que
     * Checkout Pro; rechazado deja el pago pendiente para reintentar con un código nuevo.
     */
    public function yape(Request $r, string $id)
    {
        $data = $r->validate(['token' => ['required', 'string', 'max:255', 'regex:/^[A-Za-z0-9_-]+$/'], 'deviceId' => self::DEVICE_ID_RULE]);
        abort_unless(MercadoPago::yapeEnabled(), 422, 'Medio de pago no disponible');
        $risk = $this->risk($r, $data['deviceId'] ?? null);

        return $this->chargeNow($r, $id, MercadoPago::YAPE, fn (object $p) => $this->mercadoPago->chargeYape($p, $data['token'], (string) $r->user()->email, $risk));
    }

    /**
     * Tarjeta en la tienda: los campos seguros de Mercado Pago ya convirtieron la tarjeta en un token
     * (el número nunca llega aquí). Se cobra al instante, con los mismos límites que Yape.
     */
    public function card(Request $r, string $id)
    {
        $data = $r->validate([
            'token' => ['required', 'string', 'max:255', 'regex:/^[A-Za-z0-9_-]+$/'],
            'paymentMethodId' => ['required', 'string', 'max:40', 'regex:/^[a-z0-9_]+$/'],
            'issuerId' => ['nullable', 'string', 'max:20', 'regex:/^[A-Za-z0-9_-]+$/'],
            'installments' => ['required', 'integer', 'min:1', 'max:12'],
            'identificationType' => ['nullable', 'string', 'max:10', 'regex:/^[A-Za-z]+$/'],
            'identificationNumber' => ['nullable', 'string', 'max:20', 'regex:/^[A-Za-z0-9]+$/'],
            // Pagar con una tarjeta guardada de esta cuenta, o guardar la nueva si el cobro se aprueba.
            'savedCardId' => ['nullable', 'string', 'max:40', 'regex:/^[A-Za-z0-9_-]+$/'],
            'saveCard' => ['nullable', 'boolean'],
            'deviceId' => self::DEVICE_ID_RULE,
        ]);
        abort_unless(MercadoPago::cardEnabled(), 422, 'Medio de pago no disponible');
        $risk = $this->risk($r, $data['deviceId'] ?? null);
        $userId = $r->user()->id;
        if (! empty($data['savedCardId'])) {
            abort_unless($this->savedCards->owns($userId, $data['savedCardId']), 422, 'Esa tarjeta guardada ya no está disponible. Elige otra o ingresa una nueva.');
            $data['customerId'] = $this->savedCards->customerOf($userId);
        }
        $email = (string) $r->user()->email;
        // Solo con el cobro aprobado se guarda la tarjeta nueva; si guardarla falla, la compra sigue.
        $save = ! empty($data['saveCard']) && empty($data['savedCardId'])
            ? fn () => $this->savedCards->save($userId, $email, $data['token'])
            : null;

        return $this->chargeNow($r, $id, MercadoPago::CARD, fn (object $p) => $this->mercadoPago->chargeCard($p, $data, $email, $risk), $save);
    }

    /** Tarjetas guardadas de la cuenta (marca, últimos 4 dígitos y vencimiento; nunca el número). */
    public function myCards(Request $r)
    {
        return Api::ok('Tarjetas guardadas', MercadoPago::cardEnabled() ? $this->savedCards->list($r->user()->id) : []);
    }

    public function deleteCard(Request $r, string $cardId)
    {
        abort_unless(preg_match('/^[A-Za-z0-9_-]{1,40}$/', $cardId) && $this->savedCards->owns($r->user()->id, $cardId), 404, 'Tarjeta no encontrada');
        abort_unless($this->savedCards->delete($r->user()->id, $cardId), 502, 'Mercado Pago no respondió; intenta de nuevo en unos minutos.');

        return Api::ok('Tarjeta eliminada', $this->savedCards->list($r->user()->id));
    }

    /**
     * Cobro inmediato con Checkout API (Yape o tarjeta): solo el dueño, con la compra pendiente y con
     * stock; corta tras demasiados rechazos; aprobado se confirma releyendo el pago en Mercado Pago.
     *
     * @param  callable(object): array{id: string, status: string, statusDetail: string, message: string}  $charge
     * @param  (callable(): bool)|null  $afterApproved  Lo que sigue a un cobro aprobado (guardar la tarjeta); su fallo no anula la compra.
     */
    /** Device ID de security.js de Mercado Pago (opcional: sin él el cobro sigue, con más riesgo de rechazo). */
    private const DEVICE_ID_RULE = ['nullable', 'string', 'max:255', 'regex:/^[A-Za-z0-9._:-]+$/'];

    /** Datos del comprador que el antifraude de Mercado Pago necesita para aprobar el cobro. */
    private function risk(Request $r, ?string $deviceId): array
    {
        $u = $r->user();

        return ['deviceId' => $deviceId, 'firstName' => $u->first_name ?? null, 'lastName' => $u->last_name ?? null,
            'phone' => $u->phone ?? null, 'ip' => $r->ip()];
    }

    private function chargeNow(Request $r, string $id, string $provider, callable $charge, ?callable $afterApproved = null)
    {
        $yape = $provider === MercadoPago::YAPE;
        $name = $yape ? 'Yape' : 'tarjeta';
        $p = DB::table('payments')->where('id', $id)->first();
        abort_unless($p, 404, 'Pago no encontrado');
        abort_unless($p->customer_id === $r->user()->id, 403, 'Pago ajeno');
        abort_unless($p->provider === $provider && $p->status === 'PENDING', 409, 'Este pago ya no espera un cobro con '.$name.'.');
        $order = DB::table('orders')->where('id', $p->order_id)->first();
        abort_unless($order->status === 'PAYMENT_PENDING', 409, 'Esta compra ya no está pendiente de pago.');
        $short = $this->orders->shortages($order->id);
        abort_if($short !== [], 409, 'Se agotó: '.implode(', ', $short).'. Actualiza tu carrito y vuelve a comprar.');
        abort_if($yape && ! MercadoPago::yapeAllows((string) $p->amount), 422, self::YAPE_TOO_HIGH);
        // Demasiados rechazos: no se sigue intentando (ni contra Mercado Pago) hasta que pase la hora.
        // Probar tarjetas o Yapes ajenos es la forma más común de abuso de una tienda.
        $prefix = $yape ? 'yape' : 'tarjeta';
        $orderKey = $prefix.'-rechazos-compra:'.$order->id;
        $accountKey = $prefix.'-rechazos-cuenta:'.$r->user()->id;
        abort_if(RateLimiter::tooManyAttempts($orderKey, MercadoPago::YAPE_REJECTIONS_PER_ORDER), 429, $yape
            ? 'Yape rechazó el pago de esta compra '.MercadoPago::YAPE_REJECTIONS_PER_ORDER.' veces. Paga con tarjeta o vuelve a intentarlo más tarde con una nueva compra.'
            : 'La tarjeta fue rechazada '.MercadoPago::YAPE_REJECTIONS_PER_ORDER.' veces en esta compra. Usa otro medio de pago o inténtalo más tarde.');
        abort_if(RateLimiter::tooManyAttempts($accountKey, MercadoPago::YAPE_REJECTIONS_PER_ACCOUNT), 429, $yape
            ? 'Tuviste demasiados pagos con Yape rechazados. Inténtalo dentro de una hora o paga con tarjeta.'
            : 'Tuviste demasiados pagos con tarjeta rechazados. Inténtalo dentro de una hora o usa otro medio de pago.');

        try {
            $result = $charge($p);
        } catch (PaymentGatewayUnavailable $e) {
            Log::warning('No se pudo cobrar con '.$name, ['payment' => $p->id, 'error' => $e->getMessage()]);
            abort(502, 'Mercado Pago no respondió; intenta de nuevo en unos minutos.');
        }
        if ($result['status'] === 'rejected') {
            $this->orders->record($order->id, $r->user()->id, 'PAYMENT_REJECTED', null, null, $result['id'] !== '' ? 'MP-'.$result['id'] : null);
            $this->rejected($provider, $r->user()->id, $order->id, $p->id, $result['statusDetail'], $result['message'], $orderKey, $accountKey);
            abort(422, $yape ? MercadoPago::yapeRejection($result['statusDetail']) : MercadoPago::cardRejection($result['statusDetail']));
        }
        if ($result['status'] === 'approved') {
            // Se vuelve a leer el pago en la API, como con el webhook: solo se aplica lo que Mercado Pago confirma.
            try {
                $event = $this->mercadoPago->fetch($result['id'], yape: true);
            } catch (PaymentGatewayUnavailable $e) {
                $event = null; // El webhook lo aplicará; la tienda muestra "confirmando".
            }
            if ($event !== null && $event['paymentId'] === $p->id) {
                $this->gateway->apply($provider, ['orderId' => $order->id] + $event);
            }
            if ($afterApproved) {
                $saved = $afterApproved();
                if (! $saved) {
                    Log::warning('Tarjeta no guardada en Mercado Pago', ['customer' => $r->user()->id, 'payment' => $p->id]);
                }

                return Api::ok('Pago con '.$name, self::view(DB::table('payments')->where('id', $p->id)->first()) + ['cardSaved' => $saved]);
            }
        }

        return Api::ok('Pago con '.$name, self::view(DB::table('payments')->where('id', $p->id)->first()));
    }

    /**
     * Medios que el cliente de la tienda online paga por su cuenta y luego acredita: solo Yape
     * (Plin y transferencia se quitaron el 01/12/2026; la venta directa los sigue aceptando).
     */
    public const MANUAL_METHODS = ['YAPE'];

    /** Captura o PDF del pago: hasta 5 MB. */
    private const PROOF_TYPES = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'application/pdf' => 'pdf'];

    private const PROOF_MAX_BYTES = 5 * 1024 * 1024;

    /**
     * El cliente ya pagó por Yape y envía el número de operación y la captura.
     * La compra pasa a "Pago en verificación" y su stock se aparta; si ya no hay stock, no se acepta.
     */
    public function submitProof(Request $r, string $id)
    {
        $data = Validator::make($r->all(), [
            'method' => 'required|in:'.implode(',', self::MANUAL_METHODS),
            'operationNumber' => ['required', 'string', 'min:4', 'max:40', 'regex:/^[A-Za-z0-9-]+$/'],
            'proof' => 'required|array',
            'proof.data' => 'required|string',
        ], [], ['method' => 'medio de pago', 'operationNumber' => 'número de operación', 'proof' => 'captura del pago'])->validate();
        $bytes = base64_decode($data['proof']['data'], true);
        abort_unless($bytes !== false && $bytes !== '', 422, 'La captura del pago no es válida.');
        abort_if(strlen($bytes) > self::PROOF_MAX_BYTES, 422, 'La captura del pago no puede pesar más de 5 MB.');
        // El tipo se decide por el contenido del archivo, no por su nombre.
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes) ?: '';
        abort_unless(isset(self::PROOF_TYPES[$mime]), 422, 'La captura debe ser una imagen JPG, PNG o WebP, o un PDF.');
        $operation = strtoupper($data['operationNumber']);

        return DB::transaction(function () use ($r, $id, $data, $bytes, $mime, $operation) {
            $orderId = DB::table('payments')->where('id', $id)->value('order_id');
            abort_unless($orderId, 404, 'Pago no encontrado');
            $order = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
            $p = DB::table('payments')->where('id', $id)->lockForUpdate()->first();
            abort_unless($p->customer_id === $r->user()->id, 403, 'Pago ajeno');
            abort_unless($p->provider === 'MANUAL' && $p->status === 'PENDING' && $order->status === 'PAYMENT_PENDING', 409, 'Esta compra no espera un comprobante.');
            // Un mismo número de operación no acredita dos compras.
            $used = DB::table('payments')->where('id', '!=', $id)->where('method', $data['method'])->where('operation_number', $operation)
                ->whereIn('status', ['IN_REVIEW', 'APPROVED'])->exists();
            abort_if($used, 409, 'Ese número de operación ya se usó en otra compra.');

            $this->orders->transition($orderId, OrderService::REVIEW, $r->user()->id, $data['method'].' '.$operation);
            $path = 'payment-proofs/'.$id.'.'.self::PROOF_TYPES[$mime];
            if ($p->proof_path && $p->proof_path !== $path) {
                Storage::disk('local')->delete($p->proof_path);
            }
            Storage::disk('local')->put($path, $bytes);
            DB::table('payments')->where('id', $id)->update(['status' => 'IN_REVIEW', 'method' => $data['method'], 'operation_number' => $operation,
                'external_reference' => $operation, 'proof_path' => $path, 'proof_mime' => $mime, 'submitted_at' => now(), 'review_note' => null, 'updated_at' => now()]);

            return Api::ok('Comprobante recibido', self::view(DB::table('payments')->where('id', $id)->first()));
        }, 3);
    }

    /** La captura, para el cliente que la envió y para quien verifica pagos. */
    public function proof(Request $r, string $id)
    {
        $p = DB::table('payments')->where('id', $id)->first();
        abort_unless($p && $p->proof_path, 404, 'Comprobante no encontrado');
        abort_unless($p->customer_id === $r->user()->id || in_array('payments:confirm', $r->user()->permissions(), true), 403, 'Pago ajeno');
        abort_unless(Storage::disk('local')->exists($p->proof_path), 404, 'Comprobante no encontrado');

        return response(Storage::disk('local')->get($p->proof_path), 200, [
            'Content-Type' => $p->proof_mime ?: 'application/octet-stream',
            'Content-Disposition' => 'inline; filename="comprobante-'.substr($p->id, 0, 8).'.'.pathinfo($p->proof_path, PATHINFO_EXTENSION).'"',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    /**
     * El pago no se encontró en el banco o la app: se libera el stock apartado y la compra vuelve a
     * esperar pago (con nuevo plazo), mostrando el motivo al cliente para que lo corrija.
     */
    public function reject(Request $r, string $id)
    {
        $data = $r->validate(['reason' => 'required|string|min:5|max:255']);

        return DB::transaction(function () use ($r, $id, $data) {
            $orderId = DB::table('payments')->where('id', $id)->value('order_id');
            abort_unless($orderId, 404, 'Pago no encontrado');
            DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
            $p = DB::table('payments')->where('id', $id)->lockForUpdate()->first();
            abort_unless($p->provider === 'MANUAL' && $p->status === 'IN_REVIEW', 409, 'Este pago no está en verificación.');
            $this->orders->transition($orderId, 'PAYMENT_PENDING', $r->user()->id, trim($data['reason']));
            DB::table('payments')->where('id', $id)->update(['status' => 'PENDING', 'review_note' => trim($data['reason']), 'updated_at' => now()]);

            return Api::ok('Pago rechazado', self::view(DB::table('payments')->where('id', $id)->first()));
        }, 3);
    }

    public function confirm(Request $r, string $id)
    {
        $data = $r->validate(['reference' => 'required|string|max:255']);

        return DB::transaction(function () use ($r, $id, $data) {
            // Mismo orden de bloqueo que cancelar o vencer (pedido y luego pago) para no cruzarse.
            $orderId = DB::table('payments')->where('id', $id)->value('order_id');
            abort_unless($orderId, 404, 'Pago no encontrado');
            DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
            $p = DB::table('payments')->where('id', $id)->lockForUpdate()->first();
            if ($p->status === 'APPROVED') {
                return Api::ok('Pago confirmado', self::view($p));
            }
            abort_unless($p->provider === 'MANUAL' && in_array($p->status, ['PENDING', 'IN_REVIEW'], true), 409, 'Pago no pendiente');
            $this->orders->transition($p->order_id, 'PAID', $r->user()->id, $data['reference']);
            DB::table('payments')->where('id', $id)->update(['status' => 'APPROVED', 'external_reference' => $data['reference'], 'confirmed_by' => $r->user()->id, 'confirmed_at' => now(), 'updated_at' => now()]);

            return Api::ok('Pago confirmado', self::view(DB::table('payments')->where('id', $id)->first()));
        }, 3);
    }

    /**
     * Cuenta el rechazo para los límites y lo deja en el log con su motivo (sin celular ni código). Al
     * llegar al límite de la cuenta avisa por n8n: puede ser alguien probando Yapes ajenos.
     */
    private function rejected(string $provider, string $userId, string $orderId, string $paymentId, string $detail, string $message, string $orderKey, string $accountKey): void
    {
        $yape = $provider === MercadoPago::YAPE;
        RateLimiter::hit($orderKey, 3600);
        $count = RateLimiter::hit($accountKey, 3600);
        Log::warning($yape ? 'Pago con Yape rechazado' : 'Pago con tarjeta rechazado', ['customer' => $userId, 'order' => $orderId, 'payment' => $paymentId, 'detail' => $detail,
            'message' => $message, 'rejections_last_hour' => $count]);
        if ($count === MercadoPago::YAPE_REJECTIONS_PER_ACCOUNT) {
            app(N8n::class)->emit('payment.alert', ($yape ? 'yape' : 'tarjeta').'-rechazos:'.$userId.':'.now()->format('YmdH'), [
                'type' => $yape ? 'yape_rejections' : 'card_rejections', 'customerId' => $userId, 'email' => DB::table('users')->where('id', $userId)->value('email'),
                'rejections' => $count, 'window' => '1 hora', 'lastDetail' => $detail, 'orderId' => $orderId,
            ]);
        }
    }

    public static function view(object $p): array
    {
        $instructions = trim((string) config('commerce.payments.manual_instructions'));

        return ['id' => $p->id, 'orderId' => $p->order_id, 'customerId' => $p->customer_id, 'provider' => $p->provider, 'status' => $p->status, 'amount' => bcadd((string) $p->amount, '0', 2), 'externalReference' => $p->external_reference,
            'paymentUrl' => match (true) {
                $p->status !== 'PENDING' => null,
                $p->provider === 'SANDBOX' => GatewayPayments::checkoutUrl($p),
                default => $p->payment_url,
            },
            'instructions' => $p->provider === 'MANUAL' && $p->status === 'PENDING' && $instructions !== '' ? $instructions : null,
            'method' => $p->method ?? null, 'operationNumber' => $p->operation_number ?? null, 'hasProof' => ! empty($p->proof_path),
            'submittedAt' => OrderService::iso($p->submitted_at ?? null), 'reviewNote' => $p->review_note ?? null,
            'confirmedAt' => OrderService::iso($p->confirmed_at ?? null), 'createdAt' => OrderService::iso($p->created_at ?? null)];
    }
}
