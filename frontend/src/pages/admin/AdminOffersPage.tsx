import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Sparkles, AlertCircle, Search, X } from 'lucide-react';

interface AdminOfferItem {
  id: string;
  title: string;
  labId?: string;
  labName: string;
  city: string;
  domain: string;
  status: string;
  isHidden: boolean;
  hiddenReason?: string | null;
  closesAt?: string | null;
  startDate?: string | null;
  durationMonths: number;
  compensationType?: string | null;
  compensationAmount?: string | null;
  applicationsCount: number;
  skillsCount: number;
  isExpired: boolean;
  isIncomplete: boolean;
  missingFields: string[];
  createdAt: string;
}

interface AdminOfferDetail {
  id: string;
  title: string;
  labName: string;
  city: string;
  domain: string;
  description: string;
  tasks: string[];
  skills: string[];
  durationMonths: number;
  startDate?: string | null;
  closesAt?: string | null;
  compensationType?: string | null;
  compensationAmount?: string | null;
  status: string;
  isHidden: boolean;
  hiddenReason?: string | null;
  applicationsCount: number;
  isExpired: boolean;
  isIncomplete: boolean;
  missingFields: string[];
}

interface LabOption {
  id: string;
  name: string;
}

interface OffersResponse {
  offers: AdminOfferItem[];
  attentionOffers: AdminOfferItem[];
  labOptions: LabOption[];
  cityOptions: string[];
}

interface ModerationAnalysis {
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  issues: string[];
  recommendation: 'KEEP' | 'FIX' | 'HIDE';
  suggestedReason: string;
}

interface OfferAnalysisState {
  analyzing: boolean;
  result: ModerationAnalysis | null;
  error: string | null;
}

function isValidModerationAnalysis(value: unknown): value is ModerationAnalysis {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  const riskOk = v.riskLevel === 'LOW' || v.riskLevel === 'MEDIUM' || v.riskLevel === 'HIGH';
  const recOk = v.recommendation === 'KEEP' || v.recommendation === 'FIX' || v.recommendation === 'HIDE';
  const issuesOk = Array.isArray(v.issues) && v.issues.every((item) => typeof item === 'string');
  const reasonOk = typeof v.suggestedReason === 'string';
  return riskOk && recOk && issuesOk && reasonOk;
}

