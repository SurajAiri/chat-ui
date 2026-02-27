import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db.js';

const router = Router();

// Normalize base_url to get the proper API root
function getApiBase(baseUrl: string): string {
  const url = baseUrl.replace(/\/+$/, '');
  if (url.endsWith('/v1')) return url;
  return `${url}/v1`;
}

// ─── Provider CRUD ───

// List all providers
router.get('/', (_req: Request, res: Response) => {
  const providers = db.prepare('SELECT id, name, base_url, created_at FROM providers ORDER BY created_at DESC').all();
  res.json(providers);
});

// Get single provider
router.get('/:id', (req: Request, res: Response) => {
  const provider = db.prepare('SELECT id, name, base_url, created_at FROM providers WHERE id = ?').get(req.params.id);
  if (!provider) { res.status(404).json({ error: 'Provider not found' }); return; }
  res.json(provider);
});

// Create provider
router.post('/', (req: Request, res: Response) => {
  const { name, base_url, api_key } = req.body;
  if (!name || !base_url) { res.status(400).json({ error: 'name and base_url are required' }); return; }
  const id = uuidv4();
  db.prepare('INSERT INTO providers (id, name, base_url, api_key) VALUES (?, ?, ?, ?)').run(id, name, base_url.replace(/\/+$/, ''), api_key || '');
  const provider = db.prepare('SELECT id, name, base_url, created_at FROM providers WHERE id = ?').get(id);
  res.status(201).json(provider);
});

// Update provider
router.put('/:id', (req: Request, res: Response) => {
  const { name, base_url, api_key } = req.body;
  const existing = db.prepare('SELECT id FROM providers WHERE id = ?').get(req.params.id);
  if (!existing) { res.status(404).json({ error: 'Provider not found' }); return; }
  db.prepare('UPDATE providers SET name = COALESCE(?, name), base_url = COALESCE(?, base_url), api_key = COALESCE(?, api_key) WHERE id = ?')
    .run(name || null, base_url ? base_url.replace(/\/+$/, '') : null, api_key ?? null, req.params.id);
  const provider = db.prepare('SELECT id, name, base_url, created_at FROM providers WHERE id = ?').get(req.params.id);
  res.json(provider);
});

// Delete provider
router.delete('/:id', (req: Request, res: Response) => {
  const result = db.prepare('DELETE FROM providers WHERE id = ?').run(req.params.id);
  if (result.changes === 0) { res.status(404).json({ error: 'Provider not found' }); return; }
  res.json({ success: true });
});

// ─── Cached Models ───

// List cached models for a provider
router.get('/:id/cached-models', (req: Request, res: Response) => {
  const provider = db.prepare('SELECT id FROM providers WHERE id = ?').get(req.params.id);
  if (!provider) { res.status(404).json({ error: 'Provider not found' }); return; }

  const enabledOnly = req.query.enabled === '1';
  const query = enabledOnly
    ? 'SELECT * FROM cached_models WHERE provider_id = ? AND enabled = 1 ORDER BY name ASC'
    : 'SELECT * FROM cached_models WHERE provider_id = ? ORDER BY enabled DESC, name ASC';
  const models = db.prepare(query).all(req.params.id);
  res.json(models);
});

