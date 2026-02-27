const API = '/api';

// ─── Types ───

export interface Provider {
  id: string;
  name: string;
  base_url: string;
  created_at: string;
}

export interface CachedModel {
  id: string;
  provider_id: string;
  model_id: string;
  name: string;
  enabled: number; // 1 or 0
  created_at: string;
}

export interface Conversation {
  id: string;
  title: string;
  provider_id: string;
  model: string;
  system_prompt: string;
  provider_name: string;
  last_message?: string;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  thinking_content: string;
  tokens_prompt: number;
  tokens_completion: number;
  duration_ms: number;
  created_at: string;
}

export interface StreamEvent {
  type: 'thinking' | 'content' | 'stats' | 'error' | 'done';
  content?: string;
  tokens_prompt?: number;
  tokens_completion?: number;
  duration_ms?: number;
  tokens_per_second?: number;
}

// ─── Providers ───

export async function fetchProviders(): Promise<Provider[]> {
  const r = await fetch(`${API}/providers`);
  if (!r.ok) throw new Error('Failed to fetch providers');
  return r.json();
}

export async function addProvider(data: { name: string; base_url: string; api_key: string }): Promise<Provider> {
  const r = await fetch(`${API}/providers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!r.ok) throw new Error('Failed to add provider');
  return r.json();
}

export async function updateProvider(id: string, data: { name?: string; base_url?: string; api_key?: string }): Promise<Provider> {
  const r = await fetch(`${API}/providers/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!r.ok) throw new Error('Failed to update provider');
  return r.json();
}

export async function removeProvider(id: string): Promise<void> {
  await fetch(`${API}/providers/${id}`, { method: 'DELETE' });
}

// ─── Cached Models ───

export async function getCachedModels(providerId: string, enabledOnly = false): Promise<CachedModel[]> {
  const q = enabledOnly ? '?enabled=1' : '';
  const r = await fetch(`${API}/providers/${providerId}/cached-models${q}`);
  if (!r.ok) return [];
  return r.json();
}

export async function syncModels(providerId: string): Promise<{ synced: number; models: CachedModel[] }> {
  const r = await fetch(`${API}/providers/${providerId}/cached-models/sync`, { method: 'POST' });
  if (!r.ok) {
    const err = await r.json().catch(() => ({ error: 'Sync failed' }));
    throw new Error(err.error || 'Sync failed');
  }
  return r.json();
}

export async function toggleModel(providerId: string, modelId: string, enabled: boolean): Promise<CachedModel> {
  const r = await fetch(`${API}/providers/${providerId}/cached-models/${encodeURIComponent(modelId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  if (!r.ok) throw new Error('Failed to toggle model');
  return r.json();
}

export async function addCustomModel(providerId: string, modelId: string, name?: string): Promise<CachedModel> {
  const r = await fetch(`${API}/providers/${providerId}/cached-models`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model_id: modelId, name: name || modelId }),
  });
  if (!r.ok) throw new Error('Failed to add model');
  return r.json();
}

export async function deleteModel(providerId: string, modelId: string): Promise<void> {
  await fetch(`${API}/providers/${providerId}/cached-models/${encodeURIComponent(modelId)}`, { method: 'DELETE' });
}

// ─── Conversations ───

export async function fetchConversations(): Promise<Conversation[]> {
  const r = await fetch(`${API}/conversations`);
  if (!r.ok) throw new Error('Failed to fetch conversations');
  return r.json();
}

export async function fetchConversation(id: string): Promise<Conversation> {
  const r = await fetch(`${API}/conversations/${id}`);
  if (!r.ok) throw new Error('Failed to fetch conversation');
  return r.json();
}

export async function newConversation(data: { provider_id: string; model: string; title?: string; system_prompt?: string }): Promise<Conversation> {
  const r = await fetch(`${API}/conversations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!r.ok) throw new Error('Failed to create conversation');
  return r.json();
}

export async function patchConversation(id: string, data: { provider_id?: string; model?: string; title?: string }): Promise<Conversation> {
  const r = await fetch(`${API}/conversations/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!r.ok) throw new Error('Failed to update conversation');
  return r.json();
}

export async function removeConversation(id: string): Promise<void> {
  await fetch(`${API}/conversations/${id}`, { method: 'DELETE' });
}

export async function fetchMessages(convId: string): Promise<Message[]> {
  const r = await fetch(`${API}/conversations/${convId}/messages`);
  if (!r.ok) return [];
  return r.json();
}

// ─── Streaming Chat ───

export function sendMessage(
  conversationId: string,
  content: string,
  onEvent: (e: StreamEvent) => void,
  onDone: () => void,
): AbortController {
  const ctrl = new AbortController();

  (async () => {
    try {
      const res = await fetch(`${API}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversation_id: conversationId, content }),
        signal: ctrl.signal,
      });

      if (!res.ok) {
        const text = await res.text();
        onEvent({ type: 'error', content: `HTTP ${res.status}: ${text}` });
        onDone();
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) { onDone(); return; }

      const decoder = new TextDecoder();
      let buf = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() || '';

        for (const line of lines) {
          const t = line.trim();
          if (!t.startsWith('data: ')) continue;
          const d = t.slice(6);
          if (d === '[DONE]') { onDone(); return; }
          try {
            onEvent(JSON.parse(d) as StreamEvent);
          } catch { /* skip bad json */ }
        }
      }

      onDone();
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        onEvent({ type: 'error', content: err.message });
        onDone();
      }
    }
  })();

  return ctrl;
}

// ─── localStorage helpers ───

const LS_PROVIDER = 'chatui_last_provider';
const LS_MODEL = 'chatui_last_model';

export function saveLastSelection(providerId: string, modelId: string) {
  try {
    localStorage.setItem(LS_PROVIDER, providerId);
    localStorage.setItem(LS_MODEL, modelId);
  } catch { /* ignore */ }
}

export function getLastSelection(): { providerId: string | null; modelId: string | null } {
  try {
    return {
      providerId: localStorage.getItem(LS_PROVIDER),
      modelId: localStorage.getItem(LS_MODEL),
    };
  } catch {
    return { providerId: null, modelId: null };
  }
}
