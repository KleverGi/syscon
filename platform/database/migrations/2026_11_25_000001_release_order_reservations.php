<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Unpaid orders no longer hold stock: it is only taken when the payment is confirmed. The
 * units the pending orders had reserved go back on sale.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('products')->where('reserved', '>', 0)->update(['reserved' => 0, 'updated_at' => now()]);
    }

    /** Back to reserving: the pending orders hold their units again. */
    public function down(): void
    {
        $held = DB::table('order_details')->join('orders', 'orders.id', '=', 'order_details.order_id')
            ->where('orders.status', 'PAYMENT_PENDING')
            ->groupBy('order_details.product_id')
            ->selectRaw('order_details.product_id, sum(order_details.quantity) as units')
            ->pluck('units', 'product_id');
        foreach ($held as $product => $units) {
            DB::table('products')->where('id', $product)->update(['reserved' => (int) $units]);
        }
    }
};
