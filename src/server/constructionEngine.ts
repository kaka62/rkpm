import type { BoqItem, MaterialRequirement, ProjectFinancialRollup } from '../shared/types.ts';

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export interface BoqCalculationInput {
  length: number;
  width: number;
  height: number;
  multiplier: number;
  unit: BoqItem['unit'];
  materialUnitCost: number;
  laborUnitCost: number;
  equipmentUnitCost: number;
  overheadMarginPct: number;
}

export interface BoqCalculationResult {
  computedQuantity: number;
  baseUnitPrice: number;
  unitPrice: number;
  subtotal: number;
  formulaTrace: string;
}

function fmtIdr(value: number): string {
  return `Rp ${Math.round(value).toLocaleString('id-ID')}`;
}

/**
 * Mesin Perhitungan Konstruksi Deterministik & Terlacak (RAB / BOQ / AHSP).
 * LLM dilarang keras melakukan perhitungan aritmetika atau mengarang angka biaya.
 */
export function calculateBoqWorkItem(input: BoqCalculationInput): BoqCalculationResult {
  const length = Math.max(0, Number(input.length) || 0);
  const width = Math.max(0, Number(input.width) || 0);
  const height = Math.max(0, Number(input.height) || 0);
  const multiplier = Math.max(0, Number(input.multiplier) || 0);

  const computedQuantity = roundTo(length * width * height * multiplier, 4);

  const material = Math.max(0, Number(input.materialUnitCost) || 0);
  const labor = Math.max(0, Number(input.laborUnitCost) || 0);
  const equipment = Math.max(0, Number(input.equipmentUnitCost) || 0);
  const marginPct = Math.max(0, Number(input.overheadMarginPct) || 0);

  const baseUnitPrice = roundTo(material + labor + equipment, 2);
  const marginFactor = 1 + marginPct / 100;
  const unitPrice = roundTo(baseUnitPrice * marginFactor, 2);
  const subtotal = roundTo(computedQuantity * unitPrice, 2);

  const formulaTrace =
    `Vol(${length.toFixed(2)} × ${width.toFixed(2)} × ${height.toFixed(2)} × ${multiplier.toFixed(2)} = ${computedQuantity.toFixed(4)} ${input.unit}) ` +
    `× AHSP((${fmtIdr(material)} + ${fmtIdr(labor)} + ${fmtIdr(equipment)}) × (1 + ${marginPct.toFixed(2)}%) = ${fmtIdr(unitPrice)}) ` +
    `= ${fmtIdr(subtotal)}`;

  return {
    computedQuantity,
    baseUnitPrice,
    unitPrice,
    subtotal,
    formulaTrace,
  };
}

export function computeProjectRollup(
  items: BoqItem[],
  overheadMarginPct: number,
  contingencyPct: number,
): ProjectFinancialRollup {
  let directMaterialTotal = 0;
  let directLaborTotal = 0;
  let directEquipmentTotal = 0;
  let contractWithMargin = 0;

  for (const item of items) {
    directMaterialTotal += item.computedQuantity * item.materialUnitCost;
    directLaborTotal += item.computedQuantity * item.laborUnitCost;
    directEquipmentTotal += item.computedQuantity * item.equipmentUnitCost;
    contractWithMargin += item.subtotal;
  }

  directMaterialTotal = roundTo(directMaterialTotal, 2);
  directLaborTotal = roundTo(directLaborTotal, 2);
  directEquipmentTotal = roundTo(directEquipmentTotal, 2);
  const directCostTotal = roundTo(directMaterialTotal + directLaborTotal + directEquipmentTotal, 2);
  const overheadAndMarginTotal = roundTo(
    Math.max(0, contractWithMargin - directCostTotal) || directCostTotal * (overheadMarginPct / 100),
    2,
  );
  const contingencyReserve = roundTo((directCostTotal + overheadAndMarginTotal) * (contingencyPct / 100), 2);
  const grandTotal = roundTo(directCostTotal + overheadAndMarginTotal + contingencyReserve, 2);

  return {
    directMaterialTotal,
    directLaborTotal,
    directEquipmentTotal,
    directCostTotal,
    overheadAndMarginTotal,
    contingencyReserve,
    grandTotal,
    itemCount: items.length,
  };
}

