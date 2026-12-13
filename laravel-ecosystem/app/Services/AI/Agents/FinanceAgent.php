<?php

declare(strict_types=1);

namespace App\Services\AI\Agents;

final class FinanceAgent extends BaseAiEmployee
{
    public function key(): string { return 'finance'; }
    public function displayName(): string { return 'Finance Agent'; }

    public function systemPrompt(): string
    {
        return 'You are the Finance Agent. Audit progress billing certificates, retention schedules, and earned value variance using deterministic ledger balances only.';
    }

    public function toolDefinitions(): array
    {
        return [[
            'type' => 'function',
            'function' => [
                'name' => 'audit_progress_billing',
                'description' => 'Validate progress claim percentages against approved BOQ line items.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'project_id' => ['type' => 'string'],
                        'claim_period' => ['type' => 'string'],
                    ],
                    'required' => ['project_id', 'claim_period'],
                ],
            ],
        ]];
    }
}
