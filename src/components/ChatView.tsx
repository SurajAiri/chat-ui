import { useState, useRef, useEffect, useCallback } from 'react';
import {
  fetchMessages,
  getCachedModels,
  fetchConversation,
  patchConversation,
  sendMessage,
  saveLastSelection,
  getLastSelection,
  type Message,
  type StreamEvent,
  type Provider,
  type CachedModel,
} from '../api';

interface Props {
  conversationId: string;
  providers: Provider[];
  onConversationUpdated: () => void;
}

export default function ChatView({ conversationId, providers, onConversationUpdated }: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');

  // Streaming — ref-based accumulation + RAF rendering
  const [streamTick, setStreamTick] = useState(0);
  const streamingRef = useRef(false);
  const thinkingRef = useRef('');
  const contentRef = useRef('');
  const statsRef = useRef<StreamEvent | null>(null);
  const rafIdRef = useRef(0);

  const [expandedThinking, setExpandedThinking] = useState<Set<string>>(new Set());

  // Model selector
  const [providerId, setProviderId] = useState('');
  const [modelId, setModelId] = useState('');
  const [models, setModels] = useState<CachedModel[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [customModel, setCustomModel] = useState('');

  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const cidRef = useRef(conversationId);
  cidRef.current = conversationId;

  // RAF-based render for streaming
  const scheduleRender = useCallback(() => {
    if (rafIdRef.current) return;
    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = 0;
      setStreamTick((t) => t + 1);
    });
  }, []);

  useEffect(() => {
    return () => { if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current); };
  }, []);

  // ── Load conversation details + messages ──
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const [msgs, conv] = await Promise.all([
          fetchMessages(conversationId),
          fetchConversation(conversationId),
        ]);
        if (cancelled) return;
        setMessages(Array.isArray(msgs) ? msgs : []);
        if (conv) {
          // Use conversation's provider, fallback to localStorage, fallback to first provider
          const last = getLastSelection();
          const pid = conv.provider_id || last.providerId || (providers[0]?.id ?? '');
          setProviderId(pid);
          const mid = conv.model && conv.model !== 'default' ? conv.model : (last.modelId || '');
          setModelId(mid);
        }
      } catch { /* ignore */ }
    })();

    return () => { cancelled = true; };
  }, [conversationId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Load cached models when provider changes ──
  useEffect(() => {
    if (!providerId) return;
    let cancelled = false;
    setLoadingModels(true);
    setShowCustomInput(false);

    getCachedModels(providerId, true)
      .then((list: CachedModel[]) => {
        if (cancelled) return;
        setModels(list);
        // If no models cached, show custom input
        if (list.length === 0) {
          setShowCustomInput(true);
        }
        // Auto-select model if current one isn't in the list
        if (list.length > 0 && (!modelId || modelId === 'default' || !list.some((m) => m.model_id === modelId))) {
          const first = list[0].model_id;
          setModelId(first);
          if (conversationId) patchConversation(conversationId, { model: first, provider_id: providerId });
          saveLastSelection(providerId, first);
        }
      })
      .catch(() => { if (!cancelled) { setModels([]); setShowCustomInput(true); } })
      .finally(() => { if (!cancelled) setLoadingModels(false); });

    return () => { cancelled = true; };
  }, [providerId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Auto-scroll ──
  const scroll = useCallback(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => { scroll(); }, [messages, scroll]);
  useEffect(() => { if (streamingRef.current) scroll(); }, [streamTick, scroll]);

  // ── Send message ──
  const handleSend = useCallback(() => {
    const model = showCustomInput ? customModel.trim() : modelId;
    if (!input.trim() || !conversationId || streamingRef.current || !model || model === 'default') return;

    const text = input.trim();
    setInput('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';

    // Save custom model if used
    if (showCustomInput && customModel.trim()) {
      patchConversation(conversationId, { model: customModel.trim(), provider_id: providerId });
      saveLastSelection(providerId, customModel.trim());
    }

    const tempMsg: Message = {
      id: `temp-${Date.now()}`,
      conversation_id: conversationId,
      role: 'user',
      content: text,
      thinking_content: '',
      tokens_prompt: 0,
      tokens_completion: 0,
      duration_ms: 0,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempMsg]);

    streamingRef.current = true;
    thinkingRef.current = '';
    contentRef.current = '';
    statsRef.current = null;
    setStreamTick(0);

    const savedId = conversationId;

    abortRef.current = sendMessage(
      savedId,
      text,
      (ev) => {
        switch (ev.type) {
          case 'thinking': thinkingRef.current += ev.content || ''; break;
          case 'content': contentRef.current += ev.content || ''; break;
          case 'stats': statsRef.current = ev; break;
          case 'error': contentRef.current += `\n\n**Error:** ${ev.content}`; break;
        }
        scheduleRender();
      },
      () => {
        fetchMessages(savedId)
          .then((msgs) => {
            if (cidRef.current === savedId) {
              streamingRef.current = false;
              thinkingRef.current = '';
              contentRef.current = '';
              statsRef.current = null;
              setMessages(Array.isArray(msgs) ? msgs : []);
              setStreamTick((t) => t + 1);
              onConversationUpdated();
            }
          })
          .catch(() => {
            streamingRef.current = false;
            setStreamTick((t) => t + 1);
          });
      },
    );
  }, [input, conversationId, modelId, customModel, showCustomInput, providerId, onConversationUpdated, scheduleRender]);

  // ── Provider change ──
  const onProviderChange = useCallback((pid: string) => {
    setProviderId(pid);
    setModelId('');
    setModels([]);
    if (conversationId) patchConversation(conversationId, { provider_id: pid });
    saveLastSelection(pid, '');
  }, [conversationId]);

  // ── Model change ──
  const onModelChange = useCallback((mid: string) => {
    if (mid === '__custom__') {
      setShowCustomInput(true);
      return;
    }
    setShowCustomInput(false);
    setModelId(mid);
    setCustomModel('');
    if (conversationId) patchConversation(conversationId, { model: mid });
    saveLastSelection(providerId, mid);
  }, [conversationId, providerId]);

  // ── Custom model confirm ──
  const confirmCustomModel = useCallback(() => {
    const m = customModel.trim();
    if (m && conversationId) {
      setModelId(m);
      patchConversation(conversationId, { model: m });
      saveLastSelection(providerId, m);
    }
  }, [customModel, conversationId, providerId]);

  // ── Textarea auto-resize ──
  const autoResize = () => {
    const el = textareaRef.current;
    if (el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 200) + 'px'; }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  // Read streaming from refs
  const isStreaming = streamingRef.current;
  const streamThinking = thinkingRef.current;
  const streamContent = contentRef.current;
  const streamStats = statsRef.current;

  const effectiveModel = showCustomInput ? customModel.trim() : modelId;
  const canSend = !!(input.trim() && !isStreaming && effectiveModel && effectiveModel !== 'default');

  void streamTick;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* ── Header: Provider & Model ── */}
      <div style={{ flexShrink: 0, borderBottom: '1px solid var(--color-border-subtle)', padding: '8px 16px' }}>
        <div className="max-w-3xl mx-auto flex items-center gap-3 flex-wrap">
          <label className="text-[10px] uppercase tracking-wider text-[var(--color-dark-300)] font-medium">Provider</label>
          <select
            value={providerId}
            onChange={(e) => onProviderChange(e.target.value)}
            className="px-2.5 py-1.5 bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)] rounded-lg text-xs text-white focus:outline-none focus:border-[var(--color-accent-500)] min-w-[120px]"
          >
            {providers.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>

          <label className="text-[10px] uppercase tracking-wider text-[var(--color-dark-300)] font-medium ml-2">Model</label>
          {loadingModels ? (
            <span className="text-xs text-[var(--color-dark-300)]">Loading...</span>
          ) : !showCustomInput ? (
            <select
              value={modelId}
              onChange={(e) => onModelChange(e.target.value)}
              className="px-2.5 py-1.5 bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)] rounded-lg text-xs text-white focus:outline-none focus:border-[var(--color-accent-500)] min-w-[180px]"
            >
              {models.map((m) => (
                <option key={m.model_id} value={m.model_id}>{m.model_id}</option>
              ))}
              <option value="__custom__">✎ Custom model...</option>
            </select>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Enter model name"
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value)}
                onBlur={confirmCustomModel}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); confirmCustomModel(); (e.target as HTMLInputElement).blur(); } }}
                className="px-2.5 py-1.5 bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)] rounded-lg text-xs text-white placeholder-[var(--color-dark-400)] focus:outline-none focus:border-[var(--color-accent-500)] w-[200px]"
                autoFocus
              />
              {models.length > 0 && (
                <button type="button" onClick={() => setShowCustomInput(false)}
                  className="text-xs text-[var(--color-dark-300)] hover:text-white transition-colors">
                  ← Back
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Messages ── */}
      <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', padding: '24px 16px', minHeight: 0 }}>
        <div className="max-w-3xl mx-auto space-y-6">
          {messages.map((msg) => (
            <MessageBubble
              key={msg.id}
              message={msg}
              expanded={expandedThinking.has(msg.id)}
              onToggle={() => setExpandedThinking((s) => {
                const n = new Set(s);
                n.has(msg.id) ? n.delete(msg.id) : n.add(msg.id);
                return n;
              })}
            />
          ))}

          {isStreaming && (
            <div className="flex gap-3">
              <BotIcon />
              <div className="flex-1 min-w-0">
                {streamThinking && (
                  <div className="mb-3 p-3 rounded-xl bg-[var(--color-accent-500)]/5 border border-[var(--color-accent-500)]/10">
                    <div className="flex items-center gap-2 mb-2 text-xs font-medium text-[var(--color-accent-400)]">
                      <span className="thinking-indicator">◆</span> Thinking...
                    </div>
                    <div className="text-sm text-[var(--color-dark-200)] whitespace-pre-wrap">{streamThinking}</div>
                  </div>
                )}
                {streamContent ? (
                  <div className="markdown-content text-sm text-[var(--color-dark-100)] whitespace-pre-wrap">{streamContent}</div>
                ) : !streamThinking ? (
                  <div className="flex gap-1.5 py-2">
                    <div className="w-2 h-2 rounded-full bg-[var(--color-accent-400)] dot-1" />
                    <div className="w-2 h-2 rounded-full bg-[var(--color-accent-400)] dot-2" />
                    <div className="w-2 h-2 rounded-full bg-[var(--color-accent-400)] dot-3" />
                  </div>
                ) : null}
                {streamStats && <Stats ev={streamStats} />}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Input ── */}
      <div style={{ flexShrink: 0, borderTop: '1px solid var(--color-border-subtle)', padding: 16 }}>
        <div className="max-w-3xl mx-auto flex gap-3 items-end">
          <div className="flex-1">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => { setInput(e.target.value); autoResize(); }}
              onKeyDown={onKeyDown}
              placeholder={(!effectiveModel || effectiveModel === 'default') ? 'Select a model above first...' : 'Send a message...'}
              rows={1}
              disabled={!effectiveModel || effectiveModel === 'default'}
              className="w-full px-4 py-3 bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)] rounded-xl text-sm text-white placeholder-[var(--color-dark-300)] focus:outline-none focus:border-[var(--color-accent-500)] transition-colors resize-none disabled:opacity-50"
            />
          </div>
          <button
            type="button"
            onClick={handleSend}
            disabled={!canSend}
            className="p-3 rounded-xl bg-[var(--color-accent-500)] text-white hover:bg-[var(--color-accent-600)] disabled:opacity-30 transition-colors flex-shrink-0"
          >
            <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
              <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Sub-components ───

function BotIcon() {
  return (
    <div className="w-8 h-8 rounded-lg bg-[var(--color-accent-500)]/20 flex items-center justify-center flex-shrink-0 mt-0.5">
      <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24" className="text-[var(--color-accent-400)]">
        <path d="M12 2a2 2 0 012 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 017 7h1a1 1 0 110 2h-1.07A7 7 0 0113 22h-2a7 7 0 01-6.93-6H3a1 1 0 110-2h1a7 7 0 017-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 012-2z" />
      </svg>
    </div>
  );
}

function MessageBubble({ message, expanded, onToggle }: {
  message: Message;
  expanded: boolean;
  onToggle: () => void;
}) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] px-4 py-3 rounded-2xl rounded-br-md bg-[var(--color-accent-500)] text-white text-sm whitespace-pre-wrap">
          {message.content}
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3">
      <BotIcon />
      <div className="flex-1 min-w-0">
        {message.thinking_content && (
          <div className="mb-3">
            <button type="button" onClick={onToggle}
              className="flex items-center gap-1.5 text-xs font-medium text-[var(--color-accent-400)] hover:text-[var(--color-accent-300)] transition-colors mb-1">
              <svg width="12" height="12" fill="currentColor" viewBox="0 0 24 24" className={`transition-transform ${expanded ? 'rotate-90' : ''}`}>
                <path d="M8 5v14l11-7z" />
              </svg>
              Thinking
            </button>
            {expanded && (
              <div className="p-3 rounded-xl bg-[var(--color-accent-500)]/5 border border-[var(--color-accent-500)]/10 text-sm text-[var(--color-dark-200)] whitespace-pre-wrap">
                {message.thinking_content}
              </div>
            )}
          </div>
        )}
        <div className="markdown-content text-sm text-[var(--color-dark-100)] whitespace-pre-wrap">{message.content}</div>
        {(message.tokens_completion > 0 || message.duration_ms > 0) && (
          <Stats ev={{
            type: 'stats',
            tokens_prompt: message.tokens_prompt,
            tokens_completion: message.tokens_completion,
            duration_ms: message.duration_ms,
            tokens_per_second: message.duration_ms > 0 ? message.tokens_completion / (message.duration_ms / 1000) : 0,
          }} />
        )}
      </div>
    </div>
  );
}

function Stats({ ev }: { ev: StreamEvent }) {
  return (
    <div className="flex items-center gap-3 mt-2 text-[10px] text-[var(--color-dark-300)] font-mono flex-wrap">
      {ev.tokens_per_second != null && ev.tokens_per_second > 0 && (
        <span className="px-2 py-0.5 rounded-md bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)]">
          ⚡ {ev.tokens_per_second.toFixed(1)} tok/s
        </span>
      )}
      {ev.tokens_prompt != null && ev.tokens_prompt > 0 && (
        <span className="px-2 py-0.5 rounded-md bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)]">
          ↑ {ev.tokens_prompt}
        </span>
      )}
      {ev.tokens_completion != null && ev.tokens_completion > 0 && (
        <span className="px-2 py-0.5 rounded-md bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)]">
          ↓ {ev.tokens_completion}
        </span>
      )}
      {ev.duration_ms != null && ev.duration_ms > 0 && (
        <span className="px-2 py-0.5 rounded-md bg-[var(--color-dark-700)] border border-[var(--color-border-subtle)]">
          ⏱ {(ev.duration_ms / 1000).toFixed(1)}s
        </span>
      )}
    </div>
  );
}