/**
 * Ekstraksi Kebutuhan Material Deterministik dari item pekerjaan RAB/BOQ (satuan & harga Indonesia).
 */
export function explodeMaterialRequirements(items: BoqItem[]): MaterialRequirement[] {
  const buckets = new Map<string, MaterialRequirement>();

  const addMaterial = (
    materialCode: string,
    name: string,
    unit: string,
    netQty: number,
    wasteFactorPct: number,
    unitCostIdr: number,
    wbsCode: string,
  ) => {
    if (netQty <= 0) return;
    const existing = buckets.get(materialCode);
    const grossQty = roundTo(netQty * (1 + wasteFactorPct / 100), 2);
    if (existing) {
      existing.netQuantity = roundTo(existing.netQuantity + netQty, 2);
      existing.grossQuantity = roundTo(existing.netQuantity * (1 + existing.wasteFactorPct / 100), 2);
      existing.estimatedCost = roundTo(existing.grossQuantity * unitCostIdr, 2);
      if (!existing.sourceWbsCodes.includes(wbsCode)) {
        existing.sourceWbsCodes.push(wbsCode);
      }
    } else {
      buckets.set(materialCode, {
        materialCode,
        name,
        unit,
        netQuantity: roundTo(netQty, 2),
        wasteFactorPct,
        grossQuantity: grossQty,
        estimatedCost: roundTo(grossQty * unitCostIdr, 2),
        sourceWbsCodes: [wbsCode],
      });
    }
  };

  for (const item of items) {
    const desc = item.description.toLowerCase();
    if (item.category === 'Structural' && item.unit === 'm3') {
      addMaterial('MAT-BTN-K350', 'Beton Ready-Mix K-350 / fc 30 MPa', 'm3', item.computedQuantity, 3.5, 1280000, item.wbsCode);
      addMaterial('MAT-BSI-BJTD40', 'Besi Beton Ulir SNI BJTD-40', 'kg', item.computedQuantity * 115, 5.0, 15800, item.wbsCode);
      addMaterial('MAT-BKS-PLY18', 'Bekisting Multiplek Phenolic Film (18mm)', 'm2', item.computedQuantity * 4.2, 8.0, 195000, item.wbsCode);
    } else if (item.category === 'Architectural' || desc.includes('pasangan') || desc.includes('dinding')) {
      addMaterial('MAT-SMN-PCC', 'Semen Portland Komposit PCC (Zak 50kg)', 'zak', item.computedQuantity * 0.35, 4.0, 68000, item.wbsCode);
      addMaterial('MAT-PSR-CUCI', 'Pasir Pasang Cuci Kualitas Cor', 'm3', item.computedQuantity * 0.05, 6.0, 340000, item.wbsCode);
    } else if (item.category === 'Earthwork') {
      addMaterial('MAT-AGR-KLSA', 'Lapis Pondasi Agregat Batu Pecah Kelas A', 'm3', item.computedQuantity * 0.45, 5.0, 395000, item.wbsCode);
    } else if (item.category === 'MEP') {
      addMaterial('MAT-HDPE-CND', 'Pipa Conduit HDPE & Cable Tray Heavy-Duty', 'm', item.computedQuantity * 1.2, 4.0, 215000, item.wbsCode);
    } else {
      addMaterial('MAT-BANTU-UMM', 'Material Bantu & Fastener Lapangan', 'lot', Math.max(1, item.computedQuantity * 0.1), 5.0, 550000, item.wbsCode);
    }
  }

  return Array.from(buckets.values()).sort((a, b) => b.estimatedCost - a.estimatedCost);
}
