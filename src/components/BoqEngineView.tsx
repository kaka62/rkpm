import { useState, type FormEvent } from 'react';
import { Calculator, Download, Plus, Trash2 } from 'lucide-react';
import type { WorkspacePayload } from '../lib/api.ts';
import type { BoqItem } from '../shared/types.ts';

interface BoqEngineViewProps {
  workspace: WorkspacePayload;
  selectedProjectId: string;
  onSelectProject: (id: string) => void;
  onAddBoqItem: (payload: {
    projectId: string;
    wbsCode: string;
    category: BoqItem['category'];
    description: string;
    unit: BoqItem['unit'];
    length: number;
    width: number;
    height: number;
    multiplier: number;
    materialUnitCost: number;
    laborUnitCost: number;
    equipmentUnitCost: number;
  }) => Promise<void>;
  onUpdateBoqItem: (id: string, payload: { multiplier?: number; materialUnitCost?: number }) => Promise<void>;
  onDeleteBoqItem: (id: string) => Promise<void>;
}

function moneyIdr(val: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val);
}

const CATEGORY_LABELS: Record<BoqItem['category'], string> = {
  Earthwork: 'Pekerjaan Tanah',
  Structural: 'Struktur Beton & Baja',
  Architectural: 'Arsitektur & Finishing',
  MEP: 'Mekanikal & Elektrikal (MEP)',
  Sitework: 'Pekerjaan Lapangan',
};

