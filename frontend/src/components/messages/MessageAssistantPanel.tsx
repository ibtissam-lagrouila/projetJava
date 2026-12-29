import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles, RefreshCw, AlertCircle, ShieldOff } from 'lucide-react';

export interface DetectedInterview {
  detected: boolean;
  date: string;
  time: string;
  summary: string;
}

interface AssistantData {
  cached: boolean;
  aiDisabled: boolean;
  summary: string;
  suggestedReplies: string[];
  notice?: string | null;
  detectedInterview?: DetectedInterview | null;
}

interface MessageAssistantPanelProps {
  role: 'STUDENT' | 'LAB';
  threadId: string | null;
  lastMessageId: string | null;
  onSelectSuggestion: (text: string) => void;
  onDetectedInterview?: (detected: DetectedInterview | null) => void;
}

function isValidAssistantData(value: unknown): value is AssistantData {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (typeof v.aiDisabled !== 'boolean') return false;
  if (typeof v.summary !== 'string') return false;
  if (!Array.isArray(v.suggestedReplies) || !v.suggestedReplies.every((r) => typeof r === 'string')) {
    return false;
  }
  return true;
}

export const MessageAssistantPanel: React.FC<MessageAssistantPanelProps> = ({
  role,
  threadId,
  lastMessageId,
  onSelectSuggestion,
  onDetectedInterview,
}) => {
  const [data, setData] = useState<AssistantData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef(0);
  const onDetectedRef = useRef(onDetectedInterview);
  onDetectedRef.current = onDetectedInterview;

  const fetchAssistant = useCallback(
    async (targetThreadId: string, refresh: boolean) => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;
      const reqId = ++reqIdRef.current;

      setLoading(true);
      setError(null);
      if (refresh) {
        setData(null);
      }

      const token = localStorage.getItem('fitwell_token');
      const endpoint =
        role === 'LAB'
          ? `/api/lab/messages/${targetThreadId}/assistant`
          : `/api/student/messages/${targetThreadId}/assistant`;

      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          credentials: 'include',
          body: JSON.stringify({ refresh }),
          signal: controller.signal,
        });

        const payload = await res.json().catch(() => null);
        if (reqId !== reqIdRef.current) return;

        if (!res.ok) {
          const msg =
            payload && typeof payload.message === 'string' && payload.message.trim()
              ? payload.message
              : 'Assistant is temporarily unavailable. You can still message normally.';
          throw new Error(msg);
        }

        if (!isValidAssistantData(payload)) {
          throw new Error('Assistant returned an invalid response format.');
        }

        setError(null);
        setData(payload);
        if (onDetectedRef.current) {
          const det = payload.detectedInterview;
          if (det && typeof det === 'object' && det.detected === true) {
            onDetectedRef.current({
              detected: true,
              date: typeof det.date === 'string' ? det.date : '',
              time: typeof det.time === 'string' ? det.time : '',
              summary: typeof det.summary === 'string' ? det.summary : '',
            });
          } else {
            onDetectedRef.current(null);
          }
        }
      } catch (err: unknown) {
        if (controller.signal.aborted || reqId !== reqIdRef.current) return;
        setData(null);
        if (onDetectedRef.current) onDetectedRef.current(null);
        setError(
          err instanceof Error
            ? err.message
            : 'Assistant is temporarily unavailable.'
        );
      } finally {
        if (reqId === reqIdRef.current) {
          abortRef.current = null;
          setLoading(false);
        }
      }
    },
    [role]
  );

  useEffect(() => {
    if (!threadId || !lastMessageId) {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      reqIdRef.current += 1;
      setData(null);
      setError(null);
      setLoading(false);
      if (onDetectedRef.current) onDetectedRef.current(null);
      return;
    }

    fetchAssistant(threadId, false);
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [threadId, lastMessageId, fetchAssistant]);

  return (
    <div className="bg-[#E8D5B9] rounded-2xl p-4 border border-[#C5AE90] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-serif font-bold text-lg text-[#241814] flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-[#751D32]" />
          Assistant
        </h3>
        {threadId && lastMessageId && (
          <button
            type="button"
            disabled={loading}
            onClick={() => fetchAssistant(threadId, true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EFE7D8] hover:bg-white border border-[#C5AE90] text-[11px] font-semibold text-[#5B1421] disabled:opacity-50 transition"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        )}
      </div>

      {!threadId ? (
        <div className="bg-[#751D32] text-white rounded-xl p-3">
          <p className="text-xs leading-relaxed text-white/90">
            Select a conversation to see a factual summary and suggested replies.
          </p>
        </div>
      ) : !lastMessageId ? (
        <div className="bg-[#751D32] text-white rounded-xl p-3">
          <p className="text-xs leading-relaxed text-white/90">
            No messages yet. Send a message to start the conversation.
          </p>
        </div>
      ) : loading ? (
        <div className="bg-[#751D32] text-white rounded-xl p-3" aria-live="polite">
          <p className="text-xs text-white/90">Analyzing the latest messages...</p>
        </div>
      ) : error ? (
        <div
          aria-live="polite"
          className="p-3 rounded-xl bg-rose-100 border border-rose-300 text-rose-900 text-xs flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : data?.aiDisabled ? (
        <div
          aria-live="polite"
          className="p-3 rounded-xl bg-[#EFE7D8] border border-[#C5AE90] text-[#5B4C46] text-xs flex items-start gap-2"
        >
          <ShieldOff className="w-4 h-4 shrink-0 mt-0.5 text-[#751D32]" />
          <span>
            {data.notice || 'AI assistance is disabled in the student preferences.'}
          </span>
        </div>
      ) : data ? (
        <div className="space-y-3" aria-live="polite">
          <div className="bg-[#751D32] text-white rounded-xl p-3">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <p className="font-semibold text-sm">Thread summary</p>
              {data.cached && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/15 text-white/90">
                  Cached
                </span>
              )}
            </div>
            <p className="text-xs leading-relaxed text-white/90">{data.summary}</p>
          </div>

          {data.suggestedReplies.length > 0 && (
            <div>
              <p className="text-xs text-[#66554D] mb-2">Suggested replies</p>
              <div className="space-y-2">
                {data.suggestedReplies.map((reply, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSelectSuggestion(reply)}
                    className="w-full text-left text-xs bg-[#751D32] text-white p-3 rounded-xl hover:bg-[#5B1627] transition"
                  >
                    {reply}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-[#66554D] mt-2">
                Clicking a suggestion fills the reply box. Nothing is sent automatically.
              </p>
            </div>
          )}
        </div>
      ) : null}

      <p className="text-[10px] text-[#66554D] pt-2 border-t border-[#C5AE90]/80">
        Messages are analysed by Google Gemini
      </p>
    </div>
  );
};
