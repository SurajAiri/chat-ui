import { useState, useEffect, useCallback } from 'react';
import { Routes, Route, Navigate, useParams, useNavigate } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import ChatView from './components/ChatView';
import SettingsModal from './components/SettingsModal';
import {
  fetchConversations,
  fetchProviders,
  newConversation,
  removeConversation,
  type Conversation,
  type Provider,
} from './api';

// ─── Empty Chat Placeholder ───
function EmptyChat() {
  return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div className="text-center">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-[var(--color-dark-700)] flex items-center justify-center">
          <svg width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24" className="text-[var(--color-accent-400)]">
            <path d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
          </svg>
        </div>
        <h2 className="text-lg font-medium text-white mb-1">Start a conversation</h2>
        <p className="text-sm text-[var(--color-dark-300)]">Create a new chat to get started</p>
      </div>
    </div>
  );
}

// ─── Chat Route (reads :id from URL) ───
function ChatRoute({ providers, onConversationUpdated }: { providers: Provider[]; onConversationUpdated: () => void }) {
  const { id } = useParams<{ id: string }>();
  if (!id) return <EmptyChat />;
  return <ChatView conversationId={id} providers={providers} onConversationUpdated={onConversationUpdated} />;
}

// ─── Main App ───
export default function App() {
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const navigate = useNavigate();

  const refreshConvs = useCallback(async () => {
    try {
      const data = await fetchConversations();
      setConvs(Array.isArray(data) ? data : []);
    } catch { /* ignore */ }
  }, []);

  const refreshProviders = useCallback(async () => {
    try {
      const data = await fetchProviders();
      setProviders(Array.isArray(data) ? data : []);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    refreshConvs();
    refreshProviders();
  }, [refreshConvs, refreshProviders]);

  const handleNewChat = useCallback(async () => {
    if (providers.length === 0) {
      setShowSettings(true);
      return;
    }
    try {
      const conv = await newConversation({
        provider_id: providers[0].id,
        model: 'default',
        title: 'New Chat',
      });
      await refreshConvs();
      navigate(`/chat/${conv.id}`);
    } catch (err) {
      console.error('Failed to create chat:', err);
    }
  }, [providers, refreshConvs, navigate]);

  const handleDelete = useCallback(async (id: string) => {
    try {
      await removeConversation(id);
      await refreshConvs();
      // If we're currently viewing the deleted conversation, go to /chat
      if (window.location.pathname === `/chat/${id}`) {
        navigate('/chat');
      }
    } catch { /* ignore */ }
  }, [refreshConvs, navigate]);

  const handleSelect = useCallback((id: string) => {
    navigate(`/chat/${id}`);
  }, [navigate]);

  const handleSettingsClose = useCallback(() => {
    setShowSettings(false);
    refreshProviders();
  }, [refreshProviders]);

  // Get active conversation ID from current URL
  const pathMatch = window.location.pathname.match(/^\/chat\/(.+)$/);
  const activeId = pathMatch ? pathMatch[1] : null;

  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden', background: 'var(--color-dark-900)' }}>
      <Sidebar
        conversations={convs}
        activeId={activeId}
        onSelect={handleSelect}
        onNewChat={handleNewChat}
        onSettings={() => setShowSettings(true)}
        onDelete={handleDelete}
      />

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, overflow: 'hidden' }}>
        <Routes>
          <Route path="/" element={<Navigate to="/chat" replace />} />
          <Route path="/chat" element={<EmptyChat />} />
          <Route path="/chat/:id" element={<ChatRoute providers={providers} onConversationUpdated={refreshConvs} />} />
        </Routes>
      </div>

      {showSettings && <SettingsModal onClose={handleSettingsClose} />}
    </div>
  );
}