export function BoqEngineView({
  workspace,
  selectedProjectId,
  onSelectProject,
  onAddBoqItem,
  onUpdateBoqItem,
  onDeleteBoqItem,
}: BoqEngineViewProps) {
  const [subTab, setSubTab] = useState<'boq' | 'materials'>('boq');
  const [showAdd, setShowAdd] = useState(false);
  const [selectedTraceItem, setSelectedTraceItem] = useState<BoqItem | null>(null);

  const [wbsCode, setWbsCode] = useState('02.08');
  const [category, setCategory] = useState<BoqItem['category']>('Structural');
  const [description, setDescription] = useState('');
  const [unit, setUnit] = useState<BoqItem['unit']>('m3');
  const [length, setLength] = useState(12);
  const [width, setWidth] = useState(4);
  const [height, setHeight] = useState(1.2);
  const [multiplier, setMultiplier] = useState(2);
  const [materialUnitCost, setMaterialUnitCost] = useState(1850000);
  const [laborUnitCost, setLaborUnitCost] = useState(650000);
  const [equipmentUnitCost, setEquipmentUnitCost] = useState(380000);
  const [saving, setSaving] = useState(false);

  const project = workspace.projects.find((p) => p.id === selectedProjectId) || workspace.projects[0];
  const items = project ? workspace.boqItems.filter((b) => b.projectId === project.id) : [];
  const rollup = project ? workspace.projectRollups[project.id] : undefined;
  const materials = project ? workspace.projectMaterials[project.id] || [] : [];

  async function handleAddSubmit(e: FormEvent) {
    e.preventDefault();
    if (!project) return;
    setSaving(true);
    try {
      await onAddBoqItem({
        projectId: project.id,
        wbsCode,
        category,
        description,
        unit,
        length,
        width,
        height,
        multiplier,
        materialUnitCost,
        laborUnitCost,
        equipmentUnitCost,
      });
      setShowAdd(false);
      setDescription('');
    } finally {
      setSaving(false);
    }
  }

  function exportCsv() {
    if (!project) return;
    const headers = ['WBS', 'Kategori', 'Uraian Pekerjaan', 'Satuan', 'Volume', 'Harga Satuan AHSP (IDR)', 'Subtotal (IDR)', 'Jejak Rumus'];
    const rows = items.map((i) => [
      i.wbsCode,
      CATEGORY_LABELS[i.category] || i.category,
      `"${i.description.replace(/"/g, '""')}"`,
      i.unit,
      i.computedQuantity.toFixed(4),
      i.unitPrice.toFixed(0),
      i.subtotal.toFixed(0),
      `"${i.formulaTrace.replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.code}_RAB_BOQ.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!project) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Buat proyek terlebih dahulu pada Ringkasan Eksekutif untuk menyusun RAB dan AHSP.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Mesin Perhitungan RAB, BOQ &amp; Kebutuhan Material
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Seluruh volume pekerjaan, Analisa Harga Satuan Pekerjaan (AHSP), dan rekapitulasi biaya dihitung deterministik di server dengan jejak rumus lengkap.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={project.id}
            onChange={(e) => onSelectProject(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg max-w-xs"
          >
            {workspace.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Ekspor CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Pekerjaan</span>
          </button>
        </div>
      </div>

      {/* Project Cost Rollup Strip */}
      {rollup && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Biaya Langsung Material</div>
            <div className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
              {moneyIdr(rollup.directMaterialTotal)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Biaya Langsung Upah Kerja</div>
            <div className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
              {moneyIdr(rollup.directLaborTotal)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Biaya Langsung Peralatan</div>
            <div className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
              {moneyIdr(rollup.directEquipmentTotal)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Overhead ({project.overheadMarginPct}%) + Kontingensi ({project.contingencyPct}%)</div>
            <div className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
              {moneyIdr(rollup.overheadAndMarginTotal + rollup.contingencyReserve)}
            </div>
          </div>
          <div className="bg-[#0F172A] text-white rounded-xl p-4">
            <div className="text-xs text-slate-300">Total RAB Deterministik</div>
            <div className="mt-1 font-mono text-base font-semibold text-white tabular-nums">
              {moneyIdr(rollup.grandTotal)}
            </div>
          </div>
        </div>
      )}

      {showAdd && (
        <form onSubmit={handleAddSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Item Pekerjaan RAB / AHSP Baru
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Kode WBS</label>
              <input type="text" required value={wbsCode} onChange={(e) => setWbsCode(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Kategori</label>
              <select value={category} onChange={(e) => setCategory(e.target.value as BoqItem['category'])} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="Earthwork">Pekerjaan Tanah</option>
                <option value="Structural">Struktur Beton &amp; Baja</option>
                <option value="Architectural">Arsitektur &amp; Finishing</option>
                <option value="MEP">Mekanikal &amp; Elektrikal (MEP)</option>
                <option value="Sitework">Pekerjaan Lapangan</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Uraian Pekerjaan</label>
              <input type="text" required placeholder="cth. Pengecoran Sloof Beton Bertulang K-350" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Satuan</label>
              <select value={unit} onChange={(e) => setUnit(e.target.value as BoqItem['unit'])} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="m3">m3</option>
                <option value="m2">m2</option>
                <option value="m">m</option>
                <option value="kg">kg</option>
                <option value="ton">ton</option>
                <option value="unit">unit</option>
                <option value="ls">ls</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Panjang (m)</label>
              <input type="number" step="0.01" min="0" value={length} onChange={(e) => setLength(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Lebar (m)</label>
              <input type="number" step="0.01" min="0" value={width} onChange={(e) => setWidth(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tinggi / Tebal (m)</label>
              <input type="number" step="0.01" min="0" value={height} onChange={(e) => setHeight(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Pengali (Jumlah Titik)</label>
              <input type="number" step="0.01" min="0" value={multiplier} onChange={(e) => setMultiplier(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Harga Bahan / Satuan (Rp)</label>
              <input type="number" step="1000" min="0" value={materialUnitCost} onChange={(e) => setMaterialUnitCost(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Upah Tenaga / Satuan (Rp)</label>
              <input type="number" step="1000" min="0" value={laborUnitCost} onChange={(e) => setLaborUnitCost(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Sewa Alat / Satuan (Rp)</label>
              <input type="number" step="1000" min="0" value={equipmentUnitCost} onChange={(e) => setEquipmentUnitCost(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-sm text-slate-600">Batal</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-lg">
              {saving ? 'Menghitung...' : 'Hitung & Simpan Item'}
            </button>
          </div>
        </form>
      )}

      {/* Segmented View Toggle */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setSubTab('boq')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${subTab === 'boq' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
        >
          Daftar RAB &amp; AHSP ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('materials')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${subTab === 'materials' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
        >
          Kebutuhan Material Otomatis ({materials.length})
        </button>
      </div>

      {subTab === 'boq' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">WBS</th>
                  <th className="py-3 px-4">Uraian Pekerjaan &amp; Dimensi</th>
                  <th className="py-3 px-4 text-right">Pengali</th>
                  <th className="py-3 px-4 text-right">Volume</th>
                  <th className="py-3 px-4 text-right">Harga Satuan AHSP</th>
                  <th className="py-3 px-4 text-right">Jumlah Harga</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 align-top">{item.wbsCode}</td>
                    <td className="py-3 px-4 align-top">
                      <div className="font-medium text-slate-900">{item.description}</div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {CATEGORY_LABELS[item.category]} · <span className="font-mono">{item.length}×{item.width}×{item.height} m</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right align-top">
                      <input
                        type="number"
                        step="1"
                        min="0"
                        defaultValue={item.multiplier}
                        onBlur={(e) => {
                          const val = Number(e.target.value);
                          if (!Number.isNaN(val) && val !== item.multiplier) {
                            onUpdateBoqItem(item.id, { multiplier: val });
                          }
                        }}
                        className="w-16 px-2 py-1 text-right text-xs font-mono tabular-nums border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 align-top whitespace-nowrap">
                      {item.computedQuantity.toFixed(2)} {item.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 align-top whitespace-nowrap">
                      {moneyIdr(item.unitPrice)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 align-top whitespace-nowrap">
                      {moneyIdr(item.subtotal)}
                    </td>
                    <td className="py-3 px-4 text-right align-top">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedTraceItem(item)}
                          title="Lihat jejak rumus perhitungan"
                          className="text-xs font-medium text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
                        >
                          <Calculator className="w-3.5 h-3.5" />
                          <span>Rumus</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteBoqItem(item.id)}
                          title="Hapus item pekerjaan"
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Kode</th>
                  <th className="py-3 px-4">Spesifikasi Material</th>
                  <th className="py-3 px-4 text-right">Kebutuhan Netto</th>
                  <th className="py-3 px-4 text-right">Susut / Waste %</th>
                  <th className="py-3 px-4 text-right">Volume Pengadaan Bruto</th>
                  <th className="py-3 px-4 text-right">Estimasi Anggaran Material</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {materials.map((m) => (
                  <tr key={m.materialCode} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">{m.materialCode}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{m.name}</div>
                      <div className="text-xs text-slate-500 font-mono">Sumber WBS: {m.sourceWbsCodes.join(', ')}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {m.netQuantity.toLocaleString('id-ID')} {m.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                      {m.wasteFactorPct.toFixed(1)}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      {m.grossQuantity.toLocaleString('id-ID')} {m.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {moneyIdr(m.estimatedCost)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selectedTraceItem && (
        <div className="bg-white border border-slate-300 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Jejak Audit Rumus · {selectedTraceItem.wbsCode} — {selectedTraceItem.description}
            </h3>
            <button
              type="button"
              onClick={() => setSelectedTraceItem(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              Tutup
            </button>
          </div>
          <div className="p-3 bg-slate-900 text-slate-100 rounded-lg font-mono text-xs leading-relaxed">
            {selectedTraceItem.formulaTrace}
          </div>
          <div className="text-xs text-slate-500">
            Bahan {moneyIdr(selectedTraceItem.materialUnitCost)} · Upah {moneyIdr(selectedTraceItem.laborUnitCost)} · Alat {moneyIdr(selectedTraceItem.equipmentUnitCost)} · Margin Overhead {project.overheadMarginPct}%
          </div>
        </div>
      )}
    </div>
  );
}
