<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('housekeeping_tasks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('room_id')->constrained()->restrictOnDelete();
            $table->foreignId('reservation_id')->nullable()->constrained()->nullOnDelete();
            $table->string('type', 20)->default('checkout_clean'); // checkout_clean|stayover|deep_clean|turndown
            $table->string('priority', 10)->default('normal')->index(); // low|normal|high|urgent
            $table->string('status', 16)->default('pending')->index(); // pending|assigned|in_progress|completed|inspected
            $table->boolean('requires_inspection')->default(true);
            $table->date('scheduled_for');
            $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('assigned_at')->nullable();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamp('inspected_at')->nullable();
            $table->foreignId('inspected_by')->nullable()->constrained('users')->nullOnDelete();
            $table->unsignedTinyInteger('inspection_failures')->default(0);
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['room_id', 'status']);
            $table->index(['assigned_to', 'status']);
            $table->index(['scheduled_for', 'status']);
        });

        Schema::create('maintenance_requests', function (Blueprint $table) {
            $table->id();
            $table->string('reference', 20)->unique();
            $table->foreignId('room_id')->nullable()->constrained()->nullOnDelete();
            $table->string('location', 120)->nullable(); // for non-room areas
            $table->string('title', 160);
            $table->text('description')->nullable();
            $table->string('category', 24)->default('general'); // plumbing|electrical|hvac|furniture|appliance|general
            $table->string('priority', 10)->default('normal')->index();
            $table->string('status', 16)->default('open')->index(); // open|assigned|in_progress|completed|verified|cancelled
            $table->boolean('blocks_room')->default(false);
            $table->foreignId('reported_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('housekeeping_task_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('assigned_at')->nullable();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamp('verified_at')->nullable();
            $table->foreignId('verified_by')->nullable()->constrained('users')->nullOnDelete();
            $table->text('resolution_notes')->nullable();
            $table->decimal('parts_cost', 10, 2)->default(0);
            $table->decimal('labor_cost', 10, 2)->default(0);
            $table->timestamps();
            $table->softDeletes();
            $table->index(['room_id', 'status']);
            $table->index(['assigned_to', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('maintenance_requests');
        Schema::dropIfExists('housekeeping_tasks');
    }
};