export const AdminOffersPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [labId, setLabId] = useState('ALL');
  const [city, setCity] = useState('ALL');
  const [status, setStatus] = useState(searchParams.get('status') || 'ALL');

  const [data, setData] = useState<OffersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [detail, setDetail] = useState<AdminOfferDetail | null>(null);
  const [hideTarget, setHideTarget] = useState<AdminOfferItem | AdminOfferDetail | null>(null);
  const [hideReason, setHideReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [analysisByOffer, setAnalysisByOffer] = useState<Record<string, OfferAnalysisState>>({});
  const analyzeAbortByOfferRef = useRef<Record<string, AbortController>>({});
  const analyzeReqIdByOfferRef = useRef<Record<string, number>>({});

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
      const params = new URLSearchParams();
      if (search.trim()) params.append('q', search.trim());
      if (labId !== 'ALL') params.append('labId', labId);
      if (city !== 'ALL') params.append('city', city);
      if (status !== 'ALL') params.append('status', status);
      const res = await fetch(`/api/admin/offers?${params.toString()}`, {
        headers: authHeaders(),
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Failed to load offers');
      setData(await res.json());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load offers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(load, search ? 200 : 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, labId, city, status]);

  const openDetail = async (id: string) => {
    const res = await fetch(`/api/admin/offers/${id}`, {
      headers: authHeaders(),
      credentials: 'include',
    });
    if (res.ok) {
      setDetail(await res.json());
    }
  };

  const closeDetail = () => {
    setDetail(null);
  };

  const closeAnalysisPanel = (offerId: string) => {
    analyzeReqIdByOfferRef.current[offerId] = (analyzeReqIdByOfferRef.current[offerId] || 0) + 1;
    const prevController = analyzeAbortByOfferRef.current[offerId];
    if (prevController) {
      prevController.abort();
      delete analyzeAbortByOfferRef.current[offerId];
    }
    setAnalysisByOffer((prev) => {
      if (!prev[offerId]) return prev;
      const next = { ...prev };
      delete next[offerId];
      return next;
    });
  };

  const handleAnalyze = async (offerId: string) => {
    const prevController = analyzeAbortByOfferRef.current[offerId];
    if (prevController) {
      prevController.abort();
    }
    const controller = new AbortController();
    analyzeAbortByOfferRef.current[offerId] = controller;
    const requestId = (analyzeReqIdByOfferRef.current[offerId] || 0) + 1;
    analyzeReqIdByOfferRef.current[offerId] = requestId;

    // Clear previous result and error for this offer only
    setAnalysisByOffer((prev) => ({
      ...prev,
      [offerId]: { analyzing: true, result: null, error: null },
    }));

    try {
      const res = await fetch(`/api/admin/offers/${offerId}/analyze`, {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
        signal: controller.signal,
      });
      const payload = await res.json().catch(() => null);
      if (analyzeReqIdByOfferRef.current[offerId] !== requestId) return;
      if (!res.ok) {
        const msg =
          payload && typeof payload.message === 'string' && payload.message.trim()
            ? payload.message
            : 'Unable to analyze this offer right now.';
        throw new Error(msg);
      }
      if (!isValidModerationAnalysis(payload)) {
        throw new Error('The AI service returned an invalid analysis format.');
      }
      setAnalysisByOffer((prev) => ({
        ...prev,
        [offerId]: { analyzing: false, result: payload, error: null },
      }));
    } catch (err: unknown) {
      if (controller.signal.aborted || analyzeReqIdByOfferRef.current[offerId] !== requestId) return;
      setAnalysisByOffer((prev) => ({
        ...prev,
        [offerId]: {
          analyzing: false,
          result: null,
          error: err instanceof Error ? err.message : 'Unable to analyze this offer.',
        },
      }));
    } finally {
      if (analyzeReqIdByOfferRef.current[offerId] === requestId) {
        delete analyzeAbortByOfferRef.current[offerId];
      }
    }
  };

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const handleConfirmHide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hideTarget || !hideReason.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/offers/${hideTarget.id}/hide`, {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
        body: JSON.stringify({ reason: hideReason.trim() }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.message || 'Failed to hide offer');
      }
      setHideTarget(null);
      setHideReason('');
      if (detail?.id === hideTarget.id) closeDetail();
      await load();
      notify('Offer hidden from students.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to hide offer');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRestore = async (id: string) => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/offers/${id}/restore`, {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to restore offer');
      if (detail?.id === id) {
        await openDetail(id);
      }
      await load();
      notify('Offer restored and visible to students.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to restore offer');
    } finally {
      setSubmitting(false);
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

      {/* Header matching pages 19–20 */}
      <header className="mb-6">
        <span className="text-xs text-[#66554D]">Offers</span>
        <h1 className="font-serif text-4xl md:text-[42px] font-normal text-[#241814] tracking-tight leading-tight mt-1">
          Published offers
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
        <div className="lg:col-span-8 space-y-4">
          {/* Search + filters bar */}
          <div className="p-4 rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] grid grid-cols-1 sm:grid-cols-4 gap-3 shadow-xs">
            <div className="relative sm:col-span-1">
              <Search className="w-3.5 h-3.5 text-[#66554D] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search offers..."
                className="w-full pl-8 pr-7 py-2 rounded-xl bg-[#EFE7D8] border border-[#C5AE90] text-xs focus:outline-none focus:ring-1 focus:ring-[#6B1D2F]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#66554D]"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <select
              aria-label="Filter by lab"
              value={labId}
              onChange={(e) => setLabId(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#EFE7D8] border border-[#C5AE90] text-xs font-medium focus:outline-none focus:ring-1 focus:ring-[#6B1D2F]"
            >
              <option value="ALL">All labs</option>
              {(data?.labOptions || []).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#EFE7D8] border border-[#C5AE90] text-xs font-medium focus:outline-none focus:ring-1 focus:ring-[#6B1D2F]"
            >
              <option value="ALL">All cities</option>
              {(data?.cityOptions || []).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#EFE7D8] border border-[#C5AE90] text-xs font-medium focus:outline-none focus:ring-1 focus:ring-[#6B1D2F]"
            >
              <option value="ALL">All statuses</option>
              <option value="PUBLISHED">Published</option>
              <option value="DRAFT">Draft</option>
              <option value="CLOSED">Closed</option>
              <option value="HIDDEN">Hidden</option>
              <option value="EXPIRED">Expired</option>
              <option value="INCOMPLETE">Incomplete</option>
            </select>
          </div>

          {/* Offers list */}
          {loading && !data ? (
            <div className="p-10 text-center text-xs text-[#66554D]">Loading offers...</div>
          ) : !data || data.offers.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] text-center text-xs text-[#66554D]">
              No HR offers match your current filters.
            </div>
          ) : (
            <div className="rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] divide-y divide-[#C5AE90]/70 overflow-hidden shadow-xs">
              {data.offers.map((offer) => {
                const aiState = analysisByOffer[offer.id];
                const isAnalyzingRow = Boolean(aiState?.analyzing);
                return (
                  <div key={offer.id} className="transition">
                    <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#DFCAAC]/40 transition">
                      <button
                        type="button"
                        onClick={() => openDetail(offer.id)}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#241814] hover:text-[#6B1D2F] truncate">
                            {offer.title}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              offer.isHidden
                                ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                : offer.isExpired
                                ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            }`}
                          >
                            {offer.isHidden ? 'HIDDEN' : offer.isExpired ? 'EXPIRED' : offer.status}
                          </span>
                          {!offer.isHidden && offer.isIncomplete && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#DFCAAC] text-[#791E2D] border border-[#C5AE90]">
                              Incomplete
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#66554D] mt-1">
                          {offer.labName} · {offer.city || '—'} ·{' '}
                          {offer.closesAt ? `Closes ${offer.closesAt}` : 'No deadline'} ·{' '}
                          {offer.applicationsCount} application{offer.applicationsCount === 1 ? '' : 's'}
                        </div>
                        {offer.isHidden && offer.hiddenReason && (
                          <div className="text-[11px] text-[#791E2D] mt-0.5">
                            Hidden reason: {offer.hiddenReason}
                          </div>
                        )}
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isAnalyzingRow || submitting}
                          onClick={() => handleAnalyze(offer.id)}
                          aria-label={`Analyze ${offer.title}`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#EFE7D8] hover:bg-white border border-[#5B1421]/30 text-[#5B1421] text-xs font-semibold transition disabled:opacity-50"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{isAnalyzingRow ? 'Analyzing...' : 'Analyze'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openDetail(offer.id)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#EFE7D8] hover:bg-white border border-[#C5AE90] text-xs font-semibold transition"
                        >
                          Details
                        </button>
                        {offer.isHidden ? (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleRestore(offer.id)}
                            className="px-3.5 py-1.5 rounded-lg bg-[#2D6A4F] hover:bg-[#22513C] text-white text-xs font-bold transition disabled:opacity-50"
                          >
                            Restore
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => {
                              setHideReason(aiState?.result?.suggestedReason || '');
                              setHideTarget(offer);
                            }}
                            className="px-3.5 py-1.5 rounded-lg bg-[#6B1D2F] hover:bg-[#5B1421] text-white text-xs font-bold transition disabled:opacity-50"
                          >
                            Hide
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Inline per-offer AI Moderation Assistant panel */}
                    {aiState && (
                      <div
                        aria-live="polite"
                        data-testid={`ai-panel-${offer.id}`}
                        className="mx-4 mb-4 p-4 rounded-xl bg-[#EFE7D8] border border-[#C5AE90] space-y-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1.5 font-bold text-[#5B1421]">
                              <Sparkles className="w-3.5 h-3.5" />
                              AI moderation assistant
                            </span>
                            {!aiState.analyzing && !aiState.error && aiState.result && (
                              <>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                    aiState.result.riskLevel === 'HIGH'
                                      ? 'bg-rose-100 text-rose-800 border-rose-300'
                                      : aiState.result.riskLevel === 'MEDIUM'
                                      ? 'bg-amber-100 text-amber-900 border-amber-300'
                                      : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                  }`}
                                >
                                  Risk: {aiState.result.riskLevel}
                                </span>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#6B1D2F] text-white">
                                  {aiState.result.recommendation}
                                </span>
                              </>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => closeAnalysisPanel(offer.id)}
                            aria-label={`Close analysis for ${offer.title}`}
                            className="p-1 text-[#66554D] hover:text-[#241814] rounded-md"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        {aiState.analyzing ? (
                          <p className="text-[#66554D]">Analyzing offer content with Gemini...</p>
                        ) : aiState.error ? (
                          <div className="p-2.5 rounded-lg bg-rose-100 border border-rose-300 text-rose-900 flex items-start gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>{aiState.error}</span>
                          </div>
                        ) : aiState.result ? (
                          <>
                            {aiState.result.issues.length === 0 ? (
                              <p className="text-[#2D6A4F] font-medium">No issues detected.</p>
                            ) : (
                              <ul className="list-disc pl-4 space-y-1 text-[#241814]">
                                {aiState.result.issues.map((issue, idx) => (
                                  <li key={idx}>{issue}</li>
                                ))}
                              </ul>
                            )}

                            {aiState.result.suggestedReason && (
                              <div className="p-2.5 rounded-lg bg-[#FAF6F0] border border-[#C5AE90] text-[#241814]">
                                <span className="font-semibold">Suggested reason: </span>
                                <span>{aiState.result.suggestedReason}</span>
                              </div>
                            )}

                            <p className="text-[11px] text-[#66554D]">
                              Advisory only — nothing is modified until you click Hide and confirm the reason.
                            </p>
                          </>
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right sidebar: Expired or incomplete offers */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#241814] mb-1">
            <Sparkles className="w-3.5 h-3.5 text-[#5B1421]" />
            <span>Expired or incomplete</span>
          </div>

          <div className="p-5 rounded-2xl bg-[#6B1D2F] text-[#F5EFEB] shadow-sm space-y-2">
            <h3 className="text-sm font-bold">
              {!data || data.attentionOffers.length === 0
                ? 'All offers are complete'
                : `${data.attentionOffers.length} offer${data.attentionOffers.length === 1 ? '' : 's'} to check`}
            </h3>
            <p className="text-xs text-[#F5EFEB]/85 leading-relaxed">
              {!data || data.attentionOffers.length === 0
                ? 'Every visible HR offer has a deadline, start date, compensation and skills.'
                : 'Hidden offers are automatically excluded from student Explore and cannot receive applications.'}
            </p>
          </div>

          {data && data.attentionOffers.length > 0 && (
            <div className="rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] divide-y divide-[#C5AE90]/70 overflow-hidden shadow-xs">
              {data.attentionOffers.slice(0, 6).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openDetail(item.id)}
                  className="w-full text-left px-4 py-3 hover:bg-[#DFCAAC]/50 transition"
                >
                  <div className="text-xs font-bold text-[#241814] truncate">{item.title}</div>
                  <div className="text-[11px] text-[#791E2D] mt-0.5">
                    {item.isExpired
                      ? `Expired (${item.closesAt})`
                      : `Missing: ${item.missingFields.join(', ')}`}
                  </div>
                </button>
              ))}
            </div>
          )}
        </aside>
      </div>

      {/* Offer Detail Modal */}
      {detail && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#EFE7D8] border border-[#C5AE90] rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex justify-between items-start gap-3 border-b border-[#C5AE90] pb-3">
              <div>
                <div className="text-xs text-[#66554D]">{detail.labName} · {detail.city}</div>
                <h2 className="font-serif text-2xl font-bold text-[#241814] mt-0.5">{detail.title}</h2>
              </div>
              <button
                type="button"
                onClick={closeDetail}
                className="p-1 text-[#66554D] hover:text-[#241814]"
                aria-label="Close detail"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="px-2.5 py-1 rounded-full bg-[#DFCAAC]">{detail.durationMonths} months</span>
              <span className="px-2.5 py-1 rounded-full bg-[#DFCAAC]">
                {detail.compensationAmount || detail.compensationType || 'No compensation'}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-[#DFCAAC]">
                {detail.closesAt ? `Closes ${detail.closesAt}` : 'No deadline'}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-[#DFCAAC]">
                {detail.applicationsCount} application{detail.applicationsCount === 1 ? '' : 's'}
              </span>
            </div>

            <div className="text-xs text-[#241814] leading-relaxed whitespace-pre-line">
              {detail.description}
            </div>

            {detail.skills.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {detail.skills.map((s) => (
                  <span key={s} className="px-2.5 py-0.5 rounded-full bg-[#E7D6BC] border border-[#C5AE90] text-[11px]">
                    {s}
                  </span>
                ))}
              </div>
            )}

            {detail.isHidden && detail.hiddenReason && (
              <div className="p-3 rounded-xl bg-rose-100 border border-rose-300 text-rose-900 text-xs">
                <strong>Hidden reason:</strong> {detail.hiddenReason}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-[#C5AE90]">
              <button
                type="button"
                onClick={closeDetail}
                className="px-4 py-2 rounded-lg bg-[#DFCAAC] border border-[#C5AE90] text-xs font-semibold"
              >
                Close
              </button>
              {detail.isHidden ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleRestore(detail.id)}
                  className="px-4 py-2 rounded-lg bg-[#2D6A4F] text-white text-xs font-bold"
                >
                  Restore
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setHideReason(analysisByOffer[detail.id]?.result?.suggestedReason || '');
                    setHideTarget(detail);
                  }}
                  className="px-4 py-2 rounded-lg bg-[#6B1D2F] text-white text-xs font-bold"
                >
                  Hide offer
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Hide Offer Modal */}
      {hideTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmHide}
            className="bg-[#EFE7D8] border border-[#C5AE90] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
          >
            <div>
              <h2 className="font-serif text-xl font-bold text-[#241814]">Hide "{hideTarget.title}"</h2>
              <p className="text-xs text-[#66554D] mt-1">
                This offer will disappear from student Explore and stop accepting new applications immediately.
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#241814] mb-1">Reason *</label>
              <textarea
                rows={3}
                required
                value={hideReason}
                onChange={(e) => setHideReason(e.target.value)}
                placeholder="Explain why this offer is being hidden..."
                className="w-full px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#C5AE90] text-xs focus:outline-none focus:ring-1 focus:ring-[#6B1D2F]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setHideTarget(null)}
                className="px-4 py-2 rounded-lg bg-[#DFCAAC] border border-[#C5AE90] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-lg bg-[#6B1D2F] text-white text-xs font-bold disabled:opacity-50"
              >
                {submitting ? 'Hiding...' : 'Confirm hide'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