// Sync models from provider API → cache
router.post('/:id/cached-models/sync', async (req: Request, res: Response) => {
  const provider = db.prepare('SELECT * FROM providers WHERE id = ?').get(req.params.id) as any;
  if (!provider) { res.status(404).json({ error: 'Provider not found' }); return; }

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (provider.api_key) headers['Authorization'] = `Bearer ${provider.api_key}`;

    const apiBase = getApiBase(provider.base_url);
    const response = await fetch(`${apiBase}/models`, { headers });
    if (!response.ok) {
      const text = await response.text();
      res.status(response.status).json({ error: `Provider returned ${response.status}: ${text}` });
      return;
    }

    const data = await response.json() as any;
    const remoteModels = (data.data || []).map((m: any) => ({ id: m.id, name: m.id }));

    // Upsert each model — preserve existing enabled state
    const upsert = db.prepare(`
      INSERT INTO cached_models (id, provider_id, model_id, name, enabled) VALUES (?, ?, ?, ?, 1)
      ON CONFLICT(provider_id, model_id) DO UPDATE SET name = excluded.name
    `);

    const tx = db.transaction(() => {
      for (const m of remoteModels) {
        upsert.run(uuidv4(), req.params.id, m.id, m.name);
      }
    });
    tx();

    const models = db.prepare('SELECT * FROM cached_models WHERE provider_id = ? ORDER BY enabled DESC, name ASC').all(req.params.id);
    res.json({ synced: remoteModels.length, models });
  } catch (err: any) {
    res.status(502).json({ error: `Failed to connect: ${err.message}` });
  }
});

// Add a custom model manually
router.post('/:id/cached-models', (req: Request, res: Response) => {
  const { model_id, name } = req.body;
  if (!model_id) { res.status(400).json({ error: 'model_id is required' }); return; }

  const provider = db.prepare('SELECT id FROM providers WHERE id = ?').get(req.params.id);
  if (!provider) { res.status(404).json({ error: 'Provider not found' }); return; }

  // Check for duplicate
  const existing = db.prepare('SELECT id FROM cached_models WHERE provider_id = ? AND model_id = ?').get(req.params.id, model_id);
  if (existing) { res.status(409).json({ error: 'Model already exists' }); return; }

  const id = uuidv4();
  db.prepare('INSERT INTO cached_models (id, provider_id, model_id, name, enabled) VALUES (?, ?, ?, ?, 1)')
    .run(id, req.params.id, model_id, name || model_id);
  const model = db.prepare('SELECT * FROM cached_models WHERE id = ?').get(id);
  res.status(201).json(model);
});

// Toggle model enabled/disabled
router.put('/:id/cached-models/:modelId', (req: Request, res: Response) => {
  const { enabled } = req.body;
  const model = db.prepare('SELECT * FROM cached_models WHERE provider_id = ? AND model_id = ?').get(req.params.id, req.params.modelId) as any;
  if (!model) { res.status(404).json({ error: 'Model not found' }); return; }

  db.prepare('UPDATE cached_models SET enabled = ? WHERE id = ?').run(enabled ? 1 : 0, model.id);
  const updated = db.prepare('SELECT * FROM cached_models WHERE id = ?').get(model.id);
  res.json(updated);
});

// Delete a cached model
router.delete('/:id/cached-models/:modelId', (req: Request, res: Response) => {
  const model = db.prepare('SELECT id FROM cached_models WHERE provider_id = ? AND model_id = ?').get(req.params.id, req.params.modelId) as any;
  if (!model) { res.status(404).json({ error: 'Model not found' }); return; }
  db.prepare('DELETE FROM cached_models WHERE id = ?').run(model.id);
  res.json({ success: true });
});

// Legacy endpoint — fetch models directly (still used for backwards compat)
router.get('/:id/models', async (req: Request, res: Response) => {
  const provider = db.prepare('SELECT * FROM providers WHERE id = ?').get(req.params.id) as any;
  if (!provider) { res.status(404).json({ error: 'Provider not found' }); return; }

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (provider.api_key) headers['Authorization'] = `Bearer ${provider.api_key}`;

    const apiBase = getApiBase(provider.base_url);
    const response = await fetch(`${apiBase}/models`, { headers });
    if (!response.ok) {
      const text = await response.text();
      res.status(response.status).json({ error: `Provider returned ${response.status}: ${text}` });
      return;
    }

    const data = await response.json() as any;
    const models = (data.data || []).map((m: any) => ({ id: m.id, name: m.id }));
    res.json(models);
  } catch (err: any) {
    res.status(502).json({ error: `Failed to connect to provider: ${err.message}` });
  }
});

export default router;
