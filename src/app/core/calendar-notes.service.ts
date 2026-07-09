import { Injectable, inject } from '@angular/core';
import type { CalendarNote } from '../models/database.types';
import { SupabaseService } from './supabase.service';

@Injectable({ providedIn: 'root' })
export class CalendarNotesService {
  private readonly supabase = inject(SupabaseService).client;

  async listNotesForUser(userId: string): Promise<{ data: CalendarNote[]; error: Error | null }> {
    const { data, error } = await this.supabase
      .from('calendar_notes')
      .select('*')
      .eq('user_id', userId)
      .order('note_date', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) {
      console.error('[CalendarNotesService] listNotesForUser failed:', error.message);
      return { data: [], error: new Error(error.message) };
    }

    return { data: (data as CalendarNote[]) ?? [], error: null };
  }

  async createNote(input: {
    user_id: string;
    note_date: string;
    title: string;
    content: string;
  }): Promise<{ data: CalendarNote | null; error: Error | null }> {
    try {
      const title = input.title?.trim() ?? '';
      const content = input.content?.trim() ?? '';

      if (!title) {
        return { data: null, error: new Error('Note title cannot be empty.') };
      }

      const payload = {
        user_id: input.user_id,
        note_date: input.note_date,
        title,
        content
      };

      const { data: inserted, error: insertError } = await this.supabase
        .from('calendar_notes')
        .insert(payload)
        .select('*')
        .single();

      if (insertError) {
        console.error('[CalendarNotesService] createNote insert failed:', insertError.message, insertError.details);
        const details = insertError.details ? `: ${insertError.details}` : '';
        return { data: null, error: new Error(insertError.message + details) };
      }

      if (!inserted) {
        console.error('[CalendarNotesService] createNote insert returned no data:', inserted);
        return { data: null, error: new Error('Note insert did not return a result.') };
      }

      return { data: inserted as CalendarNote, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unexpected error saving note';
      console.error('[CalendarNotesService] createNote exception:', err);
      return { data: null, error: new Error(message) };
    }
  }

  async updateNote(
    noteId: string,
    input: { title: string; content: string }
  ): Promise<{ data: CalendarNote | null; error: Error | null }> {
    try {
      const title = input.title?.trim() ?? '';
      const content = input.content?.trim() ?? '';

      if (!title) {
        return { data: null, error: new Error('Note title cannot be empty.') };
      }

      const updates = {
        title,
        content,
        updated_at: new Date().toISOString()
      };

      const { data, error } = await this.supabase
        .from('calendar_notes')
        .update(updates)
        .eq('id', noteId)
        .select('*')
        .single();

      if (error) {
        console.error('[CalendarNotesService] updateNote failed:', error.message, error.details);
        return { data: null, error: new Error(error.message) };
      }

      return { data: data as CalendarNote, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unexpected error updating note';
      console.error('[CalendarNotesService] updateNote exception:', err);
      return { data: null, error: new Error(message) };
    }
  }

  async deleteNote(noteId: string): Promise<{ error: Error | null }> {
    const { error } = await this.supabase.from('calendar_notes').delete().eq('id', noteId);
    if (error) {
      console.error('[CalendarNotesService] deleteNote failed:', error.message);
    }
    return { error: error ? new Error(error.message) : null };
  }
}
