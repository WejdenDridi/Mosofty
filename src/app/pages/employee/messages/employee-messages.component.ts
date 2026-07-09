import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { AuthService } from '../../../core/auth.service';
import { SupabaseService } from '../../../core/supabase.service';
import type { Profile } from '../../../models/database.types';

export interface MockMessage {
  id: string;
  author: 'me' | 'them';
  text: string;
  at: string;
}

export interface Conversation {
  id: string;
  name: string;
  initial: string;
  online: boolean;
  lastPreview: string;
  messages: MockMessage[];
  profile: Profile;
}

@Component({
  standalone: true,
  selector: 'app-employee-messages',
  imports: [CommonModule],
  templateUrl: './employee-messages.component.html'
})
export class EmployeeMessagesComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly supabaseService = inject(SupabaseService);

  readonly conversations = signal<Conversation[]>([]);
  readonly searchTerm = signal('');
  readonly activeId = signal('');
  readonly draft = signal('');

  readonly filteredConversations = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const convs = this.conversations();
    return term
      ? convs.filter((c) =>
          c.name.toLowerCase().includes(term) ||
          c.profile.email.toLowerCase().includes(term) ||
          c.lastPreview.toLowerCase().includes(term)
        )
      : convs;
  });

  readonly active = computed(() => this.conversations().find((c) => c.id === this.activeId()) ?? null);

  async ngOnInit(): Promise<void> {
    const currentUser = await this.authService.getCurrentUser();
    const currentUserId = currentUser?.id ?? '';

    const response = await this.supabaseService.client
      .from('profiles')
      .select('id, email, fullname, role')
      .order('fullname');

    if (response.error) {
      console.error('[EmployeeMessages] Failed to load profiles:', response.error.message);
      return;
    }

    const profiles = ((response.data ?? []) as Profile[])
      .filter((profile) => profile.id !== currentUserId);

    const conversations = profiles.map((profile) => ({
      id: profile.id,
      name: profile.fullname || profile.email,
      initial: profile.fullname?.charAt(0).toUpperCase() || profile.email.charAt(0).toUpperCase(),
      online: profile.role === 'manager' || profile.role === 'admin',
      lastPreview: 'Start a conversation with ' + (profile.fullname || profile.email),
      messages: [],
      profile
    }));

    this.conversations.set(conversations);
    this.activeId.set(conversations[0]?.id ?? '');
  }

  select(id: string): void {
    this.activeId.set(id);
  }

  send(): void {
    const id = this.activeId();
    const text = this.draft();
    if (!id || !text.trim()) return;
    
    this.conversations.update(convs => convs.map(c => {
      if (c.id === id) {
        return {
          ...c,
          messages: [...c.messages, { id: 'm' + Date.now(), author: 'me', text, at: new Date().toLocaleTimeString() }],
          lastPreview: text
        };
      }
      return c;
    }));
    this.draft.set('');
  }
}
