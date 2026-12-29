
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageShell } from '../../components/common/PageShell';

interface ApplicationItem {
  id: string;
  offerId: string;
  offerTitle: string;
  labName: string;
  location: string;
  durationMonths: number;
  status: string;
  nextStepCalc: string;
  sourceName?: string;
  sourceUrl?: string;
  coverLetter?: string | null;
  sentAt?: string | null;
  createdAt?: string | null;
  interviewScheduledTime?: string | null;
  interviewStatus?: string | null;
  interviewLink?: string | null;
}

const formatInterviewDateTime = (iso?: string | null): string | null => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Casablanca',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
};

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Brouillon',
  SENT: 'Candidature envoyée',
  REVIEWED: "En cours d'examen",
  SHORTLISTED: 'Présélectionné',
  INTERVIEW: 'Entretien',
  DECISION_ACCEPTED: 'Candidature acceptée',
  DECISION_REJECTED: 'Candidature refusée',
  WITHDRAWN: 'Candidature retirée',
};

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-[#BFA789] text-[#241814]',
  SENT: 'bg-[#2D6A4F] text-white',
  REVIEWED: 'bg-[#0A66C2] text-white',
  SHORTLISTED: 'bg-[#5B1421] text-white',
  INTERVIEW: 'bg-[#791E2D] text-white',
  DECISION_ACCEPTED: 'bg-[#2D6A4F] text-white',
  DECISION_REJECTED: 'bg-[#9B2226] text-white',
  WITHDRAWN: 'bg-[#66554D] text-white',
};

const formatApplicationDate = (date?: string | null): string | null => {
  if (!date) return null;

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(parsedDate);
};

export const StudentApplicationsPage: React.FC = () => {
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedLetters, setExpandedLetters] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const controller = new AbortController();

    const loadApplications = async () => {
      setLoading(true);
      setError(null);

      try {
        const token = localStorage.getItem('fitwell_token');

        const headers: HeadersInit = {};
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }

        const res = await fetch('/api/student/applications', {
          headers,
          credentials: 'include',
          signal: controller.signal,
        });

        const data = await res.json().catch(() => null);

        if (!res.ok) {
          throw new Error(
            data?.message ||
            data?.error ||
            `Impossible de charger les candidatures (HTTP ${res.status}).`
          );
        }

        if (!data || !Array.isArray(data.applications)) {
          throw new Error('La réponse du serveur est invalide.');
        }

        setApplications(data.applications);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }

        setError(
          err instanceof Error
            ? err.message
            : 'Une erreur inattendue est survenue.'
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    loadApplications();

    return () => controller.abort();
  }, []);

  const getStatusBadge = (status: string) => {
    const normalizedStatus = status?.toUpperCase().trim();
    const label = STATUS_LABELS[normalizedStatus] || 'Statut inconnu';
    const style =
      STATUS_STYLES[normalizedStatus] ||
      'bg-[#DFCAAC] text-[#241814] border border-[#BFA789]';

    return (
      <span
        className={`px-3 py-1 rounded-full text-xs font-semibold ${style}`}
        title={normalizedStatus || 'UNKNOWN'}
      >
        {label}
      </span>
    );
  };

  return (
    <PageShell
      title="Mes candidatures en temps réel"
      subtitle="Suivez vos candidatures de stage, leurs statuts et les retours des recruteurs."
      phase="Phase 4 (Applications & Assistant)"
      pdfPage={7}
      badgeLabel="Suivi des candidatures"
    >
      <div className="space-y-4">
        {loading ? (
          <div className="p-8 text-center text-[#66554D] text-sm">
            Chargement de vos candidatures...
          </div>
        ) : error ? (
          <div
            role="alert"
            className="p-8 rounded-2xl bg-[#FCE8E6] border border-[#E6B8B3] text-center space-y-3"
          >
            <p className="text-sm font-semibold text-[#9B2226]">
              Impossible de charger vos candidatures.
            </p>
            <p className="text-xs text-[#66554D]">{error}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-[#5B1421] text-white text-xs font-bold hover:bg-[#791E2D] transition"
            >
              Réessayer
            </button>
          </div>
        ) : applications.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#DFCAAC] border border-[#C5AE90] text-center space-y-3">
            <p className="text-sm text-[#241814] font-medium">
              Vous n'avez pas encore postulé à des offres.
            </p>
            <Link
              to="/student/explore"
              className="inline-block px-5 py-2.5 rounded-xl bg-[#5B1421] text-white text-xs font-bold hover:bg-[#791E2D] transition shadow-xs"
            >
              Explorer les annonces de stage disponibles →
            </Link>
          </div>
        ) : (
          applications.map((app) => {
            const applicationDate = formatApplicationDate(
              app.sentAt || app.createdAt
            );

            return (
              <div
                key={app.id}
                className="p-5 rounded-2xl bg-[#DFCAAC] border border-[#C5AE90] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-2xs hover:border-[#5B1421] transition"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-serif text-lg font-bold text-[#241814]">
                      {app.offerTitle}
                    </h3>

                    {app.sourceName && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white/40 text-[#5B1421]">
                        {app.sourceName}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-[#66554D]">
                    {app.labName} • {app.location}
                    {app.durationMonths > 0
                      ? ` • ${app.durationMonths} mois`
                      : ''}
                  </p>

                  {applicationDate && (
                    <p className="text-[11px] text-[#66554D]">
                      Date de candidature : {applicationDate}
                    </p>
                  )}

                  {app.interviewScheduledTime && (
                    <div className="mt-2 inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-[#5B1421] text-white text-xs">
                      <span className="font-semibold">
                        Entretien ({app.interviewStatus === 'CONFIRMED' ? 'Confirmé' : 'Proposé'}) :
                      </span>
                      <span>{formatInterviewDateTime(app.interviewScheduledTime)}</span>
                      {app.interviewLink && /^https?:\/\//i.test(app.interviewLink) && (
                        <a
                          href={app.interviewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline font-semibold text-[#E8D5B9] hover:text-white"
                        >
                          Lien Meet
                        </a>
                      )}
                    </div>
                  )}

                  {app.nextStepCalc && (
                    <p className="text-[11px] text-[#5B1421] font-medium mt-1">
                      Prochaine étape : {app.nextStepCalc}
                    </p>
                  )}
                  {app.coverLetter && (
  <div className="mt-3">
    <button
      type="button"
      onClick={() =>
        setExpandedLetters((prev) => ({
          ...prev,
          [app.id]: !prev[app.id],
        }))
      }
      className="text-xs font-semibold text-[#5B1421] hover:underline"
    >
      {expandedLetters[app.id] ? 'Masquer la lettre −' : 'Voir la lettre +'}
    </button>

    {expandedLetters[app.id] && (
      <div className="mt-2 p-4 rounded-xl bg-white/50 border border-[#C5AE90]">
        <p className="text-xs text-[#241814] whitespace-pre-wrap">
          {app.coverLetter}
        </p>
      </div>
    )}
  </div>
)}
                </div>

                <div className="flex items-center gap-3 self-end sm:self-auto flex-wrap">
                  {getStatusBadge(app.status)}

                  <Link
                    to={`/student/offers/${app.offerId}`}
                    className="px-3 py-1.5 rounded-lg bg-white/50 hover:bg-white text-xs font-medium text-[#241814] transition"
                  >
                    Voir l'offre →
                  </Link>
                </div>
              </div>
            );
          })
        )}
      </div>
    </PageShell>
  );
};
