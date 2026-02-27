import type { Conversation } from '../api';

interface Props {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onProviders: () => void;
  onDelete: (id: string) => void;
}

export default function Sidebar({ conversations, activeId, onSelect, onNewChat, onProviders, onDelete }: Props) {
  return (
    <div
      style={{
        width: 280,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        borderRight: '1px solid var(--color-border-subtle)',
        background: 'rgba(18,18,26,0.8)',
        backdropFilter: 'blur(20px)',
      }}
    >
      {/* Header */}
      <div className="p-4 flex items-center justify-between border-b border-[var(--color-border-subtle)]">
        <h1 className="text-base font-semibold text-white tracking-tight">Chat UI</h1>
        <button
          type="button"
          onClick={onProviders}
          className="p-2 rounded-lg hover:bg-[var(--color-surface-glass-hover)] text-[var(--color-dark-200)] hover:text-white transition-colors"
          title="Settings"
        >
          <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path d="M12.22 2h-.44a2 2 0 00-2 2v.18a2 2 0 01-1 1.73l-.43.25a2 2 0 01-2 0l-.15-.08a2 2 0 00-2.73.73l-.22.38a2 2 0 00.73 2.73l.15.1a2 2 0 011 1.72v.51a2 2 0 01-1 1.74l-.15.09a2 2 0 00-.73 2.73l.22.38a2 2 0 002.73.73l.15-.08a2 2 0 012 0l.43.25a2 2 0 011 1.73V20a2 2 0 002 2h.44a2 2 0 002-2v-.18a2 2 0 011-1.73l.43-.25a2 2 0 012 0l.15.08a2 2 0 002.73-.73l.22-.39a2 2 0 00-.73-2.73l-.15-.08a2 2 0 01-1-1.74v-.5a2 2 0 011-1.74l.15-.09a2 2 0 00.73-2.73l-.22-.38a2 2 0 00-2.73-.73l-.15.08a2 2 0 01-2 0l-.43-.25a2 2 0 01-1-1.73V4a2 2 0 00-2-2z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
      </div>

      {/* New Chat */}
      <div className="p-3">
        <button
          type="button"
          onClick={onNewChat}
          className="w-full flex items-center gap-2 px-3 py-2.5 text-sm font-medium rounded-xl bg-[var(--color-accent-500)] text-white hover:bg-[var(--color-accent-600)] transition-colors shadow-lg shadow-[var(--color-accent-500)]/20"
        >
          <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M12 5v14m-7-7h14" /></svg>
          New Chat
        </button>
      </div>

      {/* List */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 12px 12px' }}>
        {conversations.length === 0 ? (
          <div className="text-center py-12 text-[var(--color-dark-400)] text-sm">No conversations yet</div>
        ) : (
          <div className="space-y-1">
            {conversations.map((c) => (
              <div
                key={c.id}
                onClick={() => onSelect(c.id)}
                className={`group relative flex items-center px-3 py-2.5 rounded-xl cursor-pointer transition-all ${
                  activeId === c.id
                    ? 'bg-[var(--color-accent-500)]/10 border border-[var(--color-border-accent)] text-white'
                    : 'hover:bg-[var(--color-surface-glass-hover)] text-[var(--color-dark-100)] border border-transparent'
                }`}
              >
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{c.title}</div>
                  <div className="text-xs text-[var(--color-dark-300)] mt-0.5 truncate">{c.model}</div>
                </div>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onDelete(c.id); }}
                  className="absolute right-2 p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-red-500/10 text-[var(--color-dark-300)] hover:text-red-400 transition-all"
                >
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12" /></svg>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
