<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        DB::statement('CREATE EXTENSION IF NOT EXISTS vector');

        Schema::create('tenants', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('name');
            $table->string('slug')->unique();
            $table->string('subscription_tier')->default('growth');
            $table->integer('monthly_ai_quota')->default(500);
            $table->jsonb('ai_config')->default('{}');
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('projects', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('code');
            $table->string('name');
            $table->string('client_name');
            $table->string('status')->default('tendering');
            $table->decimal('contract_value', 18, 2)->default(0);
            $table->decimal('overhead_margin_pct', 5, 2)->default(12.50);
            $table->string('currency', 3)->default('USD');
            $table->timestamps();
            $table->unique(['tenant_id', 'code']);
        });

        Schema::create('boq_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->cascadeOnDelete();
            $table->string('wbs_code');
            $table->string('category');
            $table->string('description');
            $table->string('unit', 24);
            $table->decimal('length', 12, 4)->default(1);
            $table->decimal('width', 12, 4)->default(1);
            $table->decimal('height', 12, 4)->default(1);
            $table->decimal('multiplier', 12, 4)->default(1);
            $table->decimal('computed_quantity', 16, 4);
            $table->decimal('material_unit_cost', 16, 2)->default(0);
            $table->decimal('labor_unit_cost', 16, 2)->default(0);
            $table->decimal('equipment_unit_cost', 16, 2)->default(0);
            $table->decimal('unit_price', 16, 2);
            $table->decimal('subtotal', 18, 2);
            $table->text('formula_trace');
            $table->timestamps();
            $table->index(['tenant_id', 'project_id']);
        });

        Schema::create('documents', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('project_id')->nullable()->constrained('projects')->nullOnDelete();
            $table->string('title');
            $table->string('doc_type');
            $table->string('storage_disk')->default('s3');
            $table->string('storage_path');
            $table->string('checksum_sha256', 64);
            $table->timestamps();
        });

        Schema::create('document_chunks', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('document_id')->constrained('documents')->cascadeOnDelete();
            $table->integer('chunk_index');
            $table->text('content');
            $table->timestamps();
        });

        DB::statement('ALTER TABLE document_chunks ADD COLUMN embedding vector(1536)');
        DB::statement('CREATE INDEX document_chunks_embedding_hnsw ON document_chunks USING hnsw (embedding vector_cosine_ops)');

        Schema::create('ai_agent_runs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('project_id')->nullable()->constrained('projects')->nullOnDelete();
            $table->string('agent_key');
            $table->string('status')->default('queued');
            $table->text('directive');
            $table->jsonb('tool_calls')->default('[]');
            $table->jsonb('structured_output')->nullable();
            $table->boolean('requires_approval')->default(true);
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('approved_at')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'status']);
        });

        Schema::create('audit_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignId('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('action');
            $table->string('subject_type');
            $table->string('subject_id');
            $table->jsonb('metadata')->default('{}');
            $table->timestamp('created_at')->useCurrent();
            $table->index(['tenant_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('audit_logs');
        Schema::dropIfExists('ai_agent_runs');
        Schema::dropIfExists('document_chunks');
        Schema::dropIfExists('documents');
        Schema::dropIfExists('boq_items');
        Schema::dropIfExists('projects');
        Schema::dropIfExists('tenants');
    }
};
