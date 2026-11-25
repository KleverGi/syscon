<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * What a customer does around the products, shown in the account menu:
 * - product_views: "Historial", the products each customer opened (one row per product, last visit).
 * - product_questions: "Preguntas", asked on the product page and answered by the staff.
 * - product_reviews: "Opiniones", 1 to 5 stars and a comment from customers who bought the product.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('product_views', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('product_id')->constrained()->cascadeOnDelete();
            $table->timestamp('viewed_at');
            $table->unique(['user_id', 'product_id']);
            $table->index(['user_id', 'viewed_at']);
        });

        Schema::create('product_questions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('product_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->string('question', 500);
            // PENDING until the staff answers; HIDDEN when it is not appropriate to publish.
            $table->string('status', 10)->default('PENDING');
            $table->string('answer', 1000)->nullable();
            $table->timestamp('answered_at')->nullable();
            $table->uuid('answered_by')->nullable();
            $table->timestamps();
            $table->index(['product_id', 'status', 'created_at']);
            $table->index(['user_id', 'created_at']);
            $table->index(['status', 'created_at']);
        });

        Schema::create('product_reviews', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('product_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            // The purchase that allowed the review, kept for the staff.
            $table->foreignUuid('order_id')->constrained();
            $table->unsignedTinyInteger('rating');
            $table->string('comment', 1000)->nullable();
            $table->boolean('hidden')->default(false);
            $table->timestamps();
            // One review per customer and product; writing again edits it.
            $table->unique(['user_id', 'product_id']);
            $table->index(['product_id', 'hidden', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('product_reviews');
        Schema::dropIfExists('product_questions');
        Schema::dropIfExists('product_views');
    }
};
