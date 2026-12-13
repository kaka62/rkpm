<?php

declare(strict_types=1);

namespace App\Livewire;

use App\Services\Construction\BoqCalculationEngine;
use Illuminate\Support\Facades\DB;
use Livewire\Attributes\Validate;
use Livewire\Component;

final class BoqWorkspace extends Component
{
    public string $tenantId;
    public string $projectId;

    #[Validate('required|string|max:32')]
    public string $wbsCode = '02.01';

    #[Validate('required|string|max:255')]
    public string $description = '';

    #[Validate('required|numeric|min:0')]
    public float $length = 1.0;

    #[Validate('required|numeric|min:0')]
    public float $width = 1.0;

    #[Validate('required|numeric|min:0')]
    public float $height = 1.0;

    #[Validate('required|numeric|min:0')]
    public float $multiplier = 1.0;

    public string $unit = 'm3';
    public float $materialUnitCost = 0.0;
    public float $laborUnitCost = 0.0;
    public float $equipmentUnitCost = 0.0;

    public function addBoqItem(BoqCalculationEngine $engine): void
    {
        $this->validate();

        $project = DB::table('projects')
            ->where('id', $this->projectId)
            ->where('tenant_id', $this->tenantId)
            ->firstOrFail();

        $calculated = $engine->calculateWorkItem([
            'length' => $this->length,
            'width' => $this->width,
            'height' => $this->height,
            'multiplier' => $this->multiplier,
            'unit' => $this->unit,
            'material_unit_cost' => $this->materialUnitCost,
            'labor_unit_cost' => $this->laborUnitCost,
            'equipment_unit_cost' => $this->equipmentUnitCost,
            'overhead_margin_pct' => $project->overhead_margin_pct,
        ]);

        DB::table('boq_items')->insert([
            'id' => (string) str()->uuid(),
            'tenant_id' => $this->tenantId,
            'project_id' => $this->projectId,
            'wbs_code' => $this->wbsCode,
            'category' => 'Structural',
            'description' => $this->description,
            'unit' => $this->unit,
            'length' => $this->length,
            'width' => $this->width,
            'height' => $this->height,
            'multiplier' => $this->multiplier,
            'computed_quantity' => $calculated['computed_quantity'],
            'material_unit_cost' => $this->materialUnitCost,
            'labor_unit_cost' => $this->laborUnitCost,
            'equipment_unit_cost' => $this->equipmentUnitCost,
            'unit_price' => $calculated['unit_price'],
            'subtotal' => $calculated['subtotal'],
            'formula_trace' => $calculated['formula_trace'],
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->reset(['description', 'length', 'width', 'height', 'multiplier']);
        $this->dispatch('boq-recalculated');
    }
}
