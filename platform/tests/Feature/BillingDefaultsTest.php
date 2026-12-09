<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Catalog\CatalogService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Str;
use Tests\TestCase;

/** The billing data of a purchase becomes the customer's default for the next checkout. */
class BillingDefaultsTest extends TestCase
{
    use RefreshDatabase;

    private const PICKUP = ['method' => 'PICKUP', 'contactName' => 'Ana Quispe', 'contactPhone' => '987654321', 'recipientDocument' => '12345678'];

    protected function setUp(): void
    {
        parent::setUp();
        config(['commerce.jwt_secret' => str_repeat('j', 64), 'commerce.admin_email' => null, 'commerce.admin_password' => null]);
        $this->withoutMiddleware(ThrottleRequests::class);
    }

    private function buy(array $headers, array $billing): void
    {
        $product = app(CatalogService::class)->upsert(['sku' => 'SKU-'.Str::random(6), 'name' => 'Cámara IP', 'price' => '120.00', 'stock' => 5, 'active' => true]);
        $this->postJson('/api/orders', ['items' => [['productId' => $product['id'], 'quantity' => 1]], 'billing' => $billing,
            'delivery' => self::PICKUP], $headers)->assertOk();
    }

    public function test_the_customer_withdraws_the_sms_and_whatsapp_consent_from_the_profile(): void
    {
        $this->postJson('/api/auth/register', ['email' => 'rosa@consent.test', 'password' => 'consent-password-123', 'firstName' => 'Rosa',
            'contactConsent' => true, 'termsAccepted' => true])->assertSuccessful();
        $headers = ['Authorization' => 'Bearer '.$this->postJson('/api/auth/login', ['email' => 'rosa@consent.test', 'password' => 'consent-password-123'])->json('data.accessToken')];
        $this->assertTrue($this->getJson('/api/auth/profile', $headers)->json('data.contactConsent'));

        $this->putJson('/api/auth/profile', ['firstName' => 'Rosa', 'contactConsent' => false], $headers)->assertOk()->assertJsonPath('data.contactConsent', false);
        // Saving the profile without the field keeps the choice.
        $this->putJson('/api/auth/profile', ['firstName' => 'Rosa María'], $headers)->assertOk()->assertJsonPath('data.contactConsent', false);
    }

    public function test_a_pickup_without_the_dni_of_who_picks_up_is_rejected(): void
    {
        $user = User::create(['email' => 'luis@facturacion.test', 'password' => 'factura-password-123', 'role' => 'CUSTOMER']);
        $headers = ['Authorization' => 'Bearer '.$this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'factura-password-123'])->json('data.accessToken')];
        $product = app(CatalogService::class)->upsert(['sku' => 'SKU-'.Str::random(6), 'name' => 'Cable', 'price' => '10.00', 'stock' => 5, 'active' => true]);
        $order = ['items' => [['productId' => $product['id'], 'quantity' => 1]], 'billing' => ['type' => '03', 'documentType' => '1', 'documentNumber' => '12345678', 'name' => 'Luis']];
        $without = self::PICKUP;
        unset($without['recipientDocument']);
        $this->postJson('/api/orders', $order + ['delivery' => $without], $headers)->assertStatus(422);
        $this->postJson('/api/orders', $order + ['delivery' => ['recipientDocument' => '123'] + self::PICKUP], $headers)->assertStatus(422);
        $this->assertSame('12345678', $this->postJson('/api/orders', $order + ['delivery' => self::PICKUP], $headers)->assertOk()->json('data.delivery.recipientDocument'));
    }

    public function test_each_receipt_type_keeps_its_last_data_and_anonymous_boletas_do_not_overwrite_it(): void
    {
        $user = User::create(['email' => 'ana@facturacion.test', 'password' => 'factura-password-123', 'role' => 'CUSTOMER']);
        $headers = ['Authorization' => 'Bearer '.$this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'factura-password-123'])->json('data.accessToken')];
        $this->assertNull($this->getJson('/api/auth/profile', $headers)->json('data.billing'));

        $this->buy($headers, ['type' => '03', 'documentType' => '1', 'documentNumber' => '12345678', 'name' => ' Ana  Quispe ']);
        $this->buy($headers, ['type' => '01', 'documentType' => '6', 'documentNumber' => '20100070970', 'name' => 'Empresa SAC', 'address' => 'Jr. Lima 1']);
        $this->buy($headers, ['type' => '03', 'documentType' => '0', 'documentNumber' => '-', 'name' => '']);

        $billing = $this->getJson('/api/auth/profile', $headers)->assertOk()->json('data.billing');
        $this->assertSame(['type' => '03', 'documentType' => '1', 'documentNumber' => '12345678', 'name' => 'Ana Quispe', 'address' => null], $billing['03']);
        $this->assertSame('Empresa SAC', $billing['01']['name']);
        $this->assertSame('Jr. Lima 1', $billing['01']['address']);
    }

    public function test_who_picks_up_with_the_dni_is_saved_for_the_next_purchase(): void
    {
        config(['commerce.delivery.agency' => true]);
        $user = User::create(['email' => 'rosa@facturacion.test', 'password' => 'factura-password-123', 'role' => 'CUSTOMER']);
        $headers = ['Authorization' => 'Bearer '.$this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'factura-password-123'])->json('data.accessToken')];
        $this->assertNull($this->getJson('/api/auth/profile', $headers)->json('data.pickupContact'));
        $boleta = ['type' => '03', 'documentType' => '1', 'documentNumber' => '12345678', 'name' => 'Rosa Mamani'];

        $product = app(CatalogService::class)->upsert(['sku' => 'SKU-'.Str::random(6), 'name' => 'Router', 'price' => '80.00', 'stock' => 5, 'active' => true]);
        $this->postJson('/api/orders', ['items' => [['productId' => $product['id'], 'quantity' => 1]], 'billing' => $boleta,
            'delivery' => ['method' => 'AGENCY', 'contactName' => 'Rosa Mamani', 'contactPhone' => '912345678', 'agency' => 'Shalom',
                'department' => 'Cusco', 'city' => 'Cusco', 'address' => 'Shalom Av. Sol 10', 'recipientDocument' => '87654321']], $headers)->assertOk();
        $this->buy($headers, $boleta);

        $this->assertSame(['contactName' => 'Ana Quispe', 'contactPhone' => '987654321', 'recipientDocument' => '12345678'],
            $this->getJson('/api/auth/profile', $headers)->json('data.pickupContact'));
    }
}
