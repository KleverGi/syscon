<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Retiro en tienda: al confirmarse el pago, la compra recibe un código de 6 dígitos que el cliente
 * muestra al recoger. El vendedor lo verifica junto con el DNI y la compra queda como recogida.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            $t->string('pickup_code', 6)->nullable();
            $t->timestamp('pickup_until')->nullable();
            $t->timestamp('picked_up_at')->nullable();
            $t->uuid('picked_up_by')->nullable();
            $t->index('pickup_code');
        });
        // Compras pagadas que esperan su retiro (las que se marcaron en preparación o enviadas vuelven
        // a pagadas: el retiro en tienda ya no pasa por esos estados) reciben su código y el plazo desde hoy.
        $days = (int) config('commerce.orders.pickup_days', 30);
        foreach (DB::table('orders')->whereIn('status', ['PAID', 'PROCESSING', 'SHIPPED'])->where('delivery_method', 'PICKUP')->pluck('id') as $id) {
            DB::table('orders')->where('id', $id)->update(['status' => 'PAID', 'pickup_code' => str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT), 'pickup_until' => now()->addDays($days)]);
        }
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            $t->dropIndex(['pickup_code']);
            $t->dropColumn(['pickup_code', 'pickup_until', 'picked_up_at', 'picked_up_by']);
        });
    }
};
