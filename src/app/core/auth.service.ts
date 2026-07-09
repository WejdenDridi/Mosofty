import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { type EmailOtpType, type User } from '@supabase/supabase-js';
import type { Profile, UserRole } from '../models/database.types';
import { SupabaseService } from './supabase.service';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SupabaseService).client;
  private readonly http = inject(HttpClient);

  readonly sessionSignal = signal<import('@supabase/supabase-js').Session | null>(null);
  readonly profileSignal = signal<Profile | null>(null);
  readonly profileImageSignal = signal<string | null>(null);

  readonly isAuthenticated = computed(() => this.sessionSignal() !== null);
  readonly profile = computed(() => this.profileSignal());

  initializing = Promise.resolve();

  constructor() {
    this.initializing = this.initAuth();
  }

  private async initAuth(): Promise<void> {
    const {
      data: { session }
    } = await this.supabase.auth.getSession();
    this.sessionSignal.set(session);
    if (session?.user) {
      await this.loadProfile(session.user.id);
    }

    this.supabase.auth.onAuthStateChange(async (_event, session) => {
      this.sessionSignal.set(session);
      if (session?.user) {
        await this.loadProfile(session.user.id);
      } else {
        this.profileSignal.set(null);
      }
    });
  }

  private async createMissingProfile(user: User): Promise<void> {
    if (!user?.id) return;

    const email = user.email ?? null;
    const fullname = ((user.user_metadata?.['fullname'] as string | undefined)?.trim() || email?.split('@')[0] || 'Member');
    const role = ((user.user_metadata?.['role'] as UserRole | undefined) ?? 'employee');

    const { error } = await this.supabase.from('profiles').insert({
      id: user.id,
      email: email ?? '',
      fullname,
      role
    });

    if (error) {
      if (error.details?.includes('already exists') || error.message?.includes('duplicate')) {
        return;
      }
      console.error('[AuthService] createMissingProfile error:', error.message);
    }
  }

  async loadProfile(userId: string): Promise<void> {
    const { data, error } = await this.supabase
      .from('profiles')
      .select('id, email, fullname, role')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.error('Error fetching profile:', error.message);
      this.profileSignal.set(null);
      return;
    }

    if (!data) {
      const sessionUser = this.sessionSignal()?.user;
      if (sessionUser?.id === userId) {
        await this.createMissingProfile(sessionUser);
        const { data: recreated, error: reloadError } = await this.supabase
          .from('profiles')
          .select('id, email, fullname, role')
          .eq('id', userId)
          .maybeSingle();

        if (reloadError) {
          console.error('Error reloading profile after creation:', reloadError.message);
          this.profileSignal.set(null);
          return;
        }

        if (recreated) {
          this.profileSignal.set(recreated as Profile);
          return;
        }
      }

      console.warn('Profile not found for user:', userId);
      this.profileSignal.set(null);
      return;
    }

    this.profileSignal.set(data as Profile);
  }

  async refreshProfile(): Promise<void> {
    let userId = this.sessionSignal()?.user?.id;

    if (!userId) {
      const {
        data: { session },
        error
      } = await this.supabase.auth.getSession();

      if (error) {
        console.error('[AuthService] refreshProfile getSession error:', error.message);
        return;
      }
      userId = session?.user?.id ?? undefined;
      if (session?.user) {
        this.sessionSignal.set(session);
      }
    }

    if (userId) {
      await this.loadProfile(userId);
    }
  }

  async signIn(email: string, password: string): Promise<{ error: Error | null }> {
    const { data, error } = await this.supabase.auth.signInWithPassword({ email, password });
    if (error) {
      return { error: new Error(error.message) };
    }

    if (data?.session) {
      this.sessionSignal.set(data.session);
    }

    return { error: null };
  }

  async signUp(email: string, password: string, fullname: string, role: UserRole = 'employee'): Promise<{ error: Error | null }> {
    const { data, error } = await this.supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          fullname,
          role
        },
        emailRedirectTo: `${window.location.origin}/auth/callback`
      }
    });

    if (error) {
      return { error: new Error(error.message) };
    }

    const session = data.session;
    const user = data.user;

    // If session exists (auto-confirm is on), load the profile
    if (session && user) {
      this.sessionSignal.set(session);
      await this.createMissingProfile(user);
      await this.loadProfile(user.id);
    }

    return { error: null };
  }

  async signOut(): Promise<void> {
    const { error } = await this.supabase.auth.signOut();
    this.sessionSignal.set(null);
    this.profileSignal.set(null);
    if (error) {
      console.error('Error signing out:', error.message);
    }
  }

  async verifyOtp(email: string, token: string, type: EmailOtpType = 'signup'): Promise<{ error: Error | null }> {
    const { data, error } = await this.supabase.auth.verifyOtp({
      email,
      token,
      type
    });

    if (error) {
      return { error: new Error(error.message) };
    }

    if (data.session) {
      this.sessionSignal.set(data.session);
      if (data.user) {
        await this.loadProfile(data.user.id);
      }
    }

    return { error: null };
  }

  async requestPasswordReset(email: string): Promise<{ error: Error | null }> {
    try {
      await firstValueFrom(
        this.http.post(`${environment.backendUrl}/auth/forgot-password`, { email })
      );
      return { error: null };
    } catch (err: any) {
      return { error: new Error(err.error?.error || 'Failed to request password reset.') };
    }
  }

  async resetPassword(email: string, token: string, newPassword: string): Promise<{ error: Error | null }> {
    try {
      await firstValueFrom(
        this.http.post(`${environment.backendUrl}/auth/reset-password`, { email, token, newPassword })
      );
      return { error: null };
    } catch (err: any) {
      return { error: new Error(err.error?.error || 'Failed to reset password.') };
    }
  }

  dashboardPathForRole(role: UserRole | undefined | null): string {
    if (role === 'manager') return '/manager-dashboard';
    return '/employee-dashboard/dashboard';
  }

  /** True if session exists; does not validate profile row. */
  async hasSession(): Promise<boolean> {
    const {
      data: { session }
    } = await this.supabase.auth.getSession();
    return !!session;
  }

  async updatePassword(password: string): Promise<{ error: Error | null }> {
    const { error } = await this.supabase.auth.updateUser({ password });
    return { error: error ? new Error(error.message) : null };
  }

  async getCurrentUser() {
    await this.initializing;
    const cached = this.sessionSignal()?.user;
    if (cached) return cached;

    const { data: { session }, error } = await this.supabase.auth.getSession();
    if (error) {
      console.error('[AuthService] getSession error:', error.message);
      return null;
    }
    return session?.user ?? null;
  }

  async getAccessToken(): Promise<string | null> {
    await this.initializing;
    const cached = this.sessionSignal()?.access_token;
    if (cached) return cached;

    const { data: { session }, error } = await this.supabase.auth.getSession();
    if (error) {
      console.error('[AuthService] getSession error:', error.message);
      return null;
    }
    return session?.access_token ?? null;
  }
}
