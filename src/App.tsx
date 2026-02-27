import { useState, useEffect, useCallback } from 'react';
import { Routes, Route, Navigate, useParams, useNavigate, useLocation } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import ChatView from './components/ChatView';
import ProvidersPage from './components/ProvidersPage';
import ModelsPage from './components/ModelsPage';
import {
  fetchConversations,
  fetchProviders,
  newConversation,
  removeConversation,
  getLastSelection,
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

// ─── Chat Route ───
function ChatRoute({ providers, onConversationUpdated }: { providers: Provider[]; onConversationUpdated: () => void }) {
  const { id } = useParams<{ id: string }>();
  if (!id) return <EmptyChat />;
  return <ChatView conversationId={id} providers={providers} onConversationUpdated={onConversationUpdated} />;
}

// ─── Main App ───
export default function App() {
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const navigate = useNavigate();
  const location = useLocation();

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

  // Re-fetch providers when navigating back from /providers
  useEffect(() => {
    if (location.pathname.startsWith('/chat')) {
      refreshProviders();
    }
  }, [location.pathname, refreshProviders]);

  const handleNewChat = useCallback(async () => {
    if (providers.length === 0) {
      navigate('/providers');
      return;
    }
    try {
      // Use last selection from localStorage
      const last = getLastSelection();
      const pid = last.providerId && providers.find((p) => p.id === last.providerId)
        ? last.providerId
        : providers[0].id;
      const model = last.modelId || 'default';

      const conv = await newConversation({ provider_id: pid, model, title: 'New Chat' });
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
      if (location.pathname === `/chat/${id}`) {
        navigate('/chat');
      }
    } catch { /* ignore */ }
  }, [refreshConvs, navigate, location.pathname]);

  const handleSelect = useCallback((id: string) => {
    navigate(`/chat/${id}`);
  }, [navigate]);

  // Get active conversation ID from URL
  const chatMatch = location.pathname.match(/^\/chat\/(.+)$/);
  const activeId = chatMatch ? chatMatch[1] : null;

  // Determine if we're on a non-chat page (providers, models)
  const isFullPage = location.pathname.startsWith('/providers');

  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden', background: 'var(--color-dark-900)' }}>
      {/* Sidebar — hidden on full-page routes */}
      {!isFullPage && (
        <Sidebar
          conversations={convs}
          activeId={activeId}
          onSelect={handleSelect}
          onNewChat={handleNewChat}
          onProviders={() => navigate('/providers')}
          onDelete={handleDelete}
        />
      )}

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, overflow: 'hidden' }}>
        <Routes>
          <Route path="/" element={<Navigate to="/chat" replace />} />
          <Route path="/chat" element={<EmptyChat />} />
          <Route path="/chat/:id" element={<ChatRoute providers={providers} onConversationUpdated={refreshConvs} />} />
          <Route path="/providers" element={<ProvidersPage />} />
          <Route path="/providers/:id/models" element={<ModelsPage />} />
        </Routes>
      </div>
    </div>
  );
}
