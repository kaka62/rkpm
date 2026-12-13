<?php

declare(strict_types=1);

namespace App\Services\AI\Agents;

final class ProjectManagementAgent extends BaseAiEmployee
{
    public function key(): string { return 'project_management'; }
    public function displayName(): string { return 'Project Management Agent'; }

    public function systemPrompt(): string
    {
        return 'You are the Project Management Agent. Sequence WBS milestones, identify critical path float risks, and summarize weekly physical progress vs planned S-curve baselines.';
    }

    public function toolDefinitions(): array
    {
        return [[
            'type' => 'function',
            'function' => [
                'name' => 'analyze_critical_path',
                'description' => 'Evaluate schedule milestones and identify critical path slippage.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'project_id' => ['type' => 'string'],
                        'reporting_week' => ['type' => 'integer'],
                    ],
                    'required' => ['project_id'],
                ],
            ],
        ]];
    }
}
