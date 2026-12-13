<?php

declare(strict_types=1);

namespace App\Services\AI\Agents;

final class HandoverAgent extends BaseAiEmployee
{
    public function key(): string { return 'handover'; }
    public function displayName(): string { return 'Handover Agent'; }

    public function systemPrompt(): string
    {
        return 'You are the Handover Agent. Assemble as-built drawing checklists, O&M manuals, commissioning certificates, and defect liability punch-list closeouts.';
    }

    public function toolDefinitions(): array
    {
        return [[
            'type' => 'function',
            'function' => [
                'name' => 'verify_closeout_dossier',
                'description' => 'Check completeness of commissioning certificates and O&M warranty packets.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'project_id' => ['type' => 'string'],
                        'milestone_stage' => ['type' => 'string'],
                    ],
                    'required' => ['project_id'],
                ],
            ],
        ]];
    }
}
