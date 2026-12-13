<?php

declare(strict_types=1);

namespace App\Services\AI\Agents;

use App\Services\AI\Contracts\AiEmployeeInterface;
use Illuminate\Support\Facades\DB;
use OpenAI\Laravel\Facades\OpenAI;

abstract class BaseAiEmployee implements AiEmployeeInterface
{
    public function execute(string $tenantId, string $directive, array $context = []): array
    {
        $ragSnippets = $this->retrieveTenantRagContext($tenantId, $directive);

        $response = OpenAI::chat()->create([
            'model' => $context['model'] ?? 'gpt-4.1',
            'response_format' => ['type' => 'json_object'],
            'messages' => [
                ['role' => 'system', 'content' => $this->systemPrompt()],
                ['role' => 'user', 'content' => json_encode([
                    'directive' => $directive,
                    'rag_context' => $ragSnippets,
                    'project_context' => $context,
                ], JSON_THROW_ON_ERROR)],
            ],
            'tools' => $this->toolDefinitions(),
        ]);

        $content = $response->choices[0]->message->content ?? '{}';
        $decoded = json_decode($content, true) ?: [];

        return [
            'summary' => (string) ($decoded['summary'] ?? 'Execution completed.'),
            'structured_payload' => $decoded,
            'requires_human_approval' => true,
            'tool_calls' => $response->choices[0]->message->toolCalls ?? [],
        ];
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    protected function retrieveTenantRagContext(string $tenantId, string $query): array
    {
        $embedding = OpenAI::embeddings()->create([
            'model' => 'text-embedding-3-small',
            'input' => $query,
        ])->embeddings[0]->embedding;

        $vectorLiteral = '[' . implode(',', $embedding) . ']';

        return DB::select(
            'SELECT id, document_id, content FROM document_chunks WHERE tenant_id = ? ORDER BY embedding <=> ?::vector LIMIT 4',
            [$tenantId, $vectorLiteral]
        );
    }
}
