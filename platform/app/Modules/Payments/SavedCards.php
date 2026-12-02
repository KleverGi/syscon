<?php

namespace App\Modules\Payments;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/**
 * Tarjetas guardadas en la bóveda de Mercado Pago ("clientes y tarjetas" de Checkout API). SYSCON
 * guarda solo el id del cliente de Mercado Pago en users.mercadopago_customer_id; la lista se pide a
 * Mercado Pago y solo expone marca, últimos 4 dígitos, vencimiento y emisor. Para pagar con una
 * tarjeta guardada la tienda pide el código de seguridad y genera un token nuevo.
 */
class SavedCards
{
    private static function api(): PendingRequest
    {
        $token = (string) config('commerce.payments.mercadopago.yape_access_token');
        $token = $token !== '' ? $token : (string) config('commerce.payments.mercadopago.access_token');

        return Http::baseUrl(rtrim((string) config('commerce.payments.mercadopago.api_url'), '/'))
            ->acceptJson()->withToken($token)->connectTimeout(5)->timeout(15);
    }

    /** Id del cliente de Mercado Pago de la cuenta, si ya guardó alguna tarjeta. */
    public function customerOf(string $userId): ?string
    {
        $id = DB::table('users')->where('id', $userId)->value('mercadopago_customer_id');

        return $id ? (string) $id : null;
    }

    /**
     * Tarjetas guardadas de la cuenta, vigentes, para mostrar en el checkout.
     *
     * @return list<array{id: string, paymentMethodId: string, lastFour: string, expirationMonth: int, expirationYear: int, issuerId: ?string}>
     */
    public function list(string $userId): array
    {
        $customer = $this->customerOf($userId);
        if (! $customer) {
            return [];
        }
        $response = $this->call(fn () => self::api()->get('/v1/customers/'.rawurlencode($customer).'/cards'));
        if (! $response->successful() || ! is_array($response->json())) {
            return [];
        }
        $now = (int) now()->format('Y') * 12 + (int) now()->format('n');

        return collect($response->json())
            ->map(fn ($c) => ['id' => (string) ($c['id'] ?? ''), 'paymentMethodId' => (string) ($c['payment_method']['id'] ?? ''),
                'lastFour' => (string) ($c['last_four_digits'] ?? ''), 'expirationMonth' => (int) ($c['expiration_month'] ?? 0),
                'expirationYear' => (int) ($c['expiration_year'] ?? 0), 'issuerId' => isset($c['issuer']['id']) ? (string) $c['issuer']['id'] : null])
            // Vencidas no se ofrecen (Mercado Pago tampoco las cobra).
            ->filter(fn ($c) => $c['id'] !== '' && $c['expirationYear'] * 12 + $c['expirationMonth'] >= $now)
            ->values()->all();
    }

    /** ¿La tarjeta es de esta cuenta? Evita cobrar o borrar tarjetas de otro cliente. */
    public function owns(string $userId, string $cardId): ?array
    {
        return collect($this->list($userId))->firstWhere('id', $cardId);
    }

    /**
     * Guarda en Mercado Pago la tarjeta del token (tras un cobro aprobado). Crea o encuentra el
     * cliente de Mercado Pago por correo. Devuelve false si no se pudo; la compra no depende de esto.
     */
    public function save(string $userId, string $email, string $token): bool
    {
        $customer = $this->customerOf($userId);
        if (! $customer) {
            $found = $this->call(fn () => self::api()->get('/v1/customers/search', ['email' => $email]));
            $customer = $found->successful() ? ($found->json('results.0.id') ?? null) : null;
            if (! $customer) {
                $created = $this->call(fn () => self::api()->post('/v1/customers', ['email' => $email]));
                $customer = $created->successful() ? $created->json('id') : null;
            }
            if (! $customer) {
                return false;
            }
            DB::table('users')->where('id', $userId)->update(['mercadopago_customer_id' => (string) $customer, 'updated_at' => now()]);
        }

        return $this->call(fn () => self::api()->post('/v1/customers/'.rawurlencode((string) $customer).'/cards', ['token' => $token]))->successful();
    }

    public function delete(string $userId, string $cardId): bool
    {
        $customer = $this->customerOf($userId);

        return $customer !== null && $this->call(fn () => self::api()->delete('/v1/customers/'.rawurlencode($customer).'/cards/'.rawurlencode($cardId)))->successful();
    }

    /** Mercado Pago caído se trata como "no hay" o "no se pudo": nunca rompe la compra. */
    private function call(callable $request): \Illuminate\Http\Client\Response
    {
        try {
            return $request();
        } catch (ConnectionException) {
            return new \Illuminate\Http\Client\Response(new \GuzzleHttp\Psr7\Response(503));
        }
    }
}
