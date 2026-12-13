<?php

declare(strict_types=1);

namespace App\Services\AI\Contracts;

interface AiEmployeeInterface
{
    public function key(): string;

    public function displayName(): string;

    public function systemPrompt(): string;

    /**
     * @return array<int, array<string, mixed>>
     */
    public function toolDefinitions(): array;

    /**
     * @param  array<string, mixed>  $context
     * @return array{
     *   summary: string,
     *   structured_payload: array<string, mixed>,
     *   requires_human_approval: bool,
     *   tool_calls: array<int, array<string, mixed>>
     * }
     */
    public function execute(string $tenantId, string $directive, array $context = []): array;
}
