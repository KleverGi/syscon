<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Catalog\CatalogService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Limits against abuse of the checkout: too many purchases per minute, Yape above its S/ 2000 cap,
 * and someone trying many Yape numbers or codes (rejections per purchase and per account, logged
 * and reported to n8n). Throttling stays on here on purpose.
 */
class PaymentAbuseTest extends TestCase
{
    use RefreshDatabase;

    private const BILLING = ['type' => '03', 'documentType' => '1', 'documentNumber' => '12345678', 'name' => 'Ana Quispe'];

    private const PICKUP = ['method' => 'PICKUP', 'contactName' => 'Ana Quispe', 'contactPhone' => '987654321', 'recipientDocument' => '12345678'];

    protected function setUp(): void
    {
        parent::setUp();
        config(['commerce.jwt_secret' => str_repeat('j', 64), 'commerce.admin_email' => null, 'commerce.admin_password' => null,
            'commerce.payments.mercadopago' => ['access_token' => 'TEST-token', 'webhook_secret' => 'mp-secret', 'public_key' => 'TEST-public',
                'api_url' => 'https://api.mercadopago.com'],
            'commerce.n8n.url' => 'https://n8n.example.com/webhook/syscon', 'commerce.n8n.token' => 'n8n-token',
            'app.url' => 'http://127.0.0.1:8000']);
        // Every Yape charge is rejected (expired code); n8n answers OK.
        Http::fake(function ($request) {
            if (str_contains($request->url(), 'n8n.example.com')) {
                return Http::response(['ok' => true]);
            }
            if ($request->method() === 'POST' && str_ends_with($request->url(), '/v1/payments')) {
                return Http::response(['id' => random_int(1000, 9999), 'status' => 'rejected', 'status_detail' => 'cc_rejected_bad_filled_security_code'], 201);
            }

            return Http::response(['message' => 'not_found'], 404);
        });
    }

    private function customer(): array
    {
        $user = User::create(['email' => Str::uuid().'@abuso.test', 'password' => 'abuso-password-123', 'role' => 'CUSTOMER']);

        return ['Authorization' => 'Bearer '.$this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'abuso-password-123'])->json('data.accessToken')];
    }

    private function product(string $price = '50.00'): array
    {
        return app(CatalogService::class)->upsert(['sku' => 'SKU-'.Str::random(6), 'name' => 'Router', 'price' => $price, 'stock' => 50, 'active' => true]);
    }

    private function purchase(array $customer, array $product)
    {
        return $this->postJson('/api/orders', ['items' => [['productId' => $product['id'], 'quantity' => 1]], 'billing' => self::BILLING, 'delivery' => self::PICKUP], $customer);
    }

    /** A purchase with its Yape payment request. */
    private function yapePayment(array $customer): array
    {
        $order = $this->purchase($customer, $this->product())->assertOk()->json('data');

        return $this->postJson('/api/payments', ['orderId' => $order['id'], 'provider' => 'YAPE'], $customer)->assertOk()->json('data');
    }

    public function test_a_customer_cannot_create_more_than_ten_purchases_a_minute(): void
    {
        $customer = $this->customer();
        $product = $this->product();
        for ($i = 0; $i < 10; $i++) {
            $this->purchase($customer, $product)->assertOk();
        }
        $this->purchase($customer, $product)->assertStatus(429);
    }

    public function test_yape_is_not_offered_above_two_thousand_soles(): void
    {
        $customer = $this->customer();
        $order = $this->purchase($customer, $this->product('2000.01'))->assertOk()->json('data');
        $this->postJson('/api/payments', ['orderId' => $order['id'], 'provider' => 'YAPE'], $customer)->assertUnprocessable()
            ->assertJsonPath('message', 'Yape permite pagos de hasta S/ 2000. Paga con tarjeta.');
        // Exactly S/ 2000 is still allowed.
        $limit = $this->purchase($customer, $this->product('2000.00'))->assertOk()->json('data');
        $this->postJson('/api/payments', ['orderId' => $limit['id'], 'provider' => 'YAPE'], $customer)->assertOk();
    }

    public function test_yape_stops_after_three_rejections_of_a_purchase_and_five_of_an_account(): void
    {
        $customer = $this->customer();
        $first = $this->yapePayment($customer);
        for ($i = 0; $i < 3; $i++) {
            $this->postJson('/api/payments/'.$first['id'].'/yape', ['token' => 'tok-'.$i], $customer)->assertUnprocessable();
        }
        // The fourth try on the same purchase does not even reach Mercado Pago.
        $charges = fn () => collect(Http::recorded())->filter(fn ($pair) => str_ends_with($pair[0]->url(), '/v1/payments'))->count();
        $this->assertSame(3, $charges());
        $this->postJson('/api/payments/'.$first['id'].'/yape', ['token' => 'tok-4'], $customer)->assertStatus(429);
        $this->assertSame(3, $charges());

        // Another purchase of the same account: two more rejections reach the account limit.
        $second = $this->yapePayment($customer);
        $this->postJson('/api/payments/'.$second['id'].'/yape', ['token' => 'tok-5'], $customer)->assertUnprocessable();
        $this->assertSame(0, DB::table('integration_events')->where('event', 'payment.alert')->count());
        $this->postJson('/api/payments/'.$second['id'].'/yape', ['token' => 'tok-6'], $customer)->assertUnprocessable();
        $this->postJson('/api/payments/'.$second['id'].'/yape', ['token' => 'tok-7'], $customer)->assertStatus(429)
            ->assertJsonPath('message', 'Tuviste demasiados pagos con Yape rechazados. Inténtalo dentro de una hora o paga con tarjeta.');
        $this->assertSame(5, $charges());
        // n8n is told once, with the reason but no phone or code.
        $alert = json_decode(DB::table('integration_events')->where('event', 'payment.alert')->sole()->payload, true);
        $this->assertSame(['yape_rejections', 5, 'cc_rejected_bad_filled_security_code'], [$alert['data']['type'], $alert['data']['rejections'], $alert['data']['lastDetail']]);

        // Another customer is not affected, and after an hour the account can try again.
        $this->postJson('/api/payments/'.$this->yapePayment($other = $this->customer())['id'].'/yape', ['token' => 'tok-8'], $other)->assertUnprocessable();
        $this->travel(61)->minutes();
        $third = $this->yapePayment($customer);
        $this->postJson('/api/payments/'.$third['id'].'/yape', ['token' => 'tok-9'], $customer)->assertUnprocessable();
    }
}
