import { useState, type FormEvent } from 'react';
import { Building2, Lock, ShieldCheck } from 'lucide-react';
import { api, setAuthToken, type AuthUser } from '../lib/api.ts';

interface AuthGateProps {
  claimed: boolean;
  adminEmailHint: string | null;
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthGate({ claimed, adminEmailHint, onAuthenticated }: AuthGateProps) {
  const [name, setName] = useState('Ir. Hendra Wijaya, MT');
  const [email, setEmail] = useState(adminEmailHint || 'admin@buildmind.id');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = claimed
        ? await api.login({ email, password })
        : await api.claimAdmin({ name, email, password });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Autentikasi gagal.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="lg:col-span-5 bg-[#0F172A] text-white p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5 text-white font-display text-lg font-semibold tracking-tight">
              <Building2 className="w-5 h-5 text-blue-400" />
              <span>BuildMind</span>
            </div>
            <h1 className="mt-6 font-display text-2xl font-semibold leading-snug text-white">
              Ekosistem Operasional Konstruksi &amp; Tenaga Kerja AI
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Platform kendali proyek multi-tenant di Indonesia yang memadukan sembilan agen AI spesialis, pencarian dokumen terisolasi perusahaan, dan mesin perhitungan RAB/AHSP deterministik.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-800 space-y-2.5 text-xs text-slate-300">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
              <span>Isolasi data antar-perusahaan &amp; log audit permanen</span>
            </div>
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-blue-400 shrink-0" />
              <span>Perhitungan RAB deterministik terpisah dari model AI</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 p-8 flex flex-col justify-center">
          <div className="text-xs font-medium text-slate-500">
            {claimed ? 'Akses Eksekutif' : 'Inisialisasi Ruang Kerja Awal'}
          </div>
          <h2 className="mt-1 font-display text-xl font-semibold text-slate-900">
            {claimed ? 'Masuk ke BuildMind' : 'Klaim Akun Administrator Eksekutif'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            {claimed
              ? 'Masukkan kredensial administrator Anda untuk membuka proyek, kendali RAB, dan orkestrasi AI.'
              : 'Tetapkan kata sandi administrator ruang kerja satu kali untuk mengaktifkan data proyek konstruksi Indonesia dan rute API terproteksi.'}
          </p>

          {error && (
            <div className="mt-4 px-3.5 py-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {!claimed && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nama Eksekutif
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Email Administrator
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {claimed ? 'Kata Sandi' : 'Buat Kata Sandi Administrator (minimal 6 karakter)'}
              </label>
              <input
                type="password"
                required
                minLength={6}
                placeholder={claimed ? 'Masukkan kata sandi' : 'Buat kata sandi yang aman'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-[#1D4ED8] hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
            >
              {submitting
                ? 'Memverifikasi...'
                : claimed
                  ? 'Masuk'
                  : 'Aktifkan Ruang Kerja BuildMind'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
