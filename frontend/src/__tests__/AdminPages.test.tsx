import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminOverviewPage } from '../pages/admin/AdminOverviewPage';
import { AdminLabsClaimsPage } from '../pages/admin/AdminLabsClaimsPage';
import { AdminOffersPage } from '../pages/admin/AdminOffersPage';

const mockOverview = {
  openOffers: 14,
  totalStudents: 120,
  newStudentsThisMonth: 18,
  totalLabs: 9,
  approvedLabs: 9,
  totalApplications: 42,
  attentionOffersCount: 3,
  expiredOffersCount: 1,
  incompleteOffersCount: 2,
  applicationsPerWeek: [
    { label: 'W1', count: 3 },
    { label: 'W2', count: 5 },
    { label: 'W3', count: 4 },
    { label: 'W4', count: 8 },
    { label: 'W5', count: 6 },
    { label: 'W6', count: 7 },
    { label: 'W7', count: 5 },
    { label: 'W8', count: 4 },
  ],
  recentActivity: [
    { message: 'Sara joined as student', type: 'SIGNUP', timestamp: new Date().toISOString() },
    { message: 'Genomics Unit published RNA-seq internship', type: 'OFFER', timestamp: new Date().toISOString() },
  ],
};

const mockLabsClaims = {
  labs: [
    {
      id: 'lab-10',
      name: 'AI Vision Lab',
      city: 'Casablanca',
      initials: 'AV',
      domain: 'univ-casa.ma',
      contactEmail: 'hr@univ-casa.ma',
      offersCount: 4,
      membersCount: 2,
      status: 'APPROVED',
      createdAt: new Date().toISOString(),
    },
  ],
  students: [
    {
      id: 'stu-1',
      fullName: 'Yassine Bennis',
      initials: 'YB',
      email: 'yassine.bennis@univ-casa.ma',
      university: 'Université Hassan II',
      level: 'Master 1',
      applicationsCount: 3,
      isActive: true,
      createdAt: new Date().toISOString(),
    },
  ],
};

const mockOffers = {
  offers: [
    {
      id: 'off-1',
      title: 'Gene expression analysis',
      labId: 'lab-10',
      labName: 'AI Vision Lab',
      city: 'Casablanca',
      domain: 'Bioinformatics',
      status: 'PUBLISHED',
      isHidden: false,
      closesAt: '2027-02-01',
      startDate: '2027-03-01',
      durationMonths: 5,
      compensationType: 'Paid',
      applicationsCount: 6,
      skillsCount: 3,
      isExpired: false,
      isIncomplete: false,
      missingFields: [],
      createdAt: new Date().toISOString(),
    },
    {
      id: 'off-2',
      title: 'NLP for Arabic dialects',
      labId: 'lab-11',
      labName: 'NLP Group',
      city: 'Rabat',
      domain: 'AI',
      status: 'PUBLISHED',
      isHidden: true,
      hiddenReason: 'Missing supervisor details',
      closesAt: '2026-01-01',
      startDate: null,
      durationMonths: 3,
      compensationType: null,
      applicationsCount: 1,
      skillsCount: 0,
      isExpired: true,
      isIncomplete: true,
      missingFields: ['start date', 'compensation', 'skills'],
      createdAt: new Date().toISOString(),
    },
  ],
  attentionOffers: [
    {
      id: 'off-2',
      title: 'NLP for Arabic dialects',
      labName: 'NLP Group',
      city: 'Rabat',
      domain: 'AI',
      status: 'PUBLISHED',
      isHidden: true,
      durationMonths: 3,
      applicationsCount: 1,
      skillsCount: 0,
      isExpired: true,
      isIncomplete: true,
      missingFields: ['start date', 'compensation', 'skills'],
      createdAt: new Date().toISOString(),
    },
  ],
  labOptions: [{ id: 'lab-10', name: 'AI Vision Lab' }],
  cityOptions: ['Casablanca', 'Rabat'],
};

function makeResponse(data: unknown, ok = true) {
  return Promise.resolve({
    ok,
    status: ok ? 200 : 400,
    json: () => Promise.resolve(data),
  }) as unknown as Promise<Response>;
}

