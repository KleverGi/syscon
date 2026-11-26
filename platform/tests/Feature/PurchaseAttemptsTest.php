<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Catalog\CatalogService;
use App\Modules\Orders\OrderService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * A purchase becomes an order ("Mis pedidos") only when it is paid. Before that it is an
 * attempt that holds no stock and expires after ORDER_PAYMENT_MINUTES.
 */
class PurchaseAttemptsTest extends TestCase
{
    use RefreshDatabase;

    private const BILLING = ['type' => '03', 'documentType' => '1', 'documentNumber' => '12345678', 'name' => 'Ana Quispe'];

    private const PICKUP = ['method' => 'PICKUP', 'contactName' => 'Ana Quispe', 'contactPhone' => '987654321', 'recipientDocument' => '12345678'];

    protected function setUp(): void
    {
        parent::setUp();
        config(['commerce.payments.manual' => true, 'commerce.jwt_secret' => str_repeat('j', 64), 'commerce.admin_email' => null, 'commerce.admin_password' => null,
            'commerce.payments.sandbox' => ['enabled' => true, 'secret' => 'sandbox-secret']]);
        $this->withoutMiddleware(ThrottleRequests::class);
    }

    private function token(string $role = 'CUSTOMER'): array
    {
        $user = User::create(['email' => Str::uuid().'@intentos.test', 'password' => 'intentos-password-123', 'role' => $role]);
        $token = $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'intentos-password-123'])->json('data.accessToken');

        return ['Authorization' => 'Bearer '.$token];
    }

    private function buy(array $headers, int $stock = 5): array
    {
        $product = app(CatalogService::class)->upsert(['sku' => 'SKU-'.Str::random(6), 'name' => 'Switch 8 puertos', 'price' => '120.00', 'stock' => $stock, 'active' => true]);

        return $this->postJson('/api/orders', ['items' => [['productId' => $product['id'], 'quantity' => 1]], 'billing' => self::BILLING, 'delivery' => self::PICKUP], $headers)
            ->assertOk()->json('data') + ['productId' => $product['id']];
    }

    private function sandbox(array $payment, string $status)
    {
        $body = json_encode(['paymentId' => $payment['id'], 'orderId' => $payment['orderId'], 'amount' => $payment['amount'], 'currency' => 'PEN', 'status' => $status, 'transactionId' => 'SBX-'.Str::random(6)]);

        return $this->call('POST', '/api/payments/webhooks/sandbox', [], [], [],
            $this->transformHeadersToServerVars(['X-Signature' => hash_hmac('sha256', $body, 'sandbox-secret'), 'Content-Type' => 'application/json', 'Accept' => 'application/json']), $body);
    }

    public function test_my_orders_lists_only_purchases_with_a_confirmed_or_collected_payment(): void
    {
        $customer = $this->token();
        $admin = $this->token('SUPERADMIN');
        $unpaid = $this->buy($customer);
        $expired = $this->buy($customer);
        app(OrderService::class)->transition($expired['id'], 'EXPIRED');
        $paid = $this->buy($customer);
        $manual = $this->postJson('/api/payments', ['orderId' => $paid['id'], 'provider' => 'MANUAL'], $customer)->json('data');
        $this->postJson('/api/payments/'.$manual['id'].'/confirm', ['reference' => 'OP-9'], $admin)->assertOk();
        // Charged by the gateway without stock left: cancelled, but the customer must see it.
        $refund = $this->buy($customer, 1);
        $gateway = $this->postJson('/api/payments', ['orderId' => $refund['id'], 'provider' => 'SANDBOX'], $customer)->json('data');
        DB::table('products')->where('id', $refund['productId'])->update(['stock' => 0]);
        $this->sandbox($gateway, 'approved')->assertOk()->assertJsonPath('data.status', 'REFUND_REQUIRED');

        $listed = array_column($this->getJson('/api/orders', $customer)->assertOk()->json('data'), 'status', 'id');
        $expected = [$refund['id'] => 'CANCELLED', $paid['id'] => 'PAID'];
        ksort($expected);
        ksort($listed);
        $this->assertSame($expected, $listed);
        // The unpaid attempt still opens on its own page, where it is paid.
        $this->getJson('/api/orders/'.$unpaid['id'], $customer)->assertOk()->assertJsonPath('data.status', 'PAYMENT_PENDING');
    }

    public function test_the_online_store_does_not_offer_manual_payment_unless_enabled(): void
    {
        config(['commerce.payments.manual' => false]);
        $customer = $this->token();
        $order = $this->buy($customer);
        $this->getJson('/api/payments/methods')->assertOk()->assertJsonPath('data.manual', false);
        $this->postJson('/api/payments', ['orderId' => $order['id'], 'provider' => 'MANUAL'], $customer)
            ->assertStatus(422)->assertJsonPath('message', 'Medio de pago no disponible');
        $this->assertDatabaseCount('payments', 0);
        // Online payment keeps working.
        $this->postJson('/api/payments', ['orderId' => $order['id'], 'provider' => 'SANDBOX'], $customer)->assertOk();
    }

    public function test_an_unpaid_purchase_expires_after_the_payment_window(): void
    {
        config(['commerce.orders.payment_minutes' => 60]);
        $order = $this->buy($this->token());
        $this->assertEqualsWithDelta(now()->addHour()->timestamp, strtotime($order['expiresAt']), 5);

        $this->travel(59)->minutes();
        $this->assertSame(0, app(OrderService::class)->expireDue());
        $this->travel(2)->minutes();
        $this->assertSame(1, app(OrderService::class)->expireDue());
        $this->assertDatabaseHas('orders', ['id' => $order['id'], 'status' => 'EXPIRED']);
        // It never held stock, so nothing comes back.
        $this->assertDatabaseHas('products', ['id' => $order['productId'], 'stock' => 5, 'reserved' => 0]);
    }
}
