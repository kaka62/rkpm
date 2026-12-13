<?php

namespace App\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * Menyiarkan perubahan status Pegawai AI secara real-time melalui Laravel Reverb
 * ke Kantor Virtual 3D & Pusat Komando AI agar animasi avatar sesuai status sistem nyata.
 */
class AiEmployeeStatusBroadcasted implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public readonly string $tenantId,
        public readonly string $agentKey,
        public readonly string $animationState,
        public readonly string $zone,
        public readonly ?string $runId = null,
        public readonly ?string $taskTitle = null,
    ) {}

    public function broadcastOn(): array
    {
        return [
            new PrivateChannel("tenant.{$this->tenantId}.virtual-office"),
        ];
    }

    public function broadcastAs(): string
    {
        return 'ai_employee.state_changed';
    }

    public function broadcastWith(): array
    {
        return [
            'tenant_id' => $this->tenantId,
            'agent_key' => $this->agentKey,
            'animation_state' => $this->animationState,
            'zone' => $this->zone,
            'run_id' => $this->runId,
            'task_title' => $this->taskTitle,
            'emitted_at' => now()->toIso8601String(),
        ];
    }
}
