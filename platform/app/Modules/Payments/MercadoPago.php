<?php

namespace App\Modules\Payments;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;

/**
 * Mercado Pago Checkout Pro. Por cada pago se crea una preferencia (external_reference = id del pago)
 * y el cliente paga en la página de Mercado Pago. El resultado nunca se toma de la notificación ni de
 * la URL de retorno: siempre se consulta el pago en la API con el access token y recién entonces se
 * aplica con GatewayPayments, igual que la pasarela simulada.
 */
class MercadoPago
{
    public const PROVIDER = 'MERCADOPAGO';

    /** Yape directo: el cliente escribe su celular y el código de aprobación en la tienda (Checkout API). */
    public const YAPE = 'YAPE';

    /**
     * Medios que no se confirman al instante (PagoEfectivo es "atm", PayCash "ticket"): el cliente paga un
     * código después, cuando la compra ya pudo vencer, y ese cobro habría que devolverlo a mano.
     */
    public const EXCLUDED_PAYMENT_TYPES = ['atm', 'ticket'];

    /** Yape no acepta pagos de más de S/ 2000 (el tope más alto que el cliente puede fijar en su app). */
    public const YAPE_MAX_AMOUNT = '2000.00';

    /**
     * Rechazos de Yape antes de cortar: por compra y por cuenta en una hora. Muchos rechazos seguidos
     * son la firma de alguien probando Yapes ajenos, y Mercado Pago puede penalizar a la tienda por eso.
     */
    public const YAPE_REJECTIONS_PER_ORDER = 3;

    public const YAPE_REJECTIONS_PER_ACCOUNT = 5;

    public static function yapeAllows(string $amount): bool
    {
        return bccomp(bcadd($amount, '0', 2), self::YAPE_MAX_AMOUNT, 2) <= 0;
    }

    public static function enabled(): bool
    {
        return self::token() !== '';
    }

    public static function yapeEnabled(): bool
    {
        return self::enabled() && self::publicKey() !== '';
    }

    /** Public Key con la que la tienda tokeniza Yape: la de Yape si se configuró una aparte, si no la general. */
    public static function publicKey(): string
    {
        $yape = (string) config('commerce.payments.mercadopago.yape_public_key');

        return $yape !== '' ? $yape : (string) config('commerce.payments.mercadopago.public_key');
    }

    private static function token(): string
    {
        return (string) config('commerce.payments.mercadopago.access_token');
    }

    /**
     * Access Token para cobrar Yape. En producción es el mismo de siempre; en pruebas puede ser otro,
     * porque Mercado Pago no deja cobrar por API con las credenciales de una cuenta vendedora de
     * prueba (las que usa Checkout Pro) y pide las credenciales TEST- de la cuenta real.
     */
    private static function yapeToken(): string
    {
        $yape = (string) config('commerce.payments.mercadopago.yape_access_token');

        return $yape !== '' ? $yape : self::token();
    }

    private static function api(bool $yape = false): PendingRequest
    {
        return Http::baseUrl(rtrim((string) config('commerce.payments.mercadopago.api_url'), '/'))
            ->acceptJson()->withToken($yape ? self::yapeToken() : self::token())->connectTimeout(5)->timeout(15);
    }

    /** URL de retorno en esta API; desde ahí se consulta el pago y se devuelve al cliente a la tienda. */
    public static function returnUrl(): string
    {
        return rtrim((string) config('app.url'), '/').'/payments/mercadopago/return';
    }

    /**
     * Crea la preferencia y devuelve su init_point. La preferencia vence con la reserva del pedido:
     * después Mercado Pago no deja pagar un pedido cuyo stock ya se liberó.
     *
     * @throws PaymentGatewayUnavailable
     */
    public function createPreference(object $payment, object $order): string
    {
        $return = self::returnUrl();
        // Mercado Pago solo notifica y redirige automáticamente a URLs públicas con HTTPS.
        $public = str_starts_with($return, 'https://');
        $body = array_filter([
            'items' => [['id' => $order->id, 'title' => 'Pedido SYSCON '.strtoupper(substr($order->id, 0, 8)), 'quantity' => 1,
                'unit_price' => (float) $payment->amount, 'currency_id' => 'PEN']],
            'external_reference' => $payment->id,
            'back_urls' => ['success' => $return, 'failure' => $return, 'pending' => $return],
            'auto_return' => $public ? 'approved' : null,
            'notification_url' => $public ? rtrim((string) config('app.url'), '/').'/api/payments/webhooks/mercadopago' : null,
            // Solo aprobado o rechazado: sin pagos "pendientes" que lleguen cuando la reserva ya venció.
            'binary_mode' => true,
            'payment_methods' => ['excluded_payment_types' => array_map(fn ($type) => ['id' => $type], self::EXCLUDED_PAYMENT_TYPES)],
            'statement_descriptor' => 'SYSCON',
            'expires' => $order->expires_at !== null,
            'expiration_date_to' => $order->expires_at !== null ? Carbon::parse($order->expires_at, 'UTC')->format('Y-m-d\TH:i:s.vP') : null,
        ], fn ($v) => $v !== null);

        try {
            $response = self::api()->withHeaders(['X-Idempotency-Key' => 'preference-'.$payment->id])->post('/checkout/preferences', $body);
        } catch (ConnectionException $e) {
            throw new PaymentGatewayUnavailable('Mercado Pago no respondió: '.$e->getMessage());
        }
        $url = $response->json('init_point');
        if (! $response->successful() || ! is_string($url) || $url === '') {
            throw new PaymentGatewayUnavailable('Mercado Pago respondió '.$response->status().': '.$response->json('message', 'sin init_point'));
        }

        return $url;
    }

