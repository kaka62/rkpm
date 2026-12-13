<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('project_site_floors', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->cascadeOnDelete();
            $table->integer('level_number');
            $table->string('label');
            $table->string('structural_type');
            $table->integer('progress_pct')->default(0);
            $table->string('status')->default('planned');
            $table->text('delay_reason')->nullable();
            $table->string('safety_risk_level')->default('normal');
            $table->text('safety_note')->nullable();
            $table->integer('material_readiness_pct')->default(100);
            $table->integer('active_crew_count')->default(0);
            $table->string('milestone_name');
            $table->timestamps();
            $table->index(['tenant_id', 'project_id']);
        });

        Schema::create('virtual_meetings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('project_id')->nullable()->constrained('projects')->nullOnDelete();
            $table->boolean('active')->default(false);
            $table->string('topic');
            $table->json('participant_keys')->nullable();
            $table->string('presenter_key')->nullable();
            $table->text('briefing_summary')->nullable();
            $table->timestamp('started_at')->nullable();
            $table->timestamps();
        });

        Schema::create('agent_chats', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('project_id')->nullable()->constrained('projects')->nullOnDelete();
            $table->string('agent_key');
            $table->string('sender');
            $table->string('sender_name');
            $table->text('message_text');
            $table->timestamps();
            $table->index(['tenant_id', 'agent_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('agent_chats');
        Schema::dropIfExists('virtual_meetings');
        Schema::dropIfExists('project_site_floors');
    }
};
