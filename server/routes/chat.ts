import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db.js';

const router = Router();

function getApiBase(baseUrl: string): string {
  const url = baseUrl.replace(/\/+$/, '');
  if (url.endsWith('/v1')) return url;
  return `${url}/v1`;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  role: string;
  content: string;
  thinking_content: string;
  tokens_prompt: number;
  tokens_completion: number;
  duration_ms: number;
  created_at: string;
}

interface ProviderRow {
  id: string;
  name: string;
  base_url: string;
  api_key: string;
}

interface ConversationRow {
  id: string;
  title: string;
  provider_id: string;
  model: string;
  system_prompt: string;
}

// POST /api/chat — stream a response
router.post('/', async (req: Request, res: Response) => {
  const { conversation_id, content } = req.body;

  if (!conversation_id || !content) {
    res.status(400).json({ error: 'conversation_id and content are required' });
    return;
  }

  // Get conversation
  const conversation = db.prepare('SELECT * FROM conversations WHERE id = ?').get(conversation_id) as ConversationRow | undefined;
  if (!conversation) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }

  // Get provider
  const provider = db.prepare('SELECT * FROM providers WHERE id = ?').get(conversation.provider_id) as ProviderRow | undefined;
  if (!provider) {
    res.status(404).json({ error: 'Provider not found' });
    return;
  }

  // Save user message
  const userMsgId = uuidv4();
  db.prepare('INSERT INTO messages (id, conversation_id, role, content) VALUES (?, ?, ?, ?)')
    .run(userMsgId, conversation_id, 'user', content);

  // Build message history
  const messages = db.prepare('SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
    .all(conversation_id) as { role: string; content: string }[];

  const apiMessages: { role: string; content: string }[] = [];
  if (conversation.system_prompt) {
    apiMessages.push({ role: 'system', content: conversation.system_prompt });
  }
  apiMessages.push(...messages);

  // Set SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const startTime = Date.now();
  let fullContent = '';
  let thinkingContent = '';
  let isThinking = false;
  let tokensPrompt = 0;
  let tokensCompletion = 0;

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (provider.api_key) {
      headers['Authorization'] = `Bearer ${provider.api_key}`;
    }

    const apiBase = getApiBase(provider.base_url);
    const chatUrl = `${apiBase}/chat/completions`;
    console.log(`[chat] POST ${chatUrl} model=${conversation.model} messages=${apiMessages.length}`);

    const apiResponse = await fetch(chatUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: conversation.model,
        messages: apiMessages,
        stream: true,
      }),
    });

    if (!apiResponse.ok) {
      const errorText = await apiResponse.text();
      res.write(`data: ${JSON.stringify({ type: 'error', content: `Provider error (${apiResponse.status}): ${errorText}` })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    const reader = apiResponse.body?.getReader();
    if (!reader) {
      res.write(`data: ${JSON.stringify({ type: 'error', content: 'No response body' })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;

        const data = trimmed.slice(6);
        if (data === '[DONE]') continue;

        try {
          const parsed = JSON.parse(data);
          const delta = parsed.choices?.[0]?.delta;

          if (!delta) {
            // Check for usage in final chunk
            if (parsed.usage) {
              tokensPrompt = parsed.usage.prompt_tokens || 0;
              tokensCompletion = parsed.usage.completion_tokens || 0;
            }
            continue;
          }

          // Handle reasoning_content (OpenAI o1 / DeepSeek style)
          if (delta.reasoning_content) {
            thinkingContent += delta.reasoning_content;
            res.write(`data: ${JSON.stringify({ type: 'thinking', content: delta.reasoning_content })}\n\n`);
            continue;
          }

          const chunk = delta.content || '';
          if (!chunk) continue;

          // Handle <think> tags in content stream
          let remaining = chunk;
          while (remaining.length > 0) {
            if (isThinking) {
              const closeIdx = remaining.indexOf('</think>');
              if (closeIdx !== -1) {
                const thinkPart = remaining.slice(0, closeIdx);
                thinkingContent += thinkPart;
                if (thinkPart) {
                  res.write(`data: ${JSON.stringify({ type: 'thinking', content: thinkPart })}\n\n`);
                }
                isThinking = false;
                remaining = remaining.slice(closeIdx + 8);
              } else {
                thinkingContent += remaining;
                res.write(`data: ${JSON.stringify({ type: 'thinking', content: remaining })}\n\n`);
                remaining = '';
              }
            } else {
              const openIdx = remaining.indexOf('<think>');
              if (openIdx !== -1) {
                const contentPart = remaining.slice(0, openIdx);
                if (contentPart) {
                  fullContent += contentPart;
                  res.write(`data: ${JSON.stringify({ type: 'content', content: contentPart })}\n\n`);
                }
                isThinking = true;
                remaining = remaining.slice(openIdx + 7);
              } else {
                fullContent += remaining;
                res.write(`data: ${JSON.stringify({ type: 'content', content: remaining })}\n\n`);
                remaining = '';
              }
            }
          }
        } catch {
          // Skip unparseable chunks
        }
      }
    }

    const durationMs = Date.now() - startTime;

    // Estimate tokens if not provided by API
    if (tokensCompletion === 0) {
      tokensCompletion = Math.ceil((fullContent.length + thinkingContent.length) / 4);
    }
    if (tokensPrompt === 0) {
      const promptText = apiMessages.map(m => m.content).join(' ');
      tokensPrompt = Math.ceil(promptText.length / 4);
    }

    const tokensPerSecond = durationMs > 0 ? ((tokensCompletion / (durationMs / 1000)).toFixed(1)) : '0';

    // Send stats
    res.write(`data: ${JSON.stringify({
      type: 'stats',
      tokens_prompt: tokensPrompt,
      tokens_completion: tokensCompletion,
      duration_ms: durationMs,
      tokens_per_second: parseFloat(tokensPerSecond),
    })}\n\n`);

    // Save assistant message
    const assistantMsgId = uuidv4();
    db.prepare(`INSERT INTO messages (id, conversation_id, role, content, thinking_content, tokens_prompt, tokens_completion, duration_ms)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(assistantMsgId, conversation_id, 'assistant', fullContent, thinkingContent, tokensPrompt, tokensCompletion, durationMs);

    // Update conversation timestamp and auto-title if first message
    const msgCount = (db.prepare('SELECT COUNT(*) as count FROM messages WHERE conversation_id = ?').get(conversation_id) as any).count;
    if (msgCount <= 2) {
      // Auto-title from first user message
      const title = content.slice(0, 80) + (content.length > 80 ? '...' : '');
      db.prepare('UPDATE conversations SET title = ?, updated_at = datetime(\'now\') WHERE id = ?').run(title, conversation_id);
    } else {
      db.prepare('UPDATE conversations SET updated_at = datetime(\'now\') WHERE id = ?').run(conversation_id);
    }

    res.write('data: [DONE]\n\n');
    res.end();

  } catch (err: any) {
    const errorMsg = err.message || 'Unknown error';
    res.write(`data: ${JSON.stringify({ type: 'error', content: `Stream error: ${errorMsg}` })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  }
});

export default router;
