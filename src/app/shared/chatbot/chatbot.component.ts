import { Component, OnInit, ViewChild, ElementRef, AfterViewChecked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ChatbotService, ChatMessage } from '../../core/chatbot.service';

@Component({
  selector: 'app-chatbot',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './chatbot.component.html',
  styleUrls: ['./chatbot.component.css']
})
export class ChatbotComponent implements OnInit, AfterViewChecked {
  isOpen = false;
  messages: ChatMessage[] = [];
  newMessage = '';
  isLoading = false;
  sessionId: string | null = null;

  @ViewChild('messagesContainer') private messagesContainer!: ElementRef;

  constructor(private chatbotService: ChatbotService) {}

  ngOnInit() {
    this.chatbotService.currentSessionId$.subscribe(id => {
      if (id) {
        this.sessionId = id;
        this.loadMessages();
      }
    });

    this.chatbotService.getSessions().subscribe({
      next: (sessions) => {
        if (sessions && sessions.length > 0) {
          this.sessionId = sessions[0].id;
          this.chatbotService.setCurrentSessionId(this.sessionId);
          this.loadMessages();
        }
      },
      error: (err) => {
        console.error('[Chatbot] getSessions failed:', err);
      }
    });
  }

  ngAfterViewChecked() {
    this.scrollToBottom();
  }

  toggleChat() {
    this.isOpen = !this.isOpen;
    if (this.isOpen) {
      setTimeout(() => this.scrollToBottom(), 100);
    }
  }

  loadMessages() {
    if (this.sessionId) {
      this.chatbotService.getSessionMessages(this.sessionId).subscribe({
        next: (msgs) => {
          this.messages = msgs;
          this.scrollToBottom();
        },
        error: (err) => {
          console.error('[Chatbot] getSessionMessages failed:', err);
        }
      });
    }
  }

  pendingResponseIndex: number | null = null;

  sendMessage() {
    if (!this.newMessage.trim() || this.isLoading) return;

    const userMsg = this.newMessage.trim();
    this.messages.push({
      session_id: this.sessionId || '',
      role: 'user',
      content: userMsg,
      created_at: new Date().toISOString()
    });

    this.newMessage = '';
    this.isLoading = true;

    // Add an immediate placeholder response to reduce perceived delay.
    this.messages.push({
      session_id: this.sessionId || '',
      role: 'model',
      content: 'Thinking...',
      created_at: new Date().toISOString()
    });
    this.pendingResponseIndex = this.messages.length - 1;

    console.log('[Chatbot] Sending message to backend...', { message: userMsg, sessionId: this.sessionId });
    this.chatbotService.sendMessage(userMsg, this.sessionId).subscribe({
      next: (response) => {
        console.log('[Chatbot] Received response from backend:', response);
        this.sessionId = response.sessionId;
        this.chatbotService.setCurrentSessionId(this.sessionId);

        if (this.pendingResponseIndex !== null && this.messages[this.pendingResponseIndex]) {
          this.messages[this.pendingResponseIndex] = response.message;
        } else {
          this.messages.push(response.message);
        }

        this.pendingResponseIndex = null;
        this.isLoading = false;
        this.scrollToBottom();
      },
      error: (err) => {
        console.error('[Chatbot] Failed to send message:', err);
        const errorMessage = '⚠️ Sorry, I could not process your request. Error: ' + (err?.error?.message || err?.error?.error || err?.message || 'Unknown error. Check browser console.');

        if (this.pendingResponseIndex !== null && this.messages[this.pendingResponseIndex]) {
          this.messages[this.pendingResponseIndex] = {
            session_id: this.sessionId || '',
            role: 'model',
            content: errorMessage,
            created_at: new Date().toISOString()
          };
        } else {
          this.messages.push({
            session_id: this.sessionId || '',
            role: 'model',
            content: errorMessage,
            created_at: new Date().toISOString()
          });
        }

        this.pendingResponseIndex = null;
        this.isLoading = false;
        this.scrollToBottom();
      }
    });
  }

  startNewSession() {
    this.sessionId = null;
    this.messages = [];
    this.chatbotService.setCurrentSessionId(null);
  }

  private scrollToBottom(): void {
    try {
      if (this.messagesContainer) {
        this.messagesContainer.nativeElement.scrollTop = this.messagesContainer.nativeElement.scrollHeight;
      }
    } catch(err) { }
  }
}
