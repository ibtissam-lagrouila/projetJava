import React, { useEffect, useState } from 'react';
import { Sparkles, AlertCircle } from 'lucide-react';

type PublicationMode = 'ALWAYS_REVIEW' | 'ABOVE_THRESHOLD' | 'TRUSTED_SOURCES_ONLY';

interface RulesState {
  publicationMode: PublicationMode;
  confidenceThreshold: number;
  blockDuplicates: boolean;
  flagFreeEmail: boolean;
  showSourceOnOffers: boolean;
}

const MODES: { id: PublicationMode; title: string; desc: string }[] = [
  {
    id: 'ALWAYS_REVIEW',
    title: 'Always review',
    desc: 'Every sourced offer waits for you.',
  },
  {
    id: 'ABOVE_THRESHOLD',
    title: 'Above a threshold',
    desc: 'High-confidence offers publish by themselves.',
  },
  {
    id: 'TRUSTED_SOURCES_ONLY',
    title: 'Trusted sources only',
    desc: 'Only offers from approved sources skip review.',
  },
];

const ToggleSwitch: React.FC<{
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  label: string;
}> = ({ checked, disabled, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={onChange}
    className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
      checked ? 'bg-[#6B1D2F]' : 'bg-[#B59776]'
    } ${disabled ? 'opacity-60' : 'cursor-pointer'}`}
  >
    <span
      className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
        checked ? 'translate-x-5' : 'translate-x-0'
      }`}
    />
  </button>
);

