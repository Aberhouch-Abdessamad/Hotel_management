<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('guests', function (Blueprint $table) {
            $table->id();
            $table->string('full_name', 160);
            $table->string('email', 191)->nullable();
            $table->string('phone', 30)->nullable();
            $table->string('id_type', 40)->nullable();
            $table->string('id_number', 60)->nullable();
            $table->string('nationality', 60)->nullable();
            $table->date('date_of_birth')->nullable();
            $table->ulid('dedup_key')->unique()->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['email']);
            $table->index(['phone']);
            $table->index(['id_type', 'id_number']);
        });

        Schema::create('guest_notes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('guest_id')->constrained()->cascadeOnDelete();
            $table->string('category', 40)->default('preference')->index();
            $table->text('content');
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['guest_id', 'category']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('guest_notes');
        Schema::dropIfExists('guests');
    }
};
