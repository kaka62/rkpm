import { useEffect, useState } from 'react';
import { Check, Code2, Copy, Download, FileCode2 } from 'lucide-react';
import { api } from '../lib/api.ts';

export function LaravelBlueprintView() {
  const [files, setFiles] = useState<Array<{ path: string; size: number }>>([]);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let mounted = true;
    api
      .listLaravelFiles()
      .then((res) => {
        if (!mounted) return;
        setFiles(res.files);
        if (res.files.length > 0) {
          const preferred =
            res.files.find((f) => f.path.includes('buildmind_mysql_seed.sql')) ||
            res.files.find((f) => f.path.includes('OrchestratorService.php')) ||
            res.files[0];
          setSelectedPath(preferred.path);
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedPath) return;
    let mounted = true;
    api.getLaravelFileContent(selectedPath).then((res) => {
      if (mounted) setContent(res.content);
    });
    return () => {
      mounted = false;
    };
  }, [selectedPath]);

  async function handleCopy() {
    if (!content) return;
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function handleDownload() {
    if (!content || !selectedPath) return;
    const filename = selectedPath.split('/').pop() || 'buildmind-file.txt';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">
          Cetak Biru Kode Monolit Modular Laravel 12
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Basis kode PHP 8.3, Laravel 12, Livewire 3, Filament 3, Horizon, migrasi MySQL 8, serta skema &amp; data SQL siap impor (<span className="font-mono">database/buildmind_mysql_seed.sql</span>) tersedia pada folder <span className="font-mono">laravel-ecosystem/</span>.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Code2 className="w-4 h-4 text-[#1D4ED8]" />
            <span>Berkas Repositori ({files.length})</span>
          </div>
          {loading ? (
            <div className="p-4 text-xs text-slate-500">Memuat daftar berkas...</div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
              {files.map((f) => {
                const active = f.path === selectedPath;
                return (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => setSelectedPath(f.path)}
                    className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-2 text-xs transition-colors ${
                      active ? 'bg-blue-50 text-[#1D4ED8] font-medium' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="font-mono truncate">{f.path}</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">{f.size} B</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-[#0F172A] text-slate-100 rounded-xl overflow-hidden border border-slate-800">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
            <span className="font-mono text-xs text-slate-300 truncate">
              laravel-ecosystem/{selectedPath}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-blue-700 rounded-md whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh Berkas</span>
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Tersalin' : 'Salin Kode'}</span>
              </button>
            </div>
          </div>
          <pre className="p-4 text-xs font-mono leading-relaxed overflow-x-auto max-h-[620px] text-slate-200">
            <code>{content}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
