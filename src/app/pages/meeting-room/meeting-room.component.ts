import { Component, computed, inject, signal, OnInit, OnDestroy, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MeetingsService } from '../../core/meetings.service';
import { AuthService } from '../../core/auth.service';
import type { MeetingWithRelations } from '../../models/database.types';

@Component({
  standalone: true,
  selector: 'app-meeting-room',
  imports: [CommonModule],
  templateUrl: './meeting-room.component.html',
  styleUrls: ['./meeting-room.component.css']
})
export class MeetingRoomComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private meetingsService = inject(MeetingsService);
  public authService = inject(AuthService);

  readonly meetingId = signal<string | null>(null);
  readonly meeting = signal<MeetingWithRelations | null>(null);
  readonly isLoading = signal(true);
  readonly meetingState = signal<'waiting' | 'active'>('waiting');
  readonly meetingError = signal<string | null>(null);

  @ViewChild('localVideo') localVideoRef!: ElementRef<HTMLVideoElement>;
  @ViewChild('previewVideo') previewVideoRef!: ElementRef<HTMLVideoElement>;
  
  readonly localStream = signal<MediaStream | null>(null);
  readonly previewStream = signal<MediaStream | null>(null);
  readonly streamError = signal<string | null>(null);
  readonly previewError = signal<string | null>(null);
  readonly noMediaMode = signal<boolean>(false);
  readonly previewReady = computed(() => !!this.previewStream());
  readonly canJoinMeeting = computed(() => !!this.meeting());
  readonly shouldOpenMeetDirectly = computed(() => !!this.meeting()?.meeting_link && !this.previewReady());
  readonly canInvite = computed(() => {
    const meeting = this.meeting();
    const profile = this.authService.profileSignal();
    if (!meeting || !profile) return false;
    return profile.role === 'manager' || meeting.created_by === profile.id;
  });
  readonly isFullscreen = signal(false);
  readonly isLaunchingMeet = signal(false);
  readonly isReturning = signal(false);

  // Controls state
  readonly micOn = signal(true);
  readonly cameraOn = signal(true);

  currentUser: any = null;

  async ngOnInit() {
    this.currentUser = await this.authService.getCurrentUser();
    document.addEventListener('fullscreenchange', this.onFullscreenChange);

    this.route.paramMap.subscribe(async params => {
      const id = params.get('id');
      console.log('[MeetingRoomComponent] route param id:', id);
      this.meetingError.set(null);
      this.meeting.set(null);
      this.meetingState.set('waiting');
      this.isLoading.set(true);
      this.meetingId.set(id);

      if (!id) {
        console.error('[MeetingRoomComponent] No meeting ID provided');
        this.meetingError.set('Forbidden or invalid meeting link');
        this.isLoading.set(false);
        return;
      }

      const { data, error } = await this.meetingsService.getMeetingById(id);
      if (error) {
        console.error('[MeetingRoomComponent] Failed to load meeting:', id, error);
        this.meetingError.set('Forbidden or invalid meeting link');
      } else if (!data) {
        console.error('[MeetingRoomComponent] Meeting not found for ID:', id);
        this.meetingError.set('Forbidden or invalid meeting link');
      } else {
        console.log('[MeetingRoomComponent] Loaded meeting:', data.id, data.title);
        console.log('[MeetingRoomComponent] Meeting link:', data.meeting_link);
        this.meeting.set(data);
      }

      this.isLoading.set(false);
    });
  }

  ngOnDestroy() {
    this.stopAllStreams();
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
  }

  private onFullscreenChange = () => {
    this.isFullscreen.set(!!document.fullscreenElement);
  };

  /**
   * Safely stops the preview stream tracks and clears video srcObject to prevent leaks.
   */
  stopPreviewStream(): void {
    const stream = this.previewStream();
    if (stream) {
      stream.getTracks().forEach(track => {
        try {
          track.stop();
        } catch (e) {
          console.error('Error stopping preview track:', e);
        }
      });
      this.previewStream.set(null);
    }
    if (this.previewVideoRef?.nativeElement) {
      this.previewVideoRef.nativeElement.srcObject = null;
    }
  }

  /**
   * Safely stops the local stream tracks and clears video srcObject to prevent leaks.
   */
  stopLocalStream(): void {
    const stream = this.localStream();
    if (stream) {
      stream.getTracks().forEach(track => {
        try {
          track.stop();
        } catch (e) {
          console.error('Error stopping local track:', e);
        }
      });
      this.localStream.set(null);
    }
    if (this.localVideoRef?.nativeElement) {
      this.localVideoRef.nativeElement.srcObject = null;
    }
  }

  private stopAllStreams() {
    this.stopLocalStream();
    this.stopPreviewStream();
  }

  async checkPreview() {
    this.previewError.set(null);
    try {
      // Clear any pre-existing preview stream before requesting a new one
      this.stopPreviewStream();

      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      this.previewStream.set(stream);

      // Align UI signals with initial hardware track status
      this.micOn.set(stream.getAudioTracks().some(t => t.enabled));
      this.cameraOn.set(stream.getVideoTracks().some(t => t.enabled));

      setTimeout(() => {
        if (this.previewVideoRef?.nativeElement) {
          this.previewVideoRef.nativeElement.srcObject = stream;
        }
      }, 0);
    } catch (err: any) {
      console.error('Preview permission error', err);
      this.previewError.set(err?.message || 'Unable to access camera or microphone. Please grant browser permissions.');
      this.stopPreviewStream();
    }
  }

  async startMeeting() {
    // If user previously chose to join without camera/mic, skip getUserMedia
    if (this.noMediaMode()) {
      this.meetingState.set('active');
      this.streamError.set(null);
      this.micOn.set(false);
      this.cameraOn.set(false);
      // ensure no streams are attached
      this.stopLocalStream();
      this.stopPreviewStream();
      return;
    }

    this.meetingState.set('active');
    this.streamError.set(null);

    try {
      // Clear any pre-existing active local stream
      this.stopLocalStream();

      let stream = this.previewStream();
      if (stream) {
        // Promote preview stream to active local stream
        this.localStream.set(stream);
        
        // Remove srcObject from preview video element to free up hardware allocation
        if (this.previewVideoRef?.nativeElement) {
          this.previewVideoRef.nativeElement.srcObject = null;
        }
        this.previewStream.set(null);
      } else {
        // If user joins without preview, fetch user media directly
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        this.localStream.set(stream);
      }

      setTimeout(() => {
        if (this.localVideoRef?.nativeElement) {
          this.localVideoRef.nativeElement.srcObject = stream;
        }
      }, 0);

      // Match visual toggles to current hardware settings
      if (stream) {
        this.micOn.set(stream.getAudioTracks().some(t => t.enabled));
        this.cameraOn.set(stream.getVideoTracks().some(t => t.enabled));
      }
    } catch (err: any) {
      console.error('Error accessing media devices.', err);
      // Provide clearer message for permission issues
      const msg = err?.name === 'NotAllowedError' || (err?.message || '').toLowerCase().includes('permission')
        ? 'Permission denied: Camera or microphone access was blocked. Allow access in your browser settings or join without camera/microphone.'
        : (err.message || 'Could not access camera/microphone. Please ensure permissions are granted.');
      this.streamError.set(msg);
      this.stopLocalStream();

      if (!this.meeting()?.meeting_link) {
        this.meetingState.set('waiting');
      }
    }
  }

  // Allow users to join the meeting without camera/microphone when permissions are blocked
  joinWithoutMedia() {
    console.log('[MeetingRoomComponent] Joining without camera/mic by user choice');
    this.noMediaMode.set(true);
    this.micOn.set(false);
    this.cameraOn.set(false);
    this.streamError.set(null);
    this.previewError.set(null);
    this.stopPreviewStream();
    this.stopLocalStream();
    this.startMeeting();
  }

  // Invite members by comma-separated emails
  inviteMessage: string | null = null;

  async inviteMembers(emailsCsv: string) {
    this.inviteMessage = null;
    const raw = (emailsCsv || '').split(',').map(e => e.trim()).filter(Boolean);
    if (raw.length === 0) {
      this.inviteMessage = 'Please enter at least one email address.';
      return;
    }

    try {
      const { data, error } = await this.meetingsService.inviteToMeeting(this.meetingId() || '', raw);
      if (error) {
        console.error('Invite failure', error);
        this.inviteMessage = error.message;
        return;
      }

      this.inviteMessage = data?.warning
        ? `Invites sent. ${data.warning}`
        : 'Invitations sent successfully.';

      // Refresh meeting info
      const { data: meetingData, error: mErr } = await this.meetingsService.getMeetingById(this.meetingId() || '');
      if (!mErr && meetingData) {
        this.meeting.set(meetingData);
      }
    } catch (err: any) {
      console.error('Invite error', err);
      this.inviteMessage = err?.message || 'Failed to send invites.';
    }
  }

  onJoinMeetingClick() {
    if (!this.canJoinMeeting()) {
      return;
    }

     // If it's an external Google Meet link (not in-app), open it in a new tab
     if (this.isExternalMeetLink()) {
      this.launchGoogleMeet();
      return;
    }

     // Otherwise, start the in-app meeting
    this.startMeeting();
  }

  isInAppMeetingLink(url: string): boolean {
    return url.includes('/meetings/') && (url.includes('localhost') || url.includes('127.0.0.1') || !url.includes('meet.google.com'));
  }

  isValidUrl(url: string): boolean {
    try {
      new URL(url);
      return true;
    } catch {
      return false;
    }
  }

  isExternalMeetLink(): boolean {
    const link = this.meeting()?.meeting_link;
    return !!link && !this.isInAppMeetingLink(link);
  }

  launchGoogleMeet() {
    const link = this.meeting()?.meeting_link;
    console.log('[MeetingRoomComponent] launchGoogleMeet() called');
    console.log('[MeetingRoomComponent] Current meeting:', this.meeting());
    console.log('[MeetingRoomComponent] Meeting link value:', link);
    
    if (!link || link.trim() === '') {
      console.warn('[MeetingRoomComponent] No meeting link available to launch');
      this.streamError.set('Meeting link is not available. Please try again.');
      return;
    }

    if (!this.isValidUrl(link)) {
      console.error('[MeetingRoomComponent] Invalid meeting link URL:', link);
      this.streamError.set('Invalid meeting link format.');
      return;
    }

    // Check if this is an in-app meeting link
    if (this.isInAppMeetingLink(link)) {
      console.log('[MeetingRoomComponent] In-app meeting link detected. Navigating in current tab.');
      try {
        this.isLaunchingMeet.set(true);
        // For in-app links, just load the meeting directly (already here)
        // No action needed - user is already in the meeting room
        this.isLaunchingMeet.set(false);
        return;
      } catch (err: any) {
        console.error('[MeetingRoomComponent] Error handling in-app link:', err);
        this.streamError.set('Unable to process the meeting link.');
        this.isLaunchingMeet.set(false);
      }
    }

    try {
      this.isLaunchingMeet.set(true);
      console.log('[MeetingRoomComponent] Launching external meeting link:', link);
      
      // Open external link (Google Meet) in new tab with security parameters
      const opened = window.open(link, '_blank', 'noopener,noreferrer');
      
      if (!opened || opened.closed) {
        console.error('[MeetingRoomComponent] Failed to open link (popup blocked?)');
        this.streamError.set('Browser blocked the popup. Please disable popup blocking and try again.');
      } else {
        console.log('[MeetingRoomComponent] ✓ Meeting link opened in new tab');
      }
    } catch (err: any) {
      console.error('[MeetingRoomComponent] Error launching meeting link:', err);
      this.streamError.set('Unable to open the meeting link. Please try again.');
    } finally {
      this.isLaunchingMeet.set(false);
    }
  }

  toggleFullscreen() {
    const element = document.querySelector('.meeting-room-shell');
    if (!element) return;

    if (!document.fullscreenElement) {
      element.requestFullscreen().catch(err => {
        console.error('Failed to enter fullscreen mode:', err);
      });
    } else {
      document.exitFullscreen();
    }
  }

  returnToDashboard(): void {
    this.stopAllStreams();
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }

    this.meetingState.set('waiting');
    this.isReturning.set(true);
    
    // Navigate to dashboard after brief delay for smooth transition
    setTimeout(() => {
      this.router.navigate(['/dashboard']).catch(err => {
        console.error('[MeetingRoomComponent] Navigation error:', err);
        // Fallback to role-based navigation
        if (this.authService.profileSignal()?.role === 'manager') {
          this.router.navigate(['/manager-dashboard']);
        } else {
          this.router.navigate(['/employee-dashboard/meetings']);
        }
      });
    }, 100);
  }

  endMeeting(): void {
    this.returnToDashboard();
  }

  toggleMic(): void {
    const activeStream = this.localStream() || this.previewStream();
    if (activeStream) {
      const audioTracks = activeStream.getAudioTracks();
      audioTracks.forEach(t => t.enabled = !t.enabled);
      this.micOn.set(audioTracks.some(t => t.enabled));
    } else {
      this.micOn.update(v => !v);
    }
  }

  toggleCamera(): void {
    const activeStream = this.localStream() || this.previewStream();
    if (activeStream) {
      const videoTracks = activeStream.getVideoTracks();
      videoTracks.forEach(t => t.enabled = !t.enabled);
      this.cameraOn.set(videoTracks.some(t => t.enabled));
    } else {
      this.cameraOn.update(v => !v);
    }
  }

  formatDate(dateStr: string | null): string {
    if (!dateStr) return 'Instant Meeting';
    return new Date(dateStr).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  formatTime(timeStr: string | null): string {
    if (!timeStr) return 'Active Now';
    const parts = timeStr.split(':');
    if (parts.length < 2) return timeStr;
    let hour = parseInt(parts[0]);
    const min = parts[1];
    const ampm = hour >= 12 ? 'PM' : 'AM';
    hour = hour % 12;
    hour = hour ? hour : 12;
    return `${hour}:${min} ${ampm}`;
  }
}
