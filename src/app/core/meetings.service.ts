import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import type { MeetingWithRelations, MeetingType } from '../models/database.types';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class MeetingsService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly apiUrl = environment.backendUrl;

  private meetingsSignal = signal<MeetingWithRelations[]>([]);
  readonly meetings = this.meetingsSignal.asReadonly();

  private async getHeaders(): Promise<HttpHeaders> {
    const token = await this.authService.getAccessToken();
    if (!token) {
      console.warn('[MeetingsService] No auth token available for API request');
      throw new Error('You must be signed in. Please log in again.');
    }

    return new HttpHeaders({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    });
  }

  private refreshMeetingsInBackground(): void {
    void this.loadMeetings().catch((err) =>
      console.warn('[MeetingsService] Background meeting refresh failed:', err)
    );
  }

  async loadMeetings(): Promise<{ error: Error | null }> {
    try {
      console.log('[MeetingsService] Loading meetings');
      const headers = await this.getHeaders();
      const data = await firstValueFrom(
        this.http.get<MeetingWithRelations[]>(`${this.apiUrl}/meetings`, { headers })
      );

      console.log('[MeetingsService] Loaded meetings count:', data?.length ?? 0);
      this.meetingsSignal.set(data || []);
      return { error: null };
    } catch (err: any) {
      console.error('[MeetingsService] Failed to load meetings:', err);
      const errMsg = err?.error?.error || err?.error?.details || err?.message || 'Failed to load meetings';
      return { error: new Error(errMsg) };
    }
  }

  async getMeetingById(id: string): Promise<{ data: MeetingWithRelations | null; error: Error | null }> {
    try {
      console.log('[MeetingsService] Requesting meeting by ID:', id);
      const headers = await this.getHeaders();
      const data = await firstValueFrom(
        this.http.get<MeetingWithRelations>(`${this.apiUrl}/meetings/${id}`, { headers })
      );
      console.log('[MeetingsService] Received meeting data:', data);
      console.log('[MeetingsService] Meeting ID:', data?.id);
      console.log('[MeetingsService] Meeting link:', data?.meeting_link);
      return { data: data || null, error: null };
    } catch (err: any) {
      console.error('[MeetingsService] Failed to load meeting by ID:', id, err);
      const errMsg = err?.error?.error || err?.error?.details || err?.message || 'Failed to fetch meeting details';
      return { data: null, error: new Error(errMsg) };
    }
  }

  async addMeeting(meetingInput: {
    title: string;
    description: string;
    meeting_date: string;
    start_time: string;
    end_time: string;
    meeting_type: MeetingType;
    meeting_link?: string;
    created_by: string;
    participant_ids: string[];
  }): Promise<{ data: any; error: Error | null }> {
    try {
      const headers = await this.getHeaders();
      const data = await firstValueFrom(
        this.http.post<any>(`${this.apiUrl}/meetings`, meetingInput, { headers })
      );

      this.refreshMeetingsInBackground();
      return { data, error: null };
    } catch (err: any) {
      console.error('[MeetingsService] Failed to add meeting:', err);
      const errMsg = err?.error?.error || err?.error?.details || err?.message || 'Failed to schedule meeting';
      return { data: null, error: new Error(errMsg) };
    }
  }

  async addInstantMeeting(participantIds: string[] = []): Promise<{ data: any; error: Error | null }> {
    try {
      const headers = await this.getHeaders();
      const data = await firstValueFrom(
        this.http.post<any>(`${this.apiUrl}/meetings/instant`, { participant_ids: participantIds }, { headers })
      );

      console.log('[MeetingsService] Instant meeting created:', data?.meeting?.id, 'participant_ids:', participantIds);
      this.refreshMeetingsInBackground();
      return { data, error: null };
    } catch (err: any) {
      console.error('[MeetingsService] Failed to start instant meeting:', err);
      const errMsg = err?.error?.error || err?.error?.details || err?.message || 'Failed to start instant meeting';
      return { data: null, error: new Error(errMsg) };
    }
  }

  async updateMeeting(id: string, meetingInput: {
    title: string;
    description: string;
    meeting_date: string;
    start_time: string;
    end_time: string;
    meeting_type: MeetingType;
    meeting_link?: string;
    participant_ids: string[];
  }): Promise<{ data: any; error: Error | null }> {
    try {
      const headers = await this.getHeaders();
      const data = await firstValueFrom(
        this.http.put<any>(`${this.apiUrl}/meetings/${id}`, meetingInput, { headers })
      );

      this.refreshMeetingsInBackground();
      return { data, error: null };
    } catch (err: any) {
      console.error('[MeetingsService] Failed to update meeting:', err);
      const errMsg = err?.error?.error || err?.error?.details || err?.message || 'Failed to update meeting';
      return { data: null, error: new Error(errMsg) };
    }
  }

  async deleteMeeting(id: string): Promise<{ error: Error | null }> {
    try {
      const headers = await this.getHeaders();
      await firstValueFrom(
        this.http.delete<any>(`${this.apiUrl}/meetings/${id}`, { headers })
      );

      this.refreshMeetingsInBackground();
      return { error: null };
    } catch (err: any) {
      console.error('[MeetingsService] Failed to delete meeting:', err);
      const errMsg = err?.error?.error || err?.error?.details || err?.message || 'Failed to delete meeting';
      return { error: new Error(errMsg) };
    }
  }

  async inviteToMeeting(meetingId: string, emails: string[]): Promise<{ data: any; error: Error | null }> {
    try {
      const headers = await this.getHeaders();
      const data = await firstValueFrom(
        this.http.post<any>(`${this.apiUrl}/meetings/${meetingId}/invite`, { emails }, { headers })
      );

      this.refreshMeetingsInBackground();
      return { data, error: null };
    } catch (err: any) {
      console.error('[MeetingsService] Failed to invite users:', err);
      const errMsg = err?.error?.error || err?.error?.details || err?.message || 'Failed to invite users';
      return { data: null, error: new Error(errMsg) };
    }
  }
}
