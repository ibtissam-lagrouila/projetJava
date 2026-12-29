import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, PlusCircle, Trash2, Users } from 'lucide-react';
import { api } from '../../services/api';
import { LabOpenOffer } from '../../types';

function compensationLabel(offer: LabOpenOffer): string {
  if (offer.compensationAmount && offer.compensationAmount.trim()) {
    return offer.compensationAmount.trim();
  }
  if (offer.compensationType && offer.compensationType.trim()) {
    return offer.compensationType.trim();
  }
  return 'Compensation not set';
}

export const LabOpenOffersPage: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [labName, setLabName] = useState('');
  const [city, setCity] = useState('');
  const [activeLabId, setActiveLabId] = useState<string | undefined>(undefined);
  const [offers, setOffers] = useState<LabOpenOffer[]>([]);
  const [offerToDelete, setOfferToDelete] = useState<LabOpenOffer | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const dash = await api.getLabDashboard();
      const labId = dash?.activeLabId;
      setActiveLabId(labId);
      if (dash?.labName) setLabName(dash.labName);
      if (dash?.city) setCity(dash.city);
      const list = await api.getOpenLabOffers(labId);
      setOffers(list);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load open offers';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!offerToDelete) return;
    setDeleting(true);
    setError(null);
    try {
      await api.deleteLabOffer(offerToDelete.id, activeLabId);
      setOffers((prev) => prev.filter((o) => o.id !== offerToDelete.id));
      setOfferToDelete(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to delete offer';
      setError(message);
    } finally {
      setDeleting(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <p className="text-sm text-[#66554D] font-medium">Loading open offers...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-md mx-auto bg-[#E2CEB0] border border-[#C5AE90] p-6 rounded-2xl text-center">
        <Building2 className="w-10 h-10 text-[#791E2D] mx-auto mb-3" />
        <p className="text-sm text-[#66554D] mb-4">{error}</p>
        <button
          type="button"
          onClick={load}
          className="px-5 py-2.5 bg-[#791E2D] text-white rounded-lg text-sm font-semibold hover:bg-[#601622]"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="text-[#241814]">
      <header className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-xs uppercase tracking-wider text-[#8A756D] font-semibold">Offers</span>
          <h1 className="font-serif text-3xl md:text-4xl font-bold mt-1 tracking-tight">Open offers</h1>
          <p className="text-sm text-[#66554D] mt-1">
            {offers.length} published {offers.length === 1 ? 'offer' : 'offers'} still open
            {labName ? ` · ${labName}${city ? `, ${city}` : ''}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/lab/post-offer')}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#791E2D] text-white rounded-xl text-sm font-semibold hover:bg-[#601622]"
        >
          <PlusCircle className="w-4 h-4" />
          Post an offer
        </button>
      </header>

      {offers.length === 0 ? (
        <div className="p-8 rounded-2xl bg-[#E2CEB0] border border-[#C5AE90] text-center">
          <p className="font-medium">No open offers</p>
          <p className="text-xs text-[#66554D] mt-1">
            Published offers that are still accepting applications appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {offers.map((offer) => (
            <article
              key={offer.id}
              className="p-5 rounded-2xl bg-[#E2CEB0] border border-[#C5AE90] flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between text-[11px] text-[#66554D] mb-2">
                  <span className="font-semibold text-[#791E2D] bg-[#DFCAAC] px-2 py-0.5 rounded-md">
                    {offer.status}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    {offer.applicationsCount} applicant{offer.applicationsCount === 1 ? '' : 's'}
                  </span>
                </div>
                <h2 className="font-serif text-xl font-bold leading-snug">{offer.title}</h2>
                <p className="text-xs text-[#66554D] mt-1">{offer.domain}</p>
                <div className="flex flex-wrap gap-1.5 mt-3">
                  <span className="text-[11px] bg-[#DFCAAC] px-2 py-0.5 rounded-full">
                    {offer.durationMonths} months
                  </span>
                  <span className="text-[11px] bg-[#DFCAAC] px-2 py-0.5 rounded-full">
                    {offer.location || 'Location not set'}
                  </span>
                  <span className="text-[11px] bg-[#DFCAAC] px-2 py-0.5 rounded-full">
                    {compensationLabel(offer)}
                  </span>
                </div>
                {offer.skills && offer.skills.length > 0 && (
                  <p className="text-[11px] text-[#66554D] mt-3">{offer.skills.join(' · ')}</p>
                )}
              </div>
              <div className="mt-4 pt-3 border-t border-[#C5AE90] flex items-center justify-between gap-2 text-xs text-[#66554D]">
                <span>
                  {offer.startDate ? `Starts ${offer.startDate}` : 'Start date not set'}
                  {' · '}
                  {offer.closesAt ? `Closes ${offer.closesAt}` : 'No closing date'}
                </span>
                <div className="flex items-center gap-3 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => setOfferToDelete(offer)}
                    className="inline-flex items-center gap-1 text-red-700 hover:text-red-900 font-semibold hover:underline"
                    aria-label={`Delete offer ${offer.title}`}
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/lab/candidates?offerId=${offer.id}`)}
                    className="text-[#791E2D] font-semibold hover:underline"
                  >
                    Applicants
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {offerToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-open-offer-title"
        >
          <div className="bg-[#EADBC8] border border-[#C5AE90] p-6 rounded-2xl max-w-md w-full shadow-2xl space-y-4">
            <h2 id="delete-open-offer-title" className="font-serif text-xl font-bold text-[#241814]">
              Delete this offer?
            </h2>
            <p className="text-sm text-[#4E3D35]">
              Are you sure you want to delete <strong className="text-[#241814]">"{offerToDelete.title}"</strong>?
              {offerToDelete.applicationsCount > 0 && (
                <span className="block mt-2 text-xs text-red-900 bg-red-100 border border-red-300 rounded-lg px-3 py-2">
                  Warning: this offer has {offerToDelete.applicationsCount} applicant{offerToDelete.applicationsCount === 1 ? '' : 's'}. Associated applications and interviews will also be permanently deleted.
                </span>
              )}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setOfferToDelete(null)}
                className="px-4 py-2 bg-[#DFCAAC] hover:bg-[#D5BF9F] border border-[#C5AE90] text-[#241814] rounded-xl text-xs font-semibold disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 bg-red-700 hover:bg-red-800 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? 'Deleting...' : 'Confirm delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
