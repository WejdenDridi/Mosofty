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

    this.chatbotService.getSessions().subscribe(sessions => {
      if (sessions && sessions.length > 0) {
        this.sessionId = sessions[0].id;
        this.loadMessages();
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
      this.chatbotService.getSessionMessages(this.sessionId).subscribe(msgs => {
        this.messages = msgs;
        this.scrollToBottom();
      });
    }
  }

  sendMessage() {
    if (!this.newMessage.trim() || this.isLoading) return;

    const userMsg = this.newMessage;
    this.messages.push({
      session_id: this.sessionId || '',
      role: 'user',
      content: userMsg,
      created_at: new Date().toISOString()
    });
    
    this.newMessage = '';
    this.isLoading = true;

    console.log('[Chatbot] Sending message to backend...', { message: userMsg, sessionId: this.sessionId });
    this.chatbotService.sendMessage(userMsg, this.sessionId).subscribe({
      next: (response) => {
        console.log('[Chatbot] Received response from backend:', response);
        this.sessionId = response.sessionId;
        this.messages.push(response.message);
        this.isLoading = false;
        this.scrollToBottom();
      },
      error: (err) => {
        console.error('[Chatbot] Failed to send message:', err);
        this.messages.push({
          session_id: this.sessionId || '',
          role: 'model',
          content: '⚠️ Sorry, I could not process your request. Error: ' + (err?.error?.error || err?.message || 'Unknown error. Check browser console.'),
          created_at: new Date().toISOString()
        });
        this.isLoading = false;
        this.scrollToBottom();
      }
    });
  }

  startNewSession() {
    this.sessionId = null;
    this.messages = [];
  }

  private scrollToBottom(): void {
    try {
      if (this.messagesContainer) {
        this.messagesContainer.nativeElement.scrollTop = this.messagesContainer.nativeElement.scrollHeight;
      }
    } catch(err) { }
  }
}
