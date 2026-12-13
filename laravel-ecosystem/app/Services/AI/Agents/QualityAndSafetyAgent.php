<?php

declare(strict_types=1);

namespace App\Services\AI\Agents;

final class QualityAndSafetyAgent extends BaseAiEmployee
{
    public function key(): string { return 'quality_safety'; }
    public function displayName(): string { return 'Quality and Safety Agent'; }

    public function systemPrompt(): string
    {
        return 'You are the Quality and Safety (QA/QC & HSE) Agent. Evaluate Inspection and Test Plans (ITP), concrete slump/cylinder test logs, and site PPE computer-vision detections.';
    }

    public function toolDefinitions(): array
    {
        return [[
            'type' => 'function',
            'function' => [
                'name' => 'issue_ncr_capa',
                'description' => 'Draft Non-Conformance Report and Corrective Action plan for failed quality or safety checks.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'project_id' => ['type' => 'string'],
                        'severity' => ['type' => 'string'],
                        'finding' => ['type' => 'string'],
                    ],
                    'required' => ['project_id', 'severity', 'finding'],
                ],
            ],
        ]];
    }
}
