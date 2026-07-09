import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, TitleCasePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import type { Project, TaskWithRelations } from '../../models/database.types';
import { AuthService } from '../../core/auth.service';
import { TaskService } from '../../core/task.service';
import { MeetingsComponent } from '../../shared/meetings/meetings.component';
import { NotificationDropdown } from '../../shared/notification-dropdown/notification-dropdown';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog/confirm-dialog.component';

interface ProgressRow {
  projectName: string;
  total: number;
  done: number;
}

@Component({
  standalone: true,
  selector: 'app-manager-dashboard',
  imports: [CommonModule, ReactiveFormsModule, MeetingsComponent, TitleCasePipe, NotificationDropdown, ConfirmDialogComponent],
  templateUrl: './manager-dashboard.component.html',
  styleUrls: ['./manager-dashboard.component.css']
})
export class ManagerDashboardComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly tasksApi = inject(TaskService);
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);

  readonly employees = signal<{ id: string; email: string; fullname: string }[]>([]);
  readonly projects = signal<Project[]>([]);
  readonly tasks = signal<TaskWithRelations[]>([]);
  readonly loadError = signal<string | null>(null);
  readonly formMessage = signal<string | null>(null);
  readonly isSubmitting = signal(false);
  readonly showProjectForm = signal(false);
  readonly deleteTaskTarget = signal<TaskWithRelations | null>(null);

  // Navigation & UI State
  readonly currentView = signal<'overview' | 'projects' | 'tasks' | 'add-task' | 'meetings' | 'team' | 'reports' | 'messages' | 'notifications' | 'profile'>('overview');
  readonly taskStatusFilter = signal<'all' | 'To Do' | 'In Progress' | 'Done'>('all');
  readonly taskSearchQuery = signal<string>('');

  readonly projectForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
    description: ['']
  });

  readonly taskForm = this.fb.nonNullable.group({
    title: ['', Validators.required],
    description: [''],
    due_date: [''],
    project_id: [''],
    assigned_to: ['', Validators.required],
    status: ['To Do' as 'To Do' | 'In Progress' | 'Done', Validators.required]
  });

  readonly progressRows = computed<ProgressRow[]>(() => {
    const list = this.tasks();
    const map = new Map<string, { total: number; done: number }>();
    map.set('(No project)', { total: 0, done: 0 });

    for (const t of list) {
      const key = t.project?.name ?? '(No project)';
      let row = map.get(key);
      if (!row) {
        row = { total: 0, done: 0 };
        map.set(key, row);
      }
      row.total += 1;
      if (t.status === 'Done') row.done += 1;
    }

    return Array.from(map.entries())
      .map(([projectName, v]) => ({ projectName, total: v.total, done: v.done }))
      .filter((r) => r.total > 0)
      .sort((a, b) => b.total - a.total);
  });

  readonly filteredTasks = computed(() => {
    const status = this.taskStatusFilter();
    const query = this.taskSearchQuery().toLowerCase();
    
    return this.tasks().filter(t => {
      const matchStatus = status === 'all' || t.status.toLowerCase() === status.toLowerCase();
      const matchSearch = !query || t.title.toLowerCase().includes(query) || (t.description || '').toLowerCase().includes(query);
      
      return matchStatus && matchSearch;
    });
  });

  ngOnInit(): void {
    void this.reload();
  }

  async openProjectForm(): Promise<void> {
    this.formMessage.set(null);
    this.loadError.set(null);
    this.projectForm.reset({ name: '', description: '' });
    this.showProjectForm.set(true);
    this.currentView.set('projects');
  }

  async reload(): Promise<void> {
    this.loadError.set(null);
    this.formMessage.set(null);

    try {
      const [emp, proj, allTasks] = await Promise.all([
        this.tasksApi.listEmployees(),
        this.tasksApi.listProjects(),
        this.tasksApi.listAllTasks()
      ]);

      if (emp.error) {
        this.loadError.set(emp.error.message);
        return;
      }
      if (proj.error) {
        this.loadError.set(proj.error.message);
        return;
      }
      if (allTasks.error) {
        this.loadError.set(allTasks.error.message);
        return;
      }

      this.employees.set(emp.data);
      this.projects.set(proj.data);
      this.tasks.set(allTasks.data);

      const pid = this.taskForm.controls.project_id.value;
      if (pid && !proj.data.some((p) => p.id === pid)) {
        this.taskForm.patchValue({ project_id: '' });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load dashboard data.';
      console.error('[ManagerDashboard] reload error:', err);
      this.loadError.set(message);
    }
  }

  async createProject(): Promise<void> {
    this.formMessage.set(null);
    if (this.projectForm.invalid) {
      this.projectForm.markAllAsTouched();
      return;
    }

    const me = this.auth.profileSignal()?.id;
    if (!me) return;

    const { name, description } = this.projectForm.getRawValue();
    const { error } = await this.tasksApi.createProject(name, description.trim(), me);
    if (error) {
      this.formMessage.set(error.message);
      return;
    }
    this.projectForm.reset({ name: '', description: '' });
    this.showProjectForm.set(false);
    this.formMessage.set('Project created.');
    await this.reload();
  }

  openAddTask(): void {
    this.formMessage.set(null);
    this.loadError.set(null);
    this.showProjectForm.set(false);
    this.taskForm.reset({
      title: '',
      description: '',
      due_date: '',
      project_id: '',
      assigned_to: '',
      status: 'To Do'
    });
    this.currentView.set('add-task');
  }

  async createTask(): Promise<void> {
    this.formMessage.set(null);
    if (this.taskForm.invalid) {
      this.taskForm.markAllAsTouched();
      return;
    }

    let me = this.auth.profileSignal()?.id;
    if (!me) {
      await this.auth.refreshProfile();
      me = this.auth.profileSignal()?.id;
    }

    if (!me) {
      this.formMessage.set('You must be signed in to create a task.');
      return;
    }

    this.isSubmitting.set(true);

    try {
      const raw = this.taskForm.getRawValue();

      const { error } = await this.tasksApi.createTask({
        title: raw.title,
        description: raw.description.trim(),
        due_date: raw.due_date || null,
        project_id: raw.project_id || null,
        assigned_to: raw.assigned_to,
        created_by: me,
        status: raw.status
      });

      if (error) {
        this.formMessage.set(error.message);
        return;
      }

      this.taskForm.reset({
        title: '',
        description: '',
        due_date: '',
        project_id: '',
        assigned_to: '',
        status: 'To Do'
      });
      this.formMessage.set('Task assigned.');
      this.currentView.set('tasks');
      this.isSubmitting.set(false);
      void this.reload();
      return;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create task.';
      console.error('[ManagerDashboard] createTask error:', err);
      this.formMessage.set(message);
    } finally {
      this.isSubmitting.set(false);
    }
  }

  requestDeleteTask(task: TaskWithRelations): void {
    this.deleteTaskTarget.set(task);
  }

  cancelDeleteTask(): void {
    this.deleteTaskTarget.set(null);
  }

  async confirmDeleteTask(): Promise<void> {
    const task = this.deleteTaskTarget();
    if (!task) return;

    const { deleted, error } = await this.tasksApi.deleteTask(task.id);
    if (error || !deleted) {
      const message = error?.message ?? 'Task could not be deleted.';
      this.loadError.set(message);
      return;
    }
    this.cancelDeleteTask();
    await this.reload();
  }

  statusLabel(raw: TaskWithRelations['status']): string {
    switch (raw) {
      case 'To Do':
        return 'To Do';
      case 'In Progress':
        return 'In Progress';
      case 'Done':
        return 'Completed';
    }
    return raw;
  }

  async logout(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/login');
  }

  fmtDate(raw: string | null): string {
    if (!raw) return '—';
    const d = new Date(raw + 'T00:00:00');
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  pct(done: number, total: number): number {
    if (!total) return 0;
    return Math.round((done / total) * 100);
  }
}
