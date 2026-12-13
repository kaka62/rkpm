<?php

namespace App\Events;

use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * Menyiarkan pembaruan progres lantai, status keterlambatan, dan indikator risiko K3
 * ke visualisasi Lokasi Proyek Konstruksi 3D melalui Laravel Reverb.
 */
class ProjectFloorUpdated implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public readonly string $tenantId,
        public readonly string $projectId,
        public readonly string $floorId,
        public readonly int $progressPct,
        public readonly string $status,
        public readonly string $safetyRiskLevel,
        public readonly float $projectPhysicalProgressPct,
    ) {}

    public function broadcastOn(): array
    {
        return [
            new PrivateChannel("tenant.{$this->tenantId}.projects.{$this->projectId}"),
        ];
    }

    public function broadcastAs(): string
    {
        return 'project.floor_updated';
    }
}
