<?php

namespace App\Modules\Engagement;

/** Shapes shared by the history, questions and reviews responses. */
final class Products
{
    /** The same fields the catalog returns for a product card (no description or specifications). */
    public static function summary(object $p): array
    {
        return ['id' => $p->id, 'sku' => $p->sku, 'name' => $p->name, 'price' => bcadd((string) $p->price, '0', 2),
            'stock' => (int) $p->stock - (int) $p->reserved, 'imageUrl' => $p->image_url,
            'category' => $p->category_name ?? null, 'brand' => $p->brand_name ?? null, 'active' => (bool) $p->active];
    }

    /** Public author of a review: the first given name only, never the e-mail or surname. */
    public static function author(?string $firstName): string
    {
        $first = strtok(trim((string) $firstName), " \t") ?: '';

        return $first !== '' ? mb_convert_case(mb_strtolower($first), MB_CASE_TITLE) : 'Cliente';
    }
}
