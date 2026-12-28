import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { PageShell } from '../../components/common/PageShell';
import { api } from '../../services/api';
import { CandidateReviewDetail } from '../../types';
import { 
  ArrowLeft, 
  Sparkles, 
  Calendar, 
  Video, 
  FileText, 
  CheckCircle2, 
  AlertCircle,
  X
} from 'lucide-react';

export const LabCandidateReviewPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();

  const [candidate, setCandidate] = useState<CandidateReviewDetail | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Interview invitation modal state
  const [isInviteModalOpen, setIsInviteModalOpen] = useState<boolean>(false);
  const [scheduledDateTime, setScheduledDateTime] = useState<string>('');
  const [meetingLink, setMeetingLink] = useState<string>('https://meet.fitwell.ma/interview');
  const [inviteNotes, setInviteNotes] = useState<string>('Discussion about bioinformatics pipeline and RNA-seq normalization.');
  const [isSubmittingInvite, setIsSubmittingInvite] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Status transition loading state
  const [isUpdatingStatus, setIsUpdatingStatus] = useState<boolean>(false);

  const fetchDetail = async () => {
    if (!id) return;
    try {
      setLoading(true);
      setError(null);
      const data: CandidateReviewDetail = await api.getCandidateDetail(id);
      setCandidate(data);

      // Default scheduled date 3 days from now at 10:00 AM
      const d = new Date();
      d.setDate(d.getDate() + 3);
      d.setHours(10, 0, 0, 0);
      const isoLocal = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      setScheduledDateTime(isoLocal);

      if (data.studentName) {
        const slug = data.studentName.toLowerCase().replace(/[^a-z0-9]/g, '-');
        setMeetingLink(`https://meet.fitwell.ma/genomics-${slug}`);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load candidate application');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetail();
  }, [id]);

  const handleStatusChange = async (newStatus: string) => {
    if (!id) return;
    try {
      setIsUpdatingStatus(true);
      await api.updateApplicationStatus(id, newStatus);
      setSuccessMessage(`Candidate status updated to ${newStatus}`);
      await fetchDetail();
      setTimeout(() => setSuccessMessage(null), 4000);
    } catch (err: any) {
      alert(err?.message || 'Failed to update candidate status');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleSendInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    try {
      setIsSubmittingInvite(true);
      await api.inviteCandidateToInterview(id, {
        scheduledTime: scheduledDateTime ? new Date(scheduledDateTime).toISOString() : undefined,
        locationOrLink: meetingLink,
        notes: inviteNotes,
      });
      setIsInviteModalOpen(false);
      setSuccessMessage('Interview invitation successfully sent to candidate!');
      await fetchDetail();
      setTimeout(() => setSuccessMessage(null), 5000);
    } catch (err: any) {
      alert(err?.message || 'Failed to schedule interview');
    } finally {
      setIsSubmittingInvite(false);
    }
  };

  return (
    <PageShell
      title="Candidate Review"
      subtitle="Comprehensive candidate assessment and interview management"
      phase="Phase 5 (Candidate & Interview Management)"
      pdfPage={14}
      badgeLabel="Interview Active"
    >
      {/* Top back navigation */}
      <div className="mb-4">
        <Link
          to="/lab/candidates"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#66554D] hover:text-[#791E2D] transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to candidates</span>
        </Link>
      </div>

      {/* Success banner */}
      {successMessage && (
        <div className="mb-4 p-3 bg-emerald-100 border border-emerald-300 rounded-xl text-emerald-800 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div className="mb-4 p-3 bg-red-100 border border-red-300 rounded-xl text-red-800 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="animate-pulse space-y-6">
          <div className="h-20 bg-[#DFCAAC] rounded-2xl"></div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              <div className="h-40 bg-[#DFCAAC] rounded-2xl"></div>
              <div className="h-40 bg-[#DFCAAC] rounded-2xl"></div>
            </div>
            <div className="h-96 bg-[#DFCAAC] rounded-2xl"></div>
          </div>
        </div>
      )}

      {candidate && (
        <div className="space-y-6">
          {/* Header row: Candidate Profile + Fit Gauge */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {/* Initials Avatar */}
              <div className="w-14 h-14 rounded-full bg-[#791E2D] text-white flex items-center justify-center font-serif text-xl font-bold shadow-sm flex-shrink-0">
                {candidate.initials || 'ST'}
              </div>

              <div>
                <h1 className="font-serif text-3xl md:text-4xl font-bold text-[#241814]">
                  {candidate.studentName}
                </h1>
                <div className="text-xs text-[#66554D] mt-1 flex flex-wrap items-center gap-1.5">
                  <span>{candidate.level}</span>
                  <span>·</span>
                  <span>{candidate.university}</span>
                  <span>·</span>
                  <span>Applied {new Date(candidate.appliedAt).toLocaleDateString()}</span>
                  {candidate.status && (
                    <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#791E2D] text-white">
                      {candidate.status}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Fit for this offer widget */}
            <div className="bg-[#EFE5D5] border border-[#C5AE90] rounded-2xl p-4 flex items-center gap-3.5 shadow-sm">
              <div className="w-12 h-12 rounded-full border-2 border-[#241814] flex items-center justify-center font-bold text-xl text-[#241814] flex-shrink-0">
                {candidate.fitScore}
              </div>
              <div>
                <div className="font-bold text-xs text-[#241814]">
                  {candidate.fitLabel || 'Fit for this offer'}
                </div>
                <div className="text-[11px] text-[#66554D]">
                  {candidate.fitSublabel || 'Strong match on skills'}
                </div>
              </div>
            </div>
          </div>

          {/* Main Layout Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            {/* Left 2/3: Cover letter, Skills, Projects */}
            <div className="lg:col-span-2 space-y-5">
              {/* Cover Letter Card */}
              <div className="bg-[#EFE5D5] border border-[#C5AE90] rounded-2xl p-5 shadow-sm">
                <div className="text-xs text-[#66554D] font-semibold mb-2">
                  Cover letter
                </div>
                <p className="text-xs text-[#241814] leading-relaxed whitespace-pre-line">
                  {candidate.coverLetter}
                </p>
              </div>

              {/* Skills and Projects side by side */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Skills Card */}
                <div className="bg-[#EFE5D5] border border-[#C5AE90] rounded-2xl p-5 shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="text-xs text-[#66554D] font-semibold mb-3">
                      Skills
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {candidate.skills.map((sk, idx) => (
                        <span
                          key={idx}
                          className="px-3 py-1 rounded-full text-xs font-medium bg-[#DFCAAC] text-[#241814] border border-[#C5AE90]"
                        >
                          {sk}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Projects Card */}
                <div className="bg-[#EFE5D5] border border-[#C5AE90] rounded-2xl p-5 shadow-sm">
                  <div className="text-xs text-[#66554D] font-semibold mb-3">
                    Projects
                  </div>
                  <div className="space-y-3">
                    {candidate.projects.map((proj, idx) => (
                      <div key={idx} className="text-xs">
                        <div className="font-bold text-[#241814]">
                          {proj.title}
                        </div>
                        <div className="text-[#66554D] text-[11px] mt-0.5">
                          {proj.description}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Active Scheduled Interview banner if exists */}
              {candidate.scheduledTime && (
                <div className={`border rounded-2xl p-4 shadow-sm flex items-center justify-between ${
                  candidate.interviewStatus === 'CONFIRMED'
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-amber-50 border-amber-200'
                }`}>
                  <div className="flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center ${
                      candidate.interviewStatus === 'CONFIRMED'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}>
                      <Calendar className="w-4 h-4" />
                    </div>
                    <div>
                      <div className={`text-xs font-bold ${
                        candidate.interviewStatus === 'CONFIRMED' ? 'text-emerald-900' : 'text-amber-900'
                      }`}>
                        {candidate.interviewStatus === 'CONFIRMED'
                          ? 'Interview Confirmed'
                          : 'Interview Proposed (Awaiting confirmation)'}
                      </div>
                      <div className={`text-[11px] ${
                        candidate.interviewStatus === 'CONFIRMED' ? 'text-emerald-700' : 'text-amber-700'
                      }`}>
                        {new Date(candidate.scheduledTime).toLocaleString()} · {candidate.locationOrLink}
                      </div>
                    </div>
                  </div>
                  {candidate.locationOrLink && /^https?:\/\//i.test(candidate.locationOrLink.trim()) && (
                    <a
                      href={candidate.locationOrLink.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`px-3 py-1.5 rounded-full text-white text-xs font-semibold flex items-center gap-1.5 transition ${
                        candidate.interviewStatus === 'CONFIRMED'
                          ? 'bg-emerald-800 hover:bg-emerald-900'
                          : 'bg-[#791E2D] hover:bg-[#631824]'
                      }`}
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>Join Meet</span>
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Right 1/3: Fitwell Analysis Widgets */}
            <div className="space-y-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#241814] uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5 text-[#791E2D]" />
                <span>Fitwell analysis</span>
              </div>

              {/* Strengths Card */}
              <div className="bg-[#6B1D2F] rounded-2xl p-5 text-white shadow-sm space-y-1.5">
                <div className="text-xs font-bold text-[#FFD6DC]">
                  Strengths
                </div>
                {candidate.fitwellAnalysis.strengths.map((str, idx) => (
                  <div key={idx} className="text-xs leading-relaxed opacity-95">
                    {str}
                  </div>
                ))}
              </div>

              {/* To check Card */}
              <div className="bg-[#6B1D2F] rounded-2xl p-5 text-white shadow-sm space-y-1.5">
                <div className="text-xs font-bold text-[#FFD6DC]">
                  To check
                </div>
                <div className="text-xs leading-relaxed opacity-95">
                  {candidate.fitwellAnalysis.toCheck}
                </div>
              </div>

              {/* Interview questions Card */}
              <div className="bg-[#6B1D2F] rounded-2xl p-5 text-white shadow-sm space-y-2">
                <div className="text-xs font-bold text-[#FFD6DC]">
                  Interview questions
                </div>
                <ul className="text-xs leading-relaxed space-y-2 opacity-95 list-disc pl-4">
                  {candidate.fitwellAnalysis.interviewQuestions.map((q, idx) => (
                    <li key={idx}>{q}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Bottom Action Bar matching design */}
          <div className="pt-4 flex flex-wrap items-center gap-3">
            <button
              onClick={() => setIsInviteModalOpen(true)}
              className="px-6 py-2.5 rounded-full bg-[#791E2D] hover:bg-[#631824] text-white text-xs font-bold shadow transition flex items-center gap-2"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Invite to interview</span>
            </button>

            <button
              disabled={isUpdatingStatus || candidate.status === 'SHORTLISTED'}
              onClick={() => handleStatusChange('SHORTLISTED')}
              className="px-6 py-2.5 rounded-full bg-[#EFE5D5] hover:bg-[#E2CEB0] text-[#241814] border border-[#C5AE90] text-xs font-semibold shadow-xs transition"
            >
              <span>Shortlist</span>
            </button>

            <button
              disabled={isUpdatingStatus || candidate.status === 'DECISION_REJECTED'}
              onClick={() => handleStatusChange('DECISION_REJECTED')}
              className="px-6 py-2.5 rounded-full bg-[#EFE5D5] hover:bg-[#E2CEB0] text-[#241814] border border-[#C5AE90] text-xs font-semibold shadow-xs transition"
            >
              <span>Decline politely</span>
            </button>
          </div>
        </div>
      )}

      {/* Interview Invitation Modal */}
      {isInviteModalOpen && candidate && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#FAF6F0] border border-[#C5AE90] rounded-2xl max-w-lg w-full p-6 shadow-2xl flex flex-col gap-5 animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex justify-between items-start border-b border-[#DFCAAC] pb-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-[#241814]">
                  Invite {candidate.studentName} to interview
                </h3>
                <div className="text-xs text-[#66554D] mt-0.5">
                  Offer: {candidate.offerTitle}
                </div>
              </div>
              <button
                onClick={() => setIsInviteModalOpen(false)}
                className="text-[#66554D] hover:text-[#241814] p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Invitation Form */}
            <form onSubmit={handleSendInterview} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#241814] mb-1 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#791E2D]" />
                  <span>Interview Date & Time</span>
                </label>
                <input
                  type="datetime-local"
                  required
                  value={scheduledDateTime}
                  onChange={(e) => setScheduledDateTime(e.target.value)}
                  className="w-full bg-[#EFE5D5] border border-[#C5AE90] text-[#241814] text-xs font-medium rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-[#791E2D]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#241814] mb-1 flex items-center gap-1.5">
                  <Video className="w-3.5 h-3.5 text-[#791E2D]" />
                  <span>Video Call Link or Location</span>
                </label>
                <input
                  type="text"
                  required
                  value={meetingLink}
                  onChange={(e) => setMeetingLink(e.target.value)}
                  placeholder="e.g. https://meet.fitwell.ma/genomics-session"
                  className="w-full bg-[#EFE5D5] border border-[#C5AE90] text-[#241814] text-xs font-medium rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-[#791E2D]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#241814] mb-1 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#791E2D]" />
                  <span>Interview Note / Preparation message</span>
                </label>
                <textarea
                  rows={3}
                  value={inviteNotes}
                  onChange={(e) => setInviteNotes(e.target.value)}
                  placeholder="Topics to discuss, what the candidate should prepare..."
                  className="w-full bg-[#EFE5D5] border border-[#C5AE90] text-[#241814] text-xs font-medium rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-[#791E2D]"
                />
              </div>

              {/* Modal Actions */}
              <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#DFCAAC]">
                <button
                  type="button"
                  onClick={() => setIsInviteModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#DFCAAC] hover:bg-[#D5BF9F] text-[#241814] transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingInvite}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-[#791E2D] hover:bg-[#631824] text-white transition flex items-center gap-1.5 shadow"
                >
                  <span>{isSubmittingInvite ? 'Sending...' : 'Send Interview Invitation'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </PageShell>
  );
};
