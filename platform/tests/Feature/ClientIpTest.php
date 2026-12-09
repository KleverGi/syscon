<?php

namespace Tests\Feature;

use App\Http\Middleware\ClientIp;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * The store signs the visitor's IP so per-IP limits (sign-in, sign-up) count per visitor and not for
 * everyone together; an unsigned or forged header changes nothing.
 */
class ClientIpTest extends TestCase
{
    use RefreshDatabase;

    private const SECRET = 'jjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj';

    protected function setUp(): void
    {
        parent::setUp();
        config(['commerce.jwt_secret' => self::SECRET, 'commerce.admin_email' => null, 'commerce.admin_password' => null]);
    }

    private function signed(string $ip, ?string $signature = null, ?int $time = null): array
    {
        $time = (string) ($time ?? time());

        return [ClientIp::IP => $ip, ClientIp::TIME => $time, ClientIp::SIGNATURE => $signature ?? ClientIp::sign($ip, $time, self::SECRET)];
    }

    private function login(array $headers = []): \Illuminate\Testing\TestResponse
    {
        return $this->postJson('/api/auth/login', ['login' => 'nadie@mail.com', 'password' => 'una-clave-cualquiera'], $headers);
    }

    public function test_sign_in_limit_counts_per_signed_visitor_ip(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->login($this->signed('203.0.113.10'))->assertUnauthorized();
        }
        $this->login($this->signed('203.0.113.10'))->assertStatus(429);
        // Another visitor behind the same store server still has all their tries.
        $this->login($this->signed('198.51.100.7'))->assertUnauthorized();
    }

    public function test_forged_or_stale_headers_keep_the_network_ip(): void
    {
        $forged = $this->signed('203.0.113.99', str_repeat('0', 64));
        $stale = $this->signed('203.0.113.98', null, time() - 3600);
        for ($i = 0; $i < 5; $i++) {
            $this->login($forged)->assertUnauthorized();
            $this->login($stale)->assertUnauthorized();
        }
        // All ten tries counted for the real network address, so the next one is limited.
        $this->login($this->signed('203.0.113.97', 'bad'))->assertStatus(429);
    }

    public function test_internal_routes_keep_the_network_ip(): void
    {
        config(['commerce.internal_allowed_ips' => ['127.0.0.1'], 'commerce.service_token' => str_repeat('s', 40)]);
        $headers = ['X-Service-Token' => str_repeat('s', 40)];
        $path = '/api/orders/internal/00000000-0000-0000-0000-000000000001';
        // Allowed network + signed public visitor IP: still allowed (404, the order does not exist).
        $this->getJson($path, $headers + $this->signed('203.0.113.10'))->assertNotFound();
        // Outside the allowed network: a signed "127.0.0.1" does not get in.
        config(['commerce.internal_allowed_ips' => ['10.0.0.1']]);
        $this->getJson($path, $headers + $this->signed('10.0.0.1'))->assertForbidden();
    }
}
