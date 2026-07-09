import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { NotificationsService } from '../../core/notifications.service';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-notification-dropdown',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './notification-dropdown.html',
  styleUrls: ['./notification-dropdown.css']
})
export class NotificationDropdown implements OnInit {
  private notificationsService = inject(NotificationsService);
  private authService = inject(AuthService);
  private router = inject(Router);

  notifications = this.notificationsService.notifications;
  unreadCount = this.notificationsService.unreadCount;
  isOpen = signal(false);
  processing = signal<Record<string, boolean>>({});

  ngOnInit() {
    const userId = this.authService.sessionSignal()?.user?.id;
    if (userId) {
      this.notificationsService.loadNotifications(userId);
    }
  }

  toggleDropdown() {
    this.isOpen.set(!this.isOpen());
  }

  closeDropdown() {
    this.isOpen.set(false);
  }

  async markAsRead(id: string) {
    const res = await this.notificationsService.markAsRead(id);
    if (res.error) {
      console.error('Failed to mark notification as read', res.error);
    }
  }

  async acceptMeeting(meetingId: string | null, notificationId: string) {
    if (!meetingId) return;
    this.processing.update(p => ({ ...p, [notificationId]: true }));
    const res = await this.notificationsService.acceptMeeting(meetingId);
    if (res.error) {
      console.error('Failed to accept meeting', res.error);
      this.processing.update(p => ({ ...p, [notificationId]: false }));
      return;
    }
    await this.markAsRead(notificationId);
    this.processing.update(p => ({ ...p, [notificationId]: false }));
  }

  async rejectMeeting(meetingId: string | null, notificationId: string) {
    if (!meetingId) return;
    this.processing.update(p => ({ ...p, [notificationId]: true }));
    const res = await this.notificationsService.rejectMeeting(meetingId);
    if (res.error) {
      console.error('Failed to reject meeting', res.error);
      this.processing.update(p => ({ ...p, [notificationId]: false }));
      return;
    }
    await this.markAsRead(notificationId);
    this.processing.update(p => ({ ...p, [notificationId]: false }));
  }

  joinMeeting(meetingId: string | null, notificationId: string) {
    if (!meetingId) return;
    this.markAsRead(notificationId);
    this.closeDropdown();
    this.router.navigate(['/meetings', meetingId]);
  }
}
