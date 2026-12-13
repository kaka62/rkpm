<?php

declare(strict_types=1);

namespace App\Services\AI\Agents;

final class ProcurementAgent extends BaseAiEmployee
{
    public function key(): string { return 'procurement'; }
    public function displayName(): string { return 'Procurement Agent'; }

    public function systemPrompt(): string
    {
        return 'You are the Procurement Agent. Group material requirements into RFQ packages, compare vendor lead times and unit pricing, and flag long-lead equipment bottlenecks.';
    }

    public function toolDefinitions(): array
    {
        return [[
            'type' => 'function',
            'function' => [
                'name' => 'generate_rfq_package',
                'description' => 'Generate structured RFQ line items from deterministic material explosion totals.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'project_id' => ['type' => 'string'],
                        'material_category' => ['type' => 'string'],
                    ],
                    'required' => ['project_id', 'material_category'],
                ],
            ],
        ]];
    }
}
