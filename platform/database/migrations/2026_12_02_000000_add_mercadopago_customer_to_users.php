<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tarjetas guardadas: Mercado Pago las guarda en su bóveda bajo un "cliente" suyo. SYSCON solo
 * recuerda el id de ese cliente; la lista de tarjetas (marca, últimos 4 dígitos, vencimiento) se
 * consulta a Mercado Pago cada vez. Nunca se guarda un número de tarjeta.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', fn (Blueprint $t) => $t->string('mercadopago_customer_id', 80)->nullable());
    }

    public function down(): void
    {
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn('mercadopago_customer_id'));
    }
};
