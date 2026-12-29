
import React, { useEffect, useState } from 'react';
import { PageShell } from '../../components/common/PageShell';

interface Conversation {
  id: string;
  lastMessage?: string;
  lastMessageAt?: string;
  labName?: string;
  offerTitle?: string;
}

interface Message {
  id: string;
  threadId: string;
  senderId: string;
  content: string;
  readAt?: string | null;
  createdAt: string;
}

export const StudentMessagesPage: React.FC = () => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const getHeaders = (): HeadersInit => {
    const token = localStorage.getItem('fitwell_token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  useEffect(() => {
    const controller = new AbortController();

    const loadConversations = async () => {
      try {
        const res = await fetch('/api/student/messages', {
          headers: getHeaders(),
          credentials: 'include',
          signal: controller.signal,
        });

        if (!res.ok) throw new Error(`Erreur ${res.status}`);

        const data = await res.json();
        setConversations(data.conversations || []);
      } catch (err) {
        if (err instanceof Error && err.name !== 'AbortError') {
          setError(err.message);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    loadConversations();
    return () => controller.abort();
  }, []);

  const openConversation = async (id: string) => {
    setSelectedId(id);
    setMessages([]);
    setError('');

    try {
      const res = await fetch(`/api/student/messages/${id}`, {
        headers: getHeaders(),
        credentials: 'include',
      });

      if (!res.ok) throw new Error(`Erreur ${res.status}`);

      const data = await res.json();
      setMessages(data.messages || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load messages.');
    }
  };
  const sendMessage = async () => {
    if (!selectedId || !newMessage.trim() || sending) return;

    setSending(true);
    setError('');

    try {
      const res = await fetch(`/api/student/messages/${selectedId}`, {
        method: 'POST',
        headers: {
          ...getHeaders(),
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ content: newMessage.trim() }),
      });

      if (!res.ok) {
        const errorText = await res.text();
        console.log('DELETE ERROR:', res.status, errorText);
        throw new Error(`Erreur ${res.status}: ${errorText}`);
      }

      setNewMessage('');
      await openConversation(selectedId);

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };
  const handleDeleteMessage = async (messageId: string) => {
    if (!selectedId || deletingId) return;

    const confirmed = window.confirm('Voulez-vous vraiment supprimer ce message ?');
    if (!confirmed) return;

    setDeletingId(messageId);
    setError('');

    try {
      const res = await fetch(
        `/api/student/messages/${selectedId}/${messageId}`,
        {
          method: 'DELETE',
          headers: getHeaders(),
          credentials: 'include',
        }
      );

      if (!res.ok) {
        throw new Error(`Erreur ${res.status}`);
      }

      setMessages((prev) => prev.filter((m) => m.id !== messageId));

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete message.');
    } finally {
      setDeletingId(null);
    }
  };
  return (
    <PageShell
      title="Messages"
      subtitle="Your conversations with research laboratories"
      phase="Phase 4 (Messages & Assistant)"
      pdfPage={8}
      badgeLabel="Drafts Private"
    >
      <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)_240px] gap-3 min-h-[650px]">

        {/* LEFT: Conversations */}
        <div className="bg-[#E8D5B9] rounded-xl border border-[#C5AE90] p-3">
          <h2 className="font-serif text-xl font-bold text-[#241814] mb-4">
            Conversations
          </h2>

          {loading && <p className="text-sm">Loading...</p>}

          {conversations.map((conversation) => (
            <button
              key={conversation.id}
              onClick={() => openConversation(conversation.id)}
              className={`w-full text-left p-3 rounded-xl mb-2 border ${selectedId === conversation.id
                ? 'bg-[#F5E9D7] border-[#8C725B]'
                : 'bg-[#DFCAAC] border-transparent'
                }`}
            >
              <div>
                <p className="font-semibold text-sm text-[#241814]">
                  {conversation.labName || 'Research Partner'}
                </p>
                <p className="text-xs text-[#66554D] mt-1">
                  {conversation.offerTitle || 'Research offer'}
                </p>
              </div>
              <p className="text-xs text-[#66554D] mt-1 truncate">
                {conversation.lastMessage || 'Start a conversation...'}
              </p>
              <p className="text-[10px] text-[#66554D] mt-2">
                {conversation.lastMessageAt
                  ? new Date(conversation.lastMessageAt).toLocaleString()
                  : 'New conversation'}
              </p>
            </button>
          ))}

          {!loading && conversations.length === 0 && (
            <p className="text-sm text-[#66554D]">
              No conversations yet.
            </p>
          )}
        </div>

        {/* CENTER: Chat */}
        <div className="bg-[#F5EBDD] rounded-xl border border-[#C5AE90] flex flex-col min-h-[600px]">

          <div className="p-4 border-b border-[#C5AE90]">
            <h2 className="font-serif text-xl font-bold text-[#241814]">
              {selectedId ? 'Conversation' : 'Select a conversation'}
            </h2>
            <p className="text-xs text-[#66554D]">
              Direct conversation with the research laboratory
            </p>
          </div>

          <div className="flex-1 p-4 space-y-3 overflow-y-auto">
            {error && (
              <p className="text-sm text-red-700">{error}</p>
            )}

            {!selectedId && (
              <p className="text-center text-sm text-[#66554D] mt-16">
                Select a conversation to view your messages.
              </p>
            )}

            {selectedId && messages.length === 0 && (
              <p className="text-center text-sm text-[#66554D] mt-16">
                No messages yet. Start the conversation!
              </p>
            )}

            {messages.map((message) => (
              <div
                key={message.id}
                className="max-w-[85%] p-3 rounded-xl bg-[#E2CEB0] text-[#241814]"
              >
                <p className="text-sm">{message.content}</p>

                <div className="flex justify-between items-center mt-2">
                  <p className="text-[10px] text-[#66554D]">
                    {new Date(message.createdAt).toLocaleString()}
                  </p>

                  <button
                    onClick={() => handleDeleteMessage(message.id)}
                    disabled={deletingId === message.id}
                    className="text-xs text-red-700 hover:text-red-900 font-medium disabled:opacity-50"
                  >
                    {deletingId === message.id ? 'Suppression...' : 'Supprimer'}
                  </button>
                </div>
              </div>
            ))}

            {selectedId && (
              <div className="p-3 border-t border-[#C5AE90] flex gap-2">
                <textarea
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder="Write a reply..."
                  rows={2}
                  className="flex-1 resize-none p-3 rounded-xl bg-white border border-[#C5AE90] text-sm text-[#241814]"
                />

                <button
                  onClick={sendMessage}
                  disabled={!newMessage.trim() || sending}
                  className="px-5 rounded-xl bg-[#751D32] text-white font-semibold disabled:opacity-50"
                >
                  {sending ? '...' : 'Send'}
                </button>
              </div>
            )}
          </div>
        </div>
        {/* RIGHT: Assistant */}
        <div className="space-y-4">
          <div className="bg-[#E8D5B9] rounded-xl p-4 border border-[#C5AE90]">
            <h3 className="font-serif font-bold text-lg text-[#241814] mb-3">
              ✦ Assistant
            </h3>

            <div className="bg-[#751D32] text-white rounded-xl p-3">
              <p className="font-semibold text-sm mb-2">
                Thread summary
              </p>
              <p className="text-xs leading-relaxed">
                Your conversation with the research laboratory.
                Keep your discussion professional and clear.
              </p>
            </div>

            <p className="text-xs text-[#66554D] mt-4 mb-2">
              Suggested replies
            </p>

            {[
              'Thank you for your response.',
              'Could you provide more details?',
              'I am available for an interview.'
            ].map((reply) => (
              <button
                key={reply}
                onClick={() => setNewMessage(reply)}
                className="w-full text-left text-xs bg-[#751D32] text-white p-3 rounded-xl mb-2 hover:bg-[#5B1627]"
              >
                {reply}
              </button>
            ))}
          </div>

          <div className="bg-[#E8D5B9] rounded-xl p-3 border border-[#C5AE90]">
            <p className="text-xs text-[#66554D]">
              Your messages are linked to your applications and remain
              available in your conversation history.
            </p>
          </div>
        </div>

      </div>
    </PageShell>
  );

};
