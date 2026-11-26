<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Datos predeterminados del cliente para el checkout: lo último que usó para boleta ("03") y para
 * factura ("01"), y quién retira o recoge el pedido (nombre, celular y DNI). El checkout los precarga
 * en la siguiente compra y el cliente solo los cambia si quiere.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $t) {
            $t->json('billing_defaults')->nullable();
            $t->json('pickup_contact')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn(['billing_defaults', 'pickup_contact']));
    }
};
