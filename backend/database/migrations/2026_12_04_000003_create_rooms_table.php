<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('rooms', function (Blueprint $table) {
            $table->id();
            $table->foreignId('room_type_id')->constrained()->restrictOnDelete();
            $table->string('number', 12)->unique();
            $table->unsignedTinyInteger('floor');
            $table->string('status', 24)->default('available')->index();
            $table->text('status_note')->nullable();
            $table->text('description')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamp('status_changed_at')->nullable();
            $table->timestamp('last_cleaned_at')->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['room_type_id', 'status']);
            $table->index(['floor', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('rooms');
    }
};
