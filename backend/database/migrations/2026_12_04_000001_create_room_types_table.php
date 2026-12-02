<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('room_types', function (Blueprint $table) {
            $table->id();
            $table->string('name', 80)->unique();
            $table->string('slug', 80)->unique();
            $table->text('description')->nullable();
            $table->unsignedTinyInteger('base_occupancy')->default(1);
            $table->unsignedTinyInteger('max_occupancy')->default(2);
            $table->decimal('base_price', 10, 2)->unsigned();
            $table->unsignedTinyInteger('size_sqm')->nullable();
            $table->string('bed_configuration', 120)->nullable();
            $table->string('color_hex', 9)->default('#c8a24b');
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->softDeletes();
            $table->index('is_active');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('room_types');
    }
};
