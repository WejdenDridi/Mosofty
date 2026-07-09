import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../../core/auth.service';
import { CalendarNotesService } from '../../../core/calendar-notes.service';
import type { CalendarNote } from '../../../models/database.types';import { ConfirmDialogComponent } from '../../../shared/confirm-dialog/confirm-dialog.component';
interface CalCell {
  label: number | '';
  iso: string | null;
  inMonth: boolean;
}

@Component({
  standalone: true,
  selector: 'app-employee-calendar',
  imports: [CommonModule, ReactiveFormsModule, ConfirmDialogComponent],
  templateUrl: './employee-calendar.component.html'
})
export class EmployeeCalendarComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly calendarNotesService = inject(CalendarNotesService);
  private readonly fb = inject(FormBuilder);

  readonly notes = signal<CalendarNote[]>([]);
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly noteModalOpen = signal(false);
  readonly editingNoteId = signal<string | null>(null);
  readonly deleteNoteTarget = signal<CalendarNote | null>(null);

  readonly view = signal<{ y: number; m: number }>({
    y: new Date().getFullYear(),
    m: new Date().getMonth()
  });

  readonly selectedIso = signal<string | null>(null);

  readonly noteForm = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.pattern(/\S/)]],
    content: ['']
  });

  readonly title = computed(() => {
    const { y, m } = this.view();
    return new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  });

  readonly cells = computed(() => this.buildCells(this.view().y, this.view().m));

  readonly notesByDate = computed(() => {
    const map = new Map<string, CalendarNote[]>();
    for (const note of this.notes()) {
      const list = map.get(note.note_date) ?? [];
      list.push(note);
      map.set(note.note_date, list);
    }
    return map;
  });

  readonly selectedDayNotes = computed(() => {
    const iso = this.selectedIso();
    if (!iso) return [];
    return this.notesByDate().get(iso) ?? [];
  });

  async ngOnInit() {
    await this.loadNotes();
  }

  async loadNotes() {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    try {
      const user = await this.authService.getCurrentUser();
      if (!user?.id) {
        this.errorMessage.set('You must be signed in to view calendar notes.');
        return;
      }

      const { data, error } = await this.calendarNotesService.listNotesForUser(user.id);
      if (error) {
        console.error('[EmployeeCalendar] loadNotes error:', error.message);
        this.errorMessage.set(error.message);
        return;
      }

      this.notes.set(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load notes.';
      console.error('[EmployeeCalendar] loadNotes unexpected error:', err);
      this.errorMessage.set(message);
    } finally {
      this.isLoading.set(false);
    }
  }

  notesOn(iso: string | null): CalendarNote[] {
    if (!iso) return [];
    return this.notesByDate().get(iso) ?? [];
  }

  hasNotesOn(iso: string | null): boolean {
    return this.notesOn(iso).length > 0;
  }

  prevMonth(): void {
    this.view.update((v) => {
      const d = new Date(v.y, v.m - 1, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
    this.selectedIso.set(null);
  }

  nextMonth(): void {
    this.view.update((v) => {
      const d = new Date(v.y, v.m + 1, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
    this.selectedIso.set(null);
  }

  selectCell(c: CalCell): void {
    if (!c.inMonth || !c.iso) return;
    this.selectedIso.set(c.iso);
    this.openNoteModal();
  }

  openNoteModal(): void {
    this.editingNoteId.set(null);
    this.noteForm.reset({ title: '', content: '' });
    this.successMessage.set(null);
    this.errorMessage.set(null);
    this.noteModalOpen.set(true);
  }

  closeNoteModal(): void {
    this.noteModalOpen.set(false);
    this.editingNoteId.set(null);
    this.noteForm.reset({ title: '', content: '' });
  }

  startEditNote(note: CalendarNote): void {
    this.editingNoteId.set(note.id);
    this.noteForm.patchValue({ title: note.title, content: note.content });
    this.successMessage.set(null);
    this.errorMessage.set(null);
  }

  cancelEdit(): void {
    this.editingNoteId.set(null);
    this.noteForm.reset({ title: '', content: '' });
  }

  async saveNote() {
    if (this.noteForm.invalid) {
      this.noteForm.markAllAsTouched();
      return;
    }

    const iso = this.selectedIso();
    if (!iso) {
      this.errorMessage.set('Please select a date before saving a note.');
      return;
    }

    this.isSaving.set(true);
    this.successMessage.set(null);
    this.errorMessage.set(null);

    try {
      const user = await this.authService.getCurrentUser();
      if (!user?.id) {
        this.errorMessage.set('You must be signed in to save notes.');
        this.isSaving.set(false);
        return;
      }

      const raw = this.noteForm.getRawValue();
      const editingId = this.editingNoteId();
      const payload = {
        title: raw.title.trim(),
        content: raw.content?.trim() ?? ''
      };

      if (!payload.title) {
        this.errorMessage.set('Note title cannot be empty or blank.');
        this.isSaving.set(false);
        return;
      }

      if (editingId) {
        const { data, error } = await this.calendarNotesService.updateNote(editingId, payload);

        if (error) {
          console.error('[EmployeeCalendar] updateNote error:', error.message);
          this.errorMessage.set(error.message);
          return;
        }

        if (data) {
          this.notes.update((list) => list.map((n) => (n.id === data.id ? data : n)));
        }

        this.successMessage.set('Note updated.');
        this.editingNoteId.set(null);
        this.noteForm.reset({ title: '', content: '' });
        this.noteModalOpen.set(false);
        return;
      }

      const { data, error } = await this.calendarNotesService.createNote({
        user_id: user.id,
        note_date: iso,
        title: payload.title,
        content: payload.content
      });

      if (error) {
        console.error('[EmployeeCalendar] createNote error:', error.message);
        this.errorMessage.set(error.message);
        return;
      }

      if (data) {
        this.notes.update((list) => [...list, data]);
      }

      this.successMessage.set('Note saved.');
      this.noteForm.reset({ title: '', content: '' });
      this.noteModalOpen.set(false);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to save note.';
      console.error('[EmployeeCalendar] saveNote unexpected error:', err);
      this.errorMessage.set(message);
    } finally {
      this.isSaving.set(false);
    }
  }

  requestDeleteNote(note: CalendarNote): void {
    this.deleteNoteTarget.set(note);
  }

  cancelDeleteNote(): void {
    this.deleteNoteTarget.set(null);
  }

  async confirmDeleteNote(): Promise<void> {
    const note = this.deleteNoteTarget();
    if (!note) return;

    this.errorMessage.set(null);
    try {
      const { error } = await this.calendarNotesService.deleteNote(note.id);

      if (error) {
        console.error('[EmployeeCalendar] confirmDeleteNote error:', error.message);
        this.errorMessage.set(error.message);
        return;
      }

      this.notes.update((list) => list.filter((n) => n.id !== note.id));
      if (this.editingNoteId() === note.id) {
        this.cancelEdit();
      }
      this.successMessage.set('Note deleted.');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to delete note.';
      console.error('[EmployeeCalendar] confirmDeleteNote unexpected error:', err);
      this.errorMessage.set(message);
    } finally {
      this.cancelDeleteNote();
    }
  }

  isSelected(c: CalCell): boolean {
    return !!c.iso && this.selectedIso() === c.iso;
  }

  upcomingNotes(): CalendarNote[] {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return [...this.notes()]
      .filter((n) => n.note_date >= today)
      .sort((a, b) => a.note_date.localeCompare(b.note_date) || a.created_at.localeCompare(b.created_at));
  }

  formatNoteDate(iso: string): string {
    return new Date(iso + 'T12:00:00').toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    });
  }

  private buildCells(year: number, monthIndex: number): CalCell[] {
    const first = new Date(year, monthIndex, 1);
    const startPad = (first.getDay() + 6) % 7;
    const daysIn = new Date(year, monthIndex + 1, 0).getDate();
    const cells: CalCell[] = [];
    const pad = (n: number) => String(n).padStart(2, '0');
    const iso = (d: number) => `${year}-${pad(monthIndex + 1)}-${pad(d)}`;

    for (let i = 0; i < startPad; i++) {
      cells.push({ label: '', iso: null, inMonth: false });
    }
    for (let d = 1; d <= daysIn; d++) {
      cells.push({ label: d, iso: iso(d), inMonth: true });
    }
    while (cells.length % 7 !== 0 || cells.length < 42) {
      cells.push({ label: '', iso: null, inMonth: false });
    }
    return cells.slice(0, 42);
  }
}
