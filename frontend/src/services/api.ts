import { User, Badges, LabOpenOffer, LabOfferEdit, LabWeekInterviews } from '../types';

class ApiService {
  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const token = localStorage.getItem('fitwell_token');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  async getCurrentUser(): Promise<User | null> {
    try {
      const res = await fetch('/api/auth/me', {
        headers: this.getHeaders(),
        credentials: 'include',
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  async getBadges(): Promise<Badges> {
    try {
      const res = await fetch('/api/badges', {
        headers: this.getHeaders(),
        credentials: 'include',
      });
      if (!res.ok) return {};
      return await res.json();
    } catch {
      return {};
    }
  }

  async getLabDashboard(labId?: string): Promise<import('../types').LabDashboardData | null> {
    const headers = this.getHeaders();
    if (labId) {
      headers['X-Lab-Id'] = labId;
    }
    const res = await fetch('/api/lab/dashboard', {
      headers,
      credentials: 'include',
      cache: 'no-store',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      if (data && data.status === 'REJECTED') {
        return data as any;
      }
      if (data && (data.error || data.message)) {
        throw new Error(data.error || data.message);
      }
      throw new Error(`HTTP ${res.status}: Failed to load laboratory dashboard`);
    }
    return data;
  }

  async shortlistCandidates(applicationIds: string[], confirmed: boolean, labId?: string): Promise<{ message: string; shortlistedCount: number } | null> {
    try {
      const headers = this.getHeaders();
      if (labId) {
        headers['X-Lab-Id'] = labId;
      }
      const res = await fetch('/api/lab/shortlist', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ applicationIds, confirmed }),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  async createLabOffer(payload: {
    title: string;
    domain: string;
    durationMonths?: number;
    duration?: string;
    startDate?: string;
    location: string;
    compensationType: string;
    compensationAmount?: string;
    description: string;
    tasks: string[];
    skills: string[];
    isDraft?: boolean;
  }, labId?: string): Promise<{ id: string; message: string }> {
    const headers = this.getHeaders();
    if (labId) {
      headers['X-Lab-Id'] = labId;
    }
    const res = await fetch('/api/lab/offers', {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error || data?.message || `HTTP ${res.status}: Failed to publish offer`;
      throw new Error(msg);
    }
    return data;
  }

  async getLabOffers(labId?: string): Promise<any[]> {
    try {
      const headers = this.getHeaders();
      if (labId) {
        headers['X-Lab-Id'] = labId;
      }
      const res = await fetch('/api/lab/offers', {
        headers,
        credentials: 'include',
      });
      if (!res.ok) return [];
      return await res.json();
    } catch {
      return [];
    }
  }

  async getOpenLabOffers(labId?: string): Promise<LabOpenOffer[]> {
    const headers = this.getHeaders();
    if (labId) {
      headers['X-Lab-Id'] = labId;
    }
    const res = await fetch('/api/lab/offers?open=true', {
      headers,
      credentials: 'include',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error || data?.message || 'Failed to load open offers';
      throw new Error(msg);
    }
    return Array.isArray(data) ? data : [];
  }

  async getLabOffer(offerId: string, labId?: string): Promise<LabOfferEdit> {
    const headers = this.getHeaders();
    if (labId) {
      headers['X-Lab-Id'] = labId;
    }
    const res = await fetch(`/api/lab/offers/${encodeURIComponent(offerId)}`, {
      headers,
      credentials: 'include',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error || data?.message || 'Failed to load offer';
      throw new Error(msg);
    }
    return data;
  }

  async updateLabOffer(offerId: string, payload: {
    title: string;
    domain: string;
    durationMonths: number;
    duration?: string;
    startDate?: string;
    location: string;
    compensationType?: string;
    compensationAmount?: string;
    description: string;
    tasks: string[];
    skills: string[];
    isDraft?: boolean;
  }, labId?: string): Promise<{ id: string; message: string }> {
    const headers = this.getHeaders();
    if (labId) {
      headers['X-Lab-Id'] = labId;
    }
    const res = await fetch(`/api/lab/offers/${encodeURIComponent(offerId)}`, {
      method: 'PUT',
      headers,
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error || data?.message || 'Failed to update offer';
      throw new Error(msg);
    }
    return data;
  }

  async deleteLabOffer(offerId: string, labId?: string): Promise<{ id: string; message: string }> {
    const headers = this.getHeaders();
    if (labId) {
      headers['X-Lab-Id'] = labId;
    }
    const res = await fetch(`/api/lab/offers/${encodeURIComponent(offerId)}`, {
      method: 'DELETE',
      headers,
      credentials: 'include',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error || data?.message || 'Failed to delete offer';
      throw new Error(msg);
    }
    return data;
  }

  async getLabInterviews(labId?: string, weekStart?: string): Promise<LabWeekInterviews> {
    const headers = this.getHeaders();
    if (labId) {
      headers['X-Lab-Id'] = labId;
    }
    const query = weekStart ? `?weekStart=${encodeURIComponent(weekStart)}` : '';
    const res = await fetch(`/api/lab/interviews${query}`, {
      headers,
      credentials: 'include',
      cache: 'no-store',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error || data?.message || 'Failed to load interviews';
      throw new Error(msg);
    }
    return data;
  }

  async confirmLabInterview(interviewId: string): Promise<{ id: string; status: string }> {
    const res = await fetch(`/api/lab/interviews/${encodeURIComponent(interviewId)}/confirm`, {
      method: 'PUT',
      headers: this.getHeaders(),
      credentials: 'include',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error || data?.message || 'Failed to confirm interview';
      throw new Error(msg);
    }
    return data;
  }

  async getCandidates(offerId?: string, labId?: string): Promise<any> {
    const headers = this.getHeaders();
    if (labId) {
      headers['X-Lab-Id'] = labId;
    }
    const query = offerId ? `?offerId=${encodeURIComponent(offerId)}` : '';
    const res = await fetch(`/api/lab/candidates${query}`, {
      headers,
      credentials: 'include',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error || data?.message || `HTTP ${res.status}: Failed to load candidates`;
      throw new Error(msg);
    }
    return data;
  }

  async updateApplicationStatus(applicationId: string, status: string, labId?: string): Promise<any> {
    const headers = this.getHeaders();
    if (labId) {
      headers['X-Lab-Id'] = labId;
    }
    const res = await fetch(`/api/lab/applications/${encodeURIComponent(applicationId)}/status`, {
      method: 'PUT',
      headers,
      credentials: 'include',
      body: JSON.stringify({ status }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error || data?.message || `HTTP ${res.status}: Failed to update candidate status`;
      throw new Error(msg);
    }
    return data;
  }

  async getCandidateDetail(applicationId: string, labId?: string): Promise<any> {
    const headers = this.getHeaders();
    if (labId) {
      headers['X-Lab-Id'] = labId;
    }
    const res = await fetch(`/api/lab/candidates/${encodeURIComponent(applicationId)}`, {
      headers,
      credentials: 'include',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error || data?.message || `HTTP ${res.status}: Failed to load candidate details`;
      throw new Error(msg);
    }
    return data;
  }

  async inviteCandidateToInterview(
    applicationId: string,
    payload: { scheduledTime?: string; locationOrLink?: string; notes?: string; candidateAgreed?: boolean },
    labId?: string
  ): Promise<any> {
    const headers = this.getHeaders();
    if (labId) {
      headers['X-Lab-Id'] = labId;
    }
    const res = await fetch(`/api/lab/candidates/${encodeURIComponent(applicationId)}/invite`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error || data?.message || `HTTP ${res.status}: Failed to invite candidate`;
      throw new Error(msg);
    }
    return data;
  }

  async logout(): Promise<void> {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: this.getHeaders(),
        credentials: 'include',
      });
    } finally {
      localStorage.removeItem('fitwell_token');
    }
  }
}

export const api = new ApiService();

