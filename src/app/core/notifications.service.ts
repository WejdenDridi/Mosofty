import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { SupabaseService } from './supabase.service';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';
import type { Notification } from '../models/database.types';

@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly supabase = inject(SupabaseService).client;
  private readonly apiUrl = environment.backendUrl;

  readonly notifications = signal<Notification[]>([]);
  readonly unreadCount = signal<number>(0);
  private realtimeChannel: any;

  private async getHeaders(): Promise<HttpHeaders> {
    await this.authService.initializing;
    const session = this.authService.sessionSignal();
    const token = session?.access_token || '';
    if (!token) {
      throw new Error('You must be signed in to fetch notifications.');
    }

    return new HttpHeaders({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    });
  }

  async loadNotifications(userId: string): Promise<{ error: Error | null }> {
    try {
      const headers = await this.getHeaders();
      const data = await firstValueFrom(
        this.http.get<Notification[]>(`${this.apiUrl}/notifications`, {
          headers
        })
      );
      this.notifications.set(data || []);
      this.updateUnreadCount(data || []);
      this.subscribeToRealtime(userId);
      return { error: null };
    } catch (err: any) {
      console.error('Failed to load notifications:', err);
      return { error: new Error('Failed to fetch notifications') };
    }
  }

  private subscribeToRealtime(userId: string) {
    if (this.realtimeChannel) {
      this.realtimeChannel.unsubscribe();
    }
    
    this.realtimeChannel = this.supabase
      .channel('notifications_channel')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `employee_id=eq.${userId}`
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newNotif = payload.new as Notification;
            this.notifications.update(nots => [newNotif, ...nots]);
            this.updateUnreadCount(this.notifications());
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Notification;
            this.notifications.update(nots => nots.map(n => n.id === updated.id ? updated : n));
            this.updateUnreadCount(this.notifications());
          }
        }
      )
      .subscribe();
  }

  async markAsRead(notificationId: string): Promise<{ error: Error | null }> {
    try {
      const headers = await this.getHeaders();
      await firstValueFrom(
        this.http.patch(`${this.apiUrl}/notifications/${notificationId}/read`, {}, {
          headers
        })
      );
      this.notifications.update(nots => 
        nots.map(n => n.id === notificationId ? { ...n, is_read: true } : n)
      );
      this.updateUnreadCount(this.notifications());
      return { error: null };
    } catch (err: any) {
      return { error: new Error('Failed to mark as read') };
    }
  }

  async acceptMeeting(meetingId: string): Promise<{ error: Error | null }> {
    try {
      const headers = await this.getHeaders();
      await firstValueFrom(
        this.http.post(`${this.apiUrl}/meeting-requests/${meetingId}/accept`, {}, {
          headers
        })
      );
      return { error: null };
    } catch (err: any) {
      return { error: new Error('Failed to accept meeting') };
    }
  }

  async rejectMeeting(meetingId: string): Promise<{ error: Error | null }> {
    try {
      const headers = await this.getHeaders();
      await firstValueFrom(
        this.http.post(`${this.apiUrl}/meeting-requests/${meetingId}/reject`, {}, {
          headers
        })
      );
      return { error: null };
    } catch (err: any) {
      return { error: new Error('Failed to reject meeting') };
    }
  }

  private updateUnreadCount(nots: Notification[]) {
    this.unreadCount.set(nots.filter(n => !n.is_read).length);
  }
}
