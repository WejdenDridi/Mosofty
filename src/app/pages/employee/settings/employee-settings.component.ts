import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../core/auth.service';

@Component({
  standalone: true,
  selector: 'app-employee-settings',
  imports: [FormsModule],
  templateUrl: './employee-settings.component.html',
  styleUrls: ['./employee-settings.component.css']
})
export class EmployeeSettingsComponent {
  readonly auth = inject(AuthService);

  readonly fullname = signal(this.auth.profileSignal()?.fullname ?? '');
  readonly email = signal(this.auth.profileSignal()?.email ?? '');
  readonly password = signal('');
  readonly emailNotif = signal(true);
  readonly pushNotif = signal(true);
  readonly marketing = signal(false);
  readonly darkMode = signal(true);
  readonly language = signal('en');
  readonly saved = signal(false);

  readonly showEditProfileModal = signal(false);
  readonly editFullname = signal(this.auth.profileSignal()?.fullname ?? 'Mosofty');
  readonly editPhone = signal('+216 55 123 456');
  readonly editSpecialization = signal('Full Stack Developer');
  readonly editLocation = signal('Tunis, Tunisia');
  readonly profileImage = this.auth.profileImageSignal;

  onPhotoSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        this.auth.profileImageSignal.set(e.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  }

  saveProfile(): void {
    this.saved.set(true);
    setTimeout(() => this.saved.set(false), 2000);
  }

  readonly showPasswordModal = signal(false);
  readonly actualPassword = signal('');
  readonly newPassword = signal('');

  confirmPasswordChange(): void {
    // Mock save
    this.showPasswordModal.set(false);
    this.actualPassword.set('');
    this.newPassword.set('');
  }
  
  cancelPasswordChange(): void {
    this.showPasswordModal.set(false);
    this.actualPassword.set('');
    this.newPassword.set('');
  }

  confirmEditProfile(): void {
    // Save logic
    this.showEditProfileModal.set(false);
    this.saveProfile();
  }

  cancelEditProfile(): void {
    this.showEditProfileModal.set(false);
  }
}
