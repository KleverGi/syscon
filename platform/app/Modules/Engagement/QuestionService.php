<?php

namespace App\Modules\Engagement;

use App\Modules\Orders\OrderService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

/**
 * "Preguntas": customers ask about a product on its page and the staff answers from the
 * backoffice. Only answered questions are public; HIDDEN ones stay visible to their author only.
 */
class QuestionService
{
    public const STATUSES = ['PENDING', 'ANSWERED', 'HIDDEN'];

    /** Unanswered questions one customer may have open on the same product. */
    public const MAX_PENDING_PER_PRODUCT = 3;

    public function ask(string $userId, string $productId, array $input): array
    {
        $data = Validator::make($input, ['question' => 'required|string|min:5|max:500'], [], ['question' => 'pregunta'])->validate();
        abort_unless(DB::table('products')->where('id', $productId)->where('active', true)->exists(), 404, 'Producto no encontrado');
        $pending = DB::table('product_questions')->where('user_id', $userId)->where('product_id', $productId)->where('status', 'PENDING')->count();
        abort_if($pending >= self::MAX_PENDING_PER_PRODUCT, 429, 'Ya tienes preguntas sin responder sobre este producto. Espera la respuesta antes de enviar otra.');

        $id = (string) Str::uuid();
        DB::table('product_questions')->insert(['id' => $id, 'product_id' => $productId, 'user_id' => $userId,
            'question' => trim($data['question']), 'status' => 'PENDING', 'created_at' => now(), 'updated_at' => now()]);

        return $this->get($id);
    }

    /** Public questions of a product: answered only, newest first. */
    public function forProduct(string $productId): array
    {
        return DB::table('product_questions')->where('product_id', $productId)->where('status', 'ANSWERED')
            ->orderByDesc('answered_at')->limit(50)->get()
            ->map(fn ($q) => ['id' => $q->id, 'question' => $q->question, 'answer' => $q->answer,
                'askedAt' => OrderService::iso($q->created_at), 'answeredAt' => OrderService::iso($q->answered_at)])
            ->all();
    }

    /** "Mis preguntas": everything the customer asked, with its status and the product. */
    public function mine(string $userId): array
    {
        return $this->query()->where('product_questions.user_id', $userId)
            ->orderByDesc('product_questions.created_at')->limit(200)->get()
            ->map(fn ($q) => $this->view($q))->all();
    }

    public function adminList(?string $status): array
    {
        return $this->query()->when($status, fn ($q) => $q->where('product_questions.status', $status))
            ->orderBy('product_questions.status', 'desc') // PENDING before HIDDEN and ANSWERED
            ->orderByDesc('product_questions.created_at')->limit(500)->get()
            ->map(fn ($q) => $this->view($q, true))->all();
    }

    /** Answering publishes the question; an answered one can be corrected. */
    public function answer(string $id, array $input, ?string $actor): array
    {
        $data = Validator::make($input, ['answer' => 'required|string|min:2|max:1000'], [], ['answer' => 'respuesta'])->validate();
        abort_unless(DB::table('product_questions')->where('id', $id)->exists(), 404, 'Pregunta no encontrada');
        DB::table('product_questions')->where('id', $id)->update(['status' => 'ANSWERED', 'answer' => trim($data['answer']),
            'answered_at' => now(), 'answered_by' => $actor, 'updated_at' => now()]);

        return $this->get($id, true);
    }

    /** Takes an inappropriate question off the product page (its author still sees it). */
    public function hide(string $id): array
    {
        abort_unless(DB::table('product_questions')->where('id', $id)->exists(), 404, 'Pregunta no encontrada');
        DB::table('product_questions')->where('id', $id)->update(['status' => 'HIDDEN', 'updated_at' => now()]);

        return $this->get($id, true);
    }

    private function get(string $id, bool $administrative = false): array
    {
        return $this->view($this->query()->where('product_questions.id', $id)->first(), $administrative);
    }

    private function query()
    {
        return DB::table('product_questions')
            ->join('products', 'products.id', '=', 'product_questions.product_id')
            ->join('users', 'users.id', '=', 'product_questions.user_id')
            ->select('product_questions.*', 'products.name as product_name', 'products.image_url as product_image',
                'users.email as customer_email', 'users.first_name as customer_first_name', 'users.last_name as customer_last_name');
    }

    private function view(object $q, bool $administrative = false): array
    {
        $view = ['id' => $q->id, 'question' => $q->question, 'status' => $q->status, 'answer' => $q->answer,
            'askedAt' => OrderService::iso($q->created_at), 'answeredAt' => OrderService::iso($q->answered_at),
            'product' => ['id' => $q->product_id, 'name' => $q->product_name, 'imageUrl' => $q->product_image]];

        return $administrative ? $view + ['customer' => ['email' => $q->customer_email,
            'name' => trim(($q->customer_first_name ?? '').' '.($q->customer_last_name ?? '')) ?: null]] : $view;
    }
}
