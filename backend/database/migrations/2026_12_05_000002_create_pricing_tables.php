<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        /*
         * One table covers seasonal, weekend, special-date and occupancy
         * rules (the spec's rate_plans / seasonal_rates): each rule is a
         * conditional adjustment applied on top of the room type base price.
         */
        Schema::create('pricing_rules', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120);
            $table->string('type', 24)->index(); // seasonal|weekend|special_date|occupancy
            $table->foreignId('room_type_id')->nullable()->constrained()->cascadeOnDelete();
            $table->date('start_date')->nullable();
            $table->date('end_date')->nullable();
            $table->json('days_of_week')->nullable(); // ISO 1 (Mon) .. 7 (Sun)
            $table->unsignedTinyInteger('min_occupancy')->nullable(); // percent
            $table->string('adjustment_type', 12); // percent|fixed
            $table->decimal('adjustment_value', 10, 2); // signed
            $table->unsignedSmallInteger('priority')->default(100);
            $table->boolean('is_active')->default(true)->index();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['type', 'start_date', 'end_date']);
        });

        Schema::create('discounts', function (Blueprint $table) {
            $table->id();
            $table->string('code', 40)->unique();
            $table->string('name', 120);
            $table->string('type', 12); // percent|fixed
            $table->decimal('value', 10, 2)->unsigned();
            $table->unsignedTinyInteger('min_nights')->default(1);
            $table->date('valid_from')->nullable();
            $table->date('valid_to')->nullable();
            $table->unsignedInteger('max_uses')->nullable();
            $table->unsignedInteger('times_used')->default(0);
            $table->boolean('is_active')->default(true)->index();
            $table->timestamps();
            $table->softDeletes();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('discounts');
        Schema::dropIfExists('pricing_rules');
    }
};
