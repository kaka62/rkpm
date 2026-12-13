<?php

declare(strict_types=1);

namespace App\Services\AI;

use App\Jobs\ExecuteAiAgentJob;
use App\Services\AI\Contracts\AiEmployeeInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

final class OrchestratorService
{
    /** @var array<string, AiEmployeeInterface> */
    private array $agents = [];

    /**
     * @param  iterable<AiEmployeeInterface>  $employees
     */
    public function __construct(iterable $employees)
    {
        foreach ($employees as $employee) {
            $this->agents[$employee->key()] = $employee;
        }
    }

    public function dispatchTask(
        string $tenantId,
        string $agentKey,
        string $directive,
        ?string $projectId = null,
        array $context = []
    ): string {
        if (! isset($this->agents[$agentKey])) {
            throw new InvalidArgumentException("Unknown AI Employee: {$agentKey}");
        }

        $runId = (string) Str::uuid();

        DB::table('ai_agent_runs')->insert([
            'id' => $runId,
            'tenant_id' => $tenantId,
            'project_id' => $projectId,
            'agent_key' => $agentKey,
            'status' => 'queued',
            'directive' => $directive,
            'requires_approval' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        ExecuteAiAgentJob::dispatch($runId, $tenantId, $agentKey, $directive, $context)
            ->onQueue('ai-orchestrator');

        return $runId;
    }

    public function resolveAgent(string $agentKey): AiEmployeeInterface
    {
        return $this->agents[$agentKey]
            ?? throw new InvalidArgumentException("Unknown AI Employee: {$agentKey}");
    }

    public function approveRun(string $tenantId, string $runId, int $approverId): void
    {
        DB::transaction(function () use ($tenantId, $runId, $approverId): void {
            DB::table('ai_agent_runs')
                ->where('id', $runId)
                ->where('tenant_id', $tenantId)
                ->update([
                    'status' => 'approved',
                    'approved_by' => $approverId,
                    'approved_at' => now(),
                    'updated_at' => now(),
                ]);

            DB::table('audit_logs')->insert([
                'tenant_id' => $tenantId,
                'actor_id' => $approverId,
                'action' => 'ai_run.approved',
                'subject_type' => 'ai_agent_run',
                'subject_id' => $runId,
                'metadata' => json_encode(['decision' => 'approved']),
                'created_at' => now(),
            ]);
        });
    }
}
