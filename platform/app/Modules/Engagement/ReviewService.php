<?php

namespace App\Modules\Engagement;

use App\Modules\Orders\OrderService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

/**
 * "Opiniones": 1 to 5 stars and an optional comment. Only customers who bought the product
 * (an order that was paid, whatever its later delivery step) can review it, once per product;
 * writing again edits the review. The staff can hide a review from the product page.
 */
class ReviewService
{
    /** Order states that prove the purchase. */
    public const PURCHASED = ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'];

    public function save(string $userId, string $productId, array $input): array
    {
        $data = Validator::make($input, ['rating' => 'required|integer|between:1,5', 'comment' => 'nullable|string|max:1000'],
            [], ['rating' => 'calificación', 'comment' => 'comentario'])->validate();
        abort_unless(DB::table('products')->where('id', $productId)->exists(), 404, 'Producto no encontrado');
        $order = $this->purchase($userId, $productId);
        abort_unless($order, 403, 'Solo puedes opinar sobre productos que compraste.');

        $comment = trim((string) ($data['comment'] ?? '')) ?: null;
        $existing = DB::table('product_reviews')->where('user_id', $userId)->where('product_id', $productId)->first();
        if ($existing) {
            DB::table('product_reviews')->where('id', $existing->id)->update(['rating' => $data['rating'], 'comment' => $comment, 'updated_at' => now()]);
            $id = $existing->id;
        } else {
            $id = (string) Str::uuid();
            DB::table('product_reviews')->insert(['id' => $id, 'product_id' => $productId, 'user_id' => $userId, 'order_id' => $order,
                'rating' => $data['rating'], 'comment' => $comment, 'hidden' => false, 'created_at' => now(), 'updated_at' => now()]);
        }

        return $this->view($this->query()->where('product_reviews.id', $id)->first());
    }

    /** Public reviews of a product with the average and how many gave each number of stars. */
    public function forProduct(string $productId): array
    {
        $visible = DB::table('product_reviews')->where('product_id', $productId)->where('hidden', false);
        $counts = (clone $visible)->selectRaw('rating, count(*) as total')->groupBy('rating')->pluck('total', 'rating');
        $count = (int) $counts->sum();
        $distribution = [];
        foreach ([5, 4, 3, 2, 1] as $stars) {
            $distribution[(string) $stars] = (int) ($counts[$stars] ?? 0);
        }
        $sum = 0;
        foreach ($distribution as $stars => $total) {
            $sum += (int) $stars * $total;
        }

        return [
            'average' => $count ? round($sum / $count, 1) : null,
            'count' => $count,
            'distribution' => $distribution,
            'reviews' => $this->query()->where('product_reviews.product_id', $productId)->where('product_reviews.hidden', false)
                // Best rated first (newest among equals), so the page opens with the top reviews.
                ->orderByDesc('product_reviews.rating')->orderByDesc('product_reviews.created_at')->limit(50)->get()
                ->map(fn ($r) => ['id' => $r->id, 'rating' => (int) $r->rating, 'comment' => $r->comment,
                    'author' => Products::author($r->customer_first_name), 'createdAt' => OrderService::iso($r->created_at),
                    'edited' => OrderService::iso($r->updated_at) !== OrderService::iso($r->created_at)])
                ->all(),
        ];
    }

    /**
     * "Mis opiniones": the reviews the customer wrote and the products they bought but have not
     * reviewed yet ("Por opinar"), newest purchase first.
     */
    public function mine(string $userId): array
    {
        $reviewed = DB::table('product_reviews')->where('user_id', $userId)->pluck('product_id')->all();
        $pending = DB::table('order_details')
            ->join('orders', 'orders.id', '=', 'order_details.order_id')
            ->join('products', 'products.id', '=', 'order_details.product_id')
            ->where('orders.customer_id', $userId)
            ->whereIn('orders.status', self::PURCHASED)
            ->whereNotIn('order_details.product_id', $reviewed)
            ->groupBy('products.id')
            ->selectRaw('products.id, max(orders.created_at) as purchased_at')
            ->orderByDesc('purchased_at')->limit(100)->get();
        $products = DB::table('products')
            ->leftJoin('categories', 'categories.id', '=', 'products.category_id')
            ->leftJoin('brands', 'brands.id', '=', 'products.brand_id')
            ->whereIn('products.id', $pending->pluck('id'))
            ->get(['products.*', 'categories.name as category_name', 'brands.name as brand_name'])->keyBy('id');

        return [
            'pending' => $pending->filter(fn ($row) => isset($products[$row->id]))
                ->map(fn ($row) => ['purchasedAt' => OrderService::iso($row->purchased_at), 'product' => Products::summary($products[$row->id])])
                ->values()->all(),
            'reviews' => $this->query()->where('product_reviews.user_id', $userId)
                ->orderByDesc('product_reviews.updated_at')->limit(200)->get()->map(fn ($r) => $this->view($r))->all(),
        ];
    }

    public function adminList(): array
    {
        return $this->query()->orderByDesc('product_reviews.created_at')->limit(500)->get()
            ->map(fn ($r) => $this->view($r) + ['customer' => ['email' => $r->customer_email,
                'name' => trim(($r->customer_first_name ?? '').' '.($r->customer_last_name ?? '')) ?: null]])
            ->all();
    }

    public function setHidden(string $id, array $input): array
    {
        $data = Validator::make($input, ['hidden' => 'required|boolean'])->validate();
        abort_unless(DB::table('product_reviews')->where('id', $id)->exists(), 404, 'Opinión no encontrada');
        DB::table('product_reviews')->where('id', $id)->update(['hidden' => (bool) $data['hidden']]);
        $review = $this->query()->where('product_reviews.id', $id)->first();

        return $this->view($review) + ['customer' => ['email' => $review->customer_email,
            'name' => trim(($review->customer_first_name ?? '').' '.($review->customer_last_name ?? '')) ?: null]];
    }

    /** The newest paid order of this customer that contains the product. */
    private function purchase(string $userId, string $productId): ?string
    {
        return DB::table('orders')->join('order_details', 'order_details.order_id', '=', 'orders.id')
            ->where('orders.customer_id', $userId)->where('order_details.product_id', $productId)
            ->whereIn('orders.status', self::PURCHASED)
            ->orderByDesc('orders.created_at')->value('orders.id');
    }

    private function query()
    {
        return DB::table('product_reviews')
            ->join('products', 'products.id', '=', 'product_reviews.product_id')
            ->join('users', 'users.id', '=', 'product_reviews.user_id')
            ->select('product_reviews.*', 'products.name as product_name', 'products.image_url as product_image',
                'users.email as customer_email', 'users.first_name as customer_first_name', 'users.last_name as customer_last_name');
    }

    private function view(object $r): array
    {
        return ['id' => $r->id, 'rating' => (int) $r->rating, 'comment' => $r->comment, 'hidden' => (bool) $r->hidden,
            'createdAt' => OrderService::iso($r->created_at), 'updatedAt' => OrderService::iso($r->updated_at),
            'product' => ['id' => $r->product_id, 'name' => $r->product_name, 'imageUrl' => $r->product_image]];
    }
}
