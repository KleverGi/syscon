<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * "Envío a provincia": SYSCON does not deliver to homes; it ships through a transport agency
 * (Shalom, Olva, Marvisur…) and the customer pays the freight when picking it up. The order keeps
 * the agency, the destination and the DNI of whoever picks it up (delivery_address holds the
 * destination branch).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->string('delivery_agency', 60)->nullable();
            $table->string('delivery_department', 40)->nullable();
            $table->string('delivery_city', 80)->nullable();
            $table->string('recipient_document', 12)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn(['delivery_agency', 'delivery_department', 'delivery_city', 'recipient_document']);
        });
    }
};
