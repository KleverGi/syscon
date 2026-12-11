<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Catalog\CatalogService;
use App\Modules\Engagement\HistoryService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Historial, Preguntas and Opiniones from the account menu. */
class EngagementTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['commerce.jwt_secret' => str_repeat('j', 64), 'commerce.admin_email' => null, 'commerce.admin_password' => null]);
        $this->withoutMiddleware(ThrottleRequests::class);
    }

    /** @return array{0: array, 1: User} */
    private function login(string $role = 'CUSTOMER', ?string $firstName = 'ana maría'): array
    {
        $user = User::create(['email' => Str::uuid().'@engagement.test', 'password' => 'engagement-password-123', 'role' => $role, 'first_name' => $firstName, 'last_name' => 'Quispe']);
        $token = $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'engagement-password-123'])->assertOk()->json('data.accessToken');

        return [['Authorization' => 'Bearer '.$token], $user];
    }

    private function product(string $sku = 'SKU-1', bool $active = true): array
    {
        return app(CatalogService::class)->upsert(['sku' => $sku, 'name' => "Router $sku", 'price' => '99.90', 'stock' => 10, 'active' => $active, 'category' => 'Redes', 'brand' => 'SYSCON']);
    }

    /** An order of the product in the given state, written directly: only its status matters here. */
    private function order(User $user, array $product, string $status): string
    {
        $id = (string) Str::uuid();
        DB::table('orders')->insert(['id' => $id, 'customer_id' => $user->id, 'status' => $status, 'total' => '99.90', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('order_details')->insert(['id' => (string) Str::uuid(), 'order_id' => $id, 'product_id' => $product['id'], 'sku' => $product['sku'],
            'name' => $product['name'], 'quantity' => 1, 'unit_price' => '99.90']);

        return $id;
    }

    public function test_history_keeps_one_row_per_product_newest_first_and_can_be_cleared(): void
    {
        [$headers] = $this->login();
        [$other] = $this->login();
        $router = $this->product('SKU-1');
        $camera = $this->product('SKU-2');

        $this->postJson("/api/me/history/{$router['id']}", [], $headers)->assertOk();
        $this->travel(1)->minutes();
        $this->postJson("/api/me/history/{$camera['id']}", [], $headers)->assertOk();
        $this->travel(1)->minutes();
        $this->postJson("/api/me/history/{$router['id']}", [], $headers)->assertOk();

        $history = $this->getJson('/api/me/history', $headers)->assertOk()->json('data');
        $this->assertSame([$router['id'], $camera['id']], array_column(array_column($history, 'product'), 'id'));
        $this->assertSame('99.90', $history[0]['product']['price']);
        // Each customer sees only their own history.
        $this->assertSame([], $this->getJson('/api/me/history', $other)->assertOk()->json('data'));

        $this->deleteJson("/api/me/history/{$camera['id']}", [], $headers)->assertOk();
        $this->assertCount(1, $this->getJson('/api/me/history', $headers)->json('data'));
        $this->deleteJson('/api/me/history', [], $headers)->assertOk();
        $this->assertSame([], $this->getJson('/api/me/history', $headers)->json('data'));
    }

    public function test_history_needs_a_session_and_a_published_product_and_stays_bounded(): void
    {
        $product = $this->product();
        $this->postJson("/api/me/history/{$product['id']}")->assertUnauthorized();
        [$headers, $user] = $this->login();
        $this->postJson('/api/me/history/'.$this->product('SKU-OFF', false)['id'], [], $headers)->assertNotFound();

        for ($i = 0; $i < HistoryService::LIMIT + 5; $i++) {
            DB::table('product_views')->insert(['id' => (string) Str::uuid(), 'user_id' => $user->id,
                'product_id' => $this->product("SKU-H$i")['id'], 'viewed_at' => now()->subMinutes(500 - $i)]);
        }
        $this->postJson("/api/me/history/{$product['id']}", [], $headers)->assertOk();
        $this->assertSame(HistoryService::LIMIT, DB::table('product_views')->where('user_id', $user->id)->count());
        $this->assertSame($product['id'], $this->getJson('/api/me/history', $headers)->json('data.0.product.id'));
    }

    public function test_questions_are_public_only_once_answered_and_staff_can_hide_them(): void
    {
        [$customer] = $this->login();
        [$admin] = $this->login('ADMIN');
        $product = $this->product();

        $this->postJson("/api/catalog/products/{$product['id']}/questions", ['question' => '¿Trae fuente de poder?'])->assertUnauthorized();
        $this->postJson("/api/catalog/products/{$product['id']}/questions", ['question' => 'ok'], $customer)->assertStatus(422);
        $asked = $this->postJson("/api/catalog/products/{$product['id']}/questions", ['question' => '  ¿Trae fuente de poder?  '], $customer)
            ->assertCreated()->json('data');
        $this->assertSame('PENDING', $asked['status']);
        $this->assertSame('¿Trae fuente de poder?', $asked['question']);
        $this->assertArrayNotHasKey('customer', $asked);
        $this->assertSame([], $this->getJson("/api/catalog/products/{$product['id']}/questions")->assertOk()->json('data'));

        // Only staff with catalog:write answers.
        $this->postJson("/api/admin/questions/{$asked['id']}/answer", ['answer' => 'Sí, incluye la fuente.'], $customer)->assertForbidden();
        $this->assertSame('PENDING', $this->getJson('/api/admin/questions?status=PENDING', $admin)->assertOk()->json('data.0.status'));
        $answered = $this->postJson("/api/admin/questions/{$asked['id']}/answer", ['answer' => 'Sí, incluye la fuente.'], $admin)->assertOk()->json('data');
        $this->assertSame('ANSWERED', $answered['status']);

        $public = $this->getJson("/api/catalog/products/{$product['id']}/questions")->json('data');
        $this->assertSame('Sí, incluye la fuente.', $public[0]['answer']);
        $this->assertArrayNotHasKey('customer', $public[0]);
        $this->assertSame('ANSWERED', $this->getJson('/api/me/questions', $customer)->json('data.0.status'));

        $this->postJson("/api/admin/questions/{$asked['id']}/hide", [], $admin)->assertOk();
        $this->assertSame([], $this->getJson("/api/catalog/products/{$product['id']}/questions")->json('data'));
        // The author still sees it, marked as hidden.
        $this->assertSame('HIDDEN', $this->getJson('/api/me/questions', $customer)->json('data.0.status'));
    }

    public function test_a_customer_cannot_flood_a_product_with_unanswered_questions(): void
    {
        [$customer] = $this->login();
        $product = $this->product();
        foreach ([1, 2, 3] as $n) {
            $this->postJson("/api/catalog/products/{$product['id']}/questions", ['question' => "Pregunta número $n"], $customer)->assertCreated();
        }
        $this->postJson("/api/catalog/products/{$product['id']}/questions", ['question' => 'Pregunta número 4'], $customer)->assertStatus(429);
    }

    public function test_only_buyers_review_once_per_product_and_hidden_reviews_leave_the_average(): void
    {
        [$buyer, $buyerUser] = $this->login('CUSTOMER', 'ana maría');
        [$other, $otherUser] = $this->login('CUSTOMER', null);
        [$admin] = $this->login('ADMIN');
        $product = $this->product();

        // Not bought, or only an unpaid order: no review.
        $this->putJson("/api/catalog/products/{$product['id']}/review", ['rating' => 5], $buyer)->assertForbidden();
        $this->order($buyerUser, $product, 'PAYMENT_PENDING');
        $this->putJson("/api/catalog/products/{$product['id']}/review", ['rating' => 5], $buyer)->assertForbidden();

        $this->order($buyerUser, $product, 'DELIVERED');
        $this->order($otherUser, $product, 'PAID');
        $this->assertSame($product['id'], $this->getJson('/api/me/reviews', $buyer)->assertOk()->json('data.pending.0.product.id'));
        $this->putJson("/api/catalog/products/{$product['id']}/review", ['rating' => 6], $buyer)->assertStatus(422);
        $this->putJson("/api/catalog/products/{$product['id']}/review", ['rating' => 4, 'comment' => 'Buena señal.'], $buyer)->assertOk();
        // Writing again edits the same review.
        $this->putJson("/api/catalog/products/{$product['id']}/review", ['rating' => 5, 'comment' => 'Excelente señal.'], $buyer)->assertOk();
        $hidden = $this->putJson("/api/catalog/products/{$product['id']}/review", ['rating' => 1, 'comment' => '  '], $other)->assertOk()->json('data');
        $this->assertNull($hidden['comment']);
        $this->assertSame(2, DB::table('product_reviews')->count());

        $mine = $this->getJson('/api/me/reviews', $buyer)->json('data');
        $this->assertSame([], $mine['pending']);
        $this->assertSame(5, $mine['reviews'][0]['rating']);

        $page = $this->getJson("/api/catalog/products/{$product['id']}/reviews")->assertOk()->json('data');
        $this->assertEquals(3.0, $page['average']);
        $this->assertSame(2, $page['count']);
        $this->assertSame(['5' => 1, '4' => 0, '3' => 0, '2' => 0, '1' => 1], $page['distribution']);
        // Best rated first (Ana's 5 before the 1); only the first given name is public, or "Cliente" without one.
        $this->assertSame(['Ana', 'Cliente'], array_column($page['reviews'], 'author'));
        $this->assertSame([5, 1], array_column($page['reviews'], 'rating'));
        $this->assertArrayNotHasKey('customer', $page['reviews'][1]);

        $this->postJson("/api/admin/reviews/{$hidden['id']}/visibility", ['hidden' => true], $buyer)->assertForbidden();
        $this->postJson("/api/admin/reviews/{$hidden['id']}/visibility", ['hidden' => true], $admin)->assertOk();
        $page = $this->getJson("/api/catalog/products/{$product['id']}/reviews")->json('data');
        $this->assertEquals(5.0, $page['average']);
        $this->assertSame(1, $page['count']);
        $this->assertCount(2, $this->getJson('/api/admin/reviews', $admin)->assertOk()->json('data'));
    }
}
