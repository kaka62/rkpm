<?php

declare(strict_types=1);

namespace App\Services\Integrations;

use Illuminate\Support\Facades\Http;

final class N8nWebhookDispatcher
{
    public function dispatchEvent(string $tenantId, string $eventName, array $payload): array
    {
        $webhookUrl = config('services.n8n.webhook_url');
        $response = Http::timeout(10)
            ->withHeaders([
                'X-BuildMind-Tenant' => $tenantId,
                'X-BuildMind-Event' => $eventName,
            ])
            ->post($webhookUrl, [
                'event' => $eventName,
                'tenant_id' => $tenantId,
                'timestamp' => now()->toIso8601String(),
                'payload' => $payload,
            ]);

        return [
            'status' => $response->status(),
            'ok' => $response->successful(),
        ];
    }
}
