<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Catalog\CatalogService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Str;
use Tests\TestCase;

/** "Envío a provincia": shipped through a transport agency, freight paid at destination. */
class AgencyShippingTest extends TestCase
{
    use RefreshDatabase;

    private const BILLING = ['type' => '03', 'documentType' => '1', 'documentNumber' => '12345678', 'name' => 'Ana Quispe'];

    private const AGENCY = ['method' => 'AGENCY', 'contactName' => 'Ana Quispe', 'contactPhone' => '987654321', 'agency' => 'Shalom',
        'department' => 'Arequipa', 'city' => 'Arequipa', 'address' => 'Agencia Shalom Av. Parra 120', 'recipientDocument' => '12345678'];

    protected function setUp(): void
    {
        parent::setUp();
        config(['commerce.jwt_secret' => str_repeat('j', 64), 'commerce.admin_email' => null, 'commerce.admin_password' => null,
            'commerce.delivery.agency' => true, 'commerce.delivery.agencies' => 'Shalom, Olva Courier,Marvisur', 'commerce.delivery.fee' => '']);
        $this->withoutMiddleware(ThrottleRequests::class);
    }

    private function token(): array
    {
        $user = User::create(['email' => Str::uuid().'@agencia.test', 'password' => 'agencia-password-123', 'role' => 'CUSTOMER']);

        return ['Authorization' => 'Bearer '.$this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'agencia-password-123'])->json('data.accessToken')];
    }

    private function order(array $delivery)
    {
        $product = app(CatalogService::class)->upsert(['sku' => 'SKU-'.Str::random(6), 'name' => 'Cámara IP', 'price' => '120.00', 'stock' => 5, 'active' => true]);

        return $this->postJson('/api/orders', ['items' => [['productId' => $product['id'], 'quantity' => 1]], 'billing' => self::BILLING, 'delivery' => $delivery], $this->token());
    }

    public function test_the_checkout_offers_agency_shipping_paid_at_destination_and_no_home_delivery(): void
    {
        $options = $this->getJson('/api/orders/delivery-options')->assertOk()->json('data');
        $this->assertTrue($options['agency']['enabled']);
        $this->assertTrue($options['agency']['paysAtDestination']);
        $this->assertSame(['Shalom', 'Olva Courier', 'Marvisur'], $options['agency']['agencies']);
        $this->assertContains('Puno', $options['agency']['departments']);
        $this->assertFalse($options['delivery']['enabled']);
    }

    public function test_an_agency_order_keeps_the_destination_and_does_not_charge_the_freight(): void
    {
        $order = $this->order(self::AGENCY + ['recipientDocument' => ' 1234 5678 ', 'district' => 'Cercado'])->assertOk()->json('data');
        $this->assertSame('120.00', $order['total']);
        $this->assertSame(['AGENCY', '0.00', 'Shalom', 'Arequipa', 'Arequipa', 'Agencia Shalom Av. Parra 120', '12345678', null],
            [$order['delivery']['method'], $order['delivery']['cost'], $order['delivery']['agency'], $order['delivery']['department'],
                $order['delivery']['city'], $order['delivery']['address'], $order['delivery']['recipientDocument'], $order['delivery']['district']]);
    }

    public function test_agency_shipping_needs_the_agency_destination_and_the_dni_of_who_picks_it_up(): void
    {
        foreach (['agency', 'department', 'city', 'address', 'recipientDocument'] as $missing) {
            $delivery = self::AGENCY;
            unset($delivery[$missing]);
            $this->order($delivery)->assertStatus(422);
        }
        $this->order(['department' => 'Narnia'] + self::AGENCY)->assertStatus(422);
        $this->order(['recipientDocument' => '123'] + self::AGENCY)->assertStatus(422);
        // Home delivery is not offered without a fee, and agency shipping can be turned off.
        $this->order(['method' => 'DELIVERY', 'district' => 'Juliaca'] + self::AGENCY)->assertStatus(422);
        config(['commerce.delivery.agency' => false]);
        $this->order(self::AGENCY)->assertStatus(422);
    }

    public function test_pickup_drops_any_agency_data_but_keeps_the_dni_of_who_picks_up(): void
    {
        $order = $this->order(['method' => 'PICKUP'] + self::AGENCY)->assertOk()->json('data');
        $this->assertSame(['PICKUP', null, null, '12345678'], [$order['delivery']['method'], $order['delivery']['agency'], $order['delivery']['address'], $order['delivery']['recipientDocument']]);
    }
}
