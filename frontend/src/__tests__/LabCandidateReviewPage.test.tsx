import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { LabCandidateReviewPage } from '../pages/lab/LabCandidateReviewPage';
import { AuthProvider } from '../context/AuthContext';
import { api } from '../services/api';

vi.mock('../services/api', () => ({
  api: {
    getCurrentUser: vi.fn().mockResolvedValue({
      id: 'mock-recruiter-id',
      email: 's.elidrissi@univ-fes.ma',
      role: 'LAB',
      fullName: 'Dr. Salma El Idrissi',
    }),
    getBadges: vi.fn().mockResolvedValue({ candidates: 7, interviews: 2 }),
    getLabDashboard: vi.fn().mockResolvedValue({
      labName: 'Genomics Unit, Fès',
      city: 'Fès',
      role: 'CEO',
    }),
    getCandidateDetail: vi.fn(),
    inviteCandidateToInterview: vi.fn(),
    updateApplicationStatus: vi.fn(),
    logout: vi.fn(),
  },
}));

const mockDetail = {
  applicationId: 'app-123',
  studentId: 'student-123',
  studentName: 'Yassine Bennis',
  initials: 'YB',
  level: 'Master 1, data science',
  university: 'Université Hassan II',
  fieldOfStudy: 'Bioinformatics',
  appliedAt: '2026-11-16T10:00:00Z',
  status: 'SHORTLISTED',
  coverLetter: 'I was excited to read about your work on gene expression. During my RNA-seq project I built a Nextflow pipeline and analysed 24 samples with DESeq2, and I would love to continue that work in your unit.',
  skills: ['Python', 'R', 'DESeq2', 'Nextflow', 'Statistics'],
  projects: [
    {
      title: 'RNA-seq differential expression',
      description: '24 samples, Nextflow pipeline.',
    },
    {
      title: 'Customer churn model',
      description: 'Gradient boosting, reported precision and recall.',
    },
  ],
  fitScore: 91,
  fitLabel: 'Fit for this offer',
  fitSublabel: 'Strong match on skills',
  fitwellAnalysis: {
    strengths: [
      'Direct experience with RNA-seq and DESeq2.',
      'Reproducible pipelines in Nextflow.',
    ],
    toCheck: 'Little wet-lab exposure. Duration fits, but the start date overlaps with exams.',
    interviewQuestions: [
      'How did you choose normalisation for your 24 samples?',
      'What would you do if two replicates disagree?',
      'Which part of the pipeline would you improve first?',
    ],
  },
  offerId: 'offer-123',
  offerTitle: 'Gene expression analysis in mouse cohorts',
};

describe('LabCandidateReviewPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (api.getCandidateDetail as any).mockResolvedValue(mockDetail);
  });

  it('renders candidate review page matching mockup with score 91, cover letter, skills, projects and Fitwell analysis', async () => {
    render(
      <MemoryRouter initialEntries={['/lab/candidates/app-123']}>
        <AuthProvider>
          <Routes>
            <Route path="/lab/candidates/:id" element={<LabCandidateReviewPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Yassine Bennis')).toBeInTheDocument();
      expect(screen.getByText('91')).toBeInTheDocument();
      expect(screen.getByText('Fit for this offer')).toBeInTheDocument();
      expect(screen.getByText('Strong match on skills')).toBeInTheDocument();
    });

    // Verify sections
    expect(screen.getByText('Cover letter')).toBeInTheDocument();
    expect(screen.getByText(/During my RNA-seq project/i)).toBeInTheDocument();
    expect(screen.getByText('DESeq2')).toBeInTheDocument();
    expect(screen.getByText('Nextflow')).toBeInTheDocument();
    expect(screen.getByText('RNA-seq differential expression')).toBeInTheDocument();
    expect(screen.getByText('Direct experience with RNA-seq and DESeq2.')).toBeInTheDocument();
    expect(screen.getByText('How did you choose normalisation for your 24 samples?')).toBeInTheDocument();

    // Verify action buttons
    expect(screen.getByText('Invite to interview')).toBeInTheDocument();
    expect(screen.getByText('Shortlist')).toBeInTheDocument();
    expect(screen.getByText('Decline politely')).toBeInTheDocument();
  });

  it('opens interview modal and submits invitation successfully', async () => {
    (api.inviteCandidateToInterview as any).mockResolvedValue({
      interviewId: 'int-123',
      message: 'Candidate invited to interview successfully',
    });

    render(
      <MemoryRouter initialEntries={['/lab/candidates/app-123']}>
        <AuthProvider>
          <Routes>
            <Route path="/lab/candidates/:id" element={<LabCandidateReviewPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Invite to interview')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Invite to interview'));

    expect(screen.getByText('Invite Yassine Bennis to interview')).toBeInTheDocument();
    expect(screen.getByText('Send Interview Invitation')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Send Interview Invitation'));

    await waitFor(() => {
      expect(api.inviteCandidateToInterview).toHaveBeenCalled();
    });
  });
});
