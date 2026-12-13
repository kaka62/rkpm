import { useState, type FormEvent } from 'react';
import { FileText, Plus, Search } from 'lucide-react';
import type { WorkspacePayload } from '../lib/api.ts';
import type { VaultDocument } from '../shared/types.ts';

interface DocumentVaultViewProps {
  workspace: WorkspacePayload;
  onAddDocument: (payload: {
    title: string;
    docType: VaultDocument['docType'];
    projectId: string | null;
    content: string;
  }) => Promise<void>;
  onSearchDocuments: (query: string) => Promise<
    Array<{ documentTitle: string; chunkIndex: number; score: number; content: string }>
  >;
}

const DOC_TYPE_LABELS: Record<VaultDocument['docType'], string> = {
  'Tender TOR': 'Dokumen RKS / TOR Lelang',
  'Geotech Report': 'Laporan Geoteknik / Sondir',
  'Structural Spec': 'Spesifikasi Teknis Struktur',
  'Vendor Quote': 'Penawaran Harga Vendor',
  'HSE Log': 'Catatan Mutu & K3',
  'BIM Manifest': 'Manifes Model BIM / IFC',
};

export function DocumentVaultView({
  workspace,
  onAddDocument,
  onSearchDocuments,
}: DocumentVaultViewProps) {
  const [title, setTitle] = useState('');
  const [docType, setDocType] = useState<VaultDocument['docType']>('Tender TOR');
  const [projectId, setProjectId] = useState<string>(workspace.projects[0]?.id || '');
  const [content, setContent] = useState('');
  const [uploading, setUploading] = useState(false);

  const [query, setQuery] = useState('beton tahan sulfat lempung lunak tanjung perak');
  const [matches, setMatches] = useState<
    Array<{ documentTitle: string; chunkIndex: number; score: number; content: string }>
  >([]);
  const [searching, setSearching] = useState(false);

  async function handleIngest(e: FormEvent) {
    e.preventDefault();
    setUploading(true);
    try {
      await onAddDocument({
        title,
        docType,
        projectId: projectId || null,
        content,
      });
      setTitle('');
      setContent('');
    } finally {
      setUploading(false);
    }
  }

  async function handleSearch(e: FormEvent) {
    e.preventDefault();
    setSearching(true);
    try {
      const found = await onSearchDocuments(query);
      setMatches(found);
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">
          Brankas Dokumen Aman &amp; Indeks Vektor RAG
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Dokumen proyek terisolasi per perusahaan, dipecah menjadi potongan teks, diverifikasi SHA-256, dan diindeks vektor untuk pencarian agen AI.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          {/* Vector Similarity Search */}
          <form onSubmit={handleSearch} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-[#1D4ED8]" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Uji Pencarian Vektor RAG Perusahaan
              </h2>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari klausul RKS, mutu beton K-350, penawaran vendor..."
                className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={searching}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
              >
                {searching ? 'Mencari...' : 'Cari Vektor'}
              </button>
            </div>
            {matches.length > 0 && (
              <div className="space-y-2 pt-2">
                {matches.map((m, idx) => (
                  <div key={idx} className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-medium text-slate-800">{m.documentTitle} · Potongan #{m.chunkIndex}</span>
                      <span className="font-mono text-[#1D4ED8]">cosinus {m.score}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-700 leading-relaxed">{m.content}</p>
                  </div>
                ))}
              </div>
            )}
          </form>

          {/* Indexed Documents Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Repositori Terindeks ({workspace.documents.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-200">
              {workspace.documents.map((doc) => (
                <div key={doc.id} className="px-6 py-4 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <FileText className="w-4 h-4 text-slate-500 mt-1 shrink-0" />
                    <div>
                      <div className="text-sm font-medium text-slate-900">{doc.title}</div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {DOC_TYPE_LABELS[doc.docType] || doc.docType} · <span className="font-mono">{doc.chunkCount} potongan</span> · {doc.uploadedBy}
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-slate-400">
                        SHA-256: {doc.checksumSha256.slice(0, 24)}...
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Ingest Document */}
        <form onSubmit={handleIngest} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit">
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#1D4ED8]" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Indeks Dokumen Konstruksi Baru
            </h2>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Judul Dokumen</label>
            <input
              type="text"
              required
              placeholder="cth. Adendum 03 — Spesifikasi Tiang Pancang Pelabuhan"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Jenis Dokumen</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as VaultDocument['docType'])}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="Tender TOR">Dokumen RKS / TOR</option>
                <option value="Geotech Report">Laporan Geoteknik</option>
                <option value="Structural Spec">Spesifikasi Struktur</option>
                <option value="Vendor Quote">Penawaran Vendor</option>
                <option value="HSE Log">Catatan K3 / HSE</option>
                <option value="BIM Manifest">Manifes BIM / IFC</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tautan Proyek</label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="">Seluruh Perusahaan</option>
                {workspace.projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.code}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Isi Teks Dokumen</label>
            <textarea
              rows={6}
              required
              minLength={20}
              placeholder="Tempelkan klausul RKS, penawaran harga material, atau hasil OCR untuk diindeks ke vektor..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={uploading}
            className="w-full py-2.5 px-4 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-lg"
          >
            {uploading ? 'Memecah & Mengindeks...' : 'Indeks Dokumen'}
          </button>
        </form>
      </div>
    </div>
  );
}
