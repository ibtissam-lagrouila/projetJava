import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Video, ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../../services/api';
import { LabInterviewItem, LabWeekInterviews } from '../../types';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function dayNumber(isoDate: string): string {
  return String(Number(isoDate.slice(8, 10)));
}

function casablancaSlot(iso: string): { date: string; time: string } {
  const when = new Date(iso);
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Casablanca',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(when);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Casablanca',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(when);
  return { date, time };
}

function monthLabel(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' }).format(
    new Date(Date.UTC(year, month - 1, day))
  );
}

function isMeetingUrl(value?: string | null): value is string {
  if (!value) return false;
  return /^https?:\/\//i.test(value.trim());
}

export const LabInterviewsPage: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<LabWeekInterviews | null>(null);
  const [weekStartParam, setWeekStartParam] = useState<string | undefined>(undefined);

  const load = async (targetWeek?: string) => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.getLabInterviews(undefined, targetWeek));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load interviews');
    } finally {
      setLoading(false);
    }
  };

  const confirmInterview = async (interviewId: string) => {
    try {
      await api.confirmLabInterview(interviewId);
      setData(await api.getLabInterviews(undefined, weekStartParam));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to confirm interview');
    }
  };

  useEffect(() => {
    load(weekStartParam);
  }, [weekStartParam]);

  if (loading) {
    return <p className="py-24 text-center text-sm text-[#66554D]">Loading interviews...</p>;
  }

  if (error || !data) {
    return (
      <div className="max-w-md mx-auto bg-[#E2CEB0] border border-[#C5AE90] p-6 rounded-2xl text-center">
        <p className="text-sm text-[#66554D] mb-4">{error || 'Interviews are unavailable'}</p>
        <button type="button" onClick={() => load(weekStartParam)} className="px-5 py-2.5 bg-[#791E2D] text-white rounded-lg text-sm font-semibold">
          Retry
        </button>
      </div>
    );
  }

  const days = WEEKDAYS.map((label, index) => {
    const date = addDays(data.weekStart, index);
    const items = data.interviews.filter((item) => casablancaSlot(item.scheduledTime).date === date);
    return { label, date, items };
  });

  const confirmedThisWeek = days.reduce(
    (sum, day) => sum + day.items.filter((item) => item.status === 'CONFIRMED').length,
    0
  );
  const awaitingThisWeek = days.reduce(
    (sum, day) => sum + day.items.filter((item) => item.status === 'PROPOSED').length,
    0
  );

  return (
    <div className="text-[#241814]">
      <header className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-xs uppercase tracking-wider text-[#8A756D] font-semibold">Interviews</span>
          <h1 className="font-serif text-3xl md:text-4xl font-bold mt-1">Week of {monthLabel(data.weekStart)}</h1>
          <p className="text-sm text-[#66554D] mt-1">
            {confirmedThisWeek} confirmed this week · {awaitingThisWeek} awaiting confirmation
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 bg-[#E2CEB0] border border-[#C5AE90] p-1 rounded-xl shrink-0">
          <button
            type="button"
            aria-label="Previous week"
            onClick={() => setWeekStartParam(addDays(data.weekStart, -7))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#241814] hover:bg-[#EFE5D5] transition"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Prev</span>
          </button>
          <button
            type="button"
            onClick={() => setWeekStartParam(undefined)}
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#5B1421] text-white hover:bg-[#470f1a] transition"
          >
            Today
          </button>
          <button
            type="button"
            aria-label="Next week"
            onClick={() => setWeekStartParam(addDays(data.weekStart, 7))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#241814] hover:bg-[#EFE5D5] transition"
          >
            <span>Next</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="grid grid-cols-2 sm:grid-cols-7 gap-3">
        {days.map((day) => (
          <section key={day.date} className="p-3 rounded-2xl bg-[#E2CEB0] border border-[#C5AE90] min-h-40">
            <div className="text-xs font-bold text-[#66554D] mb-3">
              {day.label} {dayNumber(day.date)}
            </div>
            {day.items.length === 0 ? (
              <p className="text-[11px] text-[#8D7A68]">No interviews</p>
            ) : (
              <div className="space-y-2">
                {day.items.map((item) => (
                  <InterviewCard
                    key={item.id}
                    item={item}
                    onOpen={() => navigate(`/lab/candidates?offerId=all&applicationId=${item.applicationId}`)}
                    onConfirm={item.status === 'CONFIRMED' ? undefined : () => confirmInterview(item.id)}
                  />
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
};

const InterviewCard: React.FC<{ item: LabInterviewItem; onOpen: () => void; onConfirm?: () => void }> = ({
  item,
  onOpen,
  onConfirm,
}) => {
  const confirmed = item.status === 'CONFIRMED';
  const slot = casablancaSlot(item.scheduledTime);
  const meetUrl = isMeetingUrl(item.locationOrLink) ? item.locationOrLink.trim() : null;

  return (
    <div className={`w-full text-left p-2.5 rounded-lg ${confirmed ? 'bg-[#5B1421] text-white' : 'bg-[#DFCAAC] text-[#241814]'}`}>
      <button type="button" onClick={onOpen} className="w-full text-left">
        <div className="flex items-center gap-1.5">
          {item.studentInitials && (
            <span
              className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold flex-shrink-0 ${
                confirmed ? 'bg-[#791E2D] text-white' : 'bg-[#791E2D] text-white'
              }`}
            >
              {item.studentInitials}
            </span>
          )}
          <span className="text-[11px] font-semibold leading-tight">
            {slot.time} {item.studentName}
          </span>
        </div>
        <div className={`text-[10px] mt-1 ${confirmed ? 'text-[#E2CEB0]' : 'text-[#66554D]'}`}>
          {item.offerTitle}
        </div>
        <div className={`text-[10px] mt-1 ${confirmed ? 'text-[#F5EFEB]' : 'text-[#791E2D]'}`}>
          {confirmed ? 'Confirmed' : 'Awaiting confirmation'}
        </div>
        {item.preparationNotes && (
          <div className={`text-[10px] mt-1 line-clamp-2 ${confirmed ? 'text-[#E2CEB0]/90' : 'text-[#66554D]'}`}>
            {item.preparationNotes}
          </div>
        )}
      </button>

      <div className="mt-2 flex flex-col gap-1.5">
        {onConfirm && (
          <button
            type="button"
            onClick={onConfirm}
            className="w-full rounded bg-[#791E2D] hover:bg-[#631824] px-2 py-1 text-[10px] font-semibold text-white transition"
          >
            Confirm
          </button>
        )}

        {meetUrl && (
          <a
            href={meetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`w-full rounded px-2 py-1 text-[10px] font-semibold flex items-center justify-center gap-1 transition ${
              confirmed
                ? 'bg-[#EFE5D5] text-[#241814] hover:bg-white'
                : 'bg-[#5B1421] text-white hover:bg-[#470f1a]'
            }`}
          >
            <Video className="w-3 h-3" />
            <span>Join Meet</span>
          </a>
        )}

        <Link
          to={`/lab/candidates/${item.applicationId}`}
          className={`w-full rounded px-2 py-1 text-[10px] font-semibold text-center transition ${
            confirmed
              ? 'bg-white/15 text-white hover:bg-white/25'
              : 'bg-[#EFE5D5] text-[#241814] hover:bg-[#EAE0D1] border border-[#C5AE90]'
          }`}
        >
          Review Profile
        </Link>
      </div>
    </div>
  );
};
