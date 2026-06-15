import { Component, computed, signal } from '@angular/core';

export interface MockMessage {
  id: string;
  author: 'me' | 'them';
  text: string;
  at: string;
}

export interface MockConversation {
  id: string;
  name: string;
  initial: string;
  online: boolean;
  lastPreview: string;
  messages: MockMessage[];
}

@Component({
  standalone: true,
  selector: 'app-employee-messages',
  templateUrl: './employee-messages.component.html'
})
export class EmployeeMessagesComponent {
  readonly conversations = signal<MockConversation[]>([
    {
      id: 'c-1',
      name: 'Ahmed',
      initial: 'A',
      online: true,
      lastPreview: 'Are you ready for the meeting?',
      messages: [{ id: 'm1', author: 'them', text: 'Are you ready for the meeting?', at: '10:00 AM' }]
    }
  ]);

  readonly activeId = signal(this.conversations()[0]?.id ?? '');
  readonly draft = signal('');

  readonly active = computed(() => this.conversations().find((c) => c.id === this.activeId()) ?? null);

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
          messages: [...c.messages, { id: 'm' + Date.now(), author: 'me', text, at: new Date().toLocaleTimeString() }]
        };
      }
      return c;
    }));
    this.draft.set('');
  }
}
