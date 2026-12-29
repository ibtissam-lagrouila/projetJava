import React, { useEffect, useState } from 'react';
import { Calendar, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { api } from '../../services/api';

export interface ScheduleInterviewModalProps {
  open: boolean;
  applicationId: string;
  candidateName: string;
  offerTitle?: string;
  initialDate?: string;
  initialTime?: string;
  initialLink?: string;
  initialNotes?: string;
  initialAgreed?: boolean;
  onClose: () => void;
  onScheduled?: (result: {
    interviewStatus: string;
    scheduledTime: string;
    conflictWarning?: string;
  }) => void;
}

export const ScheduleInterviewModal: React.FC<ScheduleInterviewModalProps> = ({
  open,
  applicationId,
  candidateName,
  offerTitle,
  initialDate = '',
  initialTime = '',
  initialLink = 'https://meet.fitwell.ma/interview',
  initialNotes = '',
  initialAgreed = false,
  onClose,
  onScheduled,
}) => {
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [meetLink, setMeetLink] = useState(initialLink);
  const [notes, setNotes] = useState(initialNotes);
  const [candidateAgreed, setCandidateAgreed] = useState(initialAgreed);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successWarning, setSuccessWarning] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (open) {
      setDate(initialDate || '');
      setTime(initialTime || '');
      setMeetLink(initialLink || 'https://meet.fitwell.ma/interview');
      setNotes(initialNotes || '');
      setCandidateAgreed(Boolean(initialAgreed));
      setError(null);
      setSuccessWarning(null);
      setSaved(false);
    }
  }, [open, initialDate, initialTime, initialLink, initialNotes, initialAgreed]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date.trim() || !time.trim()) {
      setError('Please enter both a date and a time.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const localDateTime = `${date.trim()}T${time.trim()}:00`;
      const result = await api.inviteCandidateToInterview(applicationId, {
        scheduledTime: localDateTime,
        locationOrLink: meetLink.trim(),
        notes: notes.trim(),
        candidateAgreed,
      });

      window.dispatchEvent(new Event('fitwell:badges-updated'));

      const warning = typeof result?.conflictWarning === 'string' ? result.conflictWarning : undefined;
      if (onScheduled) {
        onScheduled({
          interviewStatus: result?.interviewStatus || (candidateAgreed ? 'CONFIRMED' : 'PROPOSED'),
          scheduledTime: result?.scheduledTime || localDateTime,
          conflictWarning: warning,
        });
      }

      if (warning) {
        setSuccessWarning(warning);
        setSaved(true);
      } else {
        onClose();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to schedule interview.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-interview-title"
    >
      <div className="bg-[#EFE7D8] border border-[#C5AE90] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-[#C5AE90] pb-3">
          <div>
            <h2
              id="schedule-interview-title"
              className="font-serif text-2xl font-bold text-[#241814] flex items-center gap-2"
            >
              <Calendar className="w-5 h-5 text-[#751D32]" />
              <span>Schedule interview</span>
            </h2>
            <p className="text-xs text-[#66554D] mt-0.5">
              {candidateName}
              {offerTitle ? ` · ${offerTitle}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 text-[#66554D] hover:text-[#241814]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {saved ? (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Interview saved as <strong>{candidateAgreed ? 'CONFIRMED' : 'PROPOSED'}</strong>.
              </span>
            </div>
            {successWarning && (
              <div className="p-3 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{successWarning}</span>
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-[#751D32] text-white text-xs font-bold"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            {error && (
              <div className="p-2.5 rounded-lg bg-rose-100 border border-rose-300 text-rose-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="interview-date" className="block font-semibold text-[#241814] mb-1">
                  Date (Casablanca) *
                </label>
                <input
                  id="interview-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#C5AE90] text-xs text-[#241814] focus:outline-none focus:ring-1 focus:ring-[#751D32]"
                />
              </div>
              <div>
                <label htmlFor="interview-time" className="block font-semibold text-[#241814] mb-1">
                  Time *
                </label>
                <input
                  id="interview-time"
                  type="time"
                  required
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#C5AE90] text-xs text-[#241814] focus:outline-none focus:ring-1 focus:ring-[#751D32]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="interview-link" className="block font-semibold text-[#241814] mb-1">
                Meet link / location
              </label>
              <input
                id="interview-link"
                type="text"
                value={meetLink}
                onChange={(e) => setMeetLink(e.target.value)}
                placeholder="https://meet.google.com/..."
                className="w-full px-3 py-2 rounded-xl bg-white border border-[#C5AE90] text-xs text-[#241814] focus:outline-none focus:ring-1 focus:ring-[#751D32]"
              />
            </div>

            <div>
              <label htmlFor="interview-notes" className="block font-semibold text-[#241814] mb-1">
                Preparation notes
              </label>
              <textarea
                id="interview-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Topics to cover, documents to bring..."
                className="w-full px-3 py-2 rounded-xl bg-white border border-[#C5AE90] text-xs text-[#241814] focus:outline-none focus:ring-1 focus:ring-[#751D32]"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#E2CEB0] border border-[#C5AE90] cursor-pointer">
              <input
                type="checkbox"
                checked={candidateAgreed}
                onChange={(e) => setCandidateAgreed(e.target.checked)}
                className="mt-0.5 accent-[#751D32]"
              />
              <div>
                <span className="font-semibold text-[#241814] block">
                  Candidate already agreed
                </span>
                <span className="text-[11px] text-[#66554D]">
                  Marks the interview as CONFIRMED instead of PROPOSED.
                </span>
              </div>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-[#DFCAAC] border border-[#C5AE90] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-lg bg-[#751D32] hover:bg-[#5B1627] text-white text-xs font-bold disabled:opacity-50"
              >
                {submitting ? 'Saving...' : candidateAgreed ? 'Confirm interview' : 'Send proposal'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