describe('Admin 3-page workspace', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.setItem('fitwell_token', 'test-admin-token');
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('AdminOverviewPage renders Platform health KPIs, weekly chart, activity and attention panel', async () => {
    vi.stubGlobal('fetch', vi.fn(() => makeResponse(mockOverview)));

    render(
      <MemoryRouter>
        <AdminOverviewPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Platform health')).toBeInTheDocument();
    });

    expect(screen.getByText('Open offers')).toBeInTheDocument();
    expect(screen.getByText('14')).toBeInTheDocument();
    expect(screen.getByText('Students')).toBeInTheDocument();
    expect(screen.getByText('120')).toBeInTheDocument();
    expect(screen.getByText('Labs')).toBeInTheDocument();
    expect(screen.getByText('9')).toBeInTheDocument();
    expect(screen.getByText('Applications')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();

    expect(screen.getByText('Applications per week')).toBeInTheDocument();
    expect(screen.getByText('Sara joined as student')).toBeInTheDocument();
    expect(screen.getByText('Needs your attention')).toBeInTheDocument();
  });

  it('AdminLabsClaimsPage renders only Labs and Students tabs (no Pending labs), search and suspend action', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url.includes('/api/admin/labs-claims')) {
        return makeResponse(mockLabsClaims);
      }
      return makeResponse({ status: 'SUSPENDED' });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AdminLabsClaimsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Labs on Fitwell')).toBeInTheDocument();
      expect(screen.getByText('AI Vision Lab')).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: /Pending labs/i })).not.toBeInTheDocument();
    expect(screen.getByText('Automatic approval')).toBeInTheDocument();

    // Suspend a lab via modal
    fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));
    const textarea = await screen.findByPlaceholderText(/Write a clear explanation/i);
    fireEvent.change(textarea, { target: { value: 'Policy violation' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm suspend/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/admin/labs/lab-10/suspend',
        expect.objectContaining({ method: 'POST' })
      );
    });

    // Switch to Students tab
    fireEvent.click(screen.getByRole('button', { name: /^Students/i }));
    await waitFor(() => {
      expect(screen.getByText('Yassine Bennis')).toBeInTheDocument();
    });
  });

  it('AdminOffersPage renders offers, filters, right panel, hide reason modal and restore action', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url.includes('/api/admin/offers/off-1/hide')) {
        return makeResponse({ isHidden: true, offerId: 'off-1' });
      }
      if (url.includes('/api/admin/offers/off-2/restore')) {
        return makeResponse({ isHidden: false, offerId: 'off-2' });
      }
      return makeResponse(mockOffers);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AdminOffersPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Published offers')).toBeInTheDocument();
      expect(screen.getByText('Gene expression analysis')).toBeInTheDocument();
    });

    expect(screen.getAllByText('NLP for Arabic dialects').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: 'Restore' })).toBeInTheDocument();

    // Hide visible offer with reason
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    const reasonBox = await screen.findByPlaceholderText(/Explain/i);
    fireEvent.change(reasonBox, { target: { value: 'Expired position' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm hide/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/admin/offers/off-1/hide',
        expect.objectContaining({ method: 'POST' })
      );
    });

    // Restore hidden offer
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/admin/offers/off-2/restore',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('AdminOffersPage runs AI Analyze inline per row without opening detail modal and pre-fills Hide reason', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url.endsWith('/api/admin/offers/off-1/analyze')) {
        return makeResponse({
          riskLevel: 'HIGH',
          issues: ['Requests a 500 DH registration fee from students'],
          recommendation: 'HIDE',
          suggestedReason: 'Offer requests upfront payment from students.',
        });
      }
      return makeResponse(mockOffers);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AdminOffersPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Gene expression analysis')).toBeInTheDocument();
    });

    // Click row Analyze button directly (detail modal must NOT open)
    fireEvent.click(screen.getByRole('button', { name: 'Analyze Gene expression analysis' }));

    await waitFor(() => {
      const panel = screen.getByTestId('ai-panel-off-1');
      expect(panel).toBeInTheDocument();
      expect(panel).toHaveTextContent('Risk: HIGH');
      expect(panel).toHaveTextContent('HIDE');
      expect(panel).toHaveTextContent('Requests a 500 DH registration fee from students');
    });

    // Detail modal did NOT open
    expect(screen.queryByRole('button', { name: 'Close detail' })).not.toBeInTheDocument();

    // No automatic hide happened
    expect(fetchMock).not.toHaveBeenCalledWith(
      '/api/admin/offers/off-1/hide',
      expect.anything()
    );

    // Clicking Hide on that row pre-fills editable suggestedReason
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    const textarea = await screen.findByPlaceholderText(/Explain why this offer is being hidden/i);
    expect(textarea).toHaveValue('Offer requests upfront payment from students.');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    // Close inline panel
    fireEvent.click(screen.getByRole('button', { name: 'Close analysis for Gene expression analysis' }));
    expect(screen.queryByTestId('ai-panel-off-1')).not.toBeInTheDocument();
  });

  it('AdminOffersPage isolates Analyze loading, result, and error state per offer row', async () => {
    const resolvers: Record<string, (value: Response) => void> = {};

    const fetchMock = vi.fn((url: string) => {
      if (url.endsWith('/api/admin/offers/off-1/analyze')) {
        return new Promise<Response>((resolve) => {
          resolvers['off-1'] = resolve;
        });
      }
      if (url.endsWith('/api/admin/offers/off-2/analyze')) {
        return new Promise<Response>((resolve) => {
          resolvers['off-2'] = resolve;
        });
      }
      return makeResponse(mockOffers);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AdminOffersPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Gene expression analysis')).toBeInTheDocument();
    });

    const btn1 = screen.getByRole('button', { name: 'Analyze Gene expression analysis' });
    const btn2 = screen.getByRole('button', { name: 'Analyze NLP for Arabic dialects' });

    // Start analyzing ONLY offer 1 -> btn1 disabled & "Analyzing...", btn2 stays enabled!
    fireEvent.click(btn1);
    await waitFor(() => {
      expect(btn1).toBeDisabled();
      expect(btn1).toHaveTextContent('Analyzing...');
      expect(btn2).not.toBeDisabled();
      expect(btn2).toHaveTextContent('Analyze');
    });

    // Offer 1 resolves with error
    resolvers['off-1']({
      ok: false,
      status: 429,
      json: () => Promise.resolve({ message: 'Gemini API quota exceeded.' }),
    } as unknown as Response);

    await waitFor(() => {
      const panel1 = screen.getByTestId('ai-panel-off-1');
      expect(panel1).toHaveTextContent('Gemini API quota exceeded.');
      expect(panel1).not.toHaveTextContent(/Risk:/i);
      expect(screen.queryByTestId('ai-panel-off-2')).not.toBeInTheDocument();
    });

    // Start analyzing offer 2 while offer 1 still shows its own error
    fireEvent.click(btn2);
    await waitFor(() => {
      expect(btn2).toBeDisabled();
      expect(btn2).toHaveTextContent('Analyzing...');
      expect(btn1).not.toBeDisabled();
    });

    // Offer 2 succeeds independently
    resolvers['off-2']({
      ok: true,
      status: 200,
      json: () => Promise.resolve({
        riskLevel: 'MEDIUM',
        issues: ['Application deadline has passed (2026-01-01).'],
        recommendation: 'FIX',
        suggestedReason: 'Application deadline has passed (2026-01-01).',
      }),
    } as unknown as Response);

    await waitFor(() => {
      const panel1 = screen.getByTestId('ai-panel-off-1');
      const panel2 = screen.getByTestId('ai-panel-off-2');
      expect(panel1).toHaveTextContent('Gemini API quota exceeded.');
      expect(panel2).toHaveTextContent('Risk: MEDIUM');
      expect(panel2).toHaveTextContent('FIX');
    });

    // Retry offer 1 -> clears offer 1's old error immediately without affecting offer 2!
    fireEvent.click(btn1);
    await waitFor(() => {
      const panel1 = screen.getByTestId('ai-panel-off-1');
      expect(panel1).not.toHaveTextContent('Gemini API quota exceeded.');
      expect(panel1).toHaveTextContent('Analyzing offer content with Gemini...');
      expect(screen.getByTestId('ai-panel-off-2')).toHaveTextContent('Risk: MEDIUM');
    });

    resolvers['off-1']({
      ok: true,
      status: 200,
      json: () => Promise.resolve({
        riskLevel: 'LOW',
        issues: [],
        recommendation: 'KEEP',
        suggestedReason: '',
      }),
    } as unknown as Response);

    await waitFor(() => {
      const panel1 = screen.getByTestId('ai-panel-off-1');
      expect(panel1).toHaveTextContent('Risk: LOW');
      expect(panel1).not.toHaveTextContent('Gemini API quota exceeded.');
    });
  });

  it('AdminOffersPage detail modal no longer contains Analyze button or AI panel', async () => {
    const detailMock = {
      id: 'off-1',
      title: 'Gene expression analysis',
      labName: 'AI Vision Lab',
      city: 'Casablanca',
      domain: 'Bioinformatics',
      description: 'Valid description.',
      tasks: ['Analyze data'],
      skills: ['Python'],
      durationMonths: 5,
      startDate: '2027-03-01',
      closesAt: '2027-02-01',
      compensationType: 'Paid',
      status: 'PUBLISHED',
      isHidden: false,
      applicationsCount: 6,
      isExpired: false,
      isIncomplete: false,
      missingFields: [],
    };
    const fetchMock = vi.fn((url: string) => {
      if (url.endsWith('/api/admin/offers/off-1')) return makeResponse(detailMock);
      return makeResponse(mockOffers);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AdminOffersPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Gene expression analysis')).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByRole('button', { name: 'Details' })[0]);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog).not.toHaveTextContent('AI moderation assistant');
    expect(dialog).not.toHaveTextContent('Analyze');
  });
});
