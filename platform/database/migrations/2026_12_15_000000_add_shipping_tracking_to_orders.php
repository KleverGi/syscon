<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Envío a provincia: al despacharlo, el personal registra el número de guía o la clave que da la
 * agencia; el cliente lo ve en Mis compras y en el correo, y con él recoge en la agencia de destino.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            $t->string('shipping_tracking', 60)->nullable();
            $t->timestamp('shipped_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            $t->dropColumn(['shipping_tracking', 'shipped_at']);
        });
    }
};
