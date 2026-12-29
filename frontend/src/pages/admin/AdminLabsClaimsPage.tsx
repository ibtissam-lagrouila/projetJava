import React, { useEffect, useState } from 'react';
import { Sparkles, AlertCircle } from 'lucide-react';

interface ClaimRequestItem {
  id: string;
  kind: 'CLAIM' | 'LAB_SIGNUP';
  labId: string;
  labName: string;
  city: string;
  initials: string;
  requesterEmail: string;
  offersCount: number;
  domainMatches: boolean;
  isFreeEmail: boolean;
  status: string;
  createdAt: string;
}

interface VerifiedLabItem {
  id: string;
  name: string;
  city: string;
  domain: string;
  offersCount: number;
  status: string;
}

interface LabsClaimsData {
  claimRequests: ClaimRequestItem[];
  verifiedLabs: VerifiedLabItem[];
  flagFreeEmail: boolean;
}

export const AdminLabsClaimsPage: React.FC = () => {
  const [data, setData] = useState<LabsClaimsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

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
      const res = await fetch('/api/admin/labs-claims', {
        headers: authHeaders(),
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Failed to load labs and claims');
      setData(await res.json());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load labs and claims');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const act = async (item: ClaimRequestItem, decision: 'approve' | 'reject') => {
    setBusyId(item.id);
    try {
      const endpoint =
        item.kind === 'CLAIM'
          ? `/api/admin/claims/${item.id}/${decision}`
          : `/api/admin/labs-claims/${item.labId}/${decision}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.message || `Failed to ${decision}`);
      }
      setToast(`${item.labName} ${decision === 'approve' ? 'approved' : 'declined'}.`);
      window.dispatchEvent(new Event('fitwell:badges-updated'));
      await load();
      setTimeout(() => setToast(null), 4000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  const flaggedClaim = data?.claimRequests.find((c) => c.isFreeEmail || !c.domainMatches);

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

      {/* Header matching page 19 */}
      <header className="mb-7">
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

      {loading && !data ? (
        <div className="p-10 text-center text-xs text-[#66554D]">Loading laboratories...</div>
      ) : data ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left column: Claim requests + Verified labs */}
          <div className="lg:col-span-8 space-y-6">
            <section className="space-y-3">
              <h2 className="text-xs font-bold text-[#241814]">Claim requests</h2>
              {data.claimRequests.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] text-xs text-[#66554D]">
                  No pending claim requests or unverified laboratory signups right now.
                </div>
              ) : (
                data.claimRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-4 rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-full bg-[#6B1D2F] text-white font-serif font-bold text-sm flex items-center justify-center shrink-0">
                        {req.initials}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#241814] truncate">
                          {req.labName}
                          {req.city ? `, ${req.city}` : ''}
                        </div>
                        <div className="text-xs text-[#66554D] truncate">
                          {req.requesterEmail} · {req.offersCount} offer{req.offersCount === 1 ? '' : 's'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {req.isFreeEmail ? (
                        <span className="text-xs font-bold text-[#A31D1D]">Personal email</span>
                      ) : req.domainMatches ? (
                        <span className="text-xs font-bold text-[#2D6A4F]">Domain matches</span>
                      ) : (
                        <span className="text-xs font-bold text-[#A06000]">Check domain</span>
                      )}

                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => act(req, 'approve')}
                        className="px-4 py-1.5 rounded-lg bg-[#6B1D2F] hover:bg-[#5B1421] text-white text-xs font-bold transition disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => act(req, 'reject')}
                        className="px-3 py-1.5 rounded-lg bg-[#DFCAAC] hover:bg-[#D5BF9F] border border-[#C5AE90] text-[#241814] text-xs font-semibold transition disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))
              )}
            </section>

            {/* Verified labs */}
            <section className="space-y-3">
              <h2 className="text-xs font-bold text-[#241814]">Verified labs</h2>
              <div className="rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] divide-y divide-[#C5AE90]/70 overflow-hidden shadow-xs">
                {data.verifiedLabs.length === 0 ? (
                  <div className="p-6 text-xs text-[#66554D]">No verified labs yet.</div>
                ) : (
                  data.verifiedLabs.map((lab) => (
                    <div key={lab.id} className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs">
                      <span className="font-bold text-[#241814]">{lab.name}</span>
                      <div className="flex items-center gap-4 shrink-0">
                        <span className="text-[#66554D]">{lab.city || '—'}</span>
                        <span className="px-3 py-1 rounded-full bg-[#EFE7D8] border border-[#C5AE90] text-[11px] font-semibold text-[#241814]">
                          {lab.offersCount} offer{lab.offersCount === 1 ? '' : 's'}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>

          {/* Right sidebar: Verification */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#241814] mb-1">
              <Sparkles className="w-3.5 h-3.5 text-[#5B1421]" />
              <span>Verification</span>
            </div>

            <div className="p-5 rounded-2xl bg-[#6B1D2F] text-[#F5EFEB] shadow-sm space-y-2">
              <h3 className="text-sm font-bold">How a claim is checked</h3>
              <p className="text-xs text-[#F5EFEB]/85 leading-relaxed">
                The requester must reply from an institutional email whose domain matches the lab. Free email addresses are flagged
                {data.flagFreeEmail ? ' (active).' : ' (currently disabled in AI and rules).'}
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-[#6B1D2F] text-[#F5EFEB] shadow-sm space-y-2">
              <h3 className="text-sm font-bold">One to look at</h3>
              <p className="text-xs text-[#F5EFEB]/85 leading-relaxed">
                {flaggedClaim
                  ? `The ${flaggedClaim.labName} request comes from ${flaggedClaim.requesterEmail} (${
                      flaggedClaim.isFreeEmail ? 'personal email' : 'unverified domain'
                    }). Consider asking for a staff page link before approving.`
                  : 'All pending requests use verified institutional email domains, or there are no pending requests right now.'}
              </p>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
};
