import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { BehaviorSubject, Observable, from } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { AuthService } from './auth.service';

export interface ChatMessage {
  id?: string;
  session_id: string;
  role: 'user' | 'model';
  content: string;
  created_at?: string;
}

export interface ChatSession {
  id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
}

@Injectable({
  providedIn: 'root'
})
export class ChatbotService {
  private apiUrl = `${environment.backendUrl}/chatbot`;
  private currentSessionIdSubject = new BehaviorSubject<string | null>(null);
  public currentSessionId$ = this.currentSessionIdSubject.asObservable();

  constructor(private http: HttpClient, private authService: AuthService) {}

  private async getHeaders(): Promise<HttpHeaders> {
    const token = await this.authService.getAccessToken();
    if (!token) {
      throw new Error('You must be signed in to use the chatbot.');
    }

    return new HttpHeaders({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    });
  }

  getSessions(): Observable<ChatSession[]> {
    return from(this.getHeaders()).pipe(
      switchMap((headers) => this.http.get<ChatSession[]>(`${this.apiUrl}/sessions`, { headers }))
    );
  }

  getSessionMessages(sessionId: string): Observable<ChatMessage[]> {
    return from(this.getHeaders()).pipe(
      switchMap((headers) => this.http.get<ChatMessage[]>(`${this.apiUrl}/sessions/${sessionId}/messages`, { headers }))
    );
  }

  sendMessage(message: string, sessionId: string | null): Observable<{sessionId: string, message: ChatMessage}> {
    return from(this.getHeaders()).pipe(
      switchMap((headers) =>
        this.http.post<{sessionId: string, message: ChatMessage}>(
          `${this.apiUrl}/message`,
          { message, sessionId },
          { headers }
        )
      )
    );
  }

  setCurrentSessionId(sessionId: string | null) {
    this.currentSessionIdSubject.next(sessionId);
  }
}
