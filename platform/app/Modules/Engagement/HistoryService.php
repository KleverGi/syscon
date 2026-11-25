<?php

namespace App\Modules\Engagement;

use App\Modules\Orders\OrderService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * "Historial": the products a signed-in customer opened, newest first. One row per product
 * (a new visit only moves it to the top) and only the latest LIMIT products are kept.
 */
class HistoryService
{
    public const LIMIT = 100;

    public function record(string $userId, string $productId): void
    {
        abort_unless(DB::table('products')->where('id', $productId)->where('active', true)->exists(), 404, 'Producto no encontrado');
        DB::table('product_views')->upsert(
            [['id' => (string) Str::uuid(), 'user_id' => $userId, 'product_id' => $productId, 'viewed_at' => now()]],
            ['user_id', 'product_id'],
            ['viewed_at'],
        );
        $stale = DB::table('product_views')->where('user_id', $userId)->orderByDesc('viewed_at')->skip(self::LIMIT)->take(PHP_INT_MAX)->pluck('id');
        if ($stale->isNotEmpty()) {
            DB::table('product_views')->whereIn('id', $stale)->delete();
        }
    }

    /** Products still published, with the data a product card needs and when they were seen. */
    public function list(string $userId): array
    {
        return DB::table('product_views')
            ->join('products', 'products.id', '=', 'product_views.product_id')
            ->leftJoin('categories', 'categories.id', '=', 'products.category_id')
            ->leftJoin('brands', 'brands.id', '=', 'products.brand_id')
            ->where('product_views.user_id', $userId)
            ->where('products.active', true)
            ->orderByDesc('product_views.viewed_at')
            ->limit(self::LIMIT)
            ->get(['products.*', 'categories.name as category_name', 'brands.name as brand_name', 'product_views.viewed_at'])
            ->map(fn ($p) => ['viewedAt' => OrderService::iso($p->viewed_at), 'product' => Products::summary($p)])
            ->all();
    }

    public function remove(string $userId, string $productId): void
    {
        DB::table('product_views')->where('user_id', $userId)->where('product_id', $productId)->delete();
    }

    public function clear(string $userId): void
    {
        DB::table('product_views')->where('user_id', $userId)->delete();
    }
}
