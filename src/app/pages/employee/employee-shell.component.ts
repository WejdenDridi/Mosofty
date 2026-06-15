import { Component, inject, signal, OnInit } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { NotificationsService } from '../../core/notifications.service';
import { CommonModule } from '@angular/common';
import { NotificationDropdown } from '../../shared/notification-dropdown/notification-dropdown';

@Component({
  standalone: true,
  selector: 'app-employee-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, CommonModule, NotificationDropdown],
  templateUrl: './employee-shell.component.html'
})
export class EmployeeShellComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly notificationsApi = inject(NotificationsService);
  private readonly router = inject(Router);
  
  readonly sidebarOpen = signal(false);
  readonly showNotifications = signal(false);

  async ngOnInit() {
    const user = await this.auth.getCurrentUser();
    if (user?.id) {
      await this.notificationsApi.loadNotifications(user.id);
    }
  }

  toggleSidebar(): void {
    this.sidebarOpen.update((v) => !v);
  }

  closeSidebar(): void {
    this.sidebarOpen.set(false);
  }

  toggleNotifications(): void {
    this.showNotifications.update((v) => !v);
  }

  greetingPrefix(): string {
    const h = new Date().getHours();
    if (h < 12) return 'Good Morning';
    if (h < 17) return 'Good Afternoon';
    return 'Good Evening';
  }

  firstName(): string {
    const full = this.auth.profileSignal()?.fullname?.trim();
    if (!full) return 'Sarah';
    return full.split(/\s+/)[0] ?? 'Sarah';
  }

  async logout(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/login');
  }
}
