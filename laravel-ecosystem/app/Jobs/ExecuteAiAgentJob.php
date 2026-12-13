<?php

declare(strict_types=1);

namespace App\Jobs;

use App\Services\AI\OrchestratorService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;
use Throwable;

final class ExecuteAiAgentJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;
    public int $timeout = 120;

    public function __construct(
        public readonly string $runId,
        public readonly string $tenantId,
        public readonly string $agentKey,
        public readonly string $directive,
        public readonly array $context = [],
    ) {}

    public function handle(OrchestratorService $orchestrator): void
    {
        DB::table('ai_agent_runs')
            ->where('id', $this->runId)
            ->where('tenant_id', $this->tenantId)
            ->update(['status' => 'processing', 'updated_at' => now()]);

        $agent = $orchestrator->resolveAgent($this->agentKey);
        $result = $agent->execute($this->tenantId, $this->directive, $this->context);

        DB::table('ai_agent_runs')
            ->where('id', $this->runId)
            ->where('tenant_id', $this->tenantId)
            ->update([
                'status' => $result['requires_human_approval'] ? 'awaiting_approval' : 'completed',
                'tool_calls' => json_encode($result['tool_calls'], JSON_THROW_ON_ERROR),
                'structured_output' => json_encode($result['structured_payload'], JSON_THROW_ON_ERROR),
                'updated_at' => now(),
            ]);
    }

    public function failed(Throwable $exception): void
    {
        DB::table('ai_agent_runs')
            ->where('id', $this->runId)
            ->where('tenant_id', $this->tenantId)
            ->update([
                'status' => 'failed',
                'structured_output' => json_encode(['error' => $exception->getMessage()]),
                'updated_at' => now(),
            ]);
    }
}
