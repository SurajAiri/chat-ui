import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db.js';

const router = Router();

// List conversations
router.get('/', (_req: Request, res: Response) => {
  const conversations = db.prepare(`
    SELECT c.id, c.title, c.provider_id, c.model, c.system_prompt, c.created_at, c.updated_at,
           p.name as provider_name,
           (SELECT content FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1) as last_message
    FROM conversations c
    LEFT JOIN providers p ON c.provider_id = p.id
    ORDER BY c.updated_at DESC
  `).all();
  res.json(conversations);
});

// Get single conversation
router.get('/:id', (req: Request, res: Response) => {
  const conversation = db.prepare(`
    SELECT c.*, p.name as provider_name
    FROM conversations c
    LEFT JOIN providers p ON c.provider_id = p.id
    WHERE c.id = ?
  `).get(req.params.id);
  if (!conversation) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  res.json(conversation);
});

// Create conversation
router.post('/', (req: Request, res: Response) => {
  const { title, provider_id, model, system_prompt } = req.body;
  if (!provider_id || !model) {
    res.status(400).json({ error: 'provider_id and model are required' });
    return;
  }
  const id = uuidv4();
  db.prepare('INSERT INTO conversations (id, title, provider_id, model, system_prompt) VALUES (?, ?, ?, ?, ?)')
    .run(id, title || 'New Chat', provider_id, model, system_prompt || '');
  const conversation = db.prepare('SELECT * FROM conversations WHERE id = ?').get(id);
  res.status(201).json(conversation);
});

// Update conversation
router.put('/:id', (req: Request, res: Response) => {
  const { title, system_prompt, provider_id, model } = req.body;
  const existing = db.prepare('SELECT id FROM conversations WHERE id = ?').get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  db.prepare(`UPDATE conversations SET 
    title = COALESCE(?, title), 
    system_prompt = COALESCE(?, system_prompt),
    provider_id = COALESCE(?, provider_id),
    model = COALESCE(?, model),
    updated_at = datetime('now') 
    WHERE id = ?`)
    .run(title || null, system_prompt ?? null, provider_id || null, model || null, req.params.id);
  const conversation = db.prepare(`
    SELECT c.*, p.name as provider_name 
    FROM conversations c 
    LEFT JOIN providers p ON c.provider_id = p.id 
    WHERE c.id = ?
  `).get(req.params.id);
  res.json(conversation);
});

// Delete conversation
router.delete('/:id', (req: Request, res: Response) => {
  const result = db.prepare('DELETE FROM conversations WHERE id = ?').run(req.params.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  res.json({ success: true });
});

// Get messages for a conversation
router.get('/:id/messages', (req: Request, res: Response) => {
  const messages = db.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC').all(req.params.id);
  res.json(messages);
});

export default router;
