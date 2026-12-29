import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Sparkles, AlertCircle, Search, X } from 'lucide-react';

interface AdminLabItem {
  id: string;
  name: string;
  city: string;
  initials: string;
  domain: string;
  contactEmail: string;
  offersCount: number;
  membersCount: number;
  status: string;
  rejectionReason?: string | null;
  suspensionReason?: string | null;
  createdAt: string;
}

interface AdminStudentItem {
  id: string;
  profileId?: string;
  fullName: string;
  initials: string;
  email: string;
  university: string;
  level: string;
  applicationsCount: number;
  isActive: boolean;
  suspensionReason?: string | null;
  createdAt: string;
}

interface LabsClaimsData {
  labs: AdminLabItem[];
  students: AdminStudentItem[];
}

type TabKey = 'labs' | 'students';

interface ReasonModalState {
  title: string;
  subtitle: string;
  confirmLabel: string;
  required: boolean;
  onConfirm: (reason: string) => Promise<void>;
}

export const AdminLabsClaimsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as TabKey) || 'labs';
  const [activeTab, setActiveTab] = useState<TabKey>(
    ['labs', 'students'].includes(initialTab) ? initialTab : 'labs'
  );
  const [search, setSearch] = useState('');
  const [data, setData] = useState<LabsClaimsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [reasonModal, setReasonModal] = useState<ReasonModalState | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [modalSubmitting, setModalSubmitting] = useState(false);

  const authHeaders = () => {
    const token = localStorage.getItem('fitwell_token');
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  const load = async (q = search) => {
    setLoading(true);
    setError(null);
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
      const res = await fetch(`/api/admin/labs-claims${qs}`, {
        headers: authHeaders(),
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Failed to load labs and users');
      setData(await res.json());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load labs and users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      load(search);
    }, search ? 200 : 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const switchTab = (tab: TabKey) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  const notify = (msg: string) => {
    setToast(msg);
    window.dispatchEvent(new Event('fitwell:badges-updated'));
    setTimeout(() => setToast(null), 4000);
  };

  const postAction = async (url: string, body?: object, idKey?: string) => {
    if (idKey) setBusyId(idKey);
    setError(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.message || 'Action failed');
      }
      await load(search);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Action failed');
      throw err;
    } finally {
      if (idKey) setBusyId(null);
    }
  };

  const openReasonModal = (state: ReasonModalState) => {
    setReasonText('');
    setReasonModal(state);
  };

  const submitReasonModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reasonModal) return;
    if (reasonModal.required && !reasonText.trim()) return;
    setModalSubmitting(true);
    try {
      await reasonModal.onConfirm(reasonText.trim());
      setReasonModal(null);
    } finally {
      setModalSubmitting(false);
    }
  };

  return (
    <div className="text-[#241814] pb-10">
      {toast && (
        <div
          aria-live="polite"
          className="fixed top-6 right-6 z-50 bg-[#5B1421] text-white px-5 py-3 rounded-xl shadow-lg text-xs font-semibold"
        >
          {toast}
        </div>
      )}

      {/* Header matching mockup page 19 */}
      <header className="mb-6">
        <span className="text-xs text-[#66554D]">Labs and claims</span>
        <h1 className="font-serif text-4xl md:text-[42px] font-normal text-[#241814] tracking-tight leading-tight mt-1">
          Labs on Fitwell
        </h1>
      </header>

      {error && (
        <div className="mb-5 p-4 rounded-xl bg-rose-100 border border-rose-300 text-rose-900 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left main column */}
        <div className="lg:col-span-8 space-y-5">
          {/* Tabs + Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex rounded-xl bg-[#DFCAAC] p-1 border border-[#C5AE90]">
              {(
                [
                  { id: 'labs', label: `Labs (${data?.labs.length ?? 0})` },
                  { id: 'students', label: `Students (${data?.students.length ?? 0})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => switchTab(t.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                    activeTab === t.id
                      ? 'bg-[#6B1D2F] text-white shadow-xs'
                      : 'text-[#4E3D35] hover:text-[#241814]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#66554D] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${activeTab}...`}
                className="w-full pl-8 pr-7 py-2 rounded-xl bg-[#E7D6BC] border border-[#C5AE90] text-xs text-[#241814] placeholder-[#8A756D] focus:outline-none focus:ring-1 focus:ring-[#6B1D2F]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#66554D] hover:text-[#241814]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {loading && !data ? (
            <div className="p-10 text-center text-xs text-[#66554D]">Loading accounts...</div>
          ) : data ? (
            <>
              {/* TAB 1: LABS */}
              {activeTab === 'labs' && (
                <section className="rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] divide-y divide-[#C5AE90]/70 overflow-hidden shadow-xs">
                  {data.labs.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[#66554D]">No laboratories match your search.</div>
                  ) : (
                    data.labs.map((lab) => {
                      const suspended = lab.status === 'SUSPENDED';
                      const rejected = lab.status === 'REJECTED';
                      return (
                        <div
                          key={lab.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#DFCAAC]/40 transition"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <div className={`w-10 h-10 rounded-full text-white font-serif font-bold text-xs flex items-center justify-center shrink-0 ${suspended ? 'bg-[#8A756D]' : 'bg-[#6B1D2F]'}`}>
                              {lab.initials}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-bold text-[#241814] truncate">{lab.name}</span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    suspended
                                      ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                      : rejected
                                      ? 'bg-stone-200 text-stone-700 border border-stone-300'
                                      : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                  }`}
                                >
                                  {lab.status}
                                </span>
                              </div>
                              <div className="text-xs text-[#66554D] truncate">
                                {lab.contactEmail} · {lab.city || '—'} · {lab.offersCount} offer{lab.offersCount === 1 ? '' : 's'}
                              </div>
                              {(lab.suspensionReason || lab.rejectionReason) && (
                                <div className="text-[11px] text-[#791E2D] mt-0.5 truncate">
                                  Reason: {lab.suspensionReason || lab.rejectionReason}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {suspended ? (
                              <button
                                type="button"
                                disabled={busyId === lab.id}
                                onClick={async () => {
                                  await postAction(`/api/admin/labs/${lab.id}/reactivate`, undefined, lab.id);
                                  notify(`${lab.name} reactivated.`);
                                }}
                                className="px-3.5 py-1.5 rounded-lg bg-[#2D6A4F] hover:bg-[#22513C] text-white text-xs font-bold transition disabled:opacity-50"
                              >
                                Reactivate
                              </button>
                            ) : (
                              !rejected && (
                                <button
                                  type="button"
                                  disabled={busyId === lab.id}
                                  onClick={() =>
                                    openReasonModal({
                                      title: `Suspend ${lab.name}`,
                                      subtitle: 'Member accounts will be deactivated and active sessions closed immediately.',
                                      confirmLabel: 'Confirm suspend',
                                      required: false,
                                      onConfirm: async (reason) => {
                                        await postAction(`/api/admin/labs/${lab.id}/suspend`, { reason }, lab.id);
                                        notify(`${lab.name} suspended.`);
                                      },
                                    })
                                  }
                                  className="px-3.5 py-1.5 rounded-lg bg-[#DFCAAC] hover:bg-[#EBC4C9] border border-[#C5AE90] text-[#5B1421] text-xs font-semibold transition disabled:opacity-50"
                                >
                                  Suspend
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </section>
              )}

              {/* TAB 3: STUDENTS */}
              {activeTab === 'students' && (
                <section className="rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] divide-y divide-[#C5AE90]/70 overflow-hidden shadow-xs">
                  {data.students.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[#66554D]">No students match your search.</div>
                  ) : (
                    data.students.map((st) => (
                      <div
                        key={st.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#DFCAAC]/40 transition"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className={`w-10 h-10 rounded-full text-white font-serif font-bold text-xs flex items-center justify-center shrink-0 ${st.isActive ? 'bg-[#6B1D2F]' : 'bg-[#8A756D]'}`}>
                            {st.initials}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-[#241814] truncate">{st.fullName}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  st.isActive
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                    : 'bg-rose-100 text-rose-800 border border-rose-300'
                                }`}
                              >
                                {st.isActive ? 'ACTIVE' : 'SUSPENDED'}
                              </span>
                            </div>
                            <div className="text-xs text-[#66554D] truncate">
                              {st.email} · {st.level} · {st.applicationsCount} application{st.applicationsCount === 1 ? '' : 's'}
                            </div>
                            {st.suspensionReason && (
                              <div className="text-[11px] text-[#791E2D] mt-0.5 truncate">
                                Reason: {st.suspensionReason}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {st.isActive ? (
                            <button
                              type="button"
                              disabled={busyId === st.id}
                              onClick={() =>
                                openReasonModal({
                                  title: `Suspend ${st.fullName}`,
                                  subtitle: 'This student will be signed out immediately and blocked from logging in.',
                                  confirmLabel: 'Confirm suspend',
                                  required: false,
                                  onConfirm: async (reason) => {
                                    await postAction(`/api/admin/students/${st.id}/suspend`, { reason }, st.id);
                                    notify(`${st.fullName} suspended.`);
                                  },
                                })
                              }
                              className="px-3.5 py-1.5 rounded-lg bg-[#DFCAAC] hover:bg-[#EBC4C9] border border-[#C5AE90] text-[#5B1421] text-xs font-semibold transition disabled:opacity-50"
                            >
                              Suspend
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyId === st.id}
                              onClick={async () => {
                                await postAction(`/api/admin/students/${st.id}/reactivate`, undefined, st.id);
                                notify(`${st.fullName} reactivated.`);
                              }}
                              className="px-3.5 py-1.5 rounded-lg bg-[#2D6A4F] hover:bg-[#22513C] text-white text-xs font-bold transition disabled:opacity-50"
                            >
                              Reactivate
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </section>
              )}
            </>
          ) : null}
        </div>

        {/* Right sidebar: Verification (matching page 19) */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#241814] mb-1">
            <Sparkles className="w-3.5 h-3.5 text-[#5B1421]" />
            <span>Verification</span>
          </div>

          <div className="p-5 rounded-2xl bg-[#6B1D2F] text-[#F5EFEB] shadow-sm space-y-2">
            <h3 className="text-sm font-bold">Automatic approval</h3>
            <p className="text-xs text-[#F5EFEB]/85 leading-relaxed">
              New laboratory accounts are approved automatically upon registration and can publish internships immediately after email verification.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#6B1D2F] text-[#F5EFEB] shadow-sm space-y-2">
            <h3 className="text-sm font-bold">Account moderation</h3>
            <p className="text-xs text-[#F5EFEB]/85 leading-relaxed">
              Suspending a laboratory or student immediately closes all active sessions and prevents sign-in until reactivated. Every action is logged in audit logs.
            </p>
          </div>
        </aside>
      </div>

      {/* Reject / Suspend reason modal */}
      {reasonModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={submitReasonModal}
            className="bg-[#EFE7D8] border border-[#C5AE90] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
          >
            <div>
              <h2 className="font-serif text-xl font-bold text-[#241814]">{reasonModal.title}</h2>
              <p className="text-xs text-[#66554D] mt-1">{reasonModal.subtitle}</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#241814] mb-1">
                Reason {reasonModal.required ? '*' : '(optional)'}
              </label>
              <textarea
                rows={3}
                required={reasonModal.required}
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                placeholder="Write a clear explanation..."
                className="w-full px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#C5AE90] text-xs text-[#241814] focus:outline-none focus:ring-1 focus:ring-[#6B1D2F]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={modalSubmitting}
                onClick={() => setReasonModal(null)}
                className="px-4 py-2 rounded-lg bg-[#DFCAAC] border border-[#C5AE90] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={modalSubmitting}
                className="px-4 py-2 rounded-lg bg-[#6B1D2F] hover:bg-[#5B1421] text-white text-xs font-bold disabled:opacity-50"
              >
                {modalSubmitting ? 'Saving...' : reasonModal.confirmLabel}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
