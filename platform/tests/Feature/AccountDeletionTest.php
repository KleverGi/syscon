<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** "Eliminar mi cuenta": the customer asks, the superadmin approves or rejects in Usuarios. */
class AccountDeletionTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['commerce.jwt_secret' => str_repeat('j', 64), 'commerce.admin_email' => null, 'commerce.admin_password' => null]);
        $this->withoutMiddleware(ThrottleRequests::class);
    }

    private function signIn(string $role = 'CUSTOMER'): array
    {
        $user = User::create(['email' => strtolower(Str::random(8)).'@baja.test', 'password' => 'baja-password-123', 'role' => $role, 'first_name' => 'Ana',
            'last_name' => 'Quispe', 'phone' => '987654321', 'document_type' => 'DNI', 'document_number' => '12345678', 'pickup_contact' => ['contactName' => 'Ana']]);
        $token = $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'baja-password-123'])->json('data.accessToken');

        return [$user, ['Authorization' => 'Bearer '.$token]];
    }

    public function test_the_customer_requests_and_cancels_and_the_account_keeps_working(): void
    {
        [, $headers] = $this->signIn();
        $this->postJson('/api/auth/account-deletion', [])->assertUnauthorized();

        $profile = $this->postJson('/api/auth/account-deletion', ['reason' => ' Ya no la uso '], $headers)->assertOk()->json('data');
        $this->assertNotNull($profile['deletionRequestedAt']);
        $this->postJson('/api/auth/account-deletion', [], $headers)->assertStatus(409);
        $this->getJson('/api/auth/profile', $headers)->assertOk();

        $this->assertNull($this->deleteJson('/api/auth/account-deletion', [], $headers)->assertOk()->json('data.deletionRequestedAt'));
        $this->deleteJson('/api/auth/account-deletion', [], $headers)->assertStatus(409);

        [, $superadmin] = $this->signIn('SUPERADMIN');
        $this->postJson('/api/auth/account-deletion', [], $superadmin)->assertForbidden();
    }

    public function test_the_superadmin_sees_the_request_first_and_approving_it_anonymizes_the_account(): void
    {
        [$customer, $headers] = $this->signIn();
        [, $superadmin] = $this->signIn('SUPERADMIN');
        $this->postJson("/api/admin/users/{$customer->id}/approve-deletion", [], $superadmin)->assertStatus(409);
        $this->postJson('/api/auth/account-deletion', ['reason' => 'Ya no la uso'], $headers)->assertOk();

        $listed = $this->getJson('/api/admin/users?deletion=requested', $superadmin)->assertOk()->json('data.items');
        $this->assertSame([$customer->id], array_column($listed, 'id'));
        $this->assertSame('Ya no la uso', $listed[0]['deletionReason']);
        $this->postJson("/api/admin/users/{$customer->id}/approve-deletion", [], $headers)->assertForbidden();

        // An order on its way blocks the approval.
        $order = (string) Str::uuid();
        DB::table('orders')->insert(['id' => $order, 'customer_id' => $customer->id, 'status' => 'PAID', 'total' => '10.00', 'created_at' => now(), 'updated_at' => now()]);
        $this->postJson("/api/admin/users/{$customer->id}/approve-deletion", [], $superadmin)->assertStatus(409);
        DB::table('orders')->where('id', $order)->update(['status' => 'DELIVERED']);

        $done = $this->postJson("/api/admin/users/{$customer->id}/approve-deletion", [], $superadmin)->assertOk()->json('data');
        $this->assertSame('DELETED', $done['status']);
        $this->assertNull($done['phone']);
        $this->assertNull($done['documentNumber']);
        $this->assertStringStartsWith('eliminada-', $done['email']);
        $this->assertNull(User::find($customer->id)->pickup_contact);
        // The order stays, its sessions are closed and the old e-mail no longer signs in.
        $this->assertTrue(DB::table('orders')->where('id', $order)->exists());
        $this->postJson('/api/auth/login', ['email' => $customer->email, 'password' => 'baja-password-123'])->assertUnauthorized();
        $this->getJson('/api/auth/profile', $headers);
        $this->assertSame(0, DB::table('refresh_tokens')->where('user_id', $customer->id)->where('revoked', false)->count());
    }

    public function test_rejecting_keeps_the_account_as_it_was(): void
    {
        [$customer, $headers] = $this->signIn();
        [, $superadmin] = $this->signIn('SUPERADMIN');
        $this->postJson('/api/auth/account-deletion', [], $headers)->assertOk();

        $kept = $this->postJson("/api/admin/users/{$customer->id}/reject-deletion", [], $superadmin)->assertOk()->json('data');
        $this->assertSame('ACTIVE', $kept['status']);
        $this->assertNull($kept['deletionRequestedAt']);
        $this->assertSame($customer->email, $kept['email']);
    }
}