    /**
     * Cobra con Yape el token que la tienda generó con el celular y el código de aprobación del cliente.
     * El token sirve una sola vez, así que la clave de idempotencia lo incluye: reintentar la misma
     * petición no cobra dos veces y un código nuevo es un intento nuevo.
     *
     * @return array{id: string, status: string, statusDetail: string, message: string}
     *
     * @throws PaymentGatewayUnavailable
     */
    public function chargeYape(object $payment, string $token, string $email): array
    {
        $public = str_starts_with(self::returnUrl(), 'https://');
        $body = array_filter([
            'token' => $token,
            'transaction_amount' => (float) $payment->amount,
            'description' => 'Pedido SYSCON '.strtoupper(substr($payment->order_id, 0, 8)),
            'installments' => 1,
            'payment_method_id' => 'yape',
            'payer' => ['email' => $email],
            'external_reference' => $payment->id,
            'notification_url' => $public ? rtrim((string) config('app.url'), '/').'/api/payments/webhooks/mercadopago' : null,
        ], fn ($v) => $v !== null);

        try {
            $response = self::api(yape: true)->withHeaders(['X-Idempotency-Key' => 'yape-'.$payment->id.'-'.substr(hash('sha256', $token), 0, 32)])
                ->post('/v1/payments', $body);
        } catch (ConnectionException $e) {
            throw new PaymentGatewayUnavailable('Mercado Pago no respondió: '.$e->getMessage());
        }
        $id = $response->json('id');
        if (! $response->successful() || $id === null) {
            // 4xx con causa (token vencido o inválido): es un rechazo que el cliente puede corregir.
            if ($response->status() >= 400 && $response->status() < 500) {
                // El código solo no basta (2072 significa cosas distintas según el país): se guarda también el texto.
                return ['id' => '', 'status' => 'rejected', 'statusDetail' => (string) ($response->json('cause.0.code') ?? $response->json('message', 'invalid')),
                    'message' => trim((string) ($response->json('cause.0.description') ?? '').' / '.(string) $response->json('message', ''), ' /')];
            }
            throw new PaymentGatewayUnavailable('Mercado Pago respondió '.$response->status().' al cobrar con Yape.');
        }

        return ['id' => (string) $id, 'status' => (string) $response->json('status'), 'statusDetail' => (string) $response->json('status_detail'), 'message' => ''];
    }

    /** Lo que ve el cliente cuando Yape rechaza el pago, según el motivo que da Mercado Pago. */
    public static function yapeRejection(string $detail): string
    {
        return match ($detail) {
            'cc_rejected_call_for_authorize' => 'Yape pidió autorizar el pago. Revisa tu app Yape y vuelve a intentarlo con un código nuevo.',
            'cc_amount_rate_limit_exceeded' => 'El monto supera el límite de tu Yape. Súbelo en tu app Yape o paga con otro medio.',
            'cc_rejected_max_attempts' => 'Hiciste demasiados intentos. Espera unos minutos o paga con otro medio.',
            'cc_rejected_bad_filled_security_code' => 'El código de aprobación no es correcto o ya venció. Genera uno nuevo en tu app Yape.',
            'cc_unsupported_unsupported', 'cc_rejected_card_type_not_allowed' => 'Este Yape no puede usarse para esta compra. Paga con otro medio.',
            default => 'Yape no aprobó el pago. Revisa tu número de celular y genera un nuevo código de aprobación.',
        };
    }

    /**
     * Consulta un pago de Mercado Pago y lo traduce al evento de GatewayPayments. Devuelve null si
     * todavía no hay un resultado final que aplicar (en proceso, o rechazado: el cliente puede
     * reintentar dentro del mismo checkout de Mercado Pago).
     *
     * @return array{paymentId: string, amount: string, currency: string, status: string, transactionId: string}|null
     *
     * @throws PaymentGatewayUnavailable
     */
    public function fetch(string $mercadoPagoId, bool $yape = false): ?array
    {
        try {
            $response = self::api($yape)->get('/v1/payments/'.rawurlencode($mercadoPagoId));
        } catch (ConnectionException $e) {
            throw new PaymentGatewayUnavailable('Mercado Pago no respondió: '.$e->getMessage());
        }
        if ($response->status() === 404) {
            return null;
        }
        if (! $response->successful()) {
            throw new PaymentGatewayUnavailable('Mercado Pago respondió '.$response->status().' al consultar el pago.');
        }
        if ($response->json('status') !== 'approved' || ! is_string($response->json('external_reference'))) {
            return null;
        }

        return [
            'paymentId' => $response->json('external_reference'),
            'amount' => (string) $response->json('transaction_amount'),
            'currency' => (string) $response->json('currency_id'),
            'status' => 'approved',
            'transactionId' => 'MP-'.$response->json('id'),
        ];
    }

    /**
     * Firma del webhook: x-signature "ts=…,v1=…" con HMAC-SHA256 (hex) de
     * "id:{data.id};request-id:{x-request-id};ts:{ts};" y la clave secreta de la aplicación.
     */
    public static function validSignature(Request $r, string $dataId): bool
    {
        $secret = (string) config('commerce.payments.mercadopago.webhook_secret');
        $parts = [];
        foreach (explode(',', (string) $r->header('x-signature')) as $part) {
            [$key, $value] = array_pad(explode('=', trim($part), 2), 2, '');
            $parts[$key] = $value;
        }
        if ($secret === '' || ($parts['ts'] ?? '') === '' || ($parts['v1'] ?? '') === '') {
            return false;
        }
        $manifest = 'id:'.$dataId.';'.(($requestId = (string) $r->header('x-request-id')) !== '' ? 'request-id:'.$requestId.';' : '').'ts:'.$parts['ts'].';';

        return hash_equals(hash_hmac('sha256', $manifest, $secret), $parts['v1']);
    }
}
