<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Catalog\CatalogService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Saved cards live in Mercado Pago's vault: SYSCON keeps only the Mercado Pago customer id, saves a
 * new card only after an approved charge, and pays with a saved card only if it belongs to the account.
 */
class SavedCardsTest extends TestCase
{
    use RefreshDatabase;

    private const BILLING = ['type' => '03', 'documentType' => '1', 'documentNumber' => '12345678', 'name' => 'Ana Quispe'];

    private const PICKUP = ['method' => 'PICKUP', 'contactName' => 'Ana Quispe', 'contactPhone' => '987654321', 'recipientDocument' => '12345678'];

    /** Fake Mercado Pago: customers, cards and payments in memory. */
    private array $mp = ['customers' => [], 'cards' => [], 'payments' => [], 'sent' => []];

    protected function setUp(): void
    {
        parent::setUp();
        config(['commerce.jwt_secret' => str_repeat('j', 64), 'commerce.admin_email' => null, 'commerce.admin_password' => null,
            'commerce.payments.mercadopago' => ['access_token' => 'TEST-token', 'webhook_secret' => 'mp-secret', 'public_key' => 'TEST-public',
                'api_url' => 'https://api.mercadopago.com'],
            'app.url' => 'http://127.0.0.1:8000']);
        $this->withoutMiddleware(ThrottleRequests::class);
        $mp = &$this->mp;
        Http::fake(function ($request) use (&$mp) {
            $path = parse_url($request->url(), PHP_URL_PATH);
            $mp['sent'][] = $request->method().' '.$path;
            if ($path === '/v1/customers/search') {
                return Http::response(['results' => array_values(array_filter($mp['customers'], fn ($c) => $c['email'] === $request['email']))]);
            }
            if ($request->method() === 'POST' && $path === '/v1/customers') {
                $id = 'cust-'.count($mp['customers']);
                $mp['customers'][$id] = ['id' => $id, 'email' => $request['email']];

                return Http::response(['id' => $id], 201);
            }
            if (preg_match('#^/v1/customers/([^/]+)/cards$#', $path, $m)) {
                if ($request->method() === 'POST') {
                    $mp['cards'][$m[1]][] = ['id' => 'card-'.count($mp['cards'][$m[1]] ?? []), 'last_four_digits' => '1234', 'expiration_month' => 8,
                        'expiration_year' => (int) date('Y') + 2, 'payment_method' => ['id' => 'visa'], 'issuer' => ['id' => 310]];

                    return Http::response(end($mp['cards'][$m[1]]), 201);
                }

                return Http::response($mp['cards'][$m[1]] ?? []);
            }
            if ($request->method() === 'DELETE' && preg_match('#^/v1/customers/([^/]+)/cards/(.+)$#', $path, $m)) {
                $mp['cards'][$m[1]] = array_values(array_filter($mp['cards'][$m[1]] ?? [], fn ($c) => $c['id'] !== $m[2]));

                return Http::response(['id' => $m[2]]);
            }
            if ($request->method() === 'POST' && $path === '/v1/payments') {
                $id = (string) (800 + count($mp['payments']));
                $mp['payments'][$id] = ['status' => 'approved', 'transaction_amount' => 40.0, 'external_reference' => $request['external_reference'], 'payer' => $request['payer']];

                return Http::response(['id' => (int) $id, 'status' => 'approved', 'status_detail' => 'accredited'], 201);
            }
            $id = basename($path);

            return isset($mp['payments'][$id]) ? Http::response(['id' => (int) $id, 'currency_id' => 'PEN'] + $mp['payments'][$id]) : Http::response([], 404);
        });
    }

    private function customer(): array
    {
        $user = User::create(['email' => Str::uuid().'@tarjetas.test', 'password' => 'tarjetas-password-123', 'role' => 'CUSTOMER']);

        return ['Authorization' => 'Bearer '.$this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'tarjetas-password-123'])->json('data.accessToken')];
    }

    private function cardPayment(array $customer): array
    {
        $product = app(CatalogService::class)->upsert(['sku' => 'SKU-'.Str::random(6), 'name' => 'Switch', 'price' => '40.00', 'stock' => 9, 'active' => true]);
        $order = $this->postJson('/api/orders', ['items' => [['productId' => $product['id'], 'quantity' => 1]], 'billing' => self::BILLING, 'delivery' => self::PICKUP], $customer)->assertOk()->json('data');

        return $this->postJson('/api/payments', ['orderId' => $order['id'], 'provider' => 'CARD'], $customer)->assertOk()->json('data');
    }

    public function test_a_card_is_saved_after_an_approved_charge_and_paid_again_with_its_security_code(): void
    {
        $ana = $this->customer();
        $this->getJson('/api/me/cards', $ana)->assertOk()->assertJsonPath('data', []);
        $card = ['paymentMethodId' => 'visa', 'issuerId' => '310', 'installments' => 1];

        // First purchase: paid, then saved in Mercado Pago (SYSCON keeps only the customer id).
        $this->postJson('/api/payments/'.$this->cardPayment($ana)['id'].'/card', ['token' => 'tok-new', 'saveCard' => true] + $card, $ana)
            ->assertOk()->assertJsonPath('data.status', 'APPROVED')->assertJsonPath('data.cardSaved', true);
        $this->assertSame(['POST /v1/payments'], array_values(array_filter($this->mp['sent'], fn ($s) => str_starts_with($s, 'POST /v1/payments'))));
        $saved = $this->getJson('/api/me/cards', $ana)->assertOk()->json('data');
        $this->assertSame([['id' => 'card-0', 'paymentMethodId' => 'visa', 'lastFour' => '1234', 'expirationMonth' => 8,
            'expirationYear' => (int) date('Y') + 2, 'issuerId' => '310']], $saved);
        $this->assertNotNull(DB::table('users')->whereNotNull('mercadopago_customer_id')->value('id'));

        // Second purchase with the saved card: Mercado Pago gets the customer, not the card data.
        $this->postJson('/api/payments/'.$this->cardPayment($ana)['id'].'/card', ['token' => 'tok-cvv', 'savedCardId' => 'card-0'] + $card, $ana)
            ->assertOk()->assertJsonPath('data.status', 'APPROVED');
        $last = end($this->mp['payments']);
        $this->assertSame(['type' => 'customer', 'id' => 'cust-0'], array_intersect_key($last['payer'], ['type' => 1, 'id' => 1]));

        // Another account can neither pay with nor delete Ana's card.
        $luis = $this->customer();
        $this->postJson('/api/payments/'.$this->cardPayment($luis)['id'].'/card', ['token' => 'tok-x', 'savedCardId' => 'card-0'] + $card, $luis)->assertUnprocessable();
        $this->deleteJson('/api/me/cards/card-0', [], $luis)->assertNotFound();

        $this->deleteJson('/api/me/cards/card-0', [], $ana)->assertOk()->assertJsonPath('data', []);
    }
}
