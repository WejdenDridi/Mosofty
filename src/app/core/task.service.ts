import { Injectable, inject } from '@angular/core';
import type { Project, TaskStatus, TaskWithRelations } from '../models/database.types';
import { SupabaseService } from './supabase.service';

const STATUS_TO_DB: Record<TaskStatus, string> = {
  'To Do': 'todo',
  'In Progress': 'in progress',
  'Done': 'done'
};

const STATUS_FROM_DB: Record<string, TaskStatus> = {
  todo: 'To Do',
  'in progress': 'In Progress',
  done: 'Done'
};

@Injectable({ providedIn: 'root' })
export class TaskService {
  private readonly supabase = inject(SupabaseService).client;

  private taskSelect =
    'id, title, description, status, due_date, project_id, assigned_to, created_by, created_at, assignee:profiles!tasks_assigned_to_fkey(email, fullname), project:projects(name)';

  private normalizeTask(task: TaskWithRelations): TaskWithRelations {
    const rawStatus = task.status as string;
    return {
      ...task,
      status: STATUS_FROM_DB[rawStatus] ?? (task.status as TaskStatus)
    };
  }

  private normalizeTasks(tasks: TaskWithRelations[]): TaskWithRelations[] {
    return tasks.map((t) => this.normalizeTask(t));
  }

  async listEmployees(): Promise<{ data: { id: string; email: string; fullname: string }[]; error: Error | null }> {
    const { data, error } = await this.supabase
      .from('profiles')
      .select('id, email, fullname')
      .eq('role', 'employee')
      .order('email');

    return { data: (data as { id: string; email: string; fullname: string }[]) ?? [], error: error ? new Error(error.message) : null };
  }

  async listProjects(): Promise<{ data: Project[]; error: Error | null }> {
    const { data, error } = await this.supabase.from('projects').select('*').order('created_at', { ascending: false });
    return { data: (data as Project[]) ?? [], error: error ? new Error(error.message) : null };
  }

  async createProject(name: string, description: string, createdBy: string): Promise<{ error: Error | null }> {
    const { error } = await this.supabase.from('projects').insert({ name, description, created_by: createdBy });
    return { error: error ? new Error(error.message) : null };
  }

  async listAllTasks(): Promise<{ data: TaskWithRelations[]; error: Error | null }> {
    const { data, error } = await this.supabase.from('tasks').select(this.taskSelect).order('created_at', { ascending: false });
    if (error) {
      console.error('[TaskService] listAllTasks failed:', error.message);
      return { data: [], error: new Error(error.message) };
    }
    return { data: this.normalizeTasks((data ?? []) as unknown as TaskWithRelations[]), error: null };
  }

  async listMyTasks(userId: string): Promise<{ data: TaskWithRelations[]; error: Error | null }> {
    const { data, error } = await this.supabase
      .from('tasks')
      .select(this.taskSelect)
      .eq('assigned_to', userId)
      .order('due_date', { ascending: true, nullsFirst: false });

    if (error) {
      console.error('[TaskService] listMyTasks failed:', error.message);
      return { data: [], error: new Error(error.message) };
    }
    return { data: this.normalizeTasks((data ?? []) as unknown as TaskWithRelations[]), error: null };
  }

  async createTask(input: {
    title: string;
    description: string;
    due_date: string | null;
    project_id: string | null;
    assigned_to: string;
    created_by: string;
    status?: TaskStatus;
  }): Promise<{ data: TaskWithRelations | null; error: Error | null }> {
    try {
      const status = STATUS_TO_DB[input.status ?? 'To Do'];
      const payload = {
        title: input.title.trim(),
        description: input.description?.trim() ?? '',
        due_date: input.due_date || null,
        project_id: input.project_id || null,
        assigned_to: input.assigned_to,
        created_by: input.created_by,
        status
      };

      console.log('[TaskService] createTask inserting:', payload);

      const { data, error: insertError } = await this.supabase
        .from('tasks')
        .insert(payload)
        .select(this.taskSelect)
        .single();

      if (insertError) {
        console.error('[TaskService] createTask insert failed:', insertError.message, insertError.details);
        const details = insertError.details ? `: ${insertError.details}` : '';
        return { data: null, error: new Error(insertError.message + details) };
      }

      if (!data) {
        console.error('[TaskService] createTask insert returned no data:', data);
        return { data: null, error: new Error('Task insert did not return a result.') };
      }

      return { data: this.normalizeTask(data as unknown as TaskWithRelations), error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unexpected error creating task';
      console.error('[TaskService] createTask exception:', err);
      return { data: null, error: new Error(message) };
    }
  }

  async updateTaskStatus(taskId: string, status: TaskStatus): Promise<{ error: Error | null }> {
    const { error } = await this.supabase.from('tasks').update({ status: STATUS_TO_DB[status] }).eq('id', taskId);
    if (error) {
      console.error('[TaskService] updateTaskStatus failed:', error.message);
    }
    return { error: error ? new Error(error.message) : null };
  }

  async deleteTask(taskId: string): Promise<{ deleted: boolean; error: Error | null }> {
    const { data, error } = await this.supabase
      .from('tasks')
      .delete()
      .select('id')
      .eq('id', taskId);

    if (error) {
      console.error('[TaskService] deleteTask failed:', error.message);
      return { deleted: false, error: new Error(error.message) };
    }

    const deleted = Array.isArray(data) ? data.length > 0 : !!data;
    if (!deleted) {
      console.warn('[TaskService] deleteTask did not delete any rows:', taskId);
      return { deleted: false, error: new Error('Task could not be deleted. You may not have permission.') };
    }

    return { deleted: true, error: null };
  }
}
