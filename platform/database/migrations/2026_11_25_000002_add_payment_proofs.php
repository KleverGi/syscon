<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Transferencia, Yape y Plin: the customer pays outside the store and sends the operation
 * number and a screenshot; the payment waits IN_REVIEW until an administrator checks it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->string('method', 10)->nullable();            // TRANSFER, YAPE, PLIN
            $table->string('operation_number', 40)->nullable();
            $table->string('proof_path')->nullable();
            $table->string('proof_mime', 40)->nullable();
            $table->timestamp('submitted_at')->nullable();
            $table->string('review_note')->nullable();           // why the last proof was rejected
            $table->index(['method', 'operation_number']);
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropIndex(['method', 'operation_number']);
            $table->dropColumn(['method', 'operation_number', 'proof_path', 'proof_mime', 'submitted_at', 'review_note']);
        });
    }
};
