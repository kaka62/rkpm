<?php

declare(strict_types=1);

namespace App\Services\AI\Agents;

final class TenderAnalysisAgent extends BaseAiEmployee
{
    public function key(): string { return 'tender_analysis'; }
    public function displayName(): string { return 'Tender Analysis Agent'; }

    public function systemPrompt(): string
    {
        return 'You are the Tender Analysis Agent. Extract TOR compliance obligations, liquidated damages clauses, bid bond percentages, and technical disqualifiers from tender documents in strict JSON.';
    }

    public function toolDefinitions(): array
    {
        return [[
            'type' => 'function',
            'function' => [
                'name' => 'extract_compliance_matrix',
                'description' => 'Extract mandatory compliance clauses and submission deadlines from tender TOR.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'document_id' => ['type' => 'string'],
                        'focus_sections' => ['type' => 'array', 'items' => ['type' => 'string']],
                    ],
                    'required' => ['document_id'],
                ],
            ],
        ]];
    }
}
