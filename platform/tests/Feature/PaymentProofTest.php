<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Catalog\CatalogService;
use App\Modules\Orders\OrderService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Yape: the customer pays outside the store and sends the operation number
 * and a screenshot. The stock is set aside only then (never more than there is) and staff
 * approve or reject the payment.
 */
class PaymentProofTest extends TestCase
{
    use RefreshDatabase;

    private const BILLING = ['type' => '03', 'documentType' => '1', 'documentNumber' => '12345678', 'name' => 'Ana Quispe'];

    private const PICKUP = ['method' => 'PICKUP', 'contactName' => 'Ana Quispe', 'contactPhone' => '987654321', 'recipientDocument' => '12345678'];

    /** A 1x1 PNG. */
    private const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

    protected function setUp(): void
    {
        parent::setUp();
        config(['commerce.jwt_secret' => str_repeat('j', 64), 'commerce.admin_email' => null, 'commerce.admin_password' => null,
            'commerce.payments.manual' => true, 'commerce.orders.payment_minutes' => 60]);
        $this->withoutMiddleware(ThrottleRequests::class);
        Storage::fake('local');
    }

    private function token(string $role = 'CUSTOMER'): array
    {
        $user = User::create(['email' => Str::uuid().'@yape.test', 'password' => 'comprobante-password-123', 'role' => $role]);
        $token = $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'comprobante-password-123'])->json('data.accessToken');

        return ['Authorization' => 'Bearer '.$token];
    }

    private function product(int $stock): array
    {
        return app(CatalogService::class)->upsert(['sku' => 'SKU-'.Str::random(6), 'name' => 'Router AX3000', 'price' => '250.00', 'stock' => $stock, 'active' => true]);
    }

    /** A purchase to pay by Yape and its payment request. */
    private function purchase(array $customer, array $product, int $quantity = 1): array
    {
        $order = $this->postJson('/api/orders', ['items' => [['productId' => $product['id'], 'quantity' => $quantity]], 'billing' => self::BILLING, 'delivery' => self::PICKUP], $customer)->assertOk()->json('data');
        $payment = $this->postJson('/api/payments', ['orderId' => $order['id'], 'provider' => 'MANUAL'], $customer)->assertOk()->json('data');

        return [$order, $payment];
    }

    private function proof(array $customer, array $payment, string $operation = 'OP123456', string $method = 'YAPE', string $file = self::PNG)
    {
        return $this->postJson('/api/payments/'.$payment['id'].'/proof', ['method' => $method, 'operationNumber' => $operation, 'proof' => ['data' => $file]], $customer);
    }

    public function test_the_online_store_only_takes_yape_proofs(): void
    {
        $customer = $this->token();
        [$order, $payment] = $this->purchase($customer, $this->product(1));
        // Plin and transfers were removed from the online store (the counter still takes them).
        foreach (['PLIN', 'TRANSFER'] as $method) {
            $this->proof($customer, $payment, 'OP-77', $method)->assertUnprocessable();
        }
        $this->assertDatabaseHas('orders', ['id' => $order['id'], 'status' => 'PAYMENT_PENDING']);
        $this->proof($customer, $payment, 'OP-77')->assertOk()->assertJsonPath('data.method', 'YAPE');
    }

    public function test_sending_the_proof_sets_the_stock_aside_until_staff_approve_it(): void
    {
        $customer = $this->token();
        $admin = $this->token('SUPERADMIN');
        $product = $this->product(1);
        [$order, $payment] = $this->purchase($customer, $product);
        // Before paying nothing is held.
        $this->assertDatabaseHas('products', ['id' => $product['id'], 'stock' => 1, 'reserved' => 0]);
        $this->assertSame([], $this->getJson('/api/orders', $customer)->json('data'));

        $sent = $this->proof($customer, $payment, 'op-998877')->assertOk()->json('data');
        $this->assertSame(['IN_REVIEW', 'YAPE', 'OP-998877', true], [$sent['status'], $sent['method'], $sent['operationNumber'], $sent['hasProof']]);
        $this->assertDatabaseHas('orders', ['id' => $order['id'], 'status' => 'PAYMENT_REVIEW', 'expires_at' => null]);
        $this->assertDatabaseHas('products', ['id' => $product['id'], 'stock' => 1, 'reserved' => 1]);
        // The unit is no longer on sale and nobody else can take it.
        $this->getJson('/api/catalog/products/'.$product['id'])->assertJsonPath('data.stock', 0);
        $this->postJson('/api/orders', ['items' => [['productId' => $product['id'], 'quantity' => 1]], 'billing' => self::BILLING, 'delivery' => self::PICKUP], $this->token())->assertConflict();
        // It shows in "Mis pedidos" while it is checked, and it does not expire.
        $this->assertSame('PAYMENT_REVIEW', $this->getJson('/api/orders', $customer)->json('data.0.status'));
        $this->travel(3)->hours();
        $this->assertSame(0, app(OrderService::class)->expireDue());

        // Staff see the screenshot and approve: the stock is taken.
        $this->get('/api/payments/'.$payment['id'].'/proof', $admin)->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->get('/api/payments/'.$payment['id'].'/proof', $this->token())->assertForbidden();
        $this->assertSame('OP-998877', $this->getJson('/api/admin/payments?status=IN_REVIEW', $admin)->assertOk()->json('data.items.0.operationNumber'));
        $this->postJson('/api/payments/'.$payment['id'].'/confirm', ['reference' => 'OP-998877'], $admin)->assertOk()->assertJsonPath('data.status', 'APPROVED');
        $this->assertDatabaseHas('orders', ['id' => $order['id'], 'status' => 'PAID']);
        $this->assertDatabaseHas('products', ['id' => $product['id'], 'stock' => 0, 'reserved' => 0]);
    }

    public function test_a_rejected_proof_frees_the_stock_and_the_customer_can_send_it_again(): void
    {
        $customer = $this->token();
        $admin = $this->token('ADMIN');
        $product = $this->product(2);
        [$order, $payment] = $this->purchase($customer, $product, 2);
        $this->proof($customer, $payment, 'OP-1')->assertOk();
        $this->postJson('/api/payments/'.$payment['id'].'/reject', ['reason' => 'no'], $admin)->assertStatus(422);
        $this->postJson('/api/payments/'.$payment['id'].'/reject', ['reason' => 'No encontramos el pago en Yape.'], $customer)->assertForbidden();
        $rejected = $this->postJson('/api/payments/'.$payment['id'].'/reject', ['reason' => 'No encontramos el pago en Yape.'], $admin)->assertOk()->json('data');
        $this->assertSame(['PENDING', 'No encontramos el pago en Yape.'], [$rejected['status'], $rejected['reviewNote']]);
        $this->assertDatabaseHas('products', ['id' => $product['id'], 'stock' => 2, 'reserved' => 0]);
        $detail = $this->getJson('/api/orders/'.$order['id'], $customer)->json('data');
        $this->assertSame('PAYMENT_PENDING', $detail['status']);
        $this->assertNotNull($detail['expiresAt']);
        $this->assertSame('No encontramos el pago en Yape.', $detail['manualPayment']['reviewNote']);

        $this->proof($customer, $payment, 'OP-2')->assertOk()->assertJsonPath('data.reviewNote', null);
        $this->assertDatabaseHas('products', ['id' => $product['id'], 'stock' => 2, 'reserved' => 2]);
        $this->assertSame(['PAYMENT_SUBMITTED', 'PAYMENT_REJECTED', 'PAYMENT_SUBMITTED'],
            array_values(array_intersect(DB::table('order_events')->where('order_id', $order['id'])->orderBy('id')->pluck('type')->all(), ['PAYMENT_SUBMITTED', 'PAYMENT_REJECTED'])));
    }

    public function test_a_proof_is_refused_when_the_stock_is_gone_or_the_operation_was_already_used(): void
    {
        $product = $this->product(1);
        [$first, $firstPayment] = $this->purchase($one = $this->token(), $product);
        [$second, $secondPayment] = $this->purchase($two = $this->token(), $product);
        $this->proof($one, $firstPayment, 'OP-777')->assertOk();
        // The second buyer is warned before paying.
        $this->assertSame(['Router AX3000'], $this->getJson('/api/orders/'.$second['id'], $two)->json('data.unavailable'));
        // Never set aside more than there is.
        $this->proof($two, $secondPayment, 'OP-888')->assertConflict()->assertJsonPath('message', 'Ya no hay stock suficiente de: Router AX3000');
        $this->assertDatabaseHas('orders', ['id' => $second['id'], 'status' => 'PAYMENT_PENDING']);
        $this->assertDatabaseHas('products', ['id' => $product['id'], 'reserved' => 1]);

        // The same operation number cannot pay two purchases.
        [, $thirdPayment] = $this->purchase($three = $this->token(), $this->product(5));
        $this->proof($three, $thirdPayment, 'op-777')->assertConflict()->assertJsonPath('message', 'Ese número de operación ya se usó en otra compra.');
    }

    public function test_the_proof_must_be_a_real_image_or_pdf_from_the_buyer(): void
    {
        $customer = $this->token();
        [, $payment] = $this->purchase($customer, $this->product(3));
        $this->proof($this->token(), $payment)->assertForbidden();
        $this->proof($customer, $payment, 'OP 1')->assertStatus(422);
        $this->proof($customer, $payment, 'OP-1', 'EFECTIVO')->assertStatus(422);
        $this->proof($customer, $payment, 'OP-1', 'YAPE', base64_encode('<?php echo 1;'))->assertStatus(422)
            ->assertJsonPath('message', 'La captura debe ser una imagen JPG, PNG o WebP, o un PDF.');
        $this->assertDatabaseHas('payments', ['id' => $payment['id'], 'status' => 'PENDING']);
        Storage::disk('local')->assertDirectoryEmpty('payment-proofs');
    }

    public function test_cancelling_a_purchase_in_review_frees_its_stock(): void
    {
        $customer = $this->token();
        $product = $this->product(1);
        [$order, $payment] = $this->purchase($customer, $product);
        $this->proof($customer, $payment)->assertOk();
        $this->patchJson('/api/orders/'.$order['id'].'/status/CANCELLED', [], $this->token('SUPERADMIN'))->assertOk();
        $this->assertDatabaseHas('products', ['id' => $product['id'], 'stock' => 1, 'reserved' => 0]);
        $this->assertDatabaseHas('payments', ['id' => $payment['id'], 'status' => 'CANCELLED']);
    }
}
