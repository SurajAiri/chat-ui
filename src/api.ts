const API = '/api';

// ─── Types ───

export interface Provider {
  id: string;
  name: string;
  base_url: string;
  created_at: string;
}

export interface ModelInfo {
  id: string;
  name: string;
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

export async function removeProvider(id: string): Promise<void> {
  await fetch(`${API}/providers/${id}`, { method: 'DELETE' });
}

export async function fetchModels(providerId: string): Promise<ModelInfo[]> {
  const r = await fetch(`${API}/providers/${providerId}/models`);
  if (!r.ok) return [];
  return r.json();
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
