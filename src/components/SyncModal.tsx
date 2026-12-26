import { useRef, useState } from 'react';
import { Cloud, Download, Lock, LogOut, RefreshCw, Upload, X } from 'lucide-react';
import { hasEnvSupabaseConfig } from '../storage';
import type { SupabaseConfig, SyncStatus } from '../types';

interface SyncModalProps {
  open: boolean;
  status: SyncStatus;
  userEmail: string | null;
  config: SupabaseConfig | null;
  onClose: () => void;
  onSaveConfig: (cfg: SupabaseConfig | null) => void;
  onSignIn: (email: string, password: string) => Promise<string | null>;
  onSignOut: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (rawText: string) => boolean;
}

export function SyncModal({
  open,
  status,
  userEmail,
  config,
  onClose,
  onSaveConfig,
  onSignIn,
  onSignOut,
  onSyncNow,
  onExportBackup,
  onImportBackup,
}: SyncModalProps) {
  const envLocked = hasEnvSupabaseConfig();
  const [url, setUrl] = useState(config?.url ?? '');
  const [anonKey, setAnonKey] = useState(config?.anonKey ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="modal-in w-full max-w-md rounded-2xl bg-[#040812] border border-[#1d345c] shadow-[0_0_50px_rgba(37,99,235,0.22)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#16233a] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-[#60a5fa]" />
            <h2 className="text-sm font-semibold text-[#eff6ff]">Private Sync & Backup</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#6d87ab] hover:text-[#eff6ff] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto thin-scroll">
          {/* Local Backup */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[#bfdbfe]">Offline Backup (JSON)</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onExportBackup}
                className="px-3 py-2 text-xs rounded-xl bg-black border border-[#172338] hover:border-[#2e528c] text-[#dbeafe] cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#60a5fa]" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="px-3 py-2 text-xs rounded-xl bg-black border border-[#172338] hover:border-[#2e528c] text-[#dbeafe] cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5 text-[#60a5fa]" />
                Import JSON
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const text = await file.text();
                  const ok = onImportBackup(text);
                  setMsg(ok ? 'Backup imported and saved!' : 'Invalid backup file.');
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {/* Supabase Private Sync */}
          <div className="space-y-3 pt-4 border-t border-[#142138]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#bfdbfe]">
                <Lock className="w-3.5 h-3.5 text-[#60a5fa]" />
                Personal Cloud Sync (Supabase)
              </div>
              <span className="text-[11px] font-mono text-[#7fa4d9] uppercase">{status}</span>
            </div>

            {!envLocked && (
              <div className="space-y-2">
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://xxxx.supabase.co"
                  className="w-full px-3 py-2 text-xs rounded-xl bg-black border border-[#172338] text-[#eff6ff] placeholder-[#4c6282] focus:outline-none focus:border-[#60a5fa]"
                />
                <input
                  type="password"
                  value={anonKey}
                  onChange={(e) => setAnonKey(e.target.value)}
                  placeholder="Supabase Anon Public Key"
                  className="w-full px-3 py-2 text-xs rounded-xl bg-black border border-[#172338] text-[#eff6ff] placeholder-[#4c6282] focus:outline-none focus:border-[#60a5fa]"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!url.trim() || !anonKey.trim()) {
                        onSaveConfig(null);
                        setMsg('Cleared Supabase settings (using local storage only).');
                      } else {
                        onSaveConfig({ url: url.trim(), anonKey: anonKey.trim() });
                        setMsg('Saved! Sign in below with your private account.');
                      }
                    }}
                    className="flex-1 px-3 py-2 text-xs font-medium rounded-xl bg-[#0b1526] border border-[#1f3459] text-[#bfdbfe] hover:bg-[#11203b] cursor-pointer"
                  >
                    Save Connection
                  </button>
                </div>
              </div>
            )}

            {envLocked && (
              <div className="text-xs text-[#7fa4d9] bg-black border border-[#172338] rounded-xl px-3 py-2">
                Connected automatically via environment variables.
              </div>
            )}

            {userEmail ? (
              <div className="space-y-2.5 p-3 rounded-xl bg-black border border-[#1a2f52]">
                <div className="text-xs text-[#8ea4c4]">
                  Signed in as <span className="text-[#eff6ff] font-medium">{userEmail}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      await onSyncNow();
                      setBusy(false);
                      setMsg('Synced with Supabase!');
                    }}
                    className="px-3 py-2 text-xs font-semibold rounded-xl bg-[#60a5fa] text-black hover:bg-[#93c5fd] cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'sync-spin' : ''}`} />
                    Sync Now
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onSignOut();
                      setMsg('Signed out (local copy stays on this device).');
                    }}
                    className="px-3 py-2 text-xs rounded-xl border border-[#1f3459] text-[#bfdbfe] hover:bg-[#0d182d] cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              config && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    setMsg(null);
                    const err = await onSignIn(email, password);
                    setBusy(false);
                    if (err) setMsg(err);
                    else {
                      setPassword('');
                      setMsg('Signed in & synced!');
                    }
                  }}
                  className="space-y-2"
                >
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Your private email"
                    className="w-full px-3 py-2 text-xs rounded-xl bg-black border border-[#172338] text-[#eff6ff] placeholder-[#4c6282] focus:outline-none focus:border-[#60a5fa]"
                  />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full px-3 py-2 text-xs rounded-xl bg-black border border-[#172338] text-[#eff6ff] placeholder-[#4c6282] focus:outline-none focus:border-[#60a5fa]"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full px-3 py-2 text-xs font-semibold rounded-xl bg-[#60a5fa] text-black hover:bg-[#93c5fd] cursor-pointer disabled:opacity-50"
                  >
                    {busy ? 'Signing in…' : 'Sign In to Sync'}
                  </button>
                </form>
              )
            )}

            {msg && (
              <div className="text-xs text-[#93c5fd] bg-[#071326] border border-[#1e3a6b] rounded-xl px-3 py-2">
                {msg}
              </div>
            )}

            <p className="text-[11px] text-[#5c7499] leading-relaxed">
              Disable public signups in Supabase Auth and create only your own user. Row Level Security in{' '}
              <code className="text-[#7fa4d9]">supabase/schema.sql</code> blocks anyone else from reading or editing your maps.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
