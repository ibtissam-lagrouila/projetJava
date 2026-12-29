import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, AlertCircle } from 'lucide-react';

interface WeeklyCount {
  label: string;
  count: number;
}

interface ActivityItem {
  message: string;
  type: string;
  timestamp: string;
}

interface OverviewData {
  liveOffers: number;
  labPostedOffers: number;
  totalStudents: number;
  newStudentsThisMonth: number;
  totalLabs: number;
  claimedLabs: number;
  totalApplications: number;
  pendingClaims: number;
  applicationsPerWeek: WeeklyCount[];
  recentActivity: ActivityItem[];
}

function relativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'Now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  return `${days}d ago`;
}

export const AdminOverviewPage: React.FC = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = () => {
    const token = localStorage.getItem('fitwell_token');
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/overview', {
        headers: authHeaders(),
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Failed to load platform overview');
      setData(await res.json());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load overview');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const maxWeekly = Math.max(1, ...(data?.applicationsPerWeek || []).map((w) => w.count));

  return (
    <div className="text-[#241814] pb-10">
      {/* Header matching page 16 */}
      <header className="mb-7">
        <span className="text-xs text-[#66554D]">Overview</span>
        <h1 className="font-serif text-4xl md:text-[42px] font-normal text-[#241814] tracking-tight leading-tight mt-1">
          Platform health
        </h1>
      </header>

      {error && (
        <div className="mb-6 p-4 rounded-xl bg-rose-100 border border-rose-300 text-rose-900 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
          <button type="button" onClick={load} className="ml-auto font-bold underline">
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
          <div className="lg:col-span-8 space-y-5">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-28 rounded-2xl bg-[#E2CEB0]" />
              ))}
            </div>
            <div className="h-56 rounded-2xl bg-[#E2CEB0]" />
            <div className="h-44 rounded-2xl bg-[#E2CEB0]" />
          </div>
          <div className="lg:col-span-4 space-y-4">
            <div className="h-32 rounded-2xl bg-[#5B1421]/30" />
            <div className="h-28 rounded-2xl bg-[#5B1421]/30" />
          </div>
        </div>
      ) : data ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Main Column */}
          <div className="lg:col-span-8 space-y-5">
            {/* 4 KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-5 rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] shadow-xs">
                <div className="text-xs text-[#66554D]">Live offers</div>
                <div className="font-serif text-4xl font-normal text-[#241814] mt-2 leading-none">
                  {data.liveOffers.toLocaleString()}
                </div>
                <div className="text-[11px] text-[#66554D] mt-2">
                  {data.labPostedOffers} posted by labs
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] shadow-xs">
                <div className="text-xs text-[#66554D]">Students</div>
                <div className="font-serif text-4xl font-normal text-[#241814] mt-2 leading-none">
                  {data.totalStudents.toLocaleString()}
                </div>
                <div className="text-[11px] text-[#66554D] mt-2">
                  +{data.newStudentsThisMonth} this month
                </div>
              </div>

              <button
                type="button"
                onClick={() => navigate('/admin/labs-claims')}
                className="text-left p-5 rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] hover:border-[#791E2D] transition shadow-xs"
              >
                <div className="text-xs text-[#66554D]">Labs</div>
                <div className="font-serif text-4xl font-normal text-[#241814] mt-2 leading-none">
                  {data.totalLabs.toLocaleString()}
                </div>
                <div className="text-[11px] text-[#66554D] mt-2">
                  {data.claimedLabs} verified
                </div>
              </button>

              <div className="p-5 rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] shadow-xs">
                <div className="text-xs text-[#66554D]">Applications</div>
                <div className="font-serif text-4xl font-normal text-[#241814] mt-2 leading-none">
                  {data.totalApplications.toLocaleString()}
                </div>
                <div className="text-[11px] text-[#66554D] mt-2">Total submitted</div>
              </div>
            </div>

            {/* Applications per week bar chart */}
            <section className="p-5 md:p-6 rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] shadow-xs">
              <h2 className="text-sm font-bold text-[#241814] mb-5">Applications per week</h2>
              <div className="grid grid-cols-8 gap-3 items-end h-40">
                {data.applicationsPerWeek.map((week) => {
                  const pct = week.count === 0 ? 6 : Math.max(12, Math.round((week.count / maxWeekly) * 100));
                  return (
                    <div key={week.label} className="flex flex-col items-center justify-end h-full gap-2 group">
                      <span className="text-[10px] font-semibold text-[#66554D] opacity-0 group-hover:opacity-100 transition">
                        {week.count}
                      </span>
                      <div
                        title={`${week.label}: ${week.count} application(s)`}
                        style={{ height: `${pct}%` }}
                        className={`w-full rounded-t-md transition-all ${
                          week.count > 0 ? 'bg-[#791E2D] group-hover:bg-[#5B1421]' : 'bg-[#C5AE90]/60'
                        }`}
                      />
                      <span className="text-[11px] text-[#66554D]">{week.label}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Recent activity feed */}
            <section className="rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] shadow-xs divide-y divide-[#C5AE90]/70 overflow-hidden">
              {data.recentActivity.length === 0 ? (
                <div className="p-6 text-xs text-[#66554D] text-center">No recent activity yet.</div>
              ) : (
                data.recentActivity.map((item, idx) => (
                  <div key={idx} className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-[#791E2D] shrink-0" />
                      <span className="text-[#241814] truncate">{item.message}</span>
                    </div>
                    <span className="text-[#66554D] shrink-0">{relativeTime(item.timestamp)}</span>
                  </div>
                ))
              )}
            </section>
          </div>

          {/* Right Sidebar: Needs your attention */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#241814] mb-1">
              <Sparkles className="w-3.5 h-3.5 text-[#5B1421]" />
              <span>Needs your attention</span>
            </div>

            {/* Claim requests */}
            <div className="p-5 rounded-2xl bg-[#6B1D2F] text-[#F5EFEB] shadow-sm space-y-2.5">
              <h3 className="text-sm font-bold">
                {data.pendingClaims === 0
                  ? 'No pending claim requests'
                  : `${data.pendingClaims} claim request${data.pendingClaims === 1 ? '' : 's'}`}
              </h3>
              <p className="text-xs text-[#F5EFEB]/85 leading-relaxed">
                {data.pendingClaims === 0
                  ? 'All laboratory accounts and claim requests are up to date.'
                  : 'Verify institutional email domains before approving laboratory access.'}
              </p>
              <button
                type="button"
                onClick={() => navigate('/admin/labs-claims')}
                className="px-3.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition"
              >
                Review labs & claims
              </button>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
};
