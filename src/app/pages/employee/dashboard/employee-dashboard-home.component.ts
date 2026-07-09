import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import type { TaskStatus, TaskWithRelations, Attendance } from '../../../models/database.types';
import { AuthService } from '../../../core/auth.service';
import { TaskService } from '../../../core/task.service';
import { ConfirmDialogComponent } from '../../../shared/confirm-dialog/confirm-dialog.component';
import { AttendanceService } from '../../../core/attendance.service';
import { MeetingsService } from '../../../core/meetings.service';

export interface DisplayTask {
  id: string;
  title: string;
  description: string;
  due_dateLabel: string;
  progress: number;
  status: TaskStatus;
  avatars: string[];
}

@Component({
  standalone: true,
  selector: 'app-employee-dashboard-home',
  imports: [RouterLink, CommonModule, ConfirmDialogComponent],
  templateUrl: './employee-dashboard-home.component.html'
})
export class EmployeeDashboardHomeComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly tasksApi = inject(TaskService);
  private readonly attendanceApi = inject(AttendanceService);
  private readonly meetingsApi = inject(MeetingsService);

  readonly rows = signal<TaskWithRelations[]>([]);
  readonly loadError = signal<string | null>(null);
  readonly busyId = signal<string | null>(null);
  readonly deleteTaskTarget = signal<DisplayTask | null>(null);
  
  readonly currentAttendance = signal<Attendance | null>(null);
  readonly checkingInOut = signal<boolean>(false);

  // Dynamically computed schedule events from backend
  readonly scheduleMeetings = computed(() => {
    const list = this.meetingsApi.meetings();
    const todayStr = new Date().toISOString().split('T')[0];
    
    // Filter to only today's meetings
    const todayList = list.filter(m => m.meeting_date === todayStr);

    return todayList.map(m => {
      const initials = m.participants?.map(p => p.employee?.fullname?.charAt(0) || 'U') || [];
      const isOnline = m.meeting_type === 'Online';
      return {
        id: m.id,
        time: this.formatTime(m.start_time),
        title: m.title,
        color: isOnline ? 'var(--accent)' : 'var(--ok)',
        initials: initials.slice(0, 3),
        meeting_type: m.meeting_type
      };
    });
  });

  readonly displayTasks = computed(() => {
    return this.rows().map((t) => this.taskToDisplay(t)).slice(0, 8);
  });

  readonly stats = computed(() => {
    const list = this.rows();
    if (list.length === 0) {
      return {
        assigned: 0,
        completed: 0,
        pendingReview: 0,
        overdue: 0,
        assignedDelta: '0%',
        weeklyBetter: '0%'
      };
    }
    const completed = list.filter((t) => t.status === 'Done').length;
    const pendingReview = list.filter((t) => t.status === 'In Progress').length;
    const today = this.startOfToday();
    const overdue = list.filter(
      (t) => t.status !== 'Done' && t.due_date && new Date(t.due_date + 'T00:00:00') < today
    ).length;
    return {
      assigned: list.length,
      completed,
      pendingReview,
      overdue,
      assignedDelta: '+5%',
      weeklyBetter: '+12%'
    };
  });

  readonly ringSweep = computed(() => {
    const s = this.stats();
    if (!s.assigned) return '0deg';
    const pct = Math.min(100, (s.completed / s.assigned) * 100);
    return `${(pct / 100) * 360}deg`;
  });

  readonly scheduleDateLabel = computed(() => {
    const d = new Date();
    return d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  });

  async ngOnInit(): Promise<void> {
    await this.refresh();
  }

  async refresh(): Promise<void> {
    this.loadError.set(null);
    const user = await this.auth.getCurrentUser();
    if (!user?.id) {
      this.loadError.set('Not signed in');
      return;
    }
    
    // Fetch Tasks and Meetings concurrently
    const [taskRes, meetingRes] = await Promise.all([
      this.tasksApi.listMyTasks(user.id),
      this.meetingsApi.loadMeetings()
    ]);

    if (taskRes.error) {
      this.loadError.set(taskRes.error.message);
    } else {
      this.rows.set(taskRes.data || []);
    }

    if (meetingRes.error) {
      console.error('Dashboard loaded meetings error:', meetingRes.error.message);
    }

    // Fetch Attendance
    const { data: attendanceData } = await this.attendanceApi.getTodayAttendance(user.id);
    this.currentAttendance.set(attendanceData || null);
  }

  private formatTime(timeStr: string | null): string {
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

  async handleCheckInOut() {
    const user = await this.auth.getCurrentUser();
    if (!user?.id) return;

    this.checkingInOut.set(true);
    try {
      const att = this.currentAttendance();

      if (!att || (!att.check_in && !att.check_out)) {
        await this.attendanceApi.checkIn(user.id);
      } else if (att.check_in && !att.check_out) {
        await this.attendanceApi.checkOut(user.id);
      }

      const { data } = await this.attendanceApi.getTodayAttendance(user.id);
      this.currentAttendance.set(data || null);
    } catch (err: unknown) {
      console.error('[EmployeeDashboard] handleCheckInOut error:', err);
      this.loadError.set(err instanceof Error ? err.message : 'Check-in/out failed.');
    } finally {
      this.checkingInOut.set(false);
    }
  }

  async onStatusChange(task: TaskWithRelations, value: TaskStatus): Promise<void> {
    if (task.status === value) return;
    this.busyId.set(task.id);
    try {
      const { error } = await this.tasksApi.updateTaskStatus(task.id, value);
      if (error) {
        this.loadError.set(error.message);
        return;
      }
      await this.refresh();
    } catch (err: unknown) {
      this.loadError.set(err instanceof Error ? err.message : 'Failed to update task.');
    } finally {
      this.busyId.set(null);
    }
  }

  async toggleTaskDone(task: DisplayTask): Promise<void> {
    const row = this.rows().find((r) => r.id === task.id);
    if (!row) return;
    const next: TaskStatus = row.status === 'Done' ? 'To Do' : 'Done';
    await this.onStatusChange(row, next);
  }

  requestDeleteTask(task: DisplayTask): void {
    this.deleteTaskTarget.set(task);
  }

  cancelDeleteTask(): void {
    this.deleteTaskTarget.set(null);
  }

  async confirmDeleteTask(): Promise<void> {
    const task = this.deleteTaskTarget();
    if (!task) return;

    this.busyId.set(task.id);
    try {
      const { deleted, error } = await this.tasksApi.deleteTask(task.id);
      if (error || !deleted) {
        const message = error?.message ?? 'Task could not be deleted.';
        this.loadError.set(message);
        return;
      }
      await this.refresh();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to delete task.';
      this.loadError.set(message);
    } finally {
      this.busyId.set(null);
      this.cancelDeleteTask();
    }
  }

  isTaskDone(task: DisplayTask): boolean {
    const row = this.rows().find((r) => r.id === task.id);
    return row?.status === 'Done';
  }

  private startOfToday(): Date {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }

  private taskToDisplay(t: TaskWithRelations): DisplayTask {
    return {
      id: t.id,
      title: t.title,
      description: t.description?.trim() || 'No description yet.',
      due_dateLabel: this.deadlineLabel(t),
      progress: this.progressFromStatus(t.status),
      status: t.status,
      avatars: ['T'] // Mock avatar for now
    };
  }

  private deadlineLabel(t: TaskWithRelations): string {
    if (!t.due_date) return 'No due date';
    const due = new Date(t.due_date + 'T00:00:00');
    const today = this.startOfToday();
    const diff = Math.round((due.getTime() - today.getTime()) / 86400000);
    const time = '5:00 PM';
    if (diff === 0) return `Today — ${time}`;
    if (diff === 1) return `Tomorrow — ${time}`;
    return this.fmtDate(t.due_date);
  }

  private progressFromStatus(s: TaskStatus): number {
    if (s === 'Done') return 100;
    if (s === 'In Progress') return 50;
    return 15;
  }

  private fmtDate(raw: string | null): string {
    if (!raw) return 'No due date';
    const d = new Date(raw + 'T00:00:00');
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }
}
