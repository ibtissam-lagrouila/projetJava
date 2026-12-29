import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LabMessagesPage } from '../pages/lab/LabMessagesPage';
import { LabInterviewsPage } from '../pages/lab/LabInterviewsPage';
import { StudentApplicationsPage } from '../pages/student/StudentApplicationsPage';
import { api } from '../services/api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'lab-user-1', email: 'hr@univ.ma', role: 'LAB' } }),
}));

vi.mock('../services/api', () => ({
  api: {
    inviteCandidateToInterview: vi.fn(),
    getLabInterviews: vi.fn(),
    confirmLabInterview: vi.fn(),
    getBadges: vi.fn().mockResolvedValue({}),
  },
}));

function jsonResponse(data: unknown, ok = true, status = 200) {
  return Promise.resolve({
    ok,
    status,
    json: () => Promise.resolve(data),
    text: () => Promise.resolve(JSON.stringify(data)),
  }) as unknown as Promise<Response>;
}

describe('Messaging & Interview Calendar integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem('fitwell_token', 'tok-123');
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('LabMessagesPage always shows Schedule interview, displays Interview detected card, and saves CONFIRMED with conflict warning', async () => {
    vi.mocked(api.inviteCandidateToInterview).mockResolvedValue({
      interviewStatus: 'CONFIRMED',
      scheduledTime: '2026-12-30T09:00:00Z',
      conflictWarning: 'You already have another interview scheduled around this time with Sara Alami.',
    });

    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/lab/messages') {
        return jsonResponse({
          conversations: [
            {
              id: 'thread-1',
              applicationId: 'app-99',
              studentName: 'Yassine Bennis',
              offerTitle: 'Genomics Stage',
              lastMessage: 'Tomorrow at 10:00 works for me!',
              lastMessageAt: '2026-12-29T10:00:00Z',
              unreadCount: 0,
            },
          ],
        });
      }
      if (url === '/api/lab/messages/thread-1') {
        return jsonResponse({
          messages: [
            {
              id: 'm1',
              threadId: 'thread-1',
              senderId: 'student-1',
              content: 'Tomorrow at 10:00 works for me!',
              createdAt: '2026-12-29T10:00:00Z',
            },
          ],
        });
      }
      if (url === '/api/lab/messages/thread-1/assistant') {
        return jsonResponse({
          cached: false,
          aiDisabled: false,
          summary: 'Candidate agreed to tomorrow at 10:00.',
          suggestedReplies: ['Great, see you then.', 'Sending the link.', 'Thanks for confirming.'],
          detectedInterview: {
            detected: true,
            date: '2026-12-30',
            time: '10:00',
            summary: 'Candidate agreed to meet tomorrow at 10:00.',
          },
        });
      }
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <LabMessagesPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Yassine Bennis')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Yassine Bennis'));

    // Header always shows Schedule interview button
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Schedule interview/i })).toBeInTheDocument();
      expect(screen.getByTestId('interview-detected-card')).toBeInTheDocument();
      expect(screen.getByText(/2026-12-30 · 10:00/)).toBeInTheDocument();
    });

    // Nothing created automatically
    expect(api.inviteCandidateToInterview).not.toHaveBeenCalled();

    // Clicking "Add to calendar" opens pre-filled editable form
    fireEvent.click(screen.getByRole('button', { name: /Add to calendar/i }));
    const dateInput = await screen.findByLabelText(/^Date \(Casablanca\)/i);
    const timeInput = screen.getByLabelText(/Time/i);
    expect(dateInput).toHaveValue('2026-12-30');
    expect(timeInput).toHaveValue('10:00');

    // Check "Candidate already agreed" -> CONFIRMED
    fireEvent.click(screen.getByLabelText(/Candidate already agreed/i));
    fireEvent.click(screen.getByRole('button', { name: /Confirm interview/i }));

    await waitFor(() => {
      expect(api.inviteCandidateToInterview).toHaveBeenCalledWith(
        'app-99',
        expect.objectContaining({
          scheduledTime: '2026-12-30T10:00:00',
          candidateAgreed: true,
        })
      );
      expect(screen.getAllByText(/Sara Alami/).length).toBeGreaterThanOrEqual(1);
    });
  });

  it('LabInterviewsPage navigates previous week, Today, and next week', async () => {
    vi.mocked(api.getLabInterviews).mockResolvedValue({
      weekStart: '2026-12-28',
      weekEnd: '2027-01-03',
      confirmedCount: 0,
      awaitingConfirmation: 0,
      interviews: [],
    });

    render(
      <MemoryRouter>
        <LabInterviewsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Week of 28 December')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    await waitFor(() => {
      expect(api.getLabInterviews).toHaveBeenCalledWith(undefined, '2027-01-04');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
    await waitFor(() => {
      expect(api.getLabInterviews).toHaveBeenCalledWith(undefined, '2026-12-21');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    await waitFor(() => {
      expect(api.getLabInterviews).toHaveBeenLastCalledWith(undefined, undefined);
    });
  });

  it('StudentApplicationsPage shows scheduled interview date, status, and Meet link', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        jsonResponse({
          applications: [
            {
              id: 'app-1',
              offerId: 'off-1',
              offerTitle: 'Genomics Internship',
              labName: 'Genomics Unit',
              location: 'Fès',
              durationMonths: 5,
              status: 'INTERVIEW',
              nextStepCalc: 'Interview confirmed',
              interviewScheduledTime: '2026-12-30T09:00:00Z',
              interviewStatus: 'CONFIRMED',
              interviewLink: 'https://meet.google.com/xyz-123',
            },
          ],
        })
      )
    );

    render(
      <MemoryRouter>
        <StudentApplicationsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Genomics Internship')).toBeInTheDocument();
      expect(screen.getByText(/Entretien \(Confirmé\)/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Lien Meet/i })).toHaveAttribute(
        'href',
        'https://meet.google.com/xyz-123'
      );
    });
  });
});
