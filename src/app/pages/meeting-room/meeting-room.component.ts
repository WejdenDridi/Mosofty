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
  readonly previewReady = computed(() => !!this.previewStream());
  readonly isFullscreen = signal(false);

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
        this.meetingError.set('Invalid meeting ID. Please verify the meeting link and try again.');
        this.isLoading.set(false);
        return;
      }

      const { data, error } = await this.meetingsService.getMeetingById(id);
      if (error) {
        console.error('[MeetingRoomComponent] Failed to load meeting:', id, error);
        this.meetingError.set(error.message || 'Failed to load the meeting.');
      } else if (!data) {
        console.error('[MeetingRoomComponent] Meeting not found for ID:', id);
        this.meetingError.set('Meeting does not exist or you do not have access.');
      } else {
        console.log('[MeetingRoomComponent] Loaded meeting:', data.id, data.title);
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
      this.streamError.set(err.message || 'Could not access camera/microphone. Please ensure permissions are granted.');
      this.stopLocalStream();
    }
  }

  launchGoogleMeet() {
    const link = this.meeting()?.meeting_link;
    if (link) {
      console.log('[MeetingRoomComponent] Launching meeting link:', link);
      window.open(link, '_blank', 'noopener,noreferrer');
      return;
    }

    console.warn('[MeetingRoomComponent] No meeting link available to launch');
    this.streamError.set('No external meeting link is configured for this meeting. You may still use the in-app room preview.');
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

  endMeeting(): void {
    this.stopAllStreams();
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }

    this.meetingState.set('waiting');

    if (this.authService.profileSignal()?.role === 'manager') {
      this.router.navigate(['/manager-dashboard']);
    } else {
      this.router.navigate(['/employee-dashboard/meetings']);
    }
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
