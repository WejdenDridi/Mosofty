import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { MeetingsService } from '../../core/meetings.service';
import { AuthService } from '../../core/auth.service';
import { SupabaseService } from '../../core/supabase.service';
import type { MeetingWithRelations, MeetingType, Profile } from '../../models/database.types';
import { Router } from '@angular/router';

@Component({
  standalone: true,
  selector: 'app-meetings',
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './meetings.component.html',
  styleUrls: ['./meetings.component.css']
})
export class MeetingsComponent implements OnInit {
  private fb = inject(FormBuilder);
  public meetingsService = inject(MeetingsService);
  private authService = inject(AuthService);
  private supabaseService = inject(SupabaseService);
  private router = inject(Router);

  // View state: 'list' | 'create' | 'edit'
  readonly currentView = signal<'list' | 'create' | 'edit'>('list');
  readonly activeTab = signal<'upcoming' | 'past' | 'instant'>('upcoming');
  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);

  // Search & Filter state
  readonly searchQuery = signal<string>('');
  readonly filterType = signal<'All' | 'Online' | 'In-person'>('All');

  meetingForm: FormGroup;
  currentUser: any = null;
  currentUserProfile: Profile | null = null;
  profiles = signal<Profile[]>([]);
  selectedMeetingId: string | null = null;

  // Selected participants for the form (helper set to track selections)
  selectedParticipants = signal<string[]>([]);

  constructor() {
    this.meetingForm = this.fb.group({
      title: ['', [Validators.required, Validators.maxLength(100)]],
      description: [''],
      meeting_date: ['', Validators.required],
      start_time: ['', Validators.required],
      end_time: ['', Validators.required],
      meeting_type: ['Online' as MeetingType, Validators.required],
      meeting_link: ['']
    });
  }

  // Computed: Filter and search meetings loaded in service
  readonly filteredMeetings = computed(() => {
    const list = this.meetingsService.meetings();
    const query = this.searchQuery().toLowerCase().trim();
    const type = this.filterType();

    return list.filter(m => {
      const matchSearch = !query || 
        m.title.toLowerCase().includes(query) || 
        (m.description || '').toLowerCase().includes(query);
      
      const matchType = type === 'All' || m.meeting_type === type;
      
      return matchSearch && matchType;
    });
  });

  // Computed: Scheduled Meetings only
  readonly scheduledMeetings = computed(() => {
    return this.filteredMeetings().filter(m => m.meeting_mode === 'scheduled' || !m.meeting_mode);
  });

  // Computed: Instant Meetings only
  readonly instantMeetings = computed(() => {
    return this.filteredMeetings().filter(m => m.meeting_mode === 'instant');
  });

  // Computed: Dynamic upcoming meetings list (scheduled)
  readonly upcomingMeetings = computed(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    return this.scheduledMeetings().filter(m => !m.meeting_date || m.meeting_date >= todayStr);
  });

  // Computed: Dynamic past meetings list (scheduled)
  readonly pastMeetings = computed(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    return this.scheduledMeetings().filter(m => m.meeting_date && m.meeting_date < todayStr);
  });

  async ngOnInit() {
    this.isLoading.set(true);
    try {
      this.currentUser = await this.authService.getCurrentUser();
      this.currentUserProfile = this.authService.profileSignal();
      
      await Promise.all([
        this.meetingsService.loadMeetings(),
        this.loadProfiles()
      ]);
    } catch (err: any) {
      this.errorMessage.set(err.message || 'Initialization failed');
    } finally {
      this.isLoading.set(false);
    }
  }

  async loadProfiles() {
    const { data, error } = await this.supabaseService.client
      .from('profiles')
      .select('id, email, fullname, role')
      .order('fullname');
    
    if (!error && data) {
      this.profiles.set(data as Profile[]);
    }
  }

  // Authorization helper
  canModifyMeeting(meeting: MeetingWithRelations): boolean {
    if (!this.currentUser) return false;
    const isCreator = meeting.created_by === this.currentUser.id;
    const isManager = this.currentUserProfile?.role === 'manager';
    return isCreator || isManager;
  }

  // Form helper: handle participants selection toggle
  toggleParticipant(profileId: string) {
    this.selectedParticipants.update(current => {
      if (current.includes(profileId)) {
        return current.filter(id => id !== profileId);
      } else {
        return [...current, profileId];
      }
    });
  }

  isParticipantSelected(profileId: string): boolean {
    return this.selectedParticipants().includes(profileId);
  }

  joinMeeting(meeting: MeetingWithRelations): void {
    if (!meeting?.id) {
      console.error('[MeetingsComponent] joinMeeting failed: missing meeting id', meeting);
      this.errorMessage.set('Unable to join this meeting because the meeting ID is missing.');
      return;
    }

    console.log('[MeetingsComponent] Navigating to meeting room:', meeting.id);
    this.router.navigate(['/meetings', meeting.id]);
  }

  openCreateForm() {
    this.selectedMeetingId = null;
    this.errorMessage.set(null);
    this.meetingForm.reset({
      meeting_type: 'Online'
    });
    this.selectedParticipants.set([this.currentUser?.id].filter(Boolean)); // Auto-select creator
    this.currentView.set('create');
  }

  openEditForm(meeting: MeetingWithRelations) {
    this.selectedMeetingId = meeting.id;
    this.errorMessage.set(null);
    
    this.meetingForm.patchValue({
      title: meeting.title,
      description: meeting.description,
      meeting_date: meeting.meeting_date,
      start_time: meeting.start_time,
      end_time: meeting.end_time,
      meeting_type: meeting.meeting_type,
      meeting_link: meeting.meeting_link
    });

    const participantIds = meeting.participants?.map(p => p.employee_id) || [];
    this.selectedParticipants.set(participantIds);
    
    this.currentView.set('edit');
  }

  async createMeeting() {
    if (this.meetingForm.invalid || !this.currentUser) {
      this.meetingForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    try {
      const raw = this.meetingForm.getRawValue();
      const { data, error } = await this.meetingsService.addMeeting({
        ...raw,
        created_by: this.currentUser.id,
        participant_ids: this.selectedParticipants()
      });

      if (error) {
        console.error('[MeetingsComponent] createMeeting error:', error.message);
        this.errorMessage.set(error.message);
      } else {
        this.successMessage.set('Meeting scheduled successfully.');
        this.currentView.set('list');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to schedule meeting.';
      console.error('[MeetingsComponent] createMeeting unexpected error:', err);
      this.errorMessage.set(message);
    } finally {
      this.isLoading.set(false);
    }
  }

  async saveMeeting() {
    if (this.meetingForm.invalid || !this.selectedMeetingId) {
      this.meetingForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);

    try {
      const raw = this.meetingForm.getRawValue();
      const { error } = await this.meetingsService.updateMeeting(this.selectedMeetingId, {
        ...raw,
        participant_ids: this.selectedParticipants()
      });

      if (error) {
        this.errorMessage.set(error.message);
      } else {
        this.currentView.set('list');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to update meeting.';
      console.error('[MeetingsComponent] saveMeeting unexpected error:', err);
      this.errorMessage.set(message);
    } finally {
      this.isLoading.set(false);
    }
  }

  async deleteMeeting(meeting: MeetingWithRelations) {
    if (!confirm(`Are you sure you want to cancel the meeting "${meeting.title}"?`)) {
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);

    try {
      const { error } = await this.meetingsService.deleteMeeting(meeting.id);
      if (error) {
        this.errorMessage.set(error.message);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to delete meeting.';
      console.error('[MeetingsComponent] deleteMeeting unexpected error:', err);
      this.errorMessage.set(message);
    } finally {
      this.isLoading.set(false);
    }
  }

  formatDate(dateStr: string): string {
    return new Date(dateStr).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  formatTime(timeStr: string): string {
    // Standard format is HH:MM:SS or HH:MM
    const parts = timeStr.split(':');
    if (parts.length < 2) return timeStr;
    let hour = parseInt(parts[0]);
    const min = parts[1];
    const ampm = hour >= 12 ? 'PM' : 'AM';
    hour = hour % 12;
    hour = hour ? hour : 12; // hour 0 is 12
    return `${hour}:${min} ${ampm}`;
  }

  async startInstantMeeting() {
    if (!this.currentUser) {
      this.errorMessage.set('You must be signed in to start a meeting.');
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    try {
      console.log('[MeetingsComponent] Starting instant meeting for user:', this.currentUser.id);
      const { data, error } = await this.meetingsService.addInstantMeeting();
      console.log('[MeetingsComponent] addInstantMeeting response:', { data, error });

      if (error) {
        console.error('[MeetingsComponent] startInstantMeeting error:', error.message);
        const msg = (error.message || '').toLowerCase();
        const isNetworkErr = msg.includes('http failure') || msg.includes('unknown error') || msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('connectionrefused') || msg.includes('cannot reach') || msg.includes('no connection');
        this.errorMessage.set(
          isNetworkErr
            ? 'Could not reach the meeting server. Start the backend with: cd backend && npm run dev'
            : error.message
        );
      } else if (data?.meeting) {
        const meeting = data.meeting;
        console.log('[MeetingsComponent] ✓ Instant meeting created successfully:', meeting);
        console.log('[MeetingsComponent] Meeting link:', meeting.meeting_link);
        console.log('[MeetingsComponent] Google event ID:', meeting.google_event_id);
        
        if (data.warning) {
          console.warn('[MeetingsComponent] Server warning:', data.warning);
        }
        
        const linkType = data.meetingLinkType || 'unknown';
        console.log('[MeetingsComponent] Meeting link type:', linkType);
        
        this.successMessage.set('Instant meeting created. Joining now…');
        this.activeTab.set('instant');
        this.joinMeeting(meeting);
      } else {
        console.error('[MeetingsComponent] startInstantMeeting missing meeting payload:', data);
        this.errorMessage.set('Meeting was created but no meeting data was returned. Please refresh the page.');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to start instant meeting.';
      console.error('[MeetingsComponent] startInstantMeeting unexpected error:', err);
      this.errorMessage.set(message);
    } finally {
      this.isLoading.set(false);
    }
  }
}