export const AdminRulesPage: React.FC = () => {
  const [rules, setRules] = useState<RulesState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
      const res = await fetch('/api/admin/rules', {
        headers: authHeaders(),
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Failed to load rules');
      setRules(await res.json());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load rules');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const persist = async (patch: Partial<RulesState>) => {
    if (!rules) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/rules', {
        method: 'PUT',
        headers: authHeaders(),
        credentials: 'include',
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error('Failed to save rules');
      setRules(await res.json());
      setToast('Rule saved');
      setTimeout(() => setToast(null), 2500);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save rule');
    } finally {
      setSaving(false);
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

      {/* Header matching page 20 */}
      <header className="mb-7">
        <span className="text-xs text-[#66554D]">AI and rules</span>
        <h1 className="font-serif text-4xl md:text-[42px] font-normal text-[#241814] tracking-tight leading-tight mt-1">
          How the platform decides
        </h1>
      </header>

      {error && (
        <div className="mb-5 p-4 rounded-xl bg-rose-100 border border-rose-300 text-rose-900 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !rules ? (
        <div className="p-10 text-center text-xs text-[#66554D]">Loading rules...</div>
      ) : rules ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left column */}
          <div className="lg:col-span-8 space-y-5">
            <div className="space-y-3">
              <div className="text-xs text-[#66554D]">
                When should offers be published automatically?
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {MODES.map((m) => {
                  const active = rules.publicationMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={saving}
                      onClick={() => persist({ publicationMode: m.id })}
                      className={`text-left p-5 rounded-2xl transition border shadow-xs ${
                        active
                          ? 'bg-[#E7D6BC] border-[#6B1D2F] ring-1 ring-[#6B1D2F]'
                          : 'bg-[#E7D6BC]/80 border-[#C5AE90] hover:border-[#791E2D]'
                      }`}
                    >
                      <div className="text-sm font-bold text-[#241814]">{m.title}</div>
                      <p className="text-xs text-[#66554D] mt-1.5 leading-relaxed">{m.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4 rule toggles matching page 20 */}
            <section className="rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] divide-y divide-[#C5AE90]/70 overflow-hidden shadow-xs">
              <div className="p-5 flex items-center justify-between gap-4">
                <div className="flex-1 space-y-2">
                  <div>
                    <div className="text-sm font-bold text-[#241814]">
                      Confidence threshold: {rules.confidenceThreshold}%
                    </div>
                    <div className="text-xs text-[#66554D]">
                      Minimum extraction confidence required for automated sourcing.
                    </div>
                  </div>
                  <div className="flex items-center gap-3 max-w-xs">
                    <input
                      type="range"
                      min={50}
                      max={100}
                      step={1}
                      value={rules.confidenceThreshold}
                      onChange={(e) =>
                        setRules({ ...rules, confidenceThreshold: Number(e.target.value) })
                      }
                      onMouseUp={() => persist({ confidenceThreshold: rules.confidenceThreshold })}
                      onTouchEnd={() => persist({ confidenceThreshold: rules.confidenceThreshold })}
                      onKeyUp={() => persist({ confidenceThreshold: rules.confidenceThreshold })}
                      className="flex-1 accent-[#6B1D2F]"
                    />
                    <span className="text-xs font-bold text-[#6B1D2F] w-10 text-right">
                      {rules.confidenceThreshold}%
                    </span>
                  </div>
                </div>
                <ToggleSwitch
                  checked={rules.publicationMode === 'ABOVE_THRESHOLD'}
                  disabled={saving}
                  label="Toggle confidence threshold mode"
                  onChange={() =>
                    persist({
                      publicationMode:
                        rules.publicationMode === 'ABOVE_THRESHOLD'
                          ? 'ALWAYS_REVIEW'
                          : 'ABOVE_THRESHOLD',
                    })
                  }
                />
              </div>

              <div className="p-5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-bold text-[#241814]">Block duplicates</div>
                  <div className="text-xs text-[#66554D]">
                    Offers matching an existing one are held back.
                  </div>
                </div>
                <ToggleSwitch
                  checked={rules.blockDuplicates}
                  disabled={saving}
                  label="Block duplicates"
                  onChange={() => persist({ blockDuplicates: !rules.blockDuplicates })}
                />
              </div>

              <div className="p-5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-bold text-[#241814]">Flag free email claims</div>
                  <div className="text-xs text-[#66554D]">
                    Claims from personal addresses need a second check.
                  </div>
                </div>
                <ToggleSwitch
                  checked={rules.flagFreeEmail}
                  disabled={saving}
                  label="Flag free email claims"
                  onChange={() => persist({ flagFreeEmail: !rules.flagFreeEmail })}
                />
              </div>

              <div className="p-5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-bold text-[#241814]">Show source on offers</div>
                  <div className="text-xs text-[#66554D]">
                    Students see where each offer came from.
                  </div>
                </div>
                <ToggleSwitch
                  checked={rules.showSourceOnOffers}
                  disabled={saving}
                  label="Show source on offers"
                  onChange={() => persist({ showSourceOnOffers: !rules.showSourceOnOffers })}
                />
              </div>
            </section>
          </div>

          {/* Right sidebar: Impact of these rules */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#241814] mb-1">
              <Sparkles className="w-3.5 h-3.5 text-[#5B1421]" />
              <span>Impact of these rules</span>
            </div>

            <div className="p-5 rounded-2xl bg-[#6B1D2F] text-[#F5EFEB] shadow-sm">
              <p className="text-xs leading-relaxed text-[#F5EFEB]/95">
                Current mode: <strong>{rules.publicationMode.toLowerCase().replace(/_/g, ' ')}</strong> with a{' '}
                <strong>{rules.confidenceThreshold}%</strong> confidence threshold. New offers from authorized sources are published directly with duplicate protection{' '}
                {rules.blockDuplicates ? 'enabled' : 'disabled'}.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-[#E7D6BC] border border-[#C5AE90] shadow-xs">
              <div className="text-xs text-[#66554D]">Duplicate protection</div>
              <div className="font-serif text-3xl text-[#241814] mt-2 leading-none">
                {rules.blockDuplicates ? 'Active' : 'Off'}
              </div>
              <div className="text-xs text-[#66554D] mt-2">
                {rules.showSourceOnOffers
                  ? 'Offer source is shown to students.'
                  : 'Offer source attribution follows default display.'}
              </div>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
};
