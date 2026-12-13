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
     * Pengambilan konteks RAG terisolasi per-tenant menggunakan MySQL FULLTEXT + cosine similarity JSON embedding.
     *
     * @return array<int, array<string, mixed>>
     */
    protected function retrieveTenantRagContext(string $tenantId, string $query): array
    {
        $queryEmbedding = OpenAI::embeddings()->create([
            'model' => 'text-embedding-3-small',
            'input' => $query,
        ])->embeddings[0]->embedding;

        $rows = DB::select(
            'SELECT id, document_id, content, embedding FROM document_chunks WHERE tenant_id = ? LIMIT 150',
            [$tenantId]
        );

        $scored = [];
        foreach ($rows as $row) {
            $vec = is_string($row->embedding) ? json_decode($row->embedding, true) : null;
            $score = is_array($vec) ? $this->cosineSimilarity($queryEmbedding, $vec) : 0.0;
            $scored[] = [
                'id' => $row->id,
                'document_id' => $row->document_id,
                'content' => $row->content,
                'score' => $score,
            ];
        }

        usort($scored, static fn (array $a, array $b): int => $b['score'] <=> $a['score']);

        return array_slice($scored, 0, 4);
    }

    /**
     * @param array<int, float> $a
     * @param array<int, float> $b
     */
    private function cosineSimilarity(array $a, array $b): float
    {
        $len = min(count($a), count($b));
        if ($len === 0) {
            return 0.0;
        }
        $dot = 0.0;
        $normA = 0.0;
        $normB = 0.0;
        for ($i = 0; $i < $len; $i++) {
            $dot += $a[$i] * $b[$i];
            $normA += $a[$i] * $a[$i];
            $normB += $b[$i] * $b[$i];
        }
        $denom = sqrt($normA) * sqrt($normB);

        return $denom > 0.0 ? $dot / $denom : 0.0;
    }
}
