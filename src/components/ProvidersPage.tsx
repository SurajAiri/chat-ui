import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  fetchProviders,
  addProvider,
  updateProvider,
  removeProvider,
  type Provider,
} from '../api';

export default function ProvidersPage() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [status, setStatus] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editKey, setEditKey] = useState('');
  const navigate = useNavigate();

  const load = useCallback(async () => {
    try {
      const data = await fetchProviders();
      setProviders(Array.isArray(data) ? data : []);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleAdd = async () => {
    if (!name.trim() || !url.trim()) { setStatus('Name and URL are required'); return; }
    try {
      await addProvider({ name: name.trim(), base_url: url.trim(), api_key: key.trim() });
      setName(''); setUrl(''); setKey(''); setStatus('Provider added!');
      load();
    } catch { setStatus('Failed to add provider'); }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this provider and all its cached models?')) return;
    try { await removeProvider(id); load(); } catch { /* ignore */ }
  };

  const startEdit = (p: Provider & { api_key?: string }) => {
    setEditingId(p.id);
    setEditName(p.name);
    setEditUrl(p.base_url);
    setEditKey('');
  };

  const handleSaveEdit = async () => {
    if (!editingId) return;
    try {
      const data: any = {};
      if (editName.trim()) data.name = editName.trim();
      if (editUrl.trim()) data.base_url = editUrl.trim();
      if (editKey.trim()) data.api_key = editKey.trim();
      await updateProvider(editingId, data);
      setEditingId(null);
      load();
    } catch { setStatus('Failed to update provider'); }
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
    <div style={{ height: '100%', overflowY: 'auto', padding: '32px 24px' }}>
      <div className="max-w-2xl mx-auto">
        {/* Back link */}
        <button
          type="button"
          onClick={() => navigate('/chat')}
          className="flex items-center gap-1.5 text-sm text-[var(--color-dark-200)] hover:text-white transition-colors mb-6"
        >
          <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6" /></svg>
          Back to Chat
        </button>

        <h1 className="text-2xl font-bold text-white mb-8">Providers</h1>

        {/* ── Add Provider ── */}
        <div className="p-5 rounded-2xl bg-[var(--color-dark-800)] border border-[var(--color-border-subtle)] mb-8">
          <h2 className="text-sm font-medium text-[var(--color-dark-200)] mb-4">Add New Provider</h2>
          <div className="space-y-3">
            <input type="text" placeholder="Provider name (e.g., Groq, OpenAI)" value={name} onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2.5 bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)] rounded-lg text-sm text-white placeholder-[var(--color-dark-400)] focus:outline-none focus:border-[var(--color-accent-500)]" />
            <input type="text" placeholder="Base URL (e.g., https://api.groq.com/openai/v1)" value={url} onChange={(e) => setUrl(e.target.value)}
              className="w-full px-3 py-2.5 bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)] rounded-lg text-sm text-white placeholder-[var(--color-dark-400)] focus:outline-none focus:border-[var(--color-accent-500)]" />
            <input type="password" placeholder="API Key (optional)" value={key} onChange={(e) => setKey(e.target.value)}
              className="w-full px-3 py-2.5 bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)] rounded-lg text-sm text-white placeholder-[var(--color-dark-400)] focus:outline-none focus:border-[var(--color-accent-500)]" />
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
        </div>

        {/* ── Provider List ── */}
        <h2 className="text-sm font-medium text-[var(--color-dark-200)] mb-3">Saved Providers</h2>
        {providers.length === 0 ? (
          <p className="text-sm text-[var(--color-dark-400)] py-8 text-center">No providers configured yet.</p>
        ) : (
          <div className="space-y-3">
            {providers.map((p) => (
              <div key={p.id} className="p-4 rounded-xl bg-[var(--color-dark-800)] border border-[var(--color-border-subtle)]">
                {editingId === p.id ? (
                  <div className="space-y-3">
                    <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Name"
                      className="w-full px-3 py-2 bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)] rounded-lg text-sm text-white focus:outline-none focus:border-[var(--color-accent-500)]" />
                    <input type="text" value={editUrl} onChange={(e) => setEditUrl(e.target.value)} placeholder="Base URL"
                      className="w-full px-3 py-2 bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)] rounded-lg text-sm text-white focus:outline-none focus:border-[var(--color-accent-500)]" />
                    <input type="password" value={editKey} onChange={(e) => setEditKey(e.target.value)} placeholder="New API Key (leave empty to keep)"
                      className="w-full px-3 py-2 bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)] rounded-lg text-sm text-white focus:outline-none focus:border-[var(--color-accent-500)]" />
                    <div className="flex gap-2">
                      <button type="button" onClick={handleSaveEdit} className="px-3 py-1.5 text-xs rounded-lg bg-[var(--color-accent-500)] text-white hover:bg-[var(--color-accent-600)] transition-colors">Save</button>
                      <button type="button" onClick={() => setEditingId(null)} className="px-3 py-1.5 text-xs rounded-lg border border-[var(--color-border-subtle)] text-[var(--color-dark-200)] hover:bg-[var(--color-surface-glass-hover)] transition-colors">Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between">
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-white">{p.name}</div>
                      <div className="text-xs text-[var(--color-dark-300)] mt-0.5 truncate">{p.base_url}</div>
                    </div>
                    <div className="flex items-center gap-1.5 ml-3">
                      <button type="button" onClick={() => navigate(`/providers/${p.id}/models`)}
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--color-border-subtle)] text-[var(--color-dark-200)] hover:bg-[var(--color-surface-glass-hover)] hover:text-white transition-colors"
                        title="Manage models">
                        Models
                      </button>
                      <button type="button" onClick={() => startEdit(p)}
                        className="p-1.5 rounded-lg hover:bg-[var(--color-surface-glass-hover)] text-[var(--color-dark-300)] hover:text-white transition-colors" title="Edit">
                        <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                      </button>
                      <button type="button" onClick={() => handleDelete(p.id)}
                        className="p-1.5 rounded-lg hover:bg-red-500/10 text-[var(--color-dark-300)] hover:text-red-400 transition-colors" title="Delete">
                        <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
