import { Component, inject, signal, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';

@Component({
  standalone: true,
  selector: 'app-reset-password',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './reset-password.component.html',
  styleUrls: ['./reset-password.component.css']
})
export class ResetPasswordComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly submitting = signal(false);

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    // token can be a short OTP or a longer link token; validate presence on submit instead of strict length
    token: ['', [Validators.required]],
    newPassword: ['', [Validators.required, Validators.minLength(6)]]
  });

  ngOnInit() {
    // Accept token and email from either query params or URL fragment (some providers include access_token in fragment)
    this.route.queryParams.subscribe(params => {
      if (params['email']) {
        this.form.patchValue({ email: params['email'] });
      }
      if (params['access_token'] || params['token']) {
        this.form.patchValue({ token: params['access_token'] || params['token'] });
      }
    });

    this.route.fragment.subscribe(fragment => {
      if (!fragment) return;
      try {
        const parsed = Object.fromEntries(new URLSearchParams(fragment));
        if (parsed['access_token'] || parsed['token']) {
          this.form.patchValue({ token: parsed['access_token'] || parsed['token'] });
        }
        if (parsed['email']) {
          this.form.patchValue({ email: parsed['email'] });
        }
      } catch (e) {
        // ignore malformed fragments
      }
    });
  }

  async onSubmit(): Promise<void> {
    this.error.set(null);
    this.success.set(null);

    const isAuthed = this.auth.isAuthenticated();
    
    if (isAuthed) {
      if (this.form.controls.newPassword.invalid) {
        this.form.controls.newPassword.markAsTouched();
        return;
      }
    } else {
      if (this.form.invalid) {
        this.form.markAllAsTouched();
        return;
      }
    }

    const { email, token, newPassword } = this.form.getRawValue();
    this.submitting.set(true);

    const result = isAuthed 
      ? await this.auth.updatePassword(newPassword)
      : await this.auth.resetPassword(email, token, newPassword);

    this.submitting.set(false);

    if (result.error) {
      this.error.set(result.error.message);
    } else {
      this.success.set('Password updated successfully. You will be redirected to login.');
      setTimeout(() => {
        this.router.navigate(['/login']);
      }, 2000);
    }
  }
}
