import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  getCachedModels,
  syncModels,
  toggleModel,
  addCustomModel,
  deleteModel,
  fetchProviders,
  type CachedModel,
  type Provider,
} from '../api';

export default function ModelsPage() {
  const { id: providerId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [provider, setProvider] = useState<Provider | null>(null);
  const [models, setModels] = useState<CachedModel[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState('');
  const [newModelId, setNewModelId] = useState('');

  const loadProvider = useCallback(async () => {
    if (!providerId) return;
    try {
      const providers = await fetchProviders();
      const p = providers.find((x) => x.id === providerId);
      if (p) setProvider(p);
    } catch { /* ignore */ }
  }, [providerId]);

  const loadModels = useCallback(async () => {
    if (!providerId) return;
    setLoading(true);
    try {
      const data = await getCachedModels(providerId);
      setModels(Array.isArray(data) ? data : []);
    } catch { /* ignore */ }
    setLoading(false);
  }, [providerId]);

  useEffect(() => { loadProvider(); loadModels(); }, [loadProvider, loadModels]);

  const handleSync = async () => {
    if (!providerId) return;
    setSyncing(true);
    setSyncStatus('');
    try {
      const result = await syncModels(providerId);
      setSyncStatus(`✓ Synced ${result.synced} models`);
      loadModels();
    } catch (err: any) {
      setSyncStatus(`✗ ${err.message}`);
    }
    setSyncing(false);
  };

  const handleToggle = async (m: CachedModel) => {
    if (!providerId) return;
    try {
      await toggleModel(providerId, m.model_id, !m.enabled);
      setModels((prev) => prev.map((x) => x.id === m.id ? { ...x, enabled: x.enabled ? 0 : 1 } : x));
    } catch { /* ignore */ }
  };

  const handleAddCustom = async () => {
    if (!providerId || !newModelId.trim()) return;
    try {
      await addCustomModel(providerId, newModelId.trim());
      setNewModelId('');
      loadModels();
    } catch (err: any) {
      setSyncStatus(`✗ ${err.message}`);
    }
  };

  const handleDelete = async (m: CachedModel) => {
    if (!providerId) return;
    try {
      await deleteModel(providerId, m.model_id);
      setModels((prev) => prev.filter((x) => x.id !== m.id));
    } catch { /* ignore */ }
  };

  const enabledCount = models.filter((m) => m.enabled).length;

  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: '32px 24px' }}>
      <div className="max-w-2xl mx-auto">
        {/* Back link */}
        <button type="button" onClick={() => navigate('/providers')}
          className="flex items-center gap-1.5 text-sm text-[var(--color-dark-200)] hover:text-white transition-colors mb-6">
          <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6" /></svg>
          Back to Providers
        </button>

        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-white">{provider?.name || 'Provider'} Models</h1>
            <p className="text-sm text-[var(--color-dark-300)] mt-1">{enabledCount} enabled · {models.length} total</p>
          </div>
          <button type="button" onClick={handleSync} disabled={syncing}
            className="px-4 py-2 text-sm rounded-lg bg-[var(--color-accent-500)] text-white hover:bg-[var(--color-accent-600)] disabled:opacity-50 transition-colors flex items-center gap-2">
            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" className={syncing ? 'animate-spin' : ''}>
              <path d="M23 4v6h-6M1 20v-6h6" /><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
            </svg>
            {syncing ? 'Syncing...' : 'Sync Models'}
          </button>
        </div>

        {syncStatus && (
          <div className={`text-xs px-3 py-2 rounded-lg mb-4 ${syncStatus.startsWith('✓') ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}`}>
            {syncStatus}
          </div>
        )}

        {/* ── Add Custom Model ── */}
        <div className="flex gap-2 mb-6">
          <input type="text" placeholder="Add custom model ID (e.g., gpt-4o)" value={newModelId} onChange={(e) => setNewModelId(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddCustom(); } }}
            className="flex-1 px-3 py-2.5 bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)] rounded-lg text-sm text-white placeholder-[var(--color-dark-400)] focus:outline-none focus:border-[var(--color-accent-500)]" />
          <button type="button" onClick={handleAddCustom} disabled={!newModelId.trim()}
            className="px-4 py-2.5 text-sm rounded-lg bg-[var(--color-dark-600)] text-white hover:bg-[var(--color-dark-500)] disabled:opacity-30 transition-colors">
            Add
          </button>
        </div>

        {/* ── Model List ── */}
        {loading ? (
          <div className="text-center py-12 text-[var(--color-dark-300)] text-sm">Loading models...</div>
        ) : models.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-[var(--color-dark-400)] text-sm mb-3">No models cached yet.</p>
            <p className="text-[var(--color-dark-300)] text-xs">Click "Sync Models" to fetch from the provider, or add a custom model above.</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {models.map((m) => (
              <div key={m.id} className={`flex items-center justify-between px-4 py-3 rounded-xl border transition-colors ${
                m.enabled
                  ? 'bg-[var(--color-dark-800)] border-[var(--color-border-subtle)]'
                  : 'bg-[var(--color-dark-900)] border-transparent opacity-50'
              }`}>
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-white truncate font-mono">{m.model_id}</div>
                </div>
                <div className="flex items-center gap-2 ml-3">
                  {/* Toggle switch */}
                  <button type="button" onClick={() => handleToggle(m)}
                    className={`relative w-10 h-5.5 rounded-full transition-colors ${m.enabled ? 'bg-[var(--color-accent-500)]' : 'bg-[var(--color-dark-500)]'}`}
                    title={m.enabled ? 'Disable' : 'Enable'}
                    style={{ width: 40, height: 22 }}>
                    <div className={`absolute top-0.5 w-4.5 h-4.5 rounded-full bg-white transition-transform shadow-sm ${m.enabled ? 'translate-x-5' : 'translate-x-0.5'}`}
                      style={{ width: 18, height: 18, top: 2, transform: m.enabled ? 'translateX(20px)' : 'translateX(2px)' }} />
                  </button>
                  {/* Delete */}
                  <button type="button" onClick={() => handleDelete(m)}
                    className="p-1 rounded hover:bg-red-500/10 text-[var(--color-dark-400)] hover:text-red-400 transition-colors" title="Remove">
                    <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12" /></svg>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
