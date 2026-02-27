import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db.js';

const router = Router();

// Normalize base_url to get the proper API root
// Handles cases like: https://api.groq.com/openai/v1, https://api.groq.com/openai, http://localhost:11434
function getApiBase(baseUrl: string): string {
  const url = baseUrl.replace(/\/+$/, '');
  // If URL already ends with /v1, use it as-is for /v1/... endpoints
  if (url.endsWith('/v1')) {
    return url;
  }
  return `${url}/v1`;
}

// List all providers
router.get('/', (_req: Request, res: Response) => {
  const providers = db.prepare('SELECT id, name, base_url, created_at FROM providers ORDER BY created_at DESC').all();
  res.json(providers);
});

// Get single provider
router.get('/:id', (req: Request, res: Response) => {
  const provider = db.prepare('SELECT id, name, base_url, created_at FROM providers WHERE id = ?').get(req.params.id);
  if (!provider) {
    res.status(404).json({ error: 'Provider not found' });
    return;
  }
  res.json(provider);
});

// Create provider
router.post('/', (req: Request, res: Response) => {
  const { name, base_url, api_key } = req.body;
  if (!name || !base_url) {
    res.status(400).json({ error: 'name and base_url are required' });
    return;
  }
  const id = uuidv4();
  db.prepare('INSERT INTO providers (id, name, base_url, api_key) VALUES (?, ?, ?, ?)').run(id, name, base_url.replace(/\/+$/, ''), api_key || '');
  const provider = db.prepare('SELECT id, name, base_url, created_at FROM providers WHERE id = ?').get(id);
  res.status(201).json(provider);
});

// Update provider
router.put('/:id', (req: Request, res: Response) => {
  const { name, base_url, api_key } = req.body;
  const existing = db.prepare('SELECT id FROM providers WHERE id = ?').get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Provider not found' });
    return;
  }
  db.prepare('UPDATE providers SET name = COALESCE(?, name), base_url = COALESCE(?, base_url), api_key = COALESCE(?, api_key) WHERE id = ?')
    .run(name || null, base_url ? base_url.replace(/\/+$/, '') : null, api_key ?? null, req.params.id);
  const provider = db.prepare('SELECT id, name, base_url, created_at FROM providers WHERE id = ?').get(req.params.id);
  res.json(provider);
});

// Delete provider
router.delete('/:id', (req: Request, res: Response) => {
  const result = db.prepare('DELETE FROM providers WHERE id = ?').run(req.params.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Provider not found' });
    return;
  }
  res.json({ success: true });
});

// Fetch models from a provider
router.get('/:id/models', async (req: Request, res: Response) => {
  const provider = db.prepare('SELECT * FROM providers WHERE id = ?').get(req.params.id) as any;
  if (!provider) {
    res.status(404).json({ error: 'Provider not found' });
    return;
  }

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (provider.api_key) {
      headers['Authorization'] = `Bearer ${provider.api_key}`;
    }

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
