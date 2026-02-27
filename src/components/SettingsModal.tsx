import { useState, useEffect } from 'react';
import { fetchProviders, addProvider, removeProvider, type Provider } from '../api';

interface Props {
  onClose: () => void;
}

export default function SettingsModal({ onClose }: Props) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [status, setStatus] = useState('');

  const load = async () => {
    try {
      const data = await fetchProviders();
      setProviders(Array.isArray(data) ? data : []);
    } catch { /* ignore */ }
  };

  useEffect(() => { load(); }, []);

  const handleAdd = async () => {
    if (!name.trim() || !url.trim()) { setStatus('Name and URL are required'); return; }
    try {
      await addProvider({ name: name.trim(), base_url: url.trim(), api_key: key.trim() });
      setName(''); setUrl(''); setKey(''); setStatus('Provider added!');
      load();
    } catch { setStatus('Failed to add provider'); }
  };

  const handleDelete = async (id: string) => {
    try {
      await removeProvider(id);
      load();
    } catch { /* ignore */ }
  };

  const handleTest = async () => {
    if (!url.trim()) { setStatus('Enter a URL first'); return; }
    setStatus('Testing...');
    try {
      const base = url.trim().replace(/\/+$/, '');
      const endpoint = base.endsWith('/v1') ? `${base}/models` : `${base}/v1/models`;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (key.trim()) headers['Authorization'] = `Bearer ${key.trim()}`;
      const r = await fetch(endpoint, { headers });
      if (r.ok) {
        const data = await r.json();
        const count = data.data?.length || 0;
        setStatus(`✓ Connected! Found ${count} models`);
      } else {
        setStatus(`✗ Error ${r.status}: ${await r.text()}`);
      }
    } catch (err: any) {
      setStatus(`✗ Connection failed: ${err.message}`);
    }
  };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 50,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        style={{
          background: 'var(--color-dark-800)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: 16, padding: 24,
          width: '100%', maxWidth: 520, maxHeight: '80vh',
          overflow: 'auto',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-semibold text-white">Settings</h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--color-surface-glass-hover)] text-[var(--color-dark-200)] hover:text-white transition-colors">
            <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12" /></svg>
          </button>
        </div>

        {/* Add Provider Form */}
        <div className="space-y-3 mb-6">
          <h3 className="text-sm font-medium text-[var(--color-dark-200)]">Add Provider</h3>
          <input
            type="text" placeholder="Provider name (e.g., Groq)"
            value={name} onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2.5 bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)] rounded-lg text-sm text-white placeholder-[var(--color-dark-400)] focus:outline-none focus:border-[var(--color-accent-500)]"
          />
          <input
            type="text" placeholder="Base URL (e.g., https://api.groq.com/openai/v1)"
            value={url} onChange={(e) => setUrl(e.target.value)}
            className="w-full px-3 py-2.5 bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)] rounded-lg text-sm text-white placeholder-[var(--color-dark-400)] focus:outline-none focus:border-[var(--color-accent-500)]"
          />
          <input
            type="password" placeholder="API Key (optional)"
            value={key} onChange={(e) => setKey(e.target.value)}
            className="w-full px-3 py-2.5 bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)] rounded-lg text-sm text-white placeholder-[var(--color-dark-400)] focus:outline-none focus:border-[var(--color-accent-500)]"
          />
          <div className="flex gap-2">
            <button type="button" onClick={handleTest} className="px-4 py-2 text-sm rounded-lg border border-[var(--color-border-subtle)] text-[var(--color-dark-200)] hover:bg-[var(--color-surface-glass-hover)] transition-colors">
              Test Connection
            </button>
            <button type="button" onClick={handleAdd} className="px-4 py-2 text-sm rounded-lg bg-[var(--color-accent-500)] text-white hover:bg-[var(--color-accent-600)] transition-colors">
              Add Provider
            </button>
          </div>
          {status && (
            <div className={`text-xs px-3 py-2 rounded-lg ${status.startsWith('✓') ? 'bg-green-500/10 text-green-400' : status.startsWith('✗') ? 'bg-red-500/10 text-red-400' : 'bg-[var(--color-dark-700)] text-[var(--color-dark-200)]'}`}>
              {status}
            </div>
          )}
        </div>

        {/* Provider List */}
        <div>
          <h3 className="text-sm font-medium text-[var(--color-dark-200)] mb-3">Saved Providers</h3>
          {providers.length === 0 ? (
            <p className="text-xs text-[var(--color-dark-400)]">No providers configured yet.</p>
          ) : (
            <div className="space-y-2">
              {providers.map((p) => (
                <div key={p.id} className="flex items-center justify-between px-3 py-2.5 bg-[var(--color-dark-700)] rounded-lg border border-[var(--color-border-subtle)]">
                  <div>
                    <div className="text-sm font-medium text-white">{p.name}</div>
                    <div className="text-xs text-[var(--color-dark-300)] mt-0.5">{p.base_url}</div>
                  </div>
                  <button type="button" onClick={() => handleDelete(p.id)} className="p-1.5 rounded-lg hover:bg-red-500/10 text-[var(--color-dark-300)] hover:text-red-400 transition-colors">
                    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
