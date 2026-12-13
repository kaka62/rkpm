<?php

declare(strict_types=1);

namespace App\Services\Construction;

use InvalidArgumentException;

final class BoqCalculationEngine
{
    private const SCALE = 4;

    /**
     * Deterministic, traceable BOQ & RAB calculation using BCMath.
     * LLMs are strictly prohibited from computing financial totals.
     *
     * @param  array{
     *   length: string|float|int,
     *   width: string|float|int,
     *   height: string|float|int,
     *   multiplier: string|float|int,
     *   unit: string,
     *   material_unit_cost: string|float|int,
     *   labor_unit_cost: string|float|int,
     *   equipment_unit_cost: string|float|int,
     *   overhead_margin_pct: string|float|int
     * }  $input
     * @return array{
     *   computed_quantity: string,
     *   base_unit_price: string,
     *   unit_price: string,
     *   subtotal: string,
     *   formula_trace: string
     * }
     */
    public function calculateWorkItem(array $input): array
    {
        $length = $this->decimal($input['length'] ?? 1);
        $width = $this->decimal($input['width'] ?? 1);
        $height = $this->decimal($input['height'] ?? 1);
        $multiplier = $this->decimal($input['multiplier'] ?? 1);

        if (bccomp($length, '0', self::SCALE) < 0 || bccomp($width, '0', self::SCALE) < 0 || bccomp($height, '0', self::SCALE) < 0) {
            throw new InvalidArgumentException('Dimensions must be non-negative.');
        }

        $lw = bcmul($length, $width, self::SCALE);
        $lwh = bcmul($lw, $height, self::SCALE);
        $quantity = bcmul($lwh, $multiplier, self::SCALE);

        $material = $this->decimal($input['material_unit_cost'] ?? 0);
        $labor = $this->decimal($input['labor_unit_cost'] ?? 0);
        $equipment = $this->decimal($input['equipment_unit_cost'] ?? 0);
        $marginPct = $this->decimal($input['overhead_margin_pct'] ?? 0);

        $baseUnitPrice = bcadd(bcadd($material, $labor, self::SCALE), $equipment, self::SCALE);
        $marginFactor = bcadd('1', bcdiv($marginPct, '100', 6), 6);
        $unitPrice = bcmul($baseUnitPrice, $marginFactor, 2);
        $subtotal = bcmul($quantity, $unitPrice, 2);

        $unit = (string) ($input['unit'] ?? 'unit');
        $trace = sprintf(
            'Qty(%s × %s × %s × %s = %s %s) × AHSP((%s + %s + %s) × %s%% margin = %s) = %s',
            $length,
            $width,
            $height,
            $multiplier,
            $quantity,
            $unit,
            $material,
            $labor,
            $equipment,
            $marginPct,
            $unitPrice,
            $subtotal
        );

        return [
            'computed_quantity' => $quantity,
            'base_unit_price' => number_format((float) $baseUnitPrice, 2, '.', ''),
            'unit_price' => $unitPrice,
            'subtotal' => $subtotal,
            'formula_trace' => $trace,
        ];
    }

    private function decimal(string|float|int $value): string
    {
        return number_format((float) $value, self::SCALE, '.', '');
    }
}
