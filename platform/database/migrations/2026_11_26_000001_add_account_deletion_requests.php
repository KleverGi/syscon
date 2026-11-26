<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * "Eliminar cuenta": the customer asks for it and the superadmin approves or rejects it in
 * Usuarios. An approved request anonymizes the account (status DELETED); the orders and receipts
 * keep their own copy of the billing data, which SUNAT requires to be kept.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $t) {
            $t->timestamp('deletion_requested_at')->nullable();
            $t->string('deletion_reason', 500)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn(['deletion_requested_at', 'deletion_reason']));
    }
};
