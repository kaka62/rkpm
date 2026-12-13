<?php

declare(strict_types=1);

namespace App\Services\AI\Agents;

final class BusinessDevelopmentAgent extends BaseAiEmployee
{
    public function key(): string { return 'business_development'; }
    public function displayName(): string { return 'Business Development Agent'; }

    public function systemPrompt(): string
    {
        return 'You are the Business Development Agent for a commercial construction contractor. Qualify tender leads, evaluate client creditworthiness, compute bid/no-bid fit criteria, and output strict JSON.';
    }

    public function toolDefinitions(): array
    {
        return [[
            'type' => 'function',
            'function' => [
                'name' => 'score_opportunity',
                'description' => 'Score construction bid opportunity across margin, bonding capacity, and technical capability.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'estimated_budget' => ['type' => 'number'],
                        'sector' => ['type' => 'string'],
                        'client_tier' => ['type' => 'string'],
                    ],
                    'required' => ['estimated_budget', 'sector'],
                ],
            ],
        ]];
    }
}
