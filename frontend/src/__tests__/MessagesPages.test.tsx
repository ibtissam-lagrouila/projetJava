import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LabMessagesPage } from '../pages/lab/LabMessagesPage';
import { StudentMessagesPage } from '../pages/student/StudentMessagesPage';

const mockUseAuth = vi.fn();

vi.mock('../context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

function jsonResponse(data: unknown, ok = true, status = 200) {
  return Promise.resolve({
    ok,
    status,
    json: () => Promise.resolve(data),
    text: () => Promise.resolve(JSON.stringify(data)),
  }) as unknown as Promise<Response>;
}

describe('Lab & Student Messages pages', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.setItem('fitwell_token', 'tok-123');
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('LabMessagesPage renders candidate, offer, unread badge, profile link, Delete only on own messages, and sends reply', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'lab-user-1', email: 'hr@univ.ma', role: 'LAB' },
    });

    const fetchMock = vi.fn((url: string, opts?: RequestInit) => {
      if (url === '/api/lab/messages') {
        return jsonResponse({
          conversations: [
            {
              id: 'thread-1',
              applicationId: 'app-99',
              studentName: 'Yassine Bennis',
              studentLevel: 'Master 1',
              studentUniversity: 'UH2C',
              offerTitle: 'RNA-seq internship',
              lastMessage: 'Hello professor!',
              lastMessageAt: new Date().toISOString(),
              unreadCount: 2,
            },
          ],
        });
      }
      if (url === '/api/lab/messages/thread-1' && (!opts || opts.method !== 'POST')) {
        return jsonResponse({
          messages: [
            {
              id: 'm-student',
              threadId: 'thread-1',
              senderId: 'student-1',
              content: 'Hello professor!',
              createdAt: new Date().toISOString(),
            },
            {
              id: 'm-lab',
              threadId: 'thread-1',
              senderId: 'lab-user-1',
              content: 'Welcome Yassine!',
              createdAt: new Date().toISOString(),
            },
          ],
        });
      }
      if (url === '/api/lab/messages/thread-1/assistant') {
        return jsonResponse({
          cached: false,
          aiDisabled: false,
          summary: 'Candidate greeted the lab regarding the RNA-seq internship.',
          suggestedReplies: [
            'Thank you for your message.',
            'Could you confirm your start date?',
            'We will review your application shortly.',
          ],
        });
      }
      if (url === '/api/lab/messages/thread-1' && opts?.method === 'POST') {
        return jsonResponse({ messageId: 'm-new' }, true, 201);
      }
      if (url === '/api/lab/messages/thread-1/m-lab' && opts?.method === 'DELETE') {
        return jsonResponse({ message: 'Deleted' });
      }
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const badgeListener = vi.fn();
    window.addEventListener('fitwell:badges-updated', badgeListener);

    render(
      <MemoryRouter>
        <LabMessagesPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Yassine Bennis')).toBeInTheDocument();
      expect(screen.getByText('RNA-seq internship')).toBeInTheDocument();
      expect(screen.getByLabelText('2 unread')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Yassine Bennis'));

    await waitFor(() => {
      expect(screen.getAllByText('Hello professor!').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Welcome Yassine!')).toBeInTheDocument();
    });

    // Badge refresh event fired when reading thread
    expect(badgeListener).toHaveBeenCalled();

    // Link to candidate profile
    const profileLink = screen.getByRole('link', { name: /View profile/i });
    expect(profileLink).toHaveAttribute('href', '/lab/candidates/app-99');

    // Delete button shown ONLY on lab user's own message (1 button, not 2)
    const deleteButtons = screen.getAllByRole('button', { name: 'Delete' });
    expect(deleteButtons).toHaveLength(1);

    // Confirm delete via modal
    fireEvent.click(deleteButtons[0]);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Delete message?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/lab/messages/thread-1/m-lab',
        expect.objectContaining({ method: 'DELETE' })
      );
    });

    // Real Gemini Assistant panel rendered with privacy notice and 3 suggestions
    await waitFor(() => {
      expect(screen.getByText('Messages are analysed by Google Gemini')).toBeInTheDocument();
      expect(screen.getByText('Candidate greeted the lab regarding the RNA-seq internship.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Thank you for your message.' })).toBeInTheDocument();
    });

    // Clicking suggestion fills textarea without auto-sending
    const textarea = screen.getByPlaceholderText('Write a reply...');
    fireEvent.click(screen.getByRole('button', { name: 'Thank you for your message.' }));
    expect(textarea).toHaveValue('Thank you for your message.');
    expect(fetchMock).not.toHaveBeenCalledWith(
      '/api/lab/messages/thread-1',
      expect.objectContaining({ method: 'POST' })
    );

    // Refresh button requests refresh=true
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/lab/messages/thread-1/assistant',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ refresh: true }),
        })
      );
    });

    // Send a reply
    fireEvent.change(textarea, { target: { value: 'Interview scheduled for Monday.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/lab/messages/thread-1',
        expect.objectContaining({ method: 'POST' })
      );
    });

    window.removeEventListener('fitwell:badges-updated', badgeListener);
  });

  it('StudentMessagesPage has no MOCKUP, PHASE, or Supprimer text and uses Delete with confirmation', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'student-1', email: 's@univ.ma', role: 'STUDENT' },
    });

    const fetchMock = vi.fn((url: string, opts?: RequestInit) => {
      if (url === '/api/student/messages') {
        return jsonResponse({
          conversations: [
            {
              id: 'thread-1',
              labName: 'Genomics Unit',
              offerTitle: 'Bioinformatics Stage',
              lastMessage: 'We would love to talk!',
              lastMessageAt: new Date().toISOString(),
              unreadCount: 1,
            },
          ],
        });
      }
      if (url === '/api/student/messages/thread-1' && (!opts || opts.method !== 'POST')) {
        return jsonResponse({
          messages: [
            {
              id: 'm-lab',
              threadId: 'thread-1',
              senderId: 'lab-user-1',
              content: 'We would love to talk!',
              createdAt: new Date().toISOString(),
            },
            {
              id: 'm-student',
              threadId: 'thread-1',
              senderId: 'student-1',
              content: 'Thank you!',
              createdAt: new Date().toISOString(),
            },
          ],
        });
      }
      if (url === '/api/student/messages/thread-1/assistant') {
        return jsonResponse({
          cached: false,
          aiDisabled: true,
          summary: '',
          suggestedReplies: [],
          notice: 'AI assistance is disabled in the student preferences.',
        });
      }
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(
      <MemoryRouter>
        <StudentMessagesPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Genomics Unit')).toBeInTheDocument();
    });

    expect(container.textContent).not.toMatch(/MOCKUP|PHASE|Supprimer/i);

    fireEvent.click(screen.getByText('Genomics Unit'));

    await waitFor(() => {
      expect(screen.getAllByText('We would love to talk!').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Thank you!')).toBeInTheDocument();
      expect(screen.getByText('Messages are analysed by Google Gemini')).toBeInTheDocument();
      expect(screen.getByText('AI assistance is disabled in the student preferences.')).toBeInTheDocument();
    });

    // Only student's own message gets a Delete button
    expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument();
  });
});
