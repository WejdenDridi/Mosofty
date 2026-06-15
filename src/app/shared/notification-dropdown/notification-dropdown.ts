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
    await this.notificationsService.markAsRead(id);
  }

  async acceptMeeting(meetingId: string | null, notificationId: string) {
    if (!meetingId) return;
    await this.notificationsService.acceptMeeting(meetingId);
    await this.markAsRead(notificationId);
  }

  async rejectMeeting(meetingId: string | null, notificationId: string) {
    if (!meetingId) return;
    await this.notificationsService.rejectMeeting(meetingId);
    await this.markAsRead(notificationId);
  }

  joinMeeting(meetingId: string | null, notificationId: string) {
    if (!meetingId) return;
    this.markAsRead(notificationId);
    this.closeDropdown();
    this.router.navigate(['/meetings', meetingId]);
  }
}
