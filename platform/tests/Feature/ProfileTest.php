<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Tests\TestCase;

/** "Mi perfil": the customer reads and edits their data. */
class ProfileTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['commerce.jwt_secret' => str_repeat('j', 64), 'commerce.admin_email' => null, 'commerce.admin_password' => null]);
        $this->withoutMiddleware(ThrottleRequests::class);
    }

    private function headers(): array
    {
        $this->postJson('/api/auth/register', ['email' => 'ana@perfil.test', 'password' => 'perfil-password-123', 'firstName' => 'Ana',
            'phone' => '987654321', 'contactConsent' => true, 'termsAccepted' => true])->assertCreated();
        $token = $this->postJson('/api/auth/login', ['email' => 'ana@perfil.test', 'password' => 'perfil-password-123'])->json('data.accessToken');

        return ['Authorization' => 'Bearer '.$token];
    }

    public function test_the_customer_edits_name_phone_and_document_but_not_the_email(): void
    {
        $headers = $this->headers();
        $this->putJson('/api/auth/profile', ['firstName' => 'Ana María'])->assertUnauthorized();
        $this->putJson('/api/auth/profile', ['firstName' => ''], $headers)->assertStatus(422);
        $this->putJson('/api/auth/profile', ['firstName' => 'Ana', 'phone' => '12345'], $headers)->assertStatus(422);
        $this->putJson('/api/auth/profile', ['firstName' => 'Ana', 'documentType' => 'DNI'], $headers)->assertStatus(422);
        $this->putJson('/api/auth/profile', ['firstName' => 'Ana', 'documentType' => 'DNI', 'documentNumber' => '1234567'], $headers)->assertStatus(422);
        $this->putJson('/api/auth/profile', ['firstName' => 'Ana', 'documentType' => 'RUC', 'documentNumber' => '20123456786'], $headers)->assertStatus(422);

        $saved = $this->putJson('/api/auth/profile', ['firstName' => ' Ana María ', 'lastName' => 'Quispe', 'phone' => '912345678',
            'documentType' => 'CE', 'documentNumber' => 'ab12345', 'email' => 'otro@perfil.test'], $headers)->assertOk()->json('data');
        $this->assertSame('Ana María', $saved['firstName']);
        $this->assertSame('Quispe', $saved['lastName']);
        $this->assertSame('912345678', $saved['phone']);
        $this->assertSame('AB12345', $saved['documentNumber']);
        $this->assertSame('ana@perfil.test', $saved['email']);

        // Clearing the optional data is allowed.
        $cleared = $this->putJson('/api/auth/profile', ['firstName' => 'Ana', 'lastName' => '', 'phone' => null], $headers)->assertOk()->json('data');
        $this->assertNull($cleared['lastName']);
        $this->assertNull($cleared['phone']);
        $this->assertNull($cleared['documentType']);
        // The new name reaches the next token, which the store header reads.
        $this->assertSame('Ana', User::where('email', 'ana@perfil.test')->value('first_name'));
    }
}
