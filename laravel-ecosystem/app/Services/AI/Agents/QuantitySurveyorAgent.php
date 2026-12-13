<?php

declare(strict_types=1);

namespace App\Services\AI\Agents;

final class QuantitySurveyorAgent extends BaseAiEmployee
{
    public function key(): string { return 'quantity_surveyor'; }
    public function displayName(): string { return 'Quantity Surveyor Agent'; }

    public function systemPrompt(): string
    {
        return 'You are the Quantity Surveyor Agent. Extract structural dimensions, WBS codes, and unit assumptions from drawings/IFC metadata. NEVER compute final currency totals; pass dimensions to BoqCalculationEngine.';
    }

    public function toolDefinitions(): array
    {
        return [[
            'type' => 'function',
            'function' => [
                'name' => 'dispatch_deterministic_boq',
                'description' => 'Send extracted item dimensions to BoqCalculationEngine for deterministic BCMath calculation.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'wbs_code' => ['type' => 'string'],
                        'length' => ['type' => 'number'],
                        'width' => ['type' => 'number'],
                        'height' => ['type' => 'number'],
                        'multiplier' => ['type' => 'number'],
                        'unit' => ['type' => 'string'],
                    ],
                    'required' => ['wbs_code', 'length', 'width', 'height', 'unit'],
                ],
            ],
        ]];
    }
}
