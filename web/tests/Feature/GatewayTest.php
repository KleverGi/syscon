<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Tests\TestCase;

class GatewayTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        config(['services.java.url' => 'http://java.test', 'services.java.jwt_secret' => str_repeat('a', 40), 'services.recaptcha.secret' => null]);
        Cache::flush();
    }

    private function token(array $roles = ['ROLE_CUSTOMER'], array $extra = []): string
    {
        $encode = fn ($value) => rtrim(strtr(base64_encode(json_encode($value)), '+/', '-_'), '=');
        $header = $encode(['alg' => 'HS256', 'typ' => 'JWT']);
        $body = $encode(['iss' => 'syscon-auth', 'sub' => '00000000-0000-0000-0000-000000000001', 'exp' => time() + 900, 'authorities' => $roles] + $extra);
        $signature = rtrim(strtr(base64_encode(hash_hmac('sha256', "$header.$body", str_repeat('a', 40), true)), '+/', '-_'), '=');
        return "$header.$body.$signature";
    }

    public function test_catalog_reads_java_envelope(): void
    {
        Http::fake(['java.test/api/catalog/products' => Http::response(['success' => true, 'message' => 'Productos', 'data' => [['id' => '1']]], 200)]);
        $this->getJson('/web-api/catalog/products')->assertOk()->assertJsonPath('data.0.id', '1');
        Http::assertSentCount(1);
        $this->getJson('/web-api/catalog/products')->assertOk();
        Http::assertSentCount(1);
    }

    public function test_the_store_provider_is_public_for_the_legal_pages(): void
    {
        $provider = ['legalName' => 'SYSCON S.A.C.', 'ruc' => '20123456789', 'address' => 'Jr. Tacna 100, Juliaca'];
        Http::fake(['java.test/api/complaints/provider' => Http::response(['success' => true, 'message' => 'Proveedor', 'data' => $provider], 200)]);
        $this->getJson('/web-api/provider')->assertOk()->assertJsonPath('data', $provider);
    }

    public function test_administrative_catalog_requires_permission_and_keeps_physical_stock(): void
    {
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/catalog/admin/products' => Http::response(['success' => true, 'data' => [['sku' => 'R1', 'stock' => 7, 'physicalStock' => 10, 'reservedStock' => 3, 'active' => false]]], 200),
        ]);
        $this->getJson('/web-api/admin/products')->assertUnauthorized();
        $this->withSession(['syscon' => ['access' => $this->token(['ROLE_CUSTOMER']), 'refresh' => 'refresh-secret']])
            ->getJson('/web-api/admin/products')->assertForbidden();
        $this->withSession(['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'catalog:write']), 'refresh' => 'refresh-secret']])
            ->getJson('/web-api/admin/products')->assertOk()->assertJsonPath('data.0.physicalStock', 10)->assertJsonPath('data.0.reservedStock', 3)->assertJsonPath('data.0.active', false);
    }

    public function test_product_image_proxy_only_serves_platform_images_to_catalog_admins(): void
    {
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/images/products/r1.png' => Http::response('PNGDATA', 200, ['Content-Type' => 'image/png']),
            'java.test/images/products/page.png' => Http::response('<html>', 200, ['Content-Type' => 'text/html']),
        ]);
        $this->get('/web-api/admin/product-image?path=/images/products/r1.png')->assertUnauthorized();
        $admin = ['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'catalog:write']), 'refresh' => 'refresh-secret']];
        $this->withSession($admin)->get('/web-api/admin/product-image?path=/images/products/r1.png')
            ->assertOk()->assertHeader('Content-Type', 'image/png')->assertSee('PNGDATA');
        foreach (['/images/../.env', 'http://evil.test/x.png', '/api/auth/me', '/images/a.php'] as $path) {
            $this->withSession($admin)->get('/web-api/admin/product-image?path='.urlencode($path))->assertStatus(422);
        }
        $this->withSession($admin)->get('/web-api/admin/product-image?path=/images/products/page.png')->assertNotFound();
    }

    public function test_product_photo_upload_is_forwarded_as_base64_for_catalog_admins(): void
    {
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/catalog/product-images' => Http::response(['success' => true, 'data' => ['url' => 'http://java.test/images/products/uploads/a.png']], 200),
        ]);
        $file = \Illuminate\Http\UploadedFile::fake()->createWithContent('foto.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII='));
        $this->post('/web-api/admin/product-images', ['image' => $file], ['Accept' => 'application/json'])->assertUnauthorized();
        $admin = ['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'catalog:write']), 'refresh' => 'refresh-secret']];
        $this->withSession($admin)->post('/web-api/admin/product-images', ['image' => $file], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('data.url', 'http://java.test/images/products/uploads/a.png');
        Http::assertSent(fn ($request) => str_ends_with($request->url(), '/api/catalog/product-images') && base64_decode($request['image']['data'], true) !== false);
        $this->withSession($admin)->post('/web-api/admin/product-images', ['image' => \Illuminate\Http\UploadedFile::fake()->create('x.pdf', 10, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertUnprocessable();
    }

    public function test_login_keeps_tokens_on_server_and_me_returns_identity(): void
    {
        $token = $this->token();
        Http::fake([
            'java.test/api/auth/login' => Http::response(['success' => true, 'data' => ['accessToken' => $token, 'refreshToken' => 'refresh-secret']], 200),
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => '00000000-0000-0000-0000-000000000001'], 200),
        ]);
        $response = $this->postJson('/web-api/login', ['email' => 'cliente@example.com', 'password' => 'very-long-password']);
        $response->assertOk()->assertHeader('X-CSRF-TOKEN')->assertDontSee('refresh-secret')->assertDontSee($token);
        $this->getJson('/web-api/me')->assertOk()->assertJsonPath('data.email', 'cliente@example.com')->assertJsonPath('data.roles.0', 'ROLE_CUSTOMER');
    }

    public function test_login_requires_a_recaptcha_check_when_configured(): void
    {
        config(['services.recaptcha.secret' => 'recaptcha-secret']);
        Http::fake([
            'www.google.com/recaptcha/api/siteverify' => Http::sequence()->push(['success' => false])->push(['success' => true]),
            'java.test/api/auth/login' => Http::response(['success' => false, 'message' => 'Credenciales inválidas', 'data' => null], 401),
        ]);
        $credentials = ['login' => 'ana@mail.com', 'password' => 'very-long-password'];
        $this->postJson('/web-api/login', $credentials)->assertStatus(428);
        $this->postJson('/web-api/captcha', ['token' => 'rejected'])->assertUnprocessable();
        $this->postJson('/web-api/login', $credentials)->assertStatus(428);
        $this->postJson('/web-api/captcha', ['token' => 'accepted'])->assertOk();
        Http::assertSent(fn ($request) => str_contains($request->url(), 'siteverify') && $request['secret'] === 'recaptcha-secret' && $request['response'] === 'accepted');
        // One check allows five password tries, then the box must be checked again.
        for ($i = 0; $i < 5; $i++) $this->postJson('/web-api/login', $credentials)->assertUnauthorized();
        $this->postJson('/web-api/login', $credentials)->assertStatus(428);
        Http::assertSentCount(7);
    }

    public function test_register_requires_a_recaptcha_check_when_configured(): void
    {
        config(['services.recaptcha.secret' => 'recaptcha-secret']);
        Http::fake([
            'www.google.com/recaptcha/api/siteverify' => Http::response(['success' => true]),
            'java.test/api/auth/register' => Http::response(['success' => true, 'data' => 'id'], 201),
        ]);
        $profile = ['email' => 'ana@mail.com', 'password' => 'very-long-password', 'firstName' => 'Ana', 'phone' => '987654321', 'termsAccepted' => true];
        $this->postJson('/web-api/register', $profile)->assertStatus(428);
        Http::assertNotSent(fn ($request) => str_contains($request->url(), '/api/auth/register'));
        $this->postJson('/web-api/captcha', ['token' => 'accepted'])->assertOk();
        $this->postJson('/web-api/register', $profile)->assertSuccessful();
        Http::assertSent(fn ($request) => str_ends_with($request->url(), '/api/auth/register'));
    }

    public function test_platform_calls_carry_the_signed_visitor_ip(): void
    {
        Http::fake(['java.test/api/auth/login' => Http::response(['success' => false, 'message' => 'Credenciales inválidas', 'data' => null], 401)]);
        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.10'])
            ->postJson('/web-api/login', ['login' => 'ana@mail.com', 'password' => 'very-long-password'])->assertUnauthorized();
        Http::assertSent(function ($request) {
            [$ip, $time, $signature] = [$request->header('X-Syscon-Client-Ip')[0] ?? '', $request->header('X-Syscon-Client-Time')[0] ?? '', $request->header('X-Syscon-Client-Signature')[0] ?? ''];
            return $ip === '203.0.113.10' && abs(time() - (int) $time) < 5
                && hash_equals(hash_hmac('sha256', $ip.'|'.$time, str_repeat('a', 40)), $signature);
        });
    }

    public function test_captcha_is_a_no_op_without_keys(): void
    {
        Http::fake();
        $this->postJson('/web-api/captcha', ['token' => 'anything'])->assertOk();
        Http::assertNothingSent();
    }

    public function test_login_with_the_mobile_number_forwards_it_and_reads_the_email_from_the_token(): void
    {
        Http::fake([
            'java.test/api/auth/login' => Http::response(['success' => true, 'data' => ['accessToken' => $this->token(['ROLE_CUSTOMER'], ['email' => 'cliente@example.com']), 'refreshToken' => 'refresh-secret']], 200),
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => '00000000-0000-0000-0000-000000000001'], 200),
        ]);
        $this->postJson('/web-api/login', ['password' => 'very-long-password'])->assertUnprocessable();
        $this->postJson('/web-api/login', ['login' => '987654321', 'password' => 'very-long-password'])->assertOk();
        Http::assertSent(fn ($request) => $request->url() === 'http://java.test/api/auth/login' && $request['login'] === '987654321');
        $this->getJson('/web-api/me')->assertOk()->assertJsonPath('data.email', 'cliente@example.com');
    }

    public function test_google_sign_in_opens_a_session_with_the_token_identity(): void
    {
        $token = $this->token(['ROLE_CUSTOMER'], ['email' => 'ana@gmail.com', 'given_name' => 'Ana', 'family_name' => 'Pérez']);
        Http::fake([
            'java.test/api/auth/google' => Http::response(['success' => true, 'data' => ['accessToken' => $token, 'refreshToken' => 'refresh-secret', 'created' => true]], 200),
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
        ]);
        $this->postJson('/web-api/login/google', ['credential' => 'google-id-token'])
            ->assertOk()->assertJsonPath('data.created', true)->assertDontSee('refresh-secret');
        Http::assertSent(fn ($request) => $request->url() === 'http://java.test/api/auth/google' && $request['credential'] === 'google-id-token');
        $this->getJson('/web-api/me')->assertOk()->assertJsonPath('data.email', 'ana@gmail.com')->assertJsonPath('data.firstName', 'Ana');
    }

    public function test_register_requires_the_full_profile(): void
    {
        Http::fake(['java.test/api/auth/register' => Http::response(['success' => true, 'data' => 'id'], 201)]);
        $profile = ['email' => 'ana@mail.com', 'password' => 'very-long-password', 'firstName' => 'Ana', 'lastName' => 'Pérez', 'phone' => '987654321', 'contactConsent' => true, 'termsAccepted' => true];
        $this->postJson('/web-api/register', ['email' => 'ana@mail.com', 'password' => 'very-long-password'])->assertUnprocessable();
        $this->postJson('/web-api/register', ['phone' => '12345'] + $profile)->assertUnprocessable();
        $this->postJson('/web-api/register', ['termsAccepted' => false] + $profile)->assertUnprocessable();
        $this->postJson('/web-api/register', array_diff_key($profile, ['firstName' => true]))->assertUnprocessable();
        $this->postJson('/web-api/register', $profile)->assertStatus(201);
        // The form only asks for one "Nombre" field: no surname is still a valid sign-up.
        $this->postJson('/web-api/register', array_diff_key($profile, ['lastName' => true]))->assertStatus(201);
        Http::assertSent(fn ($request) => $request->url() === 'http://java.test/api/auth/register' && $request['contactConsent'] === true && $request['termsAccepted'] === true);
    }

    public function test_pricing_gateway_needs_catalog_write_and_only_known_paths(): void
    {
        $id = '11111111-2222-3333-4444-555555555555';
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/admin/pricing/*' => Http::response(['success' => true, 'data' => []], 200),
        ]);
        // A customer token is turned away before reaching the platform.
        $this->withSession(['syscon.access' => $this->token(['ROLE_CUSTOMER']), 'syscon.refresh' => 'r'])
            ->getJson('/web-api/admin/pricing/suggestions')->assertForbidden();
        Http::assertNotSent(fn ($request) => str_contains($request->url(), '/api/admin/pricing/'));

        $staff = ['syscon.access' => $this->token(['ROLE_ADMIN', 'catalog:write']), 'syscon.refresh' => 'r'];
        $this->withSession($staff)->getJson('/web-api/admin/pricing/suggestions')->assertOk();
        $this->withSession($staff)->putJson("/web-api/admin/pricing/margins/$id", ['margin' => 25])->assertOk();
        Http::assertSent(fn ($request) => $request->method() === 'PUT' && $request->url() === "http://java.test/api/admin/pricing/margins/$id" && $request['margin'] === 25);
        // Paths outside the list do not exist on the gateway.
        $this->withSession($staff)->getJson('/web-api/admin/pricing/../users')->assertNotFound();
        $this->withSession($staff)->postJson('/web-api/admin/pricing/margins')->assertStatus(405);

        // Approving a price drops the cached catalog so the store shows it at once.
        Cache::put('catalog.products', ['status' => 200, 'body' => []], 60);
        $this->withSession($staff)->postJson("/web-api/admin/pricing/products/$id/approve", ['price' => '99.90'])->assertOk();
        $this->assertNull(Cache::get('catalog.products'));
    }

    public function test_idle_session_is_closed_and_revoked_but_public_pages_keep_working(): void
    {
        config(['session.idle_minutes' => 15]);
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/auth/logout' => Http::response(['success' => true, 'data' => null], 200),
            'java.test/api/catalog/products' => Http::response(['success' => true, 'data' => [['id' => '1']]], 200),
        ]);
        $signedIn = ['syscon.access' => $this->token(['ROLE_CUSTOMER'], ['email' => 'ana@mail.com']), 'syscon.refresh' => 'refresh-secret'];

        // Active 5 minutes ago: still signed in, and the activity time moves forward.
        $this->withSession($signedIn + ['syscon.seen' => now()->subMinutes(5)->timestamp])
            ->getJson('/web-api/me')->assertOk()->assertHeaderMissing('X-Session-Expired');
        $this->assertGreaterThanOrEqual(now()->subSeconds(5)->timestamp, session('syscon.seen'));
        Http::assertNotSent(fn ($request) => str_ends_with($request->url(), '/api/auth/logout'));

        // 16 minutes idle: the refresh token is revoked and the page is told why.
        $this->withSession($signedIn + ['syscon.seen' => now()->subMinutes(16)->timestamp])
            ->getJson('/web-api/me')->assertUnauthorized()->assertHeader('X-Session-Expired', '1');
        Http::assertSent(fn ($request) => str_ends_with($request->url(), '/api/auth/logout') && $request['refreshToken'] === 'refresh-secret');
        $this->assertNull(session('syscon.refresh'));

        // A public page opened after the idle time still loads, as a guest.
        $this->withSession($signedIn + ['syscon.seen' => now()->subMinutes(30)->timestamp])
            ->getJson('/web-api/catalog/products')->assertOk()->assertHeader('X-Session-Expired', '1');

        // The page's ping keeps an active visitor signed in; guests get 401.
        $this->withSession($signedIn + ['syscon.seen' => now()->subMinutes(14)->timestamp])
            ->postJson('/web-api/session/ping')->assertOk();
        $this->flushSession();
        $this->postJson('/web-api/session/ping')->assertUnauthorized();
    }

    public function test_superadmin_changes_roles_and_admin_permissions_through_the_gateway(): void
    {
        $id = '00000000-0000-0000-0000-0000000000cc';
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            "java.test/api/admin/users/$id/*" => Http::response(['success' => true, 'data' => ['id' => $id]], 200),
        ]);
        $super = ['syscon.access' => $this->token(['ROLE_SUPERADMIN', 'users:manage']), 'syscon.refresh' => 'r'];
        $admin = ['syscon.access' => $this->token(['ROLE_ADMIN', 'orders:manage']), 'syscon.refresh' => 'r'];

        $this->withSession($admin)->postJson("/web-api/admin/users/$id/role", ['role' => 'ADMIN'])->assertForbidden();
        $this->withSession($super)->postJson("/web-api/admin/users/$id/role", ['role' => 'SUPERADMIN'])->assertUnprocessable();
        $this->withSession($super)->postJson("/web-api/admin/users/$id/role", ['role' => 'ADMIN'])->assertOk();
        $this->withSession($super)->putJson("/web-api/admin/users/$id/permissions", ['permissions' => ['reports:view', 'sales:create']])->assertOk();
        $this->withSession($super)->putJson("/web-api/admin/users/$id/permissions", ['default' => true])->assertOk();
        Http::assertSent(fn ($request) => $request->method() === 'POST' && $request->url() === "http://java.test/api/admin/users/$id/role" && $request['role'] === 'ADMIN');
        Http::assertSent(fn ($request) => $request->method() === 'PUT' && $request->url() === "http://java.test/api/admin/users/$id/permissions" && ($request->data()['permissions'] ?? null) === ['reports:view', 'sales:create']);
        Http::assertSent(fn ($request) => $request->method() === 'PUT' && ($request->data()['default'] ?? false) === true);
    }

    public function test_me_separates_roles_from_permissions(): void
    {
        Http::fake(['java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200)]);
        $this->withSession(['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'orders:manage']), 'refresh' => 'refresh-secret', 'email' => 'admin@example.com']])
            ->getJson('/web-api/me')->assertOk()
            ->assertJsonPath('data.roles', ['ROLE_ADMIN'])
            ->assertJsonPath('data.permissions', ['orders:manage']);
    }

    public function test_order_requires_session_and_valid_lines(): void
    {
        $this->postJson('/web-api/orders', ['items' => []])->assertUnauthorized();
        $this->withSession(['syscon' => ['access' => $this->token(), 'refresh' => 'refresh-secret']])
            ->postJson('/web-api/orders', ['items' => [['productId' => 'bad', 'quantity' => 0]]])->assertUnprocessable();
    }

    public function test_order_forwards_billing_and_requires_it(): void
    {
        Http::fake(['java.test/api/orders' => Http::response(['success' => true, 'data' => ['id' => 'o1', 'billing' => ['type' => '03']]], 200)]);
        $session = ['syscon' => ['access' => $this->token(), 'refresh' => 'refresh-secret']];
        $items = [['productId' => '00000000-0000-0000-0000-0000000000aa', 'quantity' => 1]];
        $billing = ['type' => '03', 'documentType' => '1', 'documentNumber' => '12345678', 'name' => 'Ana Quispe', 'address' => null];
        $delivery = ['method' => 'PICKUP', 'contactName' => 'Ana Quispe', 'contactPhone' => '987654321', 'recipientDocument' => '12345678'];
        $key = '7b0f2c9e-1d3a-4c5b-8e6f-0a1b2c3d4e5f';
        $order = ['items' => $items, 'billing' => $billing, 'delivery' => $delivery, 'idempotencyKey' => $key];
        $this->withSession($session)->postJson('/web-api/orders', ['items' => $items])->assertUnprocessable();
        $this->withSession($session)->postJson('/web-api/orders', ['billing' => ['type' => '07'] + $billing] + $order)->assertUnprocessable();
        $this->withSession($session)->postJson('/web-api/orders', ['delivery' => ['method' => 'DELIVERY'] + $delivery] + $order)->assertUnprocessable();
        $this->withSession($session)->postJson('/web-api/orders', array_diff_key($order, ['idempotencyKey' => 1]))->assertUnprocessable();
        $this->withSession($session)->postJson('/web-api/orders', $order)->assertOk()->assertJsonPath('data.id', 'o1');
        Http::assertSent(fn ($request) => $request->url() === 'http://java.test/api/orders' && $request['billing']['documentNumber'] === '12345678' && $request['delivery']['method'] === 'PICKUP' && $request['idempotencyKey'] === $key);
    }

    public function test_delivery_options_are_public(): void
    {
        Http::fake(['java.test/api/orders/delivery-options' => Http::response(['success' => true, 'data' => ['delivery' => ['enabled' => true, 'cost' => '15.00']]], 200)]);
        $this->getJson('/web-api/delivery-options')->assertOk()->assertJsonPath('data.delivery.cost', '15.00');
    }

    public function test_profile_requires_session_and_proxies_platform(): void
    {
        Http::fake(['java.test/api/auth/profile' => Http::response(['success' => true, 'data' => ['documentType' => 'DNI', 'documentNumber' => '12345678']], 200)]);
        $this->getJson('/web-api/profile')->assertUnauthorized();
        $this->withSession(['syscon' => ['access' => $this->token(), 'refresh' => 'refresh-secret']])
            ->getJson('/web-api/profile')->assertOk()->assertJsonPath('data.documentNumber', '12345678');
    }

    public function test_customer_cannot_write_catalog(): void
    {
        Http::fake(['java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200)]);
        $this->withSession(['syscon' => ['access' => $this->token(), 'refresh' => 'refresh-secret']])
            ->postJson('/web-api/admin/products', [])->assertForbidden();
        Http::assertSentCount(1);
    }

    public function test_staff_permission_is_enough_without_admin_role(): void
    {
        $id = '00000000-0000-0000-0000-0000000000aa';
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            "java.test/api/orders/$id/status/PROCESSING" => Http::response(['success' => true, 'data' => ['id' => $id, 'status' => 'PROCESSING']], 200),
        ]);
        $this->withSession(['syscon' => ['access' => $this->token(['ROLE_OPERATOR', 'orders:manage']), 'refresh' => 'refresh-secret']])
            ->patchJson("/web-api/admin/orders/$id/status", ['status' => 'PROCESSING'])->assertOk()->assertJsonPath('data.status', 'PROCESSING');
    }

    public function test_store_pickup_is_found_by_code_and_handed_over_with_it(): void
    {
        $id = '00000000-0000-0000-0000-0000000000bb';
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/admin/orders/pickup/482913' => Http::response(['success' => true, 'data' => ['id' => $id, 'status' => 'PAID']], 200),
            "java.test/api/admin/orders/$id/pickup" => Http::response(['success' => true, 'data' => ['id' => $id, 'status' => 'DELIVERED']], 200),
        ]);
        $staff = ['syscon' => ['access' => $this->token(['ROLE_OPERATOR', 'orders:manage']), 'refresh' => 'refresh-secret']];
        $this->withSession($staff)->getJson('/web-api/admin/orders/pickup/482913')->assertOk()->assertJsonPath('data.id', $id);
        $this->withSession($staff)->getJson('/web-api/admin/orders/pickup/48291')->assertNotFound();
        $this->withSession($staff)->postJson("/web-api/admin/orders/$id/pickup", ['code' => 'abc'])->assertStatus(422);
        $this->withSession($staff)->postJson("/web-api/admin/orders/$id/pickup", ['code' => '482913'])->assertOk()->assertJsonPath('data.status', 'DELIVERED');
        Http::assertSent(fn ($request) => $request->method() === 'POST' && str_ends_with($request->url(), "/$id/pickup") && $request['code'] === '482913');
        $customer = ['syscon' => ['access' => $this->token(), 'refresh' => 'refresh-secret']];
        $this->withSession($customer)->postJson("/web-api/admin/orders/$id/pickup", ['code' => '482913'])->assertForbidden();
    }

    public function test_admin_role_without_permission_is_rejected(): void
    {
        Http::fake(['java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200)]);
        $this->withSession(['syscon' => ['access' => $this->token(['ROLE_ADMIN']), 'refresh' => 'refresh-secret']])
            ->postJson('/web-api/admin/payments/00000000-0000-0000-0000-0000000000aa/confirm', ['reference' => 'op-1'])->assertForbidden();
    }

    public function test_admin_inboxes_forward_filters_and_require_permissions(): void
    {
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/admin/orders*' => Http::response(['success' => true, 'data' => ['items' => [], 'total' => 0]], 200),
            'java.test/api/admin/payments*' => Http::response(['success' => true, 'data' => ['items' => [], 'total' => 0]], 200),
        ]);
        $orders = ['syscon' => ['access' => $this->token(['ROLE_OPERATOR', 'orders:manage']), 'refresh' => 'r']];
        $this->withSession($orders)->getJson('/web-api/admin/orders?status=PAID,PROCESSING&q=ana&page=2&from=')->assertOk();
        Http::assertSent(fn ($request) => $request->url() === 'http://java.test/api/admin/orders?status=PAID%2CPROCESSING&q=ana&page=2');
        $this->withSession($orders)->getJson('/web-api/admin/orders?status=paid;drop')->assertUnprocessable();
        $this->withSession($orders)->getJson('/web-api/admin/orders?delivery=AGENCY')->assertOk();
        Http::assertSent(fn ($request) => $request->url() === 'http://java.test/api/admin/orders?delivery=AGENCY');
        $this->withSession($orders)->getJson('/web-api/admin/orders?delivery=CAMION')->assertUnprocessable();
        $this->withSession($orders)->getJson('/web-api/admin/orders?channel=STORE')->assertOk();
        Http::assertSent(fn ($request) => $request->url() === 'http://java.test/api/admin/orders?channel=STORE');
        $this->withSession($orders)->getJson('/web-api/admin/payments')->assertForbidden();
        $payments = ['syscon' => ['access' => $this->token(['ROLE_OPERATOR', 'payments:confirm']), 'refresh' => 'r']];
        $this->withSession($payments)->getJson('/web-api/admin/orders')->assertForbidden();
        $this->withSession($payments)->getJson('/web-api/admin/payments?status=PENDING')->assertOk();
        Http::assertSent(fn ($request) => $request->url() === 'http://java.test/api/admin/payments?status=PENDING');
        $this->withSession($payments)->getJson('/web-api/admin/payments?status=REFUNDED')->assertUnprocessable();
    }

    public function test_saving_a_product_clears_catalog_caches(): void
    {
        Cache::put('catalog.categories', ['status' => 200, 'body' => ['success' => true, 'data' => []]], 60);
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/catalog/products' => Http::response(['success' => true, 'data' => ['id' => '1']], 200),
        ]);
        $this->withSession(['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'catalog:write']), 'refresh' => 'refresh-secret']])
            ->postJson('/web-api/admin/products', ['sku' => 'A1', 'name' => 'Router', 'price' => 10, 'stock' => 2, 'active' => true])->assertOk();
        $this->assertNull(Cache::get('catalog.categories'));
    }

    public function test_suppliers_require_permission_and_https_feed(): void
    {
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/suppliers' => Http::response(['success' => true, 'data' => ['id' => 's1']], 200),
        ]);
        $this->withSession(['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'catalog:write']), 'refresh' => 'r']])
            ->getJson('/web-api/admin/suppliers')->assertForbidden();
        $session = ['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'suppliers:manage']), 'refresh' => 'r']];
        $this->withSession($session)->postJson('/web-api/admin/suppliers', ['name' => 'P', 'feedUrl' => 'http://p.test/feed.csv', 'minIntervalMinutes' => 15])->assertUnprocessable();
        $this->withSession($session)->postJson('/web-api/admin/suppliers', ['name' => 'P', 'feedUrl' => 'https://p.test/feed.csv', 'minIntervalMinutes' => 15])->assertOk();
    }

    public function test_invoices_validate_series_and_references(): void
    {
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/invoices' => Http::response(['success' => true, 'data' => ['id' => 'i1', 'status' => 'DRAFT']], 200),
        ]);
        $session = ['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'invoices:submit']), 'refresh' => 'r']];
        $base = ['orderId' => '00000000-0000-0000-0000-0000000000aa', 'type' => '03', 'customerDocumentType' => '1', 'customerDocumentNumber' => '12345678', 'customerName' => 'Cliente'];
        $this->withSession($session)->postJson('/web-api/admin/invoices', [...$base, 'series' => 'B001-1'])->assertUnprocessable();
        $this->withSession($session)->postJson('/web-api/admin/invoices', [...$base, 'type' => '07'])->assertUnprocessable();
        // Notes need their reason; returned items and amounts are forwarded as sent.
        $note = [...$base, 'type' => '07', 'referencedSerialNumber' => 'B001-1'];
        $this->withSession($session)->postJson('/web-api/admin/invoices', $note)->assertUnprocessable();
        $this->withSession($session)->postJson('/web-api/admin/invoices', [...$note, 'noteCode' => '07', 'noteReason' => 'Devolución', 'items' => [['productId' => 'x', 'quantity' => 1]]])->assertUnprocessable();
        $this->withSession($session)->postJson('/web-api/admin/invoices', [...$note, 'noteCode' => '09', 'noteReason' => 'Descuento', 'amount' => '1.234'])->assertUnprocessable();
        $items = [['productId' => '00000000-0000-0000-0000-0000000000bb', 'quantity' => 2]];
        $this->withSession($session)->postJson('/web-api/admin/invoices', [...$note, 'noteCode' => '07', 'noteReason' => 'Devolución', 'items' => $items])->assertOk();
        Http::assertSent(fn ($request) => $request->url() === 'http://java.test/api/invoices' && ($request->data()['items'] ?? null) === $items && $request->data()['noteCode'] === '07');
        $this->withSession($session)->postJson('/web-api/admin/invoices', [...$base, 'series' => 'B002'])->assertOk()->assertJsonPath('data.status', 'DRAFT');
        // Customer data may be omitted: the platform takes it from the order billing.
        $this->withSession($session)->postJson('/web-api/admin/invoices', array_diff_key($base, array_flip(['customerDocumentType', 'customerDocumentNumber', 'customerName'])))->assertOk();
        // The number is never sent: the platform assigns it.
        Http::assertNotSent(fn ($request) => array_key_exists('serialNumber', $request->data()));
    }

    public function test_invoice_files_are_streamed_with_their_type_and_name(): void
    {
        $order = '00000000-0000-0000-0000-0000000000aa';
        $invoice = '00000000-0000-0000-0000-0000000000bb';
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            "java.test/api/orders/$order/invoices/$invoice/pdf" => Http::response('%PDF-1.7 bytes', 200, ['Content-Type' => 'application/pdf', 'Content-Disposition' => 'inline; filename="20999999995-03-B001-1.pdf"']),
            "java.test/api/orders/$order/invoices/$invoice/xml" => Http::response(['success' => false, 'message' => 'Comprobante no disponible'], 404),
            "java.test/api/orders/$order/invoices" => Http::response(['success' => true, 'data' => []], 200),
            "java.test/api/invoices/$invoice/xml" => Http::response('<Invoice/>', 200, ['Content-Type' => 'application/xml', 'Content-Disposition' => 'attachment; filename="x.xml"']),
        ]);
        $this->get("/web-api/orders/$order/invoices/$invoice/pdf")->assertUnauthorized();
        $customer = ['syscon' => ['access' => $this->token(), 'refresh' => 'r']];
        $pdf = $this->withSession($customer)->get("/web-api/orders/$order/invoices/$invoice/pdf")->assertOk()
            ->assertHeader('Content-Type', 'application/pdf')->assertHeader('Content-Disposition', 'inline; filename="20999999995-03-B001-1.pdf"');
        $this->assertSame('%PDF-1.7 bytes', $pdf->getContent());
        $this->assertStringContainsString('no-store', $pdf->headers->get('Cache-Control'));
        // Platform errors keep the JSON envelope.
        $this->withSession($customer)->get("/web-api/orders/$order/invoices/$invoice/xml")->assertNotFound()->assertJsonPath('message', 'Comprobante no disponible');
        $this->withSession($customer)->get("/web-api/orders/$order/invoices/$invoice/txt")->assertNotFound();
        $this->withSession($customer)->getJson("/web-api/orders/$order/invoices")->assertOk();
        // Staff downloads need invoices:submit.
        $this->withSession($customer)->get("/web-api/admin/invoices/$invoice/xml")->assertForbidden();
        $admin = ['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'invoices:submit']), 'refresh' => 'r']];
        $this->withSession($admin)->get("/web-api/admin/invoices/$invoice/xml")->assertOk()->assertHeader('Content-Disposition', 'attachment; filename="x.xml"');
    }

    public function test_sales_reports_require_permission_and_forward_the_period(): void
    {
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/admin/reports/summary*' => Http::response(['success' => true, 'data' => ['sales' => ['orders' => 2]]], 200),
            'java.test/api/admin/reports/sales*' => Http::response("\u{FEFF}Pedido;Total\r\na;20.30", 200, ['Content-Type' => 'text/csv; charset=UTF-8', 'Content-Disposition' => 'attachment; filename="ventas.csv"']),
        ]);
        $this->withSession(['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'orders:manage']), 'refresh' => 'r']])
            ->getJson('/web-api/admin/reports/summary')->assertForbidden();
        $session = ['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'reports:view']), 'refresh' => 'r']];
        $this->withSession($session)->getJson('/web-api/admin/reports/summary?from=2026-10-13&to=2026-10-01')->assertUnprocessable();
        $this->withSession($session)->getJson('/web-api/admin/reports/summary?from=2026-10-01&to=2026-10-13')->assertOk()->assertJsonPath('data.sales.orders', 2);
        Http::assertSent(fn ($request) => $request->url() === 'http://java.test/api/admin/reports/summary?from=2026-10-01&to=2026-10-13');
        $csv = $this->withSession($session)->get('/web-api/admin/reports/sales?from=2026-10-01&to=2026-10-13&format=csv')->assertOk()
            ->assertHeader('Content-Disposition', 'attachment; filename="ventas.csv"');
        $this->assertStringContainsString('a;20.30', $csv->getContent());
    }

    public function test_direct_sales_require_permission_and_payment_reference(): void
    {
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/admin/sales' => Http::response(['success' => true, 'data' => ['id' => 's1', 'status' => 'DELIVERED']], 200),
            'java.test/api/admin/customers*' => Http::response(['success' => true, 'data' => []], 200),
        ]);
        $sale = [
            'items' => [['productId' => '00000000-0000-0000-0000-0000000000dd', 'quantity' => 1]],
            'billing' => ['type' => '03', 'documentType' => '1', 'documentNumber' => '12345678', 'name' => 'Ana'],
            'payment' => ['confirmed' => true, 'method' => 'CASH'], 'idempotencyKey' => '00000000-0000-0000-0000-0000000000ee',
        ];
        $this->withSession(['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'orders:manage']), 'refresh' => 'r']])
            ->postJson('/web-api/admin/sales', $sale)->assertForbidden();
        $session = ['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'sales:create']), 'refresh' => 'r']];
        $this->withSession($session)->postJson('/web-api/admin/sales', [...$sale, 'payment' => ['confirmed' => true, 'method' => 'YAPE']])->assertUnprocessable();
        $this->withSession($session)->postJson('/web-api/admin/sales', [...$sale, 'payment' => ['method' => 'CASH']])->assertUnprocessable();
        $this->withSession($session)->postJson('/web-api/admin/sales', array_diff_key($sale, ['idempotencyKey' => 1]))->assertUnprocessable();
        $this->withSession($session)->postJson('/web-api/admin/sales', $sale)->assertOk()->assertJsonPath('data.status', 'DELIVERED');
        Http::assertSent(fn ($request) => $request->url() === 'http://java.test/api/admin/sales' && $request['payment']['method'] === 'CASH');
        $this->withSession($session)->getJson('/web-api/admin/customers?q=a')->assertUnprocessable();
        $this->withSession($session)->getJson('/web-api/admin/customers?q=ana')->assertOk();
    }

    public function test_cash_register_has_its_own_permission(): void
    {
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/admin/cash/current' => Http::response(['success' => true, 'data' => null], 200),
        ]);
        $this->withSession(['syscon' => ['access' => $this->token(['ROLE_SUPERADMIN', 'sales:create']), 'refresh' => 'r']])
            ->getJson('/web-api/admin/cash/current')->assertForbidden();
        $this->withSession(['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'cash:manage']), 'refresh' => 'r']])
            ->getJson('/web-api/admin/cash/current')->assertOk();
    }

    public function test_notification_resend_requires_order_management(): void
    {
        $id = '00000000-0000-0000-0000-0000000000cc';
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            "java.test/api/admin/notifications/$id/resend" => Http::response(['success' => true, 'data' => ['id' => $id, 'status' => 'SENT']], 200),
        ]);
        $this->withSession(['syscon' => ['access' => $this->token(), 'refresh' => 'r']])
            ->postJson("/web-api/admin/notifications/$id/resend")->assertForbidden();
        $this->withSession(['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'orders:manage']), 'refresh' => 'r']])
            ->postJson("/web-api/admin/notifications/$id/resend")->assertOk()->assertJsonPath('data.status', 'SENT');
        Http::assertSent(fn ($request) => $request->method() === 'POST' && $request->url() === "http://java.test/api/admin/notifications/$id/resend");
    }

    public function test_invoice_series_and_corrections_require_permission(): void
    {
        $id = '00000000-0000-0000-0000-0000000000aa';
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/invoices/series*' => Http::response(['success' => true, 'data' => []], 200),
            "java.test/api/invoices/$id" => Http::response(['success' => true, 'data' => ['id' => $id]], 200),
        ]);
        $this->withSession(['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'orders:manage']), 'refresh' => 'r']])
            ->getJson('/web-api/admin/invoice-series')->assertForbidden();
        $session = ['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'invoices:submit']), 'refresh' => 'r']];
        $this->withSession($session)->getJson('/web-api/admin/invoice-series')->assertOk();
        $this->withSession($session)->postJson('/web-api/admin/invoice-series', ['type' => '03', 'series' => 'b2'])->assertUnprocessable();
        $this->withSession($session)->postJson('/web-api/admin/invoice-series', ['type' => '03', 'series' => 'B002', 'startAfter' => 120])->assertOk();
        $this->withSession($session)->patchJson('/web-api/admin/invoice-series/3', ['active' => false])->assertOk();
        Http::assertSent(fn ($request) => $request->method() === 'PATCH' && $request->url() === 'http://java.test/api/invoices/series/3' && $request['active'] === false);
        $this->withSession($session)->patchJson("/web-api/admin/invoices/$id", ['customerDocumentType' => '1'])->assertUnprocessable();
        $this->withSession($session)->patchJson("/web-api/admin/invoices/$id", ['customerDocumentType' => '1', 'customerDocumentNumber' => '87654321', 'customerName' => 'Ana'])->assertOk();
    }

    public function test_login_rejects_tokens_the_web_cannot_verify(): void
    {
        config(['services.java.jwt_secret' => str_repeat('b', 40)]);
        Http::fake(['java.test/api/auth/login' => Http::response(['success' => true, 'data' => ['accessToken' => $this->token(), 'refreshToken' => 'refresh-secret']], 200)]);
        $this->postJson('/web-api/login', ['email' => 'admin@example.com', 'password' => 'very-long-password'])->assertStatus(502)->assertDontSee('refresh-secret');
        $this->assertNull(session('syscon.refresh'));
        $this->getJson('/web-api/me')->assertUnauthorized();
    }

    public function test_missing_jwt_secret_is_reported_as_configuration_error(): void
    {
        config(['services.java.jwt_secret' => null]);
        Http::fake();
        $this->postJson('/web-api/login', ['email' => 'admin@example.com', 'password' => 'very-long-password'])->assertStatus(500);
        $this->withSession(['syscon' => ['access' => $this->token(), 'refresh' => 'refresh-secret']])->getJson('/web-api/me')->assertStatus(500);
        Http::assertNothingSent();
    }

    public function test_logout_invalidates_the_session(): void
    {
        Http::fake(['java.test/api/auth/logout' => Http::response(['success' => true, 'data' => null], 200)]);
        $this->withSession(['syscon' => ['access' => $this->token(), 'refresh' => 'refresh-secret']])
            ->postJson('/web-api/logout')->assertOk()->assertHeader('X-CSRF-TOKEN');
        $this->assertNull(session('syscon.refresh'));
        $this->getJson('/web-api/me')->assertUnauthorized();
    }

    public function test_me_flags_a_temporary_password(): void
    {
        Http::fake(['java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200)]);
        $this->withSession(['syscon' => ['access' => $this->token(['ROLE_ADMIN'], ['pwd_change' => true]), 'refresh' => 'r']])
            ->getJson('/web-api/me')->assertOk()->assertJsonPath('data.mustChangePassword', true)->assertJsonPath('data.permissions', []);
        $this->withSession(['syscon' => ['access' => $this->token(), 'refresh' => 'r']])
            ->getJson('/web-api/me')->assertOk()->assertJsonPath('data.mustChangePassword', false);
    }

    public function test_password_change_requires_confirmation_and_keeps_the_new_tokens(): void
    {
        $fresh = $this->token(['ROLE_ADMIN', 'orders:manage']);
        Http::fake(['java.test/api/auth/password' => Http::response(['success' => true, 'data' => ['accessToken' => $fresh, 'refreshToken' => 'new-refresh']], 200)]);
        $session = ['syscon' => ['access' => $this->token(['ROLE_ADMIN'], ['pwd_change' => true]), 'refresh' => 'old-refresh']];
        $this->postJson('/web-api/password', ['currentPassword' => 'Temporal-123456', 'newPassword' => 'Nueva-clave-2026'])->assertUnauthorized();
        $this->withSession($session)->postJson('/web-api/password', ['currentPassword' => 'Temporal-123456', 'newPassword' => 'Nueva-clave-2026', 'newPassword_confirmation' => 'otra'])->assertUnprocessable();
        $this->withSession($session)->postJson('/web-api/password', ['currentPassword' => 'Temporal-123456', 'newPassword' => 'Nueva-clave-2026', 'newPassword_confirmation' => 'Nueva-clave-2026'])
            ->assertOk()->assertDontSee('new-refresh');
        Http::assertSent(fn ($request) => $request->url() === 'http://java.test/api/auth/password' && ! isset($request['newPassword_confirmation']));
        // The session also keeps the last activity time (SessionIdleTimeout).
        $this->assertSame(['access' => $fresh, 'refresh' => 'new-refresh'], array_intersect_key(session('syscon'), ['access' => 1, 'refresh' => 1]));
    }

    public function test_user_management_and_audit_are_superadmin_permissions(): void
    {
        $id = '00000000-0000-0000-0000-0000000000bb';
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/admin/users*' => Http::response(['success' => true, 'data' => ['items' => [], 'total' => 0]], 200),
            'java.test/api/admin/audit*' => Http::response(['success' => true, 'data' => ['items' => [], 'total' => 0]], 200),
        ]);
        $admin = ['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'orders:manage', 'catalog:write']), 'refresh' => 'r']];
        $this->withSession($admin)->getJson('/web-api/admin/users')->assertForbidden();
        $this->withSession($admin)->getJson('/web-api/admin/audit')->assertForbidden();
        $super = ['syscon' => ['access' => $this->token(['ROLE_SUPERADMIN', 'users:manage', 'audit:view']), 'refresh' => 'r']];
        $this->withSession($super)->getJson('/web-api/admin/users?role=ADMIN&status=PENDING&q=rosa')->assertOk();
        Http::assertSent(fn ($request) => $request->url() === 'http://java.test/api/admin/users?role=ADMIN&status=PENDING&q=rosa');
        $this->withSession($super)->getJson('/web-api/admin/users?role=ROOT')->assertUnprocessable();
        $this->withSession($super)->postJson('/web-api/admin/users', ['email' => 'rosa@syscon.pe', 'firstName' => 'Rosa', 'lastName' => 'Mamani', 'documentType' => 'RUC', 'documentNumber' => '1', 'phone' => '987654321'])->assertUnprocessable();
        $rosa = ['email' => 'rosa@syscon.pe', 'firstName' => 'Rosa', 'lastName' => 'Mamani', 'documentType' => 'DNI', 'documentNumber' => '45678912', 'phone' => '987654321'];
        $this->withSession($super)->postJson('/web-api/admin/users', $rosa)->assertOk();
        $this->withSession($super)->postJson("/web-api/admin/users/$id/validate")->assertOk();
        Http::assertSent(fn ($request) => $request->url() === "http://java.test/api/admin/users/$id/validate");
        $this->withSession($super)->postJson("/web-api/admin/users/$id/delete")->assertNotFound();
        $this->withSession($super)->getJson('/web-api/admin/audit?role=ADMIN&from=2026-10-01&to=2026-10-19')->assertOk();
        $this->withSession($super)->getJson('/web-api/admin/audit?from=19/10/2026')->assertUnprocessable();
    }

    public function test_internal_use_requires_inventory_permission_and_clears_the_catalog_and_purchases_are_gone(): void
    {
        $product = '00000000-0000-0000-0000-0000000000cc';
        Cache::put('catalog.products', ['status' => 200, 'body' => ['success' => true, 'data' => []]], 60);
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/admin/internal-uses*' => Http::response(['success' => true, 'data' => ['id' => 'u1']], 201),
        ]);
        $this->withSession(['syscon' => ['access' => $this->token(['ROLE_ADMIN', 'catalog:write']), 'refresh' => 'r']])
            ->getJson('/web-api/admin/internal-uses')->assertForbidden();
        $super = ['syscon' => ['access' => $this->token(['ROLE_SUPERADMIN', 'inventory:manage']), 'refresh' => 'r']];
        // Wholesale purchases were removed from the back office.
        $this->withSession($super)->getJson('/web-api/admin/purchases')->assertNotFound();
        // The reason is optional; the quantity is not.
        $this->withSession($super)->postJson('/web-api/admin/internal-uses', ['productId' => $product, 'quantity' => 0])->assertUnprocessable();
        $this->withSession($super)->postJson('/web-api/admin/internal-uses', ['productId' => $product, 'quantity' => 1])->assertCreated();
        $this->withSession($super)->postJson('/web-api/admin/internal-uses', ['productId' => $product, 'quantity' => 1, 'reason' => 'Equipo de oficina'])->assertCreated();
        $this->assertNull(Cache::get('catalog.products'));
    }

    public function test_product_questions_and_reviews_are_public_but_writing_needs_a_session(): void
    {
        $id = '11111111-2222-3333-4444-555555555555';
        Http::fake([
            "java.test/api/catalog/products/$id/questions" => Http::response(['success' => true, 'data' => []], 200),
            "java.test/api/catalog/products/$id/reviews" => Http::response(['success' => true, 'data' => ['count' => 0]], 200),
            "java.test/api/catalog/products/$id/review" => Http::response(['success' => true, 'data' => ['rating' => 5]], 200),
            'java.test/api/me/*' => Http::response(['success' => true, 'data' => []], 200),
        ]);
        $this->getJson("/web-api/product/$id/questions")->assertOk();
        $this->getJson("/web-api/product/$id/reviews")->assertOk()->assertJsonPath('data.count', 0);

        // Without a session nothing personal reaches the platform.
        $this->postJson("/web-api/product/$id/questions", ['question' => '¿Trae fuente?'])->assertUnauthorized();
        $this->getJson('/web-api/me/history')->assertUnauthorized();
        $this->postJson("/web-api/me/history/$id")->assertUnauthorized();
        Http::assertNotSent(fn ($request) => str_contains($request->url(), '/api/me/'));

        $customer = ['syscon.access' => $this->token(), 'syscon.refresh' => 'r'];
        $this->withSession($customer)->postJson("/web-api/product/$id/questions", ['question' => 'no'])->assertUnprocessable();
        $this->withSession($customer)->putJson("/web-api/product/$id/review", ['rating' => 0])->assertUnprocessable();
        $this->withSession($customer)->putJson("/web-api/product/$id/review", ['rating' => 5, 'comment' => 'Muy bueno'])->assertOk();
        Http::assertSent(fn ($request) => $request->method() === 'PUT' && $request->url() === "http://java.test/api/catalog/products/$id/review" && $request['rating'] === 5);
        $this->withSession($customer)->postJson("/web-api/me/history/$id")->assertOk();
        Http::assertSent(fn ($request) => $request->method() === 'POST' && $request->url() === "http://java.test/api/me/history/$id");
        $this->withSession($customer)->deleteJson('/web-api/me/history')->assertOk();
        Http::assertSent(fn ($request) => $request->method() === 'DELETE' && $request->url() === 'http://java.test/api/me/history');
        $this->withSession($customer)->getJson('/web-api/me/reviews')->assertOk();
    }

    public function test_answering_questions_and_hiding_reviews_needs_catalog_write(): void
    {
        $id = '11111111-2222-3333-4444-555555555555';
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            'java.test/api/admin/*' => Http::response(['success' => true, 'data' => []], 200),
        ]);
        $customer = ['syscon.access' => $this->token(), 'syscon.refresh' => 'r'];
        $this->withSession($customer)->getJson('/web-api/admin/questions')->assertForbidden();
        $this->withSession($customer)->postJson("/web-api/admin/reviews/$id/visibility", ['hidden' => true])->assertForbidden();
        Http::assertNotSent(fn ($request) => str_contains($request->url(), '/api/admin/'));

        $staff = ['syscon.access' => $this->token(['ROLE_ADMIN', 'catalog:write']), 'syscon.refresh' => 'r'];
        $this->withSession($staff)->getJson('/web-api/admin/questions?status=PENDING')->assertOk();
        Http::assertSent(fn ($request) => $request->url() === 'http://java.test/api/admin/questions?status=PENDING');
        $this->withSession($staff)->postJson("/web-api/admin/questions/$id/answer", ['answer' => ''])->assertUnprocessable();
        $this->withSession($staff)->postJson("/web-api/admin/questions/$id/answer", ['answer' => 'Sí, incluye la fuente.'])->assertOk();
        $this->withSession($staff)->postJson("/web-api/admin/questions/$id/hide")->assertOk();
        $this->withSession($staff)->postJson("/web-api/admin/reviews/$id/visibility", ['hidden' => true])->assertOk();
        Http::assertSent(fn ($request) => $request->url() === "http://java.test/api/admin/reviews/$id/visibility" && $request['hidden'] === true);
    }

    public function test_saving_the_profile_renews_the_token_so_the_header_shows_the_new_name(): void
    {
        $renamed = $this->token(['ROLE_CUSTOMER'], ['given_name' => 'Ana María']);
        Http::fake([
            'java.test/api/auth/profile' => Http::response(['success' => true, 'data' => ['firstName' => 'Ana María']], 200),
            'java.test/api/auth/refresh' => Http::response(['success' => true, 'data' => ['accessToken' => $renamed, 'refreshToken' => 'new-refresh']], 200),
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
        ]);
        $this->putJson('/web-api/profile', ['firstName' => 'Ana María'])->assertUnauthorized();

        $customer = ['syscon.access' => $this->token(), 'syscon.refresh' => 'old-refresh'];
        $this->withSession($customer)->putJson('/web-api/profile', ['firstName' => ''])->assertUnprocessable();
        $this->withSession($customer)->putJson('/web-api/profile', ['firstName' => 'Ana', 'documentType' => 'RUC', 'documentNumber' => '20123456786'])->assertUnprocessable();
        $this->withSession($customer)->putJson('/web-api/profile', ['firstName' => 'Ana María', 'phone' => '912345678'])->assertOk();
        Http::assertSent(fn ($request) => $request->method() === 'PUT' && $request->url() === 'http://java.test/api/auth/profile' && $request['firstName'] === 'Ana María');
        Http::assertSent(fn ($request) => $request->url() === 'http://java.test/api/auth/refresh' && $request['refreshToken'] === 'old-refresh');
        $this->assertSame('new-refresh', session('syscon.refresh'));
        $this->getJson('/web-api/me')->assertOk()->assertJsonPath('data.firstName', 'Ana María');
    }

    public function test_payment_proofs_go_to_the_platform_and_only_staff_reject_them(): void
    {
        $id = '11111111-2222-3333-4444-555555555555';
        Http::fake([
            'java.test/api/auth/me' => Http::response(['success' => true, 'data' => 'id'], 200),
            "java.test/api/payments/$id/proof" => Http::response(['success' => true, 'data' => ['status' => 'IN_REVIEW']], 200),
            "java.test/api/payments/$id/reject" => Http::response(['success' => true, 'data' => ['status' => 'PENDING']], 200),
        ]);
        // A real 1x1 PNG (fake()->image() needs the GD extension).
        $png = \Illuminate\Http\UploadedFile::fake()->createWithContent('yape.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='));
        $this->post("/web-api/payments/$id/proof", ['method' => 'YAPE', 'operationNumber' => 'OP-1', 'proof' => $png], ['Accept' => 'application/json'])->assertUnauthorized();

        $customer = ['syscon.access' => $this->token(), 'syscon.refresh' => 'r'];
        $this->withSession($customer)->post("/web-api/payments/$id/proof", ['method' => 'EFECTIVO', 'operationNumber' => 'OP-1', 'proof' => $png], ['Accept' => 'application/json'])->assertUnprocessable();
        $text = \Illuminate\Http\UploadedFile::fake()->create('nota.txt', 1, 'text/plain');
        $this->withSession($customer)->post("/web-api/payments/$id/proof", ['method' => 'YAPE', 'operationNumber' => 'OP-1', 'proof' => $text], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->withSession($customer)->post("/web-api/payments/$id/proof", ['method' => 'YAPE', 'operationNumber' => 'OP-1', 'proof' => $png], ['Accept' => 'application/json'])->assertOk();
        Http::assertSent(fn ($request) => $request->url() === "http://java.test/api/payments/$id/proof" && $request['method'] === 'YAPE'
            && base64_decode($request['proof']['data']) === file_get_contents($png->getRealPath()));

        $this->withSession($customer)->postJson("/web-api/admin/payments/$id/reject", ['reason' => 'No encontramos el pago'])->assertForbidden();
        $staff = ['syscon.access' => $this->token(['ROLE_ADMIN', 'payments:confirm']), 'syscon.refresh' => 'r'];
        $this->withSession($staff)->postJson("/web-api/admin/payments/$id/reject", ['reason' => 'no'])->assertUnprocessable();
        $this->withSession($staff)->postJson("/web-api/admin/payments/$id/reject", ['reason' => 'No encontramos el pago'])->assertOk();
    }

    public function test_a_yape_token_refused_in_the_browser_is_logged_without_the_digits(): void
    {
        Log::spy();
        $this->postJson('/web-api/payments/yape-token-error', ['detail' => 'x'])->assertUnauthorized();
        $customer = ['syscon.access' => $this->token(['ROLE_CUSTOMER']), 'syscon.refresh' => 'r'];
        $this->withSession($customer)->postJson('/web-api/payments/yape-token-error', ['detail' => str_repeat('a', 501)])->assertUnprocessable();
        $this->withSession($customer)->postJson('/web-api/payments/yape-token-error', ['detail' => 'Error: invalid otp 987654321', 'deviceId' => true])->assertOk();
        Log::shouldHaveReceived('warning')->withArgs(fn ($message, $context) => $message === 'Mercado Pago no generó el token de Yape'
            && $context['detail'] === 'Error: invalid otp ***' && $context['deviceId'] === true)->once();
    }
}
