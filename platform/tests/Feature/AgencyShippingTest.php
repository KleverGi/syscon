<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Catalog\CatalogService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\DB;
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
            'commerce.delivery.agency' => true, 'commerce.delivery.agencies' => 'Shalom, Olva Courier,Marvisur']);
        $this->withoutMiddleware(ThrottleRequests::class);
    }

    private function token(string $role = 'CUSTOMER'): array
    {
        $user = User::create(['email' => Str::uuid().'@agencia.test', 'password' => 'agencia-password-123', 'role' => $role]);

        return ['Authorization' => 'Bearer '.$this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'agencia-password-123'])->json('data.accessToken')];
    }

    private function order(array $delivery)
    {
        $product = app(CatalogService::class)->upsert(['sku' => 'SKU-'.Str::random(6), 'name' => 'Cámara IP', 'price' => '120.00', 'stock' => 5, 'active' => true]);

        return $this->postJson('/api/orders', ['items' => [['productId' => $product['id'], 'quantity' => 1]], 'billing' => self::BILLING, 'delivery' => $delivery], $this->token());
    }

    public function test_the_orders_desk_lists_the_province_shipments_to_prepare(): void
    {
        $agency = $this->order(self::AGENCY)->assertOk()->json('data');
        $this->order(['method' => 'PICKUP', 'contactName' => 'Ana Quispe', 'contactPhone' => '987654321', 'recipientDocument' => '12345678'])->assertOk();
        DB::table('orders')->update(['status' => 'PAID']);
        $admin = $this->token('SUPERADMIN');

        $list = $this->getJson('/api/admin/orders?delivery=AGENCY&status=PAID,PROCESSING', $admin)->assertOk()->json('data');
        $this->assertSame([$agency['id']], array_column($list['items'], 'id'));
        $this->assertSame(['agency' => 'Shalom', 'city' => 'Arequipa', 'department' => 'Arequipa', 'contactName' => 'Ana Quispe'], $list['items'][0]['destination']);
        $this->assertSame([1, 1], [$list['agencyToPrepare'], $list['pickupPending']]);
        $this->getJson('/api/admin/orders?delivery=CAMION', $admin)->assertStatus(422);
        DB::table('orders')->where('id', $agency['id'])->update(['channel' => 'STORE']);
        $store = $this->getJson('/api/admin/orders?channel=STORE', $admin)->assertOk()->json('data');
        $this->assertSame([[$agency['id'], 'STORE']], array_map(fn ($o) => [$o['id'], $o['channel']], $store['items']));
        $this->assertSame(1, $store['storeSalesToday']);
        $this->getJson('/api/admin/orders?channel=FERIA', $admin)->assertStatus(422);
    }

    public function test_a_shipment_is_dispatched_with_the_agency_tracking_number_and_the_customer_is_told(): void
    {
        $customer = $this->token();
        $product = app(CatalogService::class)->upsert(['sku' => 'SKU-GUIA', 'name' => 'Router', 'price' => '80.00', 'stock' => 5, 'active' => true]);
        $order = $this->postJson('/api/orders', ['items' => [['productId' => $product['id'], 'quantity' => 1]], 'billing' => self::BILLING, 'delivery' => self::AGENCY], $customer)->assertOk()->json('data');
        DB::table('orders')->where('id', $order['id'])->update(['status' => 'PAID']);
        $admin = $this->token('SUPERADMIN');
        $this->patchJson("/api/orders/{$order['id']}/status/PROCESSING", [], $admin)->assertOk();

        // Without the agency's tracking number it cannot be marked as shipped.
        $this->patchJson("/api/orders/{$order['id']}/status/SHIPPED", [], $admin)->assertStatus(422);
        $this->patchJson("/api/orders/{$order['id']}/status/SHIPPED", ['tracking' => '  S-0045   98712 '], $admin)->assertOk()
            ->assertJsonPath('data.delivery.tracking', 'S-0045 98712');
        $this->getJson("/api/orders/{$order['id']}", $customer)->assertJsonPath('data.delivery.tracking', 'S-0045 98712');
        $this->getJson('/api/admin/orders?delivery=AGENCY', $admin)->assertJsonPath('data.items.0.tracking', 'S-0045 98712');
        $this->assertDatabaseHas('order_events', ['order_id' => $order['id'], 'to_status' => 'SHIPPED', 'reference' => 'S-0045 98712']);
        $this->patchJson("/api/orders/{$order['id']}/status/DELIVERED", [], $admin)->assertOk();

        $sent = DB::table('notifications')->where('order_id', $order['id'])->pluck('type')->all();
        $this->assertContains('ORDER_SHIPPED', $sent);
        $this->assertContains('ORDER_DELIVERED', $sent);
    }

    public function test_the_checkout_offers_agency_shipping_paid_at_destination_and_no_home_delivery(): void
    {
        $options = $this->getJson('/api/orders/delivery-options')->assertOk()->json('data');
        $this->assertTrue($options['agency']['enabled']);
        $this->assertTrue($options['agency']['paysAtDestination']);
        $this->assertSame(['Shalom', 'Olva Courier', 'Marvisur'], $options['agency']['agencies']);
        $this->assertContains('Puno', $options['agency']['departments']);
        $this->assertArrayNotHasKey('delivery', $options);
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
        // There is no home delivery, and agency shipping can be turned off.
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
