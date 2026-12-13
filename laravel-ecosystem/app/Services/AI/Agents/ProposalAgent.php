<?php

declare(strict_types=1);

namespace App\Services\AI\Agents;

final class ProposalAgent extends BaseAiEmployee
{
    public function key(): string { return 'proposal'; }
    public function displayName(): string { return 'Proposal Agent'; }

    public function systemPrompt(): string
    {
        return 'You are the Proposal Agent. Draft construction execution methodologies, site logistics narratives, and executive bid summaries grounded strictly in verified BOQ and WBS records.';
    }

    public function toolDefinitions(): array
    {
        return [[
            'type' => 'function',
            'function' => [
                'name' => 'compile_technical_methodology',
                'description' => 'Compile technical construction sequence from approved project WBS and specifications.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'project_id' => ['type' => 'string'],
                        'phases' => ['type' => 'array', 'items' => ['type' => 'string']],
                    ],
                    'required' => ['project_id'],
                ],
            ],
        ]];
    }
}
