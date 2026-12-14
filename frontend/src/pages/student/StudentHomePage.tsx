
import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Search, Calendar } from 'lucide-react';
import { OfferCard } from './StudentExplorePage';

export interface WeeklyActionItem {
  id: string;
  title: string;
  deadline: string;
  type: string;
  hasAlertDot: boolean;
  link: string;
}

interface StudentHomeData {
  studentName: string;
  studentUniversity: string;
  studentLevel: string;
  applicationsCount: number;
  inReviewCount: number;
  interviewsCount: number;
  bestMatchToday: OfferCard | null;
  recommendedOffers: OfferCard[];
  weeklyActions?: WeeklyActionItem[];
}

export const StudentHomePage: React.FC = () => {
  const navigate = useNavigate();

  const [data, setData] = useState<StudentHomeData | null>(null);
  const [showCvReminder, setShowCvReminder] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    fetch('/api/student/onboarding/state', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((state) => {
        if (
          active &&
          state &&
          (state.onboardingSkipped ||
            (!state.onboardingCompleted && !state.hasDraft))
        ) {
          setShowCvReminder(true);
        }
      })
      .catch(() => {
        // The onboarding reminder is optional.
      });

    const loadHome = async () => {
      try {
        const response = await fetch('/api/student/home', {
          credentials: 'include',
        });

        if (!response.ok) {
          throw new Error(
            response.status === 401
              ? 'Your session has expired. Please sign in again.'
              : 'Unable to load your dashboard. Please try again.'
          );
        }

        const homeData: StudentHomeData = await response.json();

        if (active) {
          setData(homeData);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'An unexpected error occurred.'
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadHome();

    return () => {
      active = false;
    };
  }, []);

  const fullName = data?.studentName || 'Student';

const currentHour = new Date().getHours();

const greeting =
  currentHour < 12
    ? 'Good morning'
    : currentHour < 18
      ? 'Good afternoon'
      : 'Good evening';

  // Do not use an email address as the student's displayed first name.
  const firstName = fullName.includes('@')
    ? 'Student'
    : fullName.trim().split(/\s+/)[0] || 'Student';

  const bestMatch = data?.bestMatchToday ?? null;
  const recommended = data?.recommendedOffers ?? [];
  const weeklyActions = data?.weeklyActions ?? [];

  // A score is personalized only when the backend has actually calculated it.
  const hasPersonalizedScore = (offer: OfferCard) => {
    return (
      offer.score != null &&
      offer.score.matchLabel !== 'Sign in to calculate match' &&
      Number.isFinite(offer.score.overallScore)
    );
  };

  const formatScore = (value: number) => {
    return Math.min(100, Math.max(0, value));
  };

  // Dynamic current week calendar strip.
  const getWeekDays = () => {
    const now = new Date();
    const dayOfWeek = (now.getDay() + 6) % 7;
    const monday = new Date(now);
    monday.setDate(now.getDate() - dayOfWeek);

    const days = [];
    const dayLetters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);

      days.push({
        letter: dayLetters[i],
        number: d.getDate(),
        isToday: d.toDateString() === now.toDateString(),
      });
    }

    return days;
  };

  const weekDays = getWeekDays();

  const todayDate = new Date();
  const dateStr = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(todayDate);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (searchQuery.trim()) {
      navigate(`/student/explore?q=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      navigate('/student/explore');
    }
  };

  const renderOfferMetadata = (offer: OfferCard) => {
    const details = [
      offer.labName,
      offer.location,
      offer.durationMonths > 0
        ? `${offer.durationMonths} months`
        : null,
      offer.compensationType,
    ].filter(Boolean);

    return details.join(' | ');
  };

  return (
    <div className="space-y-7 pb-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-xs text-[#66554D] font-medium block mb-1">
            {dateStr}
          </span>

          <h1 className="font-serif text-3xl md:text-4xl text-[#241814] font-normal tracking-tight">
            {greeting}, {firstName}
          </h1>

          {data && (
            <p className="text-xs text-[#66554D] mt-1">
              {[data.studentUniversity, data.studentLevel]
                .filter((value) => value && !value.includes('@'))
                .join(' · ')}
            </p>
          )}
        </div>

        <form
          onSubmit={handleSearchSubmit}
          className="relative w-full md:w-80"
        >
          <Search className="w-4 h-4 text-[#8F7E6D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search offers or ask Fitwell"
            className="w-full bg-[#E2CEB0] border border-[#C5AE90] rounded-xl pl-9 pr-16 py-2.5 text-xs text-[#241814] placeholder-[#8F7E6D] focus:outline-none focus:ring-1 focus:ring-[#791E2D] shadow-2xs"
          />

          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
            <span className="px-1.5 py-0.5 rounded bg-[#D6C1A2] text-[10px] text-[#66554D] font-mono border border-[#C5AE90]">
              Ctrl K
            </span>
          </div>
        </form>
      </div>

      {/* Loading and error states */}
      {loading && (
        <div className="bg-[#E2CEB0] border border-[#C5AE90] rounded-xl p-4 text-xs text-[#66554D]">
          Loading your student dashboard...
        </div>
      )}

      {!loading && error && (
        <div className="bg-[#E2CEB0] border border-[#C5AE90] border-l-4 border-l-[#5B1421] rounded-xl p-4">
          <p className="text-sm font-semibold text-[#241814]">
            Unable to load your dashboard
          </p>
          <p className="text-xs text-[#66554D] mt-1">{error}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-3 text-xs font-semibold text-[#791E2D] hover:underline"
          >
            Try again
          </button>
        </div>
      )}

      {/* CV reminder */}
      {showCvReminder && (
        <div className="bg-[#E2CEB0] border-l-4 border-[#5B1421] p-4 rounded-xl flex items-center justify-between shadow-2xs">
          <div className="flex items-center gap-3">
            <span className="w-8 h-8 rounded-full bg-[#5B1421] text-white flex items-center justify-center font-bold text-xs shrink-0">
              !
            </span>

            <div>
              <h4 className="text-sm font-bold text-[#241814]">
                Upload your CV
              </h4>
              <p className="text-xs text-[#66554D]">
                Complete your CV upload to unlock full matching accuracy with
                laboratory research offers.
              </p>
            </div>
          </div>

          <button
            onClick={() => navigate('/onboarding/cv')}
            className="px-4 py-2 rounded-lg bg-[#5B1421] text-white text-xs font-semibold hover:bg-[#48101A] transition shrink-0 cursor-pointer"
          >
            Upload CV
          </button>
        </div>
      )}

      {/* Dashboard statistics */}
      {!loading && !error && data && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            {
              label: 'Total applications',
              value: data.applicationsCount,
            },
            {
              label: 'Under review',
              value: data.inReviewCount,
            },
            {
              label: 'Interviews',
              value: data.interviewsCount,
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="bg-[#E2CEB0] border border-[#C5AE90] rounded-xl p-4 shadow-xs"
            >
              <p className="text-xs text-[#66554D] font-medium">
                {stat.label}
              </p>
              <p className="font-serif text-3xl text-[#241814] mt-1">
                {stat.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Main Grid */}
      {!loading && !error && data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Best Match */}
          <div className="lg:col-span-8 bg-[#E2CEB0] border border-[#C5AE90] rounded-2xl p-6 md:p-8 flex flex-col justify-between shadow-xs">
            {bestMatch ? (
              <div>
                <div className="flex items-center flex-wrap gap-3 mb-3">
                  <span className="px-3 py-1 rounded-full bg-[#5B1421] text-white text-xs font-semibold tracking-wide">
                    Best match today
                  </span>

                  {bestMatch.daysRemaining > 0 &&
                    !bestMatch.isMayBeClosed && (
                      <span className="text-xs text-[#66554D] font-normal">
                        Closes in {bestMatch.daysRemaining} days
                      </span>
                    )}

                  {bestMatch.isMayBeClosed && (
                    <span className="text-xs text-[#A31D1D] font-semibold">
                      Closing status needs verification
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center my-2">
                  {/* Offer details */}
                  <div className="md:col-span-7 space-y-3">
                    <h2 className="font-serif text-2xl md:text-3xl text-[#241814] font-normal leading-tight">
                      {bestMatch.title}
                    </h2>

                    {renderOfferMetadata(bestMatch) && (
                      <p className="text-xs text-[#66554D] font-medium">
                        {renderOfferMetadata(bestMatch)}
                      </p>
                    )}

                    {bestMatch.score?.whyPicked && (
                      <div className="p-4 rounded-xl bg-[#5B1421] text-[#F5EFEB] text-xs leading-relaxed">
                        <span className="font-bold text-white">
                          Why Fitwell picked it:{' '}
                        </span>
                        <span className="text-[#F5EFEB]/95">
                          {bestMatch.score.whyPicked}
                        </span>
                      </div>
                    )}

                    {!hasPersonalizedScore(bestMatch) && (
                      <div className="p-4 rounded-xl bg-[#ECD9C2] border border-[#C5AE90] text-xs text-[#66554D] leading-relaxed">
                        Complete your student profile to calculate a
                        personalized compatibility score for this offer.
                      </div>
                    )}

                    <div className="flex items-center flex-wrap gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/student/offers/${bestMatch.id}`)
                        }
                        className="px-5 py-2.5 rounded-lg bg-[#5B1421] hover:bg-[#48101A] text-white text-xs font-semibold transition cursor-pointer shadow-2xs"
                      >
                        View offer
                      </button>

 <button
  type="button"
  onClick={() => {
    if (bestMatch.origin === 'SOURCED' && bestMatch.sourceUrl) {
      // Open the original application website.
      window.open(
        bestMatch.sourceUrl,
        '_blank',
        'noopener,noreferrer'
      );

      // Verify the offer link without blocking navigation.
      fetch(`/api/student/offers/${bestMatch.id}/verify-link`, {
        method: 'POST',
        credentials: 'include',
      }).catch(() => {});

      return;
    }

    // Internal offers: open the Fitwell details page.
    navigate(`/student/offers/${bestMatch.id}`);
  }}
  className="px-5 py-2.5 rounded-lg bg-[#E8D6BF] hover:bg-[#DBC5A5] border border-[#8A3D49] text-[#241814] text-xs font-semibold transition cursor-pointer"
 >
  Start application
 </button>
                    </div>
                  </div>

                  {/* Personalized score */}
                  {hasPersonalizedScore(bestMatch) && (
                    <div className="md:col-span-5 flex flex-col items-center justify-center pt-2 md:pt-0 md:pl-2">
                      <div className="relative w-28 h-28 flex items-center justify-center mb-4">
                        <svg
                          className="w-full h-full -rotate-90"
                          viewBox="0 0 100 100"
                        >
                          <circle
                            cx="50"
                            cy="50"
                            r="42"
                            fill="none"
                            stroke="#D6C1A2"
                            strokeWidth="7"
                          />

                          <circle
                            cx="50"
                            cy="50"
                            r="42"
                            fill="none"
                            stroke="#5B1421"
                            strokeWidth="7"
                            strokeDasharray={264}
                            strokeDashoffset={
                              264 -
                              (264 *
                                formatScore(
                                  bestMatch.score.overallScore
                                )) /
                                100
                            }
                            strokeLinecap="round"
                            className="transition-all duration-700 ease-out"
                          />
                        </svg>

                        <span className="absolute font-serif text-3xl font-bold text-[#241814]">
                          {formatScore(bestMatch.score.overallScore)}%
                        </span>
                      </div>

                      <div className="w-full max-w-[180px] space-y-2 text-xs">
                        {[
                          {
                            label: 'skills',
                            value: bestMatch.score.skillsScore,
                          },
                          {
                            label: 'interest',
                            value: bestMatch.score.interestScore,
                          },
                          {
                            label: 'dates',
                            value: bestMatch.score.datesScore,
                          },
                        ].map((item) => (
                          <div
                            key={item.label}
                            className="flex items-center justify-between gap-3"
                          >
                            <span className="text-[#66554D] font-medium w-12">
                              {item.label}
                            </span>

                            <div className="flex-1 h-1.5 rounded-full bg-[#D6C1A2] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#5B1421] transition-all duration-500"
                                style={{
                                  width: `${formatScore(item.value)}%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-[#66554D]">
                <p className="font-serif text-lg text-[#241814] mb-2">
                  No recommended offer available yet
                </p>
                <p className="text-xs">
                  Explore published laboratory offers to discover
                  opportunities.
                </p>
                <Link
                  to="/student/explore"
                  className="inline-block mt-4 px-4 py-2 rounded-lg bg-[#5B1421] text-white text-xs font-semibold hover:bg-[#48101A] transition"
                >
                  Explore offers
                </Link>
              </div>
            )}
          </div>

          {/* This Week */}
          <div className="lg:col-span-4 bg-[#E2CEB0] border border-[#C5AE90] rounded-2xl p-6 shadow-xs flex flex-col justify-between">
            <div>
              <h3 className="font-sans font-bold text-base text-[#241814] mb-4">
                This week
              </h3>

              <div className="mb-5">
                <div className="grid grid-cols-7 text-center text-xs font-semibold text-[#66554D] mb-2">
                  {weekDays.map((d, idx) => (
                    <span key={idx}>{d.letter}</span>
                  ))}
                </div>

                <div className="grid grid-cols-7 text-center text-xs font-medium text-[#241814] items-center">
                  {weekDays.map((d, idx) => (
                    <span
                      key={idx}
                      className={`w-6 h-6 mx-auto flex items-center justify-center font-bold ${
                        d.isToday
                          ? 'rounded-full bg-[#5B1421] text-white shadow-2xs'
                          : 'text-[#241814]'
                      }`}
                    >
                      {d.number}
                    </span>
                  ))}
                </div>
              </div>

              <div className="border-b border-[#C5AE90]/60 mb-4" />

              {weeklyActions.length > 0 ? (
                <div className="space-y-4 text-xs">
                  {weeklyActions.map((action) => (
                    <Link
                      key={action.id}
                      to={action.link || '/student/applications'}
                      className="flex items-start justify-between gap-2 hover:opacity-80 transition group"
                    >
                      <div className="flex items-center gap-2">
                        {action.hasAlertDot && (
                          <span className="w-2 h-2 rounded-full bg-[#A31D1D] shrink-0" />
                        )}

                        <span className="text-[#241814] font-medium group-hover:text-[#791E2D]">
                          {action.title}
                        </span>
                      </div>

                      <span className="text-[#66554D] font-normal shrink-0">
                        {action.deadline}
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="py-5 text-center space-y-2.5">
                  <div className="w-9 h-9 mx-auto rounded-full bg-[#D6C1A2] flex items-center justify-center text-[#5B1421]">
                    <Calendar className="w-4 h-4" />
                  </div>

                  <div>
                    <h4 className="text-xs font-bold text-[#241814]">
                      No scheduled actions this week
                    </h4>
                    <p className="text-[11px] text-[#66554D] max-w-[210px] mx-auto leading-relaxed mt-1">
                      Your upcoming interviews and other scheduled actions
                      will appear here.
                    </p>
                  </div>

                  <div className="pt-1">
                    <Link
                      to="/student/explore"
                      className="inline-block px-3.5 py-1.5 rounded-lg bg-[#5B1421] text-white text-[11px] font-semibold hover:bg-[#48101A] transition shadow-2xs"
                    >
                      Explore offers
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* New for you */}
      {!loading && !error && data && (
        <div className="space-y-4 pt-2">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-2xl text-[#241814] font-normal">
              New for you
            </h3>

            <Link
              to="/student/explore"
              className="text-xs font-semibold text-[#791E2D] hover:underline"
            >
              See all offers
            </Link>
          </div>

          {recommended.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {recommended.slice(0, 3).map((offer) => (
                <div
                  key={offer.id}
                  role="link"
                  tabIndex={0}
                  onClick={() => navigate(`/student/offers/${offer.id}`)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      navigate(`/student/offers/${offer.id}`);
                    }
                  }}
                  className="bg-[#E2CEB0] border border-[#C5AE90] rounded-2xl p-5 hover:border-[#791E2D] transition cursor-pointer flex flex-col justify-between shadow-xs"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1 gap-2">
                      <span className="text-[#66554D] font-medium">
                        {offer.labName}
                      </span>

                      {hasPersonalizedScore(offer) && (
                        <span className="text-[#791E2D] font-bold">
                          {formatScore(offer.score.overallScore)}%
                        </span>
                      )}
                    </div>

                    <h4 className="font-serif text-lg font-bold text-[#241814] my-2 leading-snug line-clamp-2">
                      {offer.title}
                    </h4>
                  </div>

                  <div className="flex items-center flex-wrap gap-2 pt-3">
                    {offer.location && (
                      <span className="px-3 py-0.5 rounded-full bg-[#ECD9C2] border border-[#C5AE90] text-xs text-[#66554D] font-medium">
                        {offer.location}
                      </span>
                    )}

                    {offer.durationMonths > 0 && (
                      <span className="px-3 py-0.5 rounded-full bg-[#ECD9C2] border border-[#C5AE90] text-xs text-[#66554D] font-medium">
                        {offer.durationMonths} months
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-[#E2CEB0] border border-[#C5AE90] rounded-2xl p-8 text-center">
              <p className="font-serif text-lg text-[#241814]">
                No additional recommendations yet
              </p>
              <p className="text-xs text-[#66554D] mt-2">
                There are no other recommended offers available at the moment.
              </p>
              <Link
                to="/student/explore"
                className="inline-block mt-4 px-4 py-2 rounded-lg bg-[#5B1421] text-white text-xs font-semibold hover:bg-[#48101A] transition"
              >
                Browse all offers
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
