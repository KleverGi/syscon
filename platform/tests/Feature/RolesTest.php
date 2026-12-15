<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Catalog\CatalogService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class RolesTest extends TestCase
{
    use RefreshDatabase;

    private const ADMIN_PROFILE = ['email' => 'Rosa@Syscon.pe', 'firstName' => 'Rosa', 'lastName' => 'Mamani', 'documentType' => 'DNI', 'documentNumber' => '45678912', 'phone' => '987654321'];

    protected function setUp(): void
    {
        parent::setUp();
        config(['commerce.jwt_secret' => str_repeat('j', 64), 'commerce.service_token' => str_repeat('s', 64), 'commerce.admin_email' => null, 'commerce.admin_password' => null, 'app.key' => 'base64:'.base64_encode(str_repeat('k', 32))]);
        $this->withoutMiddleware(ThrottleRequests::class);
    }

    private function login(string $email, string $password): array
    {
        return $this->postJson('/api/auth/login', ['email' => $email, 'password' => $password])->assertOk()->json('data');
    }

    private function token(string $role): array
    {
        $user = User::create(['email' => Str::uuid().'@example.com', 'password' => 'staff-password-1234', 'role' => $role]);

        return ['Authorization' => 'Bearer '.$this->login($user->email, 'staff-password-1234')['accessToken']];
    }

    private function product(int $stock = 5): array
    {
        return app(CatalogService::class)->upsert(['sku' => 'SKU-'.Str::random(6), 'name' => 'Switch 8 puertos', 'price' => '120.00', 'stock' => $stock, 'active' => true]);
    }

    private function claims(string $token): array
    {
        return json_decode(base64_decode(strtr(explode('.', $token)[1], '-_', '+/')), true);
    }

    public function test_admin_operates_the_store_but_sunat_suppliers_reports_and_superadmin_tools_are_reserved(): void
    {
        $admin = $this->token('ADMIN');
        $this->postJson('/api/catalog/products', ['sku' => 'A-1', 'name' => 'Cable', 'price' => '5.00', 'stock' => 3, 'active' => true], $admin)->assertOk();
        $this->getJson('/api/admin/orders', $admin)->assertOk();
        $this->getJson('/api/admin/payments', $admin)->assertOk();
        // Como vendedor, el admin emite los comprobantes de lo que vende.
        $this->getJson('/api/invoices/series', $admin)->assertOk();
        // La caja va con la venta directa, que es del superadmin (o de quien la reciba).
        $this->getJson('/api/admin/cash/current', $admin)->assertForbidden();
        $this->postJson('/api/admin/sales', [], $admin)->assertForbidden();
        foreach (['/api/admin/customers?q=ana', '/api/suppliers', '/api/admin/reports/summary', '/api/admin/users', '/api/admin/audit', '/api/admin/purchases', '/api/admin/internal-uses'] as $path) {
            $this->getJson($path, $admin)->assertForbidden();
        }
        $super = $this->token('SUPERADMIN');
        foreach (['/api/invoices/series', '/api/suppliers', '/api/admin/reports/summary', '/api/admin/users', '/api/admin/audit', '/api/admin/purchases', '/api/admin/internal-uses', '/api/admin/orders'] as $path) {
            $this->getJson($path, $super)->assertOk();
        }
        $this->getJson('/api/admin/orders', $this->token('CUSTOMER'))->assertForbidden();
    }

    public function test_superadmin_registers_an_admin_active_at_once_that_needs_a_new_password(): void
    {
        $super = $this->token('SUPERADMIN');
        // No validation step: registered and active; a DNI has 8 digits.
        $this->postJson('/api/admin/users', ['documentNumber' => '123'] + self::ADMIN_PROFILE, $super)->assertUnprocessable();
        $created = $this->postJson('/api/admin/users', self::ADMIN_PROFILE, $super)->assertCreated()->json('data');
        $this->assertSame(['rosa@syscon.pe', 'ADMIN', 'ACTIVE', true], [$created['user']['email'], $created['user']['role'], $created['user']['status'], $created['user']['mustChangePassword']]);
        $this->assertNotNull($created['user']['validatedAt']);
        $temporary = $created['temporaryPassword'];
        $this->assertSame(16, strlen($temporary));
        $this->postJson('/api/admin/users', self::ADMIN_PROFILE, $super)->assertConflict();

        // Primer ingreso: sin permisos hasta cambiar la contraseña temporal.
        $first = $this->login('rosa@syscon.pe', $temporary);
        $claims = $this->claims($first['accessToken']);
        $this->assertTrue($claims['pwd_change']);
        $this->assertSame(['ROLE_ADMIN'], $claims['authorities']);
        $h = ['Authorization' => 'Bearer '.$first['accessToken']];
        $this->getJson('/api/admin/orders', $h)->assertForbidden()->assertJsonPath('message', 'Debes cambiar tu contraseña temporal antes de continuar');
        $this->postJson('/api/auth/password', ['currentPassword' => 'wrong-password-123', 'newPassword' => 'Rosa-nueva-clave-2026'], $h)->assertUnprocessable();
        $this->postJson('/api/auth/password', ['currentPassword' => $temporary, 'newPassword' => $temporary], $h)->assertUnprocessable();
        $changed = $this->postJson('/api/auth/password', ['currentPassword' => $temporary, 'newPassword' => 'Rosa-nueva-clave-2026'], $h)->assertOk()->json('data');
        $this->assertFalse($this->claims($changed['accessToken'])['pwd_change']);
        $this->postJson('/api/auth/refresh', ['refreshToken' => $first['refreshToken']])->assertUnauthorized();
        $this->getJson('/api/admin/orders', ['Authorization' => 'Bearer '.$changed['accessToken']])->assertOk();
        $this->assertNotNull(DB::table('users')->where('email', 'rosa@syscon.pe')->value('last_login_at'));
    }

    public function test_suspension_cuts_access_immediately_and_reset_password_revokes_sessions(): void
    {
        $super = $this->token('SUPERADMIN');
        $admin = User::create(['email' => 'luis@syscon.pe', 'password' => 'staff-password-1234', 'role' => 'ADMIN', 'status' => 'ACTIVE', 'validated_at' => now()]);
        $session = $this->login('luis@syscon.pe', 'staff-password-1234');
        $h = ['Authorization' => 'Bearer '.$session['accessToken']];
        $this->getJson('/api/admin/orders', $h)->assertOk();

        $this->postJson("/api/admin/users/{$admin->id}/suspend", [], $super)->assertOk()->assertJsonPath('data.status', 'SUSPENDED');
        $this->getJson('/api/admin/orders', $h)->assertUnauthorized();
        $this->postJson('/api/auth/refresh', ['refreshToken' => $session['refreshToken']])->assertUnauthorized();
        $this->postJson('/api/auth/login', ['email' => 'luis@syscon.pe', 'password' => 'staff-password-1234'])->assertForbidden();

        $this->postJson("/api/admin/users/{$admin->id}/reactivate", [], $super)->assertOk()->assertJsonPath('data.status', 'ACTIVE');
        $again = $this->login('luis@syscon.pe', 'staff-password-1234');
        $reset = $this->postJson("/api/admin/users/{$admin->id}/reset-password", [], $super)->assertOk()->json('data');
        $this->assertTrue($reset['user']['mustChangePassword']);
        $this->postJson('/api/auth/refresh', ['refreshToken' => $again['refreshToken']])->assertUnauthorized();
        $this->postJson('/api/auth/login', ['email' => 'luis@syscon.pe', 'password' => 'staff-password-1234'])->assertUnauthorized();
        $this->login('luis@syscon.pe', $reset['temporaryPassword']);
    }

    public function test_superadmin_cannot_manage_itself_other_superadmins_or_customers(): void
    {
        $super = $this->token('SUPERADMIN');
        $self = DB::table('users')->where('role', 'SUPERADMIN')->value('id');
        $other = User::create(['email' => 'otro@syscon.pe', 'password' => 'staff-password-1234', 'role' => 'SUPERADMIN']);
        $customer = User::create(['email' => 'cliente@syscon.pe', 'password' => 'staff-password-1234', 'role' => 'CUSTOMER']);
        $this->postJson("/api/admin/users/$self/suspend", [], $super)->assertConflict();
        $this->postJson("/api/admin/users/{$other->id}/suspend", [], $super)->assertForbidden();
        $this->postJson("/api/admin/users/{$customer->id}/reset-password", [], $super)->assertForbidden();
        $this->getJson('/api/admin/users?role=CUSTOMER', $super)->assertOk()->assertJsonPath('data.total', 1);
        // Two lists: the people who work in the panel and the store's customers.
        $staff = $this->getJson('/api/admin/users?role=STAFF', $super)->assertOk()->json('data');
        $this->assertSame(2, $staff['total']);
        $this->assertSame(['staff' => 2, 'customers' => 1], $staff['counts']);
        $this->assertEqualsCanonicalizing(['SUPERADMIN', 'SUPERADMIN'], array_column($staff['items'], 'role'));
    }

    public function test_superadmin_chooses_admin_permissions_and_store_customers_get_none(): void
    {
        $super = $this->token('SUPERADMIN');
        // A store customer gets no role nor permissions.
        $shopper = User::create(['email' => 'rosa@cliente.pe', 'password' => 'customer-password-1', 'role' => 'CUSTOMER']);
        $this->postJson("/api/admin/users/{$shopper->id}/role", ['role' => 'ADMIN'], $super)->assertForbidden();
        $this->putJson("/api/admin/users/{$shopper->id}/permissions", ['permissions' => ['reports:view']], $super)->assertForbidden();
        $this->assertSame('CUSTOMER', DB::table('users')->where('id', $shopper->id)->value('role'));

        // An admin (registered as such) starts with the standard permissions.
        $customer = User::create(['email' => 'luis@cliente.pe', 'password' => 'customer-password-1', 'role' => 'ADMIN']);
        $customerToken = ['Authorization' => 'Bearer '.$this->login('luis@cliente.pe', 'customer-password-1')['accessToken']];
        $this->postJson("/api/admin/users/{$customer->id}/role", ['role' => 'ADMIN'], $super)->assertConflict();
        $this->getJson('/api/admin/orders', $customerToken)->assertOk();
        $this->getJson('/api/admin/reports/summary', $customerToken)->assertForbidden();

        // Custom permissions take effect on the next request: reports yes, orders no.
        $this->putJson("/api/admin/users/{$customer->id}/permissions", ['permissions' => ['reports:view', 'sales:create', 'catalog:write']], $super)->assertOk()
            // Venta directa brings what selling needs: the cash register and the receipts.
            ->assertJsonPath('data.customPermissions', true)
            ->assertJsonPath('data.permissions', ['catalog:write', 'cash:manage', 'invoices:submit', 'sales:create', 'reports:view']);
        $this->getJson('/api/admin/reports/summary', $customerToken)->assertOk();
        $this->getJson('/api/admin/orders', $customerToken)->assertForbidden();
        $fresh = $this->login('luis@cliente.pe', 'customer-password-1');
        $this->assertSame(['ROLE_ADMIN', 'catalog:write', 'cash:manage', 'invoices:submit', 'sales:create', 'reports:view'], $this->claims($fresh['accessToken'])['authorities']);

        // User management stays with the superadmin; an empty set is not allowed.
        $this->putJson("/api/admin/users/{$customer->id}/permissions", ['permissions' => ['users:manage']], $super)->assertUnprocessable();
        $this->putJson("/api/admin/users/{$customer->id}/permissions", ['permissions' => []], $super)->assertUnprocessable();
        // Back to the standard set.
        $this->putJson("/api/admin/users/{$customer->id}/permissions", ['default' => true], $super)->assertOk()
            ->assertJsonPath('data.customPermissions', false)->assertJsonPath('data.permissions', User::ADMIN_PERMISSIONS);

        // An admin cannot change roles or permissions, not even its own.
        $this->postJson("/api/admin/users/{$customer->id}/role", ['role' => 'CUSTOMER'], $customerToken)->assertForbidden();
        $this->putJson("/api/admin/users/{$customer->id}/permissions", ['permissions' => ['reports:view']], $customerToken)->assertForbidden();

        // Admin -> customer: no staff access and the sessions are closed; it cannot go back from the panel.
        $this->postJson("/api/admin/users/{$customer->id}/role", ['role' => 'CUSTOMER'], $super)->assertOk()->assertJsonPath('data.role', 'CUSTOMER');
        $this->getJson('/api/admin/orders', $customerToken)->assertForbidden();
        $this->postJson('/api/auth/refresh', ['refreshToken' => $fresh['refreshToken']])->assertUnauthorized();
        $this->putJson("/api/admin/users/{$customer->id}/permissions", ['permissions' => ['reports:view']], $super)->assertForbidden();
        $this->postJson("/api/admin/users/{$customer->id}/role", ['role' => 'ADMIN'], $super)->assertForbidden();
    }

    public function test_there_is_only_one_superadmin_and_roles_are_customer_or_admin(): void
    {
        $super = $this->token('SUPERADMIN');
        $self = DB::table('users')->where('role', 'SUPERADMIN')->value('id');
        $other = User::create(['email' => 'otro@syscon.pe', 'password' => 'staff-password-1234', 'role' => 'SUPERADMIN']);
        $customer = User::create(['email' => 'ana@cliente.pe', 'password' => 'customer-password-1', 'role' => 'CUSTOMER']);
        $this->postJson("/api/admin/users/$self/role", ['role' => 'CUSTOMER'], $super)->assertConflict();
        $this->postJson("/api/admin/users/{$other->id}/role", ['role' => 'CUSTOMER'], $super)->assertForbidden();
        $this->postJson("/api/admin/users/{$customer->id}/role", ['role' => 'SUPERADMIN'], $super)->assertUnprocessable();
        $this->putJson("/api/admin/users/{$other->id}/permissions", ['permissions' => ['reports:view']], $super)->assertForbidden();

        // A customer gets no role; the user tools cannot be given to an admin either.
        $this->postJson("/api/admin/users/{$customer->id}/role", ['role' => 'ADMIN', 'permissions' => ['reports:view']], $super)->assertForbidden();
        $admin = User::create(['email' => 'caja@syscon.pe', 'password' => 'staff-password-1234', 'role' => 'ADMIN']);
        $this->putJson("/api/admin/users/{$admin->id}/permissions", ['permissions' => ['users:manage']], $super)->assertUnprocessable();
        $this->putJson("/api/admin/users/{$admin->id}/permissions", ['permissions' => ['reports:view', 'catalog:write']], $super)->assertOk()
            ->assertJsonPath('data.permissions', ['catalog:write', 'reports:view']);
    }

    public function test_a_physical_store_seller_sells_and_charges_by_default_and_its_modules_can_change(): void
    {
        $super = $this->token('SUPERADMIN');
        $profile = ['email' => 'mostrador@syscon.pe', 'firstName' => 'Luis', 'lastName' => 'Quispe', 'documentType' => 'DNI',
            'documentNumber' => '45678913', 'phone' => '987654322', 'role' => 'SELLER'];
        $created = $this->postJson('/api/admin/users', $profile, $super)->assertCreated()->json('data');
        // By default: sales, cash, receipts and orders (the seller hands over pickups at the office).
        $this->assertSame(['SELLER', 'ACTIVE', false], [$created['user']['role'], $created['user']['status'], $created['user']['customPermissions']]);
        $this->assertSame(User::SELLER_PERMISSIONS, $created['user']['permissions']);

        $first = $this->login('mostrador@syscon.pe', $created['temporaryPassword']);
        $changed = $this->postJson('/api/auth/password', ['currentPassword' => $created['temporaryPassword'], 'newPassword' => 'Luis-nueva-clave-2026'],
            ['Authorization' => 'Bearer '.$first['accessToken']])->assertOk()->json('data');
        $seller = ['Authorization' => 'Bearer '.$changed['accessToken']];
        $this->assertSame(['ROLE_SELLER', ...User::SELLER_PERMISSIONS], $this->claims($changed['accessToken'])['authorities']);
        $this->getJson('/api/admin/cash/current', $seller)->assertOk();
        $this->getJson('/api/invoices/series', $seller)->assertOk();
        $this->getJson('/api/admin/orders', $seller)->assertOk();
        foreach (['/api/admin/reports/summary', '/api/admin/users', '/api/catalog/admin/products', '/api/admin/internal-uses'] as $path) {
            $this->getJson($path, $seller)->assertForbidden();
        }

        // Its modules can be changed like an admin's, and go back to the seller's default.
        $this->putJson("/api/admin/users/{$created['user']['id']}/permissions", ['permissions' => ['sales:create', 'reports:view']], $super)->assertOk()
            ->assertJsonPath('data.customPermissions', true)
            ->assertJsonPath('data.permissions', ['cash:manage', 'invoices:submit', 'sales:create', 'reports:view']);
        $this->putJson("/api/admin/users/{$created['user']['id']}/permissions", ['default' => true], $super)->assertOk()
            ->assertJsonPath('data.permissions', User::SELLER_PERMISSIONS);

        // Staff like an admin: edited, suspended, and its role can change (its sessions start again).
        $this->getJson('/api/admin/users?role=STAFF', $super)->assertOk()->assertJsonPath('data.counts.staff', 2);
        $this->postJson("/api/admin/users/{$created['user']['id']}/suspend", [], $super)->assertOk();
        $this->postJson("/api/admin/users/{$created['user']['id']}/reactivate", [], $super)->assertOk()->assertJsonPath('data.status', 'ACTIVE');
        $this->postJson("/api/admin/users/{$created['user']['id']}/role", ['role' => 'SELLER'], $super)->assertConflict();
        $this->postJson("/api/admin/users/{$created['user']['id']}/role", ['role' => 'ADMIN'], $super)->assertOk()->assertJsonPath('data.role', 'ADMIN');
        $this->postJson('/api/auth/refresh', ['refreshToken' => $changed['refreshToken']])->assertUnauthorized();
    }

    public function test_the_superadmin_edits_the_data_of_an_admin_only(): void
    {
        $super = $this->token('SUPERADMIN');
        $self = DB::table('users')->where('role', 'SUPERADMIN')->value('id');
        $admin = User::create(['email' => 'caja@syscon.pe', 'password' => 'staff-password-1234', 'role' => 'ADMIN']);
        $session = $this->login('caja@syscon.pe', 'staff-password-1234');
        $customer = User::create(['email' => 'ana@cliente.pe', 'password' => 'customer-password-1', 'role' => 'CUSTOMER']);
        $data = ['email' => 'Caja.Tienda@syscon.pe', 'firstName' => 'Rosa', 'lastName' => 'Mamani', 'documentType' => 'DNI', 'documentNumber' => '12345678', 'phone' => '987654321'];

        $saved = $this->putJson("/api/admin/users/{$admin->id}", $data, $super)->assertOk()->json('data');
        $this->assertSame(['caja.tienda@syscon.pe', 'Rosa', 'Mamani', '12345678'], [$saved['email'], $saved['firstName'], $saved['lastName'], $saved['documentNumber']]);
        // A new e-mail closes its sessions: it signs in again with the new one.
        $this->postJson('/api/auth/refresh', ['refreshToken' => $session['refreshToken']])->assertUnauthorized();
        $this->putJson("/api/admin/users/{$admin->id}", ['email' => 'ana@cliente.pe'] + $data, $super)->assertConflict();
        $this->putJson("/api/admin/users/{$admin->id}", ['documentNumber' => '123'] + $data, $super)->assertStatus(422);
        // The e-mail is optional: without it the current one stays; names, DNI and mobile are required.
        $this->putJson("/api/admin/users/{$admin->id}", ['email' => null, 'firstName' => 'Rosa María'] + $data, $super)->assertOk()
            ->assertJsonPath('data.email', 'caja.tienda@syscon.pe')->assertJsonPath('data.firstName', 'Rosa María');
        $this->putJson("/api/admin/users/{$admin->id}", ['phone' => ''] + $data, $super)->assertStatus(422);
        $this->putJson("/api/admin/users/{$admin->id}", ['lastName' => ''] + $data, $super)->assertStatus(422);
        // Never one's own account, another superadmin or a store customer; and never by an admin.
        $this->putJson("/api/admin/users/$self", $data, $super)->assertConflict();
        $this->putJson("/api/admin/users/{$customer->id}", ['email' => 'x@cliente.pe'] + $data, $super)->assertForbidden();
        $this->putJson("/api/admin/users/{$admin->id}", $data, ['Authorization' => 'Bearer '.$this->login('caja.tienda@syscon.pe', 'staff-password-1234')['accessToken']])->assertForbidden();
    }

    public function test_the_superadmin_registers_a_customer_or_an_admin_with_modules_but_no_superadmin(): void
    {
        $super = $this->token('SUPERADMIN');
        $person = fn (string $email, array $extra) => ['email' => $email, 'firstName' => 'Rosa', 'lastName' => 'Mamani', 'documentType' => 'DNI',
            'documentNumber' => '12345678', 'phone' => '987654321'] + $extra;

        $customer = $this->postJson('/api/admin/users', $person('rosa@cliente.pe', ['role' => 'CUSTOMER']), $super)->assertCreated()->json('data');
        $this->assertSame(['CUSTOMER', 'ACTIVE', true], [$customer['user']['role'], $customer['user']['status'], $customer['user']['mustChangePassword']]);
        $this->assertNotEmpty($customer['temporaryPassword']);

        $admin = $this->postJson('/api/admin/users', $person('caja@syscon.pe', ['role' => 'ADMIN', 'permissions' => ['cash:manage', 'sales:create']]), $super)
            ->assertCreated()->json('data.user');
        $this->assertSame(['ADMIN', 'ACTIVE', true], [$admin['role'], $admin['status'], $admin['customPermissions']]);
        $this->assertSame(['cash:manage', 'invoices:submit', 'sales:create'], $admin['permissions']);

        $this->postJson('/api/admin/users', $person('jefa@syscon.pe', ['role' => 'SUPERADMIN']), $super)->assertUnprocessable();
        $this->postJson('/api/admin/users', $person('y@syscon.pe', ['role' => 'ADMIN', 'permissions' => ['users:manage']]), $super)->assertUnprocessable();
        $this->assertSame(1, DB::table('users')->where('role', 'SUPERADMIN')->count());
    }

    public function test_each_task_brings_what_it_needs_without_extra_powers(): void
    {
        $super = $this->token('SUPERADMIN');
        $make = function (string $email, array $permissions) {
            $user = User::create(['email' => $email, 'password' => 'staff-password-1234', 'role' => 'ADMIN', 'permissions' => $permissions]);

            return [$user, ['Authorization' => 'Bearer '.$this->login($email, 'staff-password-1234')['accessToken']]];
        };
        // A seller in the physical store opens the cash register and issues receipts, nothing else.
        [, $seller] = $make('vende@syscon.pe', ['sales:create']);
        $this->getJson('/api/admin/cash/current', $seller)->assertOk();
        $this->getJson('/api/invoices/series', $seller)->assertOk();
        $this->getJson('/api/admin/orders', $seller)->assertForbidden();
        $this->getJson('/api/admin/reports/summary', $seller)->assertForbidden();
        // Uso interno sees the products and their stock but cannot edit the catalog.
        [, $internal] = $make('almacen@syscon.pe', ['inventory:manage']);
        $this->getJson('/api/catalog/admin/products', $internal)->assertOk();
        $this->postJson('/api/catalog/products', ['sku' => 'X-1', 'name' => 'X', 'price' => 1, 'stock' => 1], $internal)->assertForbidden();
        // Comprobantes reads the order it invoices, without managing orders.
        [, $billing] = $make('factura@syscon.pe', ['invoices:submit']);
        $customer = User::create(['email' => 'compra@cliente.pe', 'password' => 'customer-password-1', 'role' => 'CUSTOMER']);
        $order = (string) \Illuminate\Support\Str::uuid();
        DB::table('orders')->insert(['id' => $order, 'customer_id' => $customer->id, 'status' => 'PAID', 'total' => '10.00', 'created_at' => now(), 'updated_at' => now()]);
        $this->getJson("/api/orders/$order", $billing)->assertOk();
        $this->getJson('/api/admin/orders', $billing)->assertForbidden();
    }

    public function test_audit_log_records_staff_changes_without_reads_or_customers(): void
    {
        $admin = $this->token('ADMIN');
        $this->getJson('/api/admin/orders', $admin)->assertOk();
        $this->postJson('/api/catalog/products', ['sku' => 'A-1', 'name' => 'Cable', 'price' => '5.00', 'stock' => 3, 'active' => true], $admin)->assertOk();
        $this->postJson('/api/admin/cash/open', ['openingAmount' => '100.00'], $admin)->assertForbidden();
        $this->postJson('/api/admin/sales', [], $admin)->assertForbidden();
        $this->postJson('/api/payments', ['orderId' => (string) Str::uuid(), 'provider' => 'MANUAL'], $this->token('CUSTOMER'));
        $log = $this->getJson('/api/admin/audit?role=ADMIN', $this->token('SUPERADMIN'))->assertOk()->json('data');
        $this->assertSame(3, $log['total']);
        // Los intentos sin permiso también quedan, marcados como rechazados.
        $this->assertSame(['Registró una venta directa', 'Abrió caja', 'Guardó un producto'], array_column($log['items'], 'action'));
        $this->assertSame([false, false, true], array_column($log['items'], 'ok'));
        $this->assertSame(403, $log['items'][0]['status']);
    }

    public function test_wholesale_purchase_adds_stock_and_cost_without_changing_the_price(): void
    {
        $super = $this->token('SUPERADMIN');
        $a = $this->product(2);
        $b = $this->product(0);
        $purchase = $this->postJson('/api/admin/purchases', ['supplierName' => 'Mayorista Lima', 'documentRef' => 'F001-123', 'items' => [
            ['productId' => $a['id'], 'quantity' => 10, 'unitCost' => '80.50'], ['productId' => $b['id'], 'quantity' => 4, 'unitCost' => '95'],
        ]], $super)->assertCreated()->json('data');
        $this->assertSame('1185.00', $purchase['total']);
        $this->assertSame([12, 4], [app(CatalogService::class)->get($a['id'])['stock'], app(CatalogService::class)->get($b['id'])['stock']]);
        $this->assertSame(['120.00', '80.50'], [app(CatalogService::class)->get($a['id'])['price'], bcadd((string) DB::table('products')->where('id', $a['id'])->value('cost'), '0', 2)]);
        $this->postJson('/api/admin/purchases', ['supplierName' => 'X', 'items' => [['productId' => (string) Str::uuid(), 'quantity' => 1, 'unitCost' => '1']]], $super)->assertUnprocessable();
        $this->postJson('/api/admin/purchases', ['supplierName' => 'Mayorista', 'items' => [['productId' => (string) Str::uuid(), 'quantity' => 1, 'unitCost' => '1']]], $super)->assertNotFound();
        $this->getJson('/api/admin/purchases', $super)->assertOk()->assertJsonPath('data.total', 1)->assertJsonPath('data.items.0.items.0.subtotal', '805.00');
    }

    public function test_internal_use_removes_only_available_stock_from_sale(): void
    {
        $super = $this->token('SUPERADMIN');
        $p = $this->product(5);
        DB::table('products')->where('id', $p['id'])->update(['reserved' => 2]);
        $this->postJson('/api/admin/internal-uses', ['productId' => $p['id'], 'quantity' => 4, 'reason' => 'Equipo para la oficina'], $super)->assertConflict();
        $use = $this->postJson('/api/admin/internal-uses', ['productId' => $p['id'], 'quantity' => 3, 'reason' => 'Equipo para la oficina'], $super)->assertCreated()->json('data');
        $this->assertSame([3, 'Equipo para la oficina'], [$use['quantity'], $use['reason']]);
        $this->assertSame(['stock' => 2, 'reserved' => 2], (array) DB::table('products')->where('id', $p['id'])->first(['stock', 'reserved']));
        $this->assertSame(0, app(CatalogService::class)->get($p['id'])['stock']);
        $this->getJson('/api/admin/internal-uses', $super)->assertOk()->assertJsonPath('data.total', 1);
    }

    public function test_a_list_of_products_is_withdrawn_for_internal_use_all_or_nothing(): void
    {
        $super = $this->token('SUPERADMIN');
        $catalog = app(\App\Modules\Catalog\CatalogService::class);
        $a = $catalog->upsert(['sku' => 'UI-A', 'name' => 'Mouse', 'price' => '20.00', 'stock' => 5, 'active' => true]);
        $b = $catalog->upsert(['sku' => 'UI-B', 'name' => 'Teclado', 'price' => '40.00', 'stock' => 2, 'active' => true]);
        $list = fn (int $qa, int $qb) => ['reason' => 'Equipos para la oficina', 'items' => [['productId' => $a['id'], 'quantity' => $qa], ['productId' => $b['id'], 'quantity' => $qb]]];

        // One item without enough stock: nothing is withdrawn, and the message names it.
        $this->postJson('/api/admin/internal-uses', $list(2, 3), $super)->assertConflict()->assertJsonFragment(['message' => 'Teclado: solo hay 2 unidades disponibles (las reservadas por pedidos no se pueden retirar)']);
        $this->assertSame([5, 2], [DB::table('products')->where('id', $a['id'])->value('stock'), DB::table('products')->where('id', $b['id'])->value('stock')]);

        $done = $this->postJson('/api/admin/internal-uses', $list(2, 1), $super)->assertCreated()->json('data.items');
        $this->assertCount(2, $done);
        $this->assertSame([3, 1], [DB::table('products')->where('id', $a['id'])->value('stock'), DB::table('products')->where('id', $b['id'])->value('stock')]);
        $this->getJson('/api/admin/internal-uses', $super)->assertOk()->assertJsonPath('data.total', 2);
        // Without a reason the withdrawal is recorded too, and the history says so.
        $use = $this->postJson('/api/admin/internal-uses', ['items' => [['productId' => $a['id'], 'quantity' => 1]]], $super)->assertCreated()->json('data.items.0');
        $this->assertSame('Sin motivo indicado', $use['reason']);
        $this->postJson('/api/admin/internal-uses', ['reason' => 'Oficina', 'items' => [['productId' => $a['id'], 'quantity' => 1], ['productId' => $a['id'], 'quantity' => 1]]], $super)->assertUnprocessable();
    }

    public function test_internal_supplies_are_created_never_sold_and_a_withdrawal_can_unpublish(): void
    {
        $super = $this->token('SUPERADMIN');
        $tape = $this->postJson('/api/admin/internal-supplies', ['name' => ' Cinta  aislante ', 'quantity' => 10], $super)->assertCreated()->json('data');
        $this->assertSame(['Cinta aislante', 'Útiles internos', false, 10], [$tape['name'], $tape['category'], $tape['active'], $tape['stock']]);
        $this->assertStringStartsWith('UTI-', $tape['sku']);
        // The same name adds to its stock instead of creating another supply.
        $this->postJson('/api/admin/internal-supplies', ['name' => 'cinta aislante', 'quantity' => 5], $super)->assertOk()->assertJsonPath('data.stock', 15);
        $this->assertSame(1, DB::table('products')->where('sku', 'like', 'UTI-%')->count());
        // A supply is not in the store.
        $this->assertNotContains($tape['id'], array_column($this->getJson('/api/catalog/products')->json('data'), 'id'));

        $camera = app(\App\Modules\Catalog\CatalogService::class)->upsert(['sku' => 'CAM-OLD', 'name' => 'Cámara usada', 'price' => '50.00', 'stock' => 3, 'active' => true]);
        $this->postJson('/api/admin/internal-uses', ['reason' => 'Equipos para el taller', 'items' => [
            ['productId' => $tape['id'], 'quantity' => 4],
            ['productId' => $camera['id'], 'quantity' => 1, 'unpublish' => true],
        ]], $super)->assertCreated();
        // The stock goes down, and "Sacar del catálogo" takes the camera out of the store.
        $this->assertSame(11, DB::table('products')->where('id', $tape['id'])->value('stock'));
        $this->assertSame([2, 0], [DB::table('products')->where('id', $camera['id'])->value('stock'), (int) DB::table('products')->where('id', $camera['id'])->value('active')]);
    }

    public function test_what_is_withdrawn_for_internal_use_can_never_be_sold_nor_invoiced(): void
    {
        $super = $this->token('SUPERADMIN');
        $catalog = app(\App\Modules\Catalog\CatalogService::class);
        $router = $catalog->upsert(['sku' => 'RTR-1', 'name' => 'Router', 'price' => '120.00', 'stock' => 3, 'active' => true]);
        $switch = $catalog->upsert(['sku' => 'SW-1', 'name' => 'Switch', 'price' => '90.00', 'stock' => 2, 'active' => true]);
        $tape = $this->postJson('/api/admin/internal-supplies', ['name' => 'Cinta aislante', 'quantity' => 5], $super)->json('data');

        // Two of three routers withdrawn: one left, still published. All the switches: out of the catalog.
        $this->postJson('/api/admin/internal-uses', ['reason' => 'Equipos para la oficina', 'items' => [
            ['productId' => $router['id'], 'quantity' => 2], ['productId' => $switch['id'], 'quantity' => 2],
        ]], $super)->assertCreated();
        $this->assertSame([1, 1], [DB::table('products')->where('id', $router['id'])->value('stock'), (int) DB::table('products')->where('id', $router['id'])->value('active')]);
        $this->assertSame([0, 0], [DB::table('products')->where('id', $switch['id'])->value('stock'), (int) DB::table('products')->where('id', $switch['id'])->value('active')]);

        // A direct sale (and so its receipt) cannot take the withdrawn units, the switch nor a supply.
        $this->postJson('/api/admin/cash/open', ['openingAmount' => '0.00'], $super);
        $billing = ['type' => '03', 'documentType' => '1', 'documentNumber' => '12345678', 'name' => 'Ana Quispe'];
        $sale = fn (string $id, int $quantity) => $this->postJson('/api/admin/sales', ['items' => [['productId' => $id, 'quantity' => $quantity]],
            'billing' => $billing, 'payment' => ['confirmed' => true, 'method' => 'CASH'], 'idempotencyKey' => (string) \Illuminate\Support\Str::uuid()], $super);
        // The one router left can still be sold: the rule only blocks what was withdrawn.
        $sale($router['id'], 1)->assertOk();
        $sale($router['id'], 2)->assertConflict();
        $sale($switch['id'], 1)->assertConflict();
        $sale($tape['id'], 1)->assertConflict();
        // Only the sale of the router left exists: the blocked ones left no order nor receipt.
        $this->assertSame(1, DB::table('orders')->count());
    }

    public function test_superadmin_command_promotes_or_creates_with_temporary_password(): void
    {
        User::create(['email' => 'jefe@syscon.pe', 'password' => 'staff-password-1234', 'role' => 'ADMIN']);
        $this->artisan('users:superadmin', ['email' => 'Jefe@Syscon.pe'])->assertSuccessful();
        $this->assertSame('SUPERADMIN', DB::table('users')->where('email', 'jefe@syscon.pe')->value('role'));
        // Only one superadmin: a second one needs --reemplazar, and the previous one becomes an admin.
        $this->artisan('users:superadmin', ['email' => 'nuevo@syscon.pe'])->assertFailed();
        $this->assertDatabaseMissing('users', ['email' => 'nuevo@syscon.pe']);
        $this->artisan('users:superadmin', ['email' => 'nuevo@syscon.pe', '--reemplazar' => true])->assertSuccessful();
        $this->assertDatabaseHas('users', ['email' => 'nuevo@syscon.pe', 'role' => 'SUPERADMIN', 'must_change_password' => true]);
        $this->assertSame('ADMIN', DB::table('users')->where('email', 'jefe@syscon.pe')->value('role'));
        $this->assertSame(1, DB::table('users')->where('role', 'SUPERADMIN')->count());
    }
}
