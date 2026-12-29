import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2, ExternalLink, Calendar, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { MessageAssistantPanel, DetectedInterview } from '../../components/messages/MessageAssistantPanel';
import { ScheduleInterviewModal } from '../../components/lab/ScheduleInterviewModal';

interface LabConversation {
  id: string;
  applicationId?: string;
  offerId?: string;
  offerTitle?: string;
  labName?: string;
  studentName?: string;
  studentLevel?: string;
  studentUniversity?: string;
  lastMessage?: string;
  lastMessageAt?: string;
  unreadCount?: number;
}

interface Message {
  id: string;
  threadId: string;
  senderId: string;
  content: string;
  readAt?: string | null;
  createdAt: string;
}

export const LabMessagesPage: React.FC = () => {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<LabConversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [detectedInterview, setDetectedInterview] = useState<DetectedInterview | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleDefaults, setScheduleDefaults] = useState<{ date: string; time: string; notes: string }>({
    date: '',
    time: '',
    notes: '',
  });
  const [scheduleBanner, setScheduleBanner] = useState<{ type: 'ok' | 'warn'; text: string } | null>(null);

  const getHeaders = (): HeadersInit => {
    const token = localStorage.getItem('fitwell_token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const loadConversations = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/api/lab/messages', {
        headers: getHeaders(),
        credentials: 'include',
        signal,
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const data = await res.json();
      setConversations(data.conversations || []);
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        setError(err.message);
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadConversations(controller.signal);
    const interval = window.setInterval(() => {
      loadConversations();
    }, 7000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [loadConversations]);

  // Poll active thread messages every 7 seconds without resetting draft input
  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    const interval = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/lab/messages/${selectedId}`, {
          headers: getHeaders(),
          credentials: 'include',
          cache: 'no-store',
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        const incoming: Message[] = data.messages || [];
        setMessages((prev) => {
          if (
            prev.length === incoming.length &&
            prev[prev.length - 1]?.id === incoming[incoming.length - 1]?.id
          ) {
            return prev;
          }
          window.dispatchEvent(new Event('fitwell:badges-updated'));
          return incoming;
        });
      } catch {
        // Silent polling failure so messaging stays smooth
      }
    }, 7000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [selectedId]);

  const openConversation = async (id: string) => {
    setSelectedId(id);
    setMessages([]);
    setError('');
    setConfirmDeleteId(null);
    setDetectedInterview(null);
    setScheduleBanner(null);

    try {
      const res = await fetch(`/api/lab/messages/${id}`, {
        headers: getHeaders(),
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(res.status === 404 ? 'Conversation not found.' : `Error ${res.status}`);
      const data = await res.json();
      setMessages(data.messages || []);
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c))
      );
      window.dispatchEvent(new Event('fitwell:badges-updated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load messages.');
    }
  };

  const sendMessage = async () => {
    if (!selectedId || !newMessage.trim() || sending) return;
    setSending(true);
    setError('');

    try {
      const res = await fetch(`/api/lab/messages/${selectedId}`, {
        method: 'POST',
        headers: {
          ...getHeaders(),
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ content: newMessage.trim() }),
      });
      if (!res.ok) {
        throw new Error(`Unable to send message (HTTP ${res.status})`);
      }
      setNewMessage('');
      await openConversation(selectedId);
      await loadConversations();
      window.dispatchEvent(new Event('fitwell:badges-updated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!selectedId || !confirmDeleteId || deletingId) return;
    const targetId = confirmDeleteId;
    setDeletingId(targetId);
    setError('');

    try {
      const res = await fetch(`/api/lab/messages/${selectedId}/${targetId}`, {
        method: 'DELETE',
        headers: getHeaders(),
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error(`Unable to delete message (HTTP ${res.status})`);
      }
      setMessages((prev) => prev.filter((m) => m.id !== targetId));
      setConfirmDeleteId(null);
      await loadConversations();
      window.dispatchEvent(new Event('fitwell:badges-updated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete message.');
    } finally {
      setDeletingId(null);
    }
  };

  const selectedConversation = conversations.find((c) => c.id === selectedId) || null;
  const lastMessageId = messages.length > 0 ? messages[messages.length - 1].id : null;

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-[#BFA789]/50">
        <div>
          <h1 className="font-serif text-3xl md:text-4xl font-bold text-[#241814]">Messages</h1>
          <p className="text-sm text-[#66554D] mt-1">
            Reply to candidates who applied to your laboratory offers
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#E2CEB0] border border-[#BFA789] text-xs font-semibold text-[#5B1421]">
          <span className="w-2 h-2 rounded-full bg-[#2D6A4F]" />
          Lab Inbox
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)_250px] gap-4 min-h-[600px]">
        {/* LEFT: Conversations */}
        <div className="bg-[#E8D5B9] rounded-2xl border border-[#C5AE90] p-3 flex flex-col">
          <h2 className="font-serif text-xl font-bold text-[#241814] mb-3 px-1">Conversations</h2>

          {loading && <p className="text-xs text-[#66554D] px-1">Loading...</p>}

          <div className="space-y-2 overflow-y-auto flex-1">
            {conversations.map((conversation) => (
              <button
                key={conversation.id}
                type="button"
                onClick={() => openConversation(conversation.id)}
                className={`w-full text-left p-3 rounded-xl border transition ${
                  selectedId === conversation.id
                    ? 'bg-[#F5E9D7] border-[#8C725B] shadow-xs'
                    : 'bg-[#DFCAAC] border-transparent hover:border-[#C5AE90]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-sm text-[#241814] truncate">
                    {conversation.studentName || 'Candidate'}
                  </p>
                  {conversation.unreadCount && conversation.unreadCount > 0 ? (
                    <span
                      aria-label={`${conversation.unreadCount} unread`}
                      className="px-1.5 py-0.5 rounded-full bg-[#751D32] text-white text-[10px] font-bold shrink-0"
                    >
                      {conversation.unreadCount}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-[#5B1421] font-medium mt-0.5 truncate">
                  {conversation.offerTitle || 'Research offer'}
                </p>
                <p className="text-xs text-[#66554D] mt-1 truncate">
                  {conversation.lastMessage || 'No messages yet.'}
                </p>
                <p className="text-[10px] text-[#66554D] mt-1.5">
                  {conversation.lastMessageAt
                    ? new Date(conversation.lastMessageAt).toLocaleString()
                    : 'New conversation'}
                </p>
              </button>
            ))}

            {!loading && conversations.length === 0 && (
              <p className="text-xs text-[#66554D] px-1">
                No candidate conversations yet.
              </p>
            )}
          </div>
        </div>

        {/* CENTER: Thread */}
        <div className="bg-[#F5EBDD] rounded-2xl border border-[#C5AE90] flex flex-col min-h-[600px] overflow-hidden">
          <div className="p-4 border-b border-[#C5AE90] flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-serif text-xl font-bold text-[#241814] truncate">
                {selectedConversation
                  ? selectedConversation.studentName || 'Candidate'
                  : 'Select a conversation'}
              </h2>
              <p className="text-xs text-[#66554D] mt-0.5 truncate">
                {selectedConversation?.offerTitle || 'Choose a candidate thread to read and reply'}
              </p>
            </div>
            {selectedConversation?.applicationId && (
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setScheduleDefaults({ date: '', time: '', notes: '' });
                    setScheduleOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#751D32] hover:bg-[#5B1627] text-white text-xs font-semibold transition"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Schedule interview</span>
                </button>
                <Link
                  to={`/lab/candidates/${selectedConversation.applicationId}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EFE7D8] hover:bg-white border border-[#C5AE90] text-xs font-semibold text-[#5B1421] transition"
                >
                  <span>View profile</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}
          </div>

          {scheduleBanner && (
            <div
              role="status"
              className={`mx-4 mt-3 p-3 rounded-xl border text-xs flex items-start gap-2 ${
                scheduleBanner.type === 'warn'
                  ? 'bg-amber-100 border-amber-300 text-amber-900'
                  : 'bg-emerald-100 border-emerald-300 text-emerald-900'
              }`}
            >
              {scheduleBanner.type === 'warn' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{scheduleBanner.text}</span>
            </div>
          )}

          {selectedConversation?.applicationId && detectedInterview?.detected && (
            <div
              data-testid="interview-detected-card"
              className="mx-4 mt-3 p-3.5 rounded-xl bg-[#5B1421] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#E8D5B9]" />
                  <span>Interview detected</span>
                </div>
                <p className="text-xs text-white/90">
                  {detectedInterview.date || 'Date to confirm'} · {detectedInterview.time || 'Time to confirm'}
                </p>
                {detectedInterview.summary && (
                  <p className="text-[11px] text-[#E8D5B9]/90 truncate">{detectedInterview.summary}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setScheduleDefaults({
                    date: detectedInterview.date || '',
                    time: detectedInterview.time || '',
                    notes: detectedInterview.summary || '',
                  });
                  setScheduleOpen(true);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-[#E8D5B9] hover:bg-white text-[#5B1421] text-xs font-bold shrink-0 transition"
              >
                Add to calendar
              </button>
            </div>
          )}

          <div className="flex-1 p-4 space-y-3 overflow-y-auto" aria-live="polite">
            {error && (
              <div className="p-3 rounded-xl bg-rose-100 border border-rose-300 text-xs text-rose-900">
                {error}
              </div>
            )}

            {!selectedId && (
              <p className="text-center text-sm text-[#66554D] mt-20">
                Select a conversation to view candidate messages.
              </p>
            )}

            {selectedId && messages.length === 0 && !error && (
              <p className="text-center text-sm text-[#66554D] mt-20">
                No messages yet. Send the first reply!
              </p>
            )}

            {messages.map((message) => {
              const isMine = Boolean(user?.id && message.senderId === user.id);
              return (
                <div
                  key={message.id}
                  className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[82%] p-3.5 rounded-2xl text-sm shadow-xs ${
                      isMine
                        ? 'bg-[#751D32] text-[#F5EFEB]'
                        : 'bg-[#E2CEB0] text-[#241814] border border-[#C5AE90]/60'
                    }`}
                  >
                    <p className="whitespace-pre-wrap break-words">{message.content}</p>
                    <div className="flex items-center justify-between gap-4 mt-2">
                      <span
                        className={`text-[10px] ${
                          isMine ? 'text-[#F5EFEB]/75' : 'text-[#66554D]'
                        }`}
                      >
                        {new Date(message.createdAt).toLocaleString()}
                      </span>
                      {isMine && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(message.id)}
                          disabled={deletingId === message.id}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#F5EFEB]/90 hover:text-white disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{deletingId === message.id ? 'Deleting...' : 'Delete'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {selectedId && (
            <div className="p-3 border-t border-[#C5AE90] bg-[#EFE7D8] flex gap-2">
              <textarea
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder="Write a reply..."
                rows={2}
                className="flex-1 resize-none p-3 rounded-xl bg-white border border-[#C5AE90] text-sm text-[#241814] focus:outline-none focus:ring-1 focus:ring-[#751D32]"
              />
              <button
                type="button"
                onClick={sendMessage}
                disabled={!newMessage.trim() || sending}
                className="px-5 rounded-xl bg-[#751D32] hover:bg-[#5B1627] text-white text-sm font-semibold disabled:opacity-50 transition"
              >
                {sending ? '...' : 'Send'}
              </button>
            </div>
          )}
        </div>

        {/* RIGHT: Candidate summary & Real Gemini Assistant */}
        <div className="space-y-4">
          {selectedConversation && (
            <div className="bg-[#E8D5B9] rounded-2xl p-4 border border-[#C5AE90]">
              <h3 className="font-serif font-bold text-lg text-[#241814] mb-2">Candidate</h3>
              <div className="bg-[#751D32] text-white rounded-xl p-3 space-y-1.5">
                <p className="font-semibold text-sm">{selectedConversation.studentName || 'Candidate'}</p>
                <p className="text-xs text-white/85">
                  {[selectedConversation.studentLevel, selectedConversation.studentUniversity]
                    .filter(Boolean)
                    .join(' · ') || 'Applicant'}
                </p>
                {selectedConversation.applicationId && (
                  <Link
                    to={`/lab/candidates/${selectedConversation.applicationId}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#E8D5B9] hover:text-white pt-1"
                  >
                    Open candidate profile →
                  </Link>
                )}
              </div>
            </div>
          )}

          <MessageAssistantPanel
            role="LAB"
            threadId={selectedId}
            lastMessageId={lastMessageId}
            onSelectSuggestion={(text) => setNewMessage(text)}
            onDetectedInterview={(det) => setDetectedInterview(det)}
          />

          <div className="bg-[#E8D5B9] rounded-2xl p-3 border border-[#C5AE90]">
            <p className="text-xs text-[#66554D]">
              Only conversations tied to your laboratory offers are visible here.
            </p>
          </div>
        </div>
      </div>

      {/* Schedule Interview Modal (shared by "Schedule interview" and "Add to calendar") */}
      {selectedConversation?.applicationId && (
        <ScheduleInterviewModal
          open={scheduleOpen}
          applicationId={selectedConversation.applicationId}
          candidateName={selectedConversation.studentName || 'Candidate'}
          offerTitle={selectedConversation.offerTitle}
          initialDate={scheduleDefaults.date}
          initialTime={scheduleDefaults.time}
          initialNotes={scheduleDefaults.notes}
          onClose={() => setScheduleOpen(false)}
          onScheduled={(result) => {
            setScheduleBanner(
              result.conflictWarning
                ? { type: 'warn', text: `Interview saved (${result.interviewStatus}). Warning: ${result.conflictWarning}` }
                : { type: 'ok', text: `Interview saved (${result.interviewStatus}) and added to your calendar.` }
            );
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteId && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#EFE7D8] border border-[#C5AE90] rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <h2 className="font-serif text-xl font-bold text-[#241814]">Delete message?</h2>
            <p className="text-xs text-[#66554D]">
              This will permanently remove your message from the conversation.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setConfirmDeleteId(null)}
                className="px-4 py-2 rounded-lg bg-[#DFCAAC] border border-[#C5AE90] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-[#751D32] hover:bg-[#5B1627] text-white text-xs font-bold disabled:opacity-50"
              >
                {deletingId ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
