import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TaskService } from '../../../core/task.service';
import { AuthService } from '../../../core/auth.service';
import type { Project, TaskWithRelations, TaskStatus } from '../../../models/database.types';
import { CommonModule } from '@angular/common';
import { ConfirmDialogComponent } from '../../../shared/confirm-dialog/confirm-dialog.component';

type TaskFilter = 'all' | TaskStatus;

@Component({
  standalone: true,
  selector: 'app-employee-tasks',
  imports: [ReactiveFormsModule, CommonModule, ConfirmDialogComponent],
  templateUrl: './employee-tasks.component.html'
})
export class EmployeeTasksComponent implements OnInit {
  private readonly taskService = inject(TaskService);
  private readonly authService = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly currentView = signal<'list' | 'add-task'>('list');
  readonly search = signal('');
  readonly filter = signal<TaskFilter>('all');
  readonly selected = signal<TaskWithRelations | null>(null);
  readonly tasks = signal<TaskWithRelations[]>([]);
  readonly projects = signal<Project[]>([]);
  readonly isSubmitting = signal(false);
  readonly successMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly loadError = signal<string | null>(null);
  readonly deleteTaskTarget = signal<TaskWithRelations | null>(null);

  readonly taskForm = this.fb.nonNullable.group({
    title: ['', Validators.required],
    description: [''],
    status: ['To Do' as TaskStatus, Validators.required],
    due_date: [''],
    project_id: ['']
  });

  async ngOnInit() {
    await Promise.all([this.loadTasks(), this.loadProjects()]);
  }

  async loadTasks() {
    this.loadError.set(null);
    try {
      const user = await this.authService.getCurrentUser();
      if (!user?.id) {
        this.loadError.set('You must be signed in to view tasks.');
        return;
      }

      const { data, error } = await this.taskService.listMyTasks(user.id);
      if (error) {
        console.error('[EmployeeTasks] loadTasks error:', error.message);
        this.loadError.set(error.message);
        return;
      }
      this.tasks.set(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load tasks.';
      console.error('[EmployeeTasks] loadTasks unexpected error:', err);
      this.loadError.set(message);
    }
  }

  async loadProjects() {
    const { data, error } = await this.taskService.listProjects();
    if (error) {
      console.error('[EmployeeTasks] loadProjects error:', error.message);
      return;
    }
    this.projects.set(data);
  }

  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const f = this.filter();
    return this.tasks().filter((t) => {
      if (f !== 'all' && t.status !== f) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.description?.toLowerCase().includes(q) ?? false) ||
        (t.project?.name.toLowerCase().includes(q) ?? false)
      );
    });
  });

  setFilter(f: TaskFilter): void {
    this.filter.set(f);
  }

  openTask(t: TaskWithRelations): void {
    this.selected.set(t);
  }

  closeModal(): void {
    this.selected.set(null);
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

    this.errorMessage.set(null);
    try {
      const { deleted, error } = await this.taskService.deleteTask(task.id);
      if (error || !deleted) {
        const message = error?.message ?? 'Task could not be deleted.';
        console.error('[EmployeeTasks] confirmDeleteTask error:', message);
        this.errorMessage.set(message);
        return;
      }
      await this.loadTasks();
      if (this.selected()?.id === task.id) {
        this.closeModal();
      }
      this.successMessage.set('Task deleted.');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to delete task.';
      console.error('[EmployeeTasks] confirmDeleteTask unexpected error:', err);
      this.errorMessage.set(message);
    } finally {
      this.cancelDeleteTask();
    }
  }

  openAddTask(): void {
    this.successMessage.set(null);
    this.errorMessage.set(null);
    this.currentView.set('add-task');
  }

  async markSelectedDone() {
    const t = this.selected();
    if (!t) return;

    try {
      const { error } = await this.taskService.updateTaskStatus(t.id, 'Done');
      if (error) {
        console.error('[EmployeeTasks] markSelectedDone error:', error.message);
        this.errorMessage.set(error.message);
        return;
      }

      this.selected.set({ ...t, status: 'Done' });
      await this.loadTasks();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to update task.';
      console.error('[EmployeeTasks] markSelectedDone unexpected error:', err);
      this.errorMessage.set(message);
    }
  }

  statusClass(s: TaskStatus): string {
    if (s === 'Done') return 'done';
    if (s === 'In Progress') return 'in-progress';
    return 'todo';
  }

  statusLabel(s: TaskStatus): string {
    if (s === 'Done') return 'Completed';
    if (s === 'In Progress') return 'In progress';
    return 'Pending';
  }

  async createTask() {
    if (this.taskForm.invalid) {
      this.taskForm.markAllAsTouched();
      return;
    }

    this.isSubmitting.set(true);
    this.successMessage.set(null);
    this.errorMessage.set(null);

    try {
      const user = await this.authService.getCurrentUser();
      if (!user?.id) {
        this.errorMessage.set('You must be signed in to create a task.');
        this.isSubmitting.set(false);
        return;
      }

      const raw = this.taskForm.getRawValue();

      const { data, error } = await this.taskService.createTask({
        title: raw.title,
        description: raw.description,
        due_date: raw.due_date || null,
        project_id: raw.project_id || null,
        assigned_to: user.id,
        created_by: user.id,
        status: raw.status
      });

      if (error) {
        console.error('[EmployeeTasks] createTask error:', error.message);
        this.errorMessage.set(error.message);
        return;
      }

      if (data) {
        this.tasks.update((list) => [data, ...list]);
      }

      this.taskForm.reset({ status: 'To Do', title: '', description: '', due_date: '', project_id: '' });
      this.successMessage.set('Task created successfully.');
      this.currentView.set('list');
      this.isSubmitting.set(false);
      void this.loadTasks();
      return;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create task.';
      console.error('[EmployeeTasks] createTask unexpected error:', err);
      this.errorMessage.set(message);
    } finally {
      this.isSubmitting.set(false);
    }
  }
}
