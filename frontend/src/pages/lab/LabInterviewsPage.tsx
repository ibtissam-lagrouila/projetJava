import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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

export const LabInterviewsPage: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<LabWeekInterviews | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.getLabInterviews());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load interviews');
    } finally {
      setLoading(false);
    }
  };

  const confirmInterview = async (interviewId: string) => {
    try {
      await api.confirmLabInterview(interviewId);
      setData(await api.getLabInterviews());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to confirm interview');
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return <p className="py-24 text-center text-sm text-[#66554D]">Loading interviews...</p>;
  }

  if (error || !data) {
    return (
      <div className="max-w-md mx-auto bg-[#E2CEB0] border border-[#C5AE90] p-6 rounded-2xl text-center">
        <p className="text-sm text-[#66554D] mb-4">{error || 'Interviews are unavailable'}</p>
        <button type="button" onClick={load} className="px-5 py-2.5 bg-[#791E2D] text-white rounded-lg text-sm font-semibold">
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

  return (
    <div className="text-[#241814]">
      <header className="mb-8">
        <span className="text-xs uppercase tracking-wider text-[#8A756D] font-semibold">Interviews</span>
        <h1 className="font-serif text-3xl md:text-4xl font-bold mt-1">Week of {monthLabel(data.weekStart)}</h1>
        <p className="text-sm text-[#66554D] mt-1">
          {days.reduce((sum, day) => sum + day.items.filter((item) => item.status === 'CONFIRMED').length, 0)} confirmed this week · {days.reduce((sum, day) => sum + day.items.filter((item) => item.status === 'PROPOSED').length, 0)} awaiting confirmation
        </p>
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

const InterviewCard: React.FC<{ item: LabInterviewItem; onOpen: () => void; onConfirm?: () => void }> = ({ item, onOpen, onConfirm }) => {
  const confirmed = item.status === 'CONFIRMED';
  const slot = casablancaSlot(item.scheduledTime);
  return (
    <div className={`w-full text-left p-2 rounded-lg ${confirmed ? 'bg-[#5B1421] text-white' : 'bg-[#DFCAAC] text-[#241814]'}`}>
      <button type="button" onClick={onOpen} className="w-full text-left">
        <div className="text-[11px] font-semibold">{slot.time} {item.studentName}</div>
        <div className={`text-[10px] mt-1 ${confirmed ? 'text-[#E2CEB0]' : 'text-[#66554D]'}`}>{item.offerTitle}</div>
        <div className={`text-[10px] mt-1 ${confirmed ? 'text-[#F5EFEB]' : 'text-[#791E2D]'}`}>
          {confirmed ? 'Confirmed' : 'Awaiting confirmation'}
        </div>
      </button>
      {onConfirm && (
        <button
          type="button"
          onClick={onConfirm}
          className="mt-2 w-full rounded bg-[#791E2D] px-2 py-1 text-[10px] font-semibold text-white"
        >
          Confirm
        </button>
      )}
    </div>
  );
};
