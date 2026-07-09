# Mosofty: AI Chatbot & Notification System Walkthroughs

## TABLE OF CONTENTS
1. AI Chatbot System
2. Notification System
3. Data Flow Diagrams
4. Code Integration Points

---

## PART 1: AI CHATBOT SYSTEM WALKTHROUGH

### 1.1 What is the AI Chatbot?
- **Purpose**: Provide an intelligent assistant to help users ask questions and get responses about their tasks, meetings, and requests.
- **Location**: In-app widget accessible from any page in the application.
- **AI Engine**: Groq API with `llama-3.1-8b-instant` model.
- **Session Model**: Each user has independent chat sessions with conversation history.

### 1.2 Key Components

#### A. Frontend: ChatbotComponent
**File**: `src/app/shared/chatbot/chatbot.component.ts`

**Responsibilities**:
- UI widget: toggle open/close, display messages
- Manage local message list and session ID
- Handle user input and send requests to service
- Show "Thinking..." placeholder while waiting for response
- Display error messages if API fails
- Auto-scroll to latest message

**Key State Variables**:
```typescript
isOpen: boolean               // Widget open/closed
messages: ChatMessage[]       // Chat history for current session
newMessage: string            // User input buffer
isLoading: boolean            // While waiting for AI response
sessionId: string | null      // Current chat session ID
pendingResponseIndex: number  // Index of "Thinking..." placeholder
```

**Key Methods**:
- `toggleChat()` — Opens/closes the widget
- `sendMessage()` — Called when user hits send:
  1. Add user message to local array
  2. Add "Thinking..." placeholder
  3. Call `ChatbotService.sendMessage()`
  4. Replace placeholder with AI response or error
- `loadMessages()` — Fetches message history for current session
- `startNewSession()` — Clears state for new conversation

**User Interactions**:
```
User clicks chatbot icon
  → toggleChat() called
  → isOpen = true
  → widget displays

User types message and presses Send
  → sendMessage() called
  → Message added to UI immediately (optimistic)
  → "Thinking..." shown
  → HTTP POST to /chatbot/message sent
  
Backend responds with AI message
  → "Thinking..." replaced with real response
  → isLoading = false
  → Messages auto-scroll to bottom
```

#### B. Frontend: ChatbotService
**File**: `src/app/core/chatbot.service.ts`

**Responsibilities**:
- HTTP layer between component and backend
- Manage authentication headers (Bearer token)
- Expose session and message fetching methods
- Manage `currentSessionId` BehaviorSubject (persisted across component reloads)

**Key Methods**:
```typescript
getSessions(): Observable<ChatSession[]>
  → GET /chatbot/sessions
  → Returns all sessions for authenticated user

getSessionMessages(sessionId: string): Observable<ChatMessage[]>
  → GET /chatbot/sessions/:sessionId/messages
  → Returns messages for specific session

sendMessage(message: string, sessionId: string | null): Observable<{sessionId, message}>
  → POST /chatbot/message
  → Body: { message, sessionId }
  → Returns: { sessionId (new if null), message: ChatMessage }

setCurrentSessionId(sessionId: string | null): void
  → Updates currentSessionId$ BehaviorSubject
  → Notifies subscribers (component listens and loads messages)
```

**Data Flow**:
```
Component needs to send message
  → Calls service.sendMessage(text, sessionId)
  → Service gets Bearer token from AuthService
  → Service includes header: Authorization: Bearer <token>
  → Service sends HTTP POST to backend
  → Backend uses token to identify user (req.user)
```

#### C. Backend: Chatbot Controller
**File**: `backend/src/controllers/chatbot.controller.js`

**Endpoint**: `POST /chatbot/message`

**Request Body**:
```javascript
{
  message: string,        // User's question/statement
  sessionId: string | null // Existing session or null to create new
}
```

**Flow**:
```javascript
1. Validate message is provided
   → If not: return 400 error

2. If sessionId is null:
   → CREATE new session in chatbot_sessions table
   → Set currentSessionId = new session.id
   → INSERT user message to chatbot_messages
   
3. If sessionId exists:
   → INSERT user message
   → FETCH previous messages for context (via parallel Promise.all)
   → Filter new message from results to avoid duplication

4. UPDATE session updated_at timestamp (fire-and-forget)

5. CALL generateChatResponse(user, message, previousHistory)
   → Returns AI response text
   
6. INSERT AI message to chatbot_messages

7. RETURN JSON:
   {
     sessionId: currentSessionId,
     message: { id, session_id, role: 'model', content, created_at }
   }
```

**Database Tables Used**:
```sql
chatbot_sessions:
  id (UUID)
  user_id (FK → profiles.id)
  created_at
  updated_at

chatbot_messages:
  id (UUID)
  session_id (FK → chatbot_sessions.id)
  role (enum: 'user' | 'model')
  content (text)
  created_at
```

#### D. Backend: Groq Service (AI Engine)
**File**: `backend/src/services/groq.service.js`

**Function**: `generateChatResponse(user, message, sessionHistory)`

**Flow**:
```javascript
1. Validate GROQ_API_KEY exists in .env
   → If missing: return fallback message & throw error

2. FETCH context (parallel):
   → Recent requests for user (from 'requests' table)
   → Upcoming meetings (from 'meetings' table)
   → Participations (from 'meeting_participants' table)

3. BUILD system prompt:
   ```
   "You are a helpful AI assistant for Mosofty...
    Current user: [fullname] (email)
    Role: [Manager/Employee-specific instructions]
    Recent context: [meetings, requests summaries]"
   ```

4. FORMAT message history (last 8 messages):
   - Map role: 'model' → 'assistant', 'user' → 'user'
   - Include all context

5. CALL Groq API:
   ```javascript
   response = groqClient.chat.completions.create({
     model: 'llama-3.1-8b-instant',
     messages: [system_prompt, ...history, user_message],
     temperature: 0.7,
     max_tokens: 256
   })
   ```

6. EXTRACT response text from Groq response

7. ERROR HANDLING:
   - If key is invalid (401): return friendly message
     → "Sorry, AI assistant is disabled. Contact admin."
   - If other error: throw error (caught by controller)

8. RETURN response text
```

**Context Enhancement**:
- Role-specific system instructions
- Recent requests summary
- Upcoming meetings
- Personalized by user fullname/email

**API Key Requirements**:
- Must be in `backend/.env` as `GROQ_API_KEY`
- If missing/invalid: returns fallback message instead of failing

### 1.3 Complete User Journey: Chatbot

```
1. USER OPENS APP
   ├─ NotificationDropdown component initializes
   ├─ ChatbotComponent initializes
   │  ├─ Subscribes to ChatbotService.currentSessionId$
   │  ├─ Calls getSessions() via service
   │  └─ If sessions exist: loads first session's messages

2. USER CLICKS CHATBOT ICON
   ├─ toggleChat() called
   ├─ isOpen = true
   └─ Widget renders, shows previous messages (if any)

3. USER TYPES "What are my upcoming meetings?"
   ├─ Component captures text in newMessage
   └─ User presses Send

4. COMPONENT: sendMessage()
   ├─ Validate message not empty
   ├─ Add { role: 'user', content } to local messages array
   ├─ Clear newMessage input
   ├─ Add { role: 'model', content: 'Thinking...' } placeholder
   ├─ Set isLoading = true
   └─ Call ChatbotService.sendMessage(text, sessionId)

5. SERVICE: sendMessage()
   ├─ Get Bearer token from AuthService
   ├─ Set Authorization header
   └─ POST to http://localhost:3003/chatbot/message

6. BACKEND: POST /chatbot/message
   ├─ Middleware: requireAuth validates token → sets req.user
   ├─ Controller: sendMessage() starts
   │  ├─ If no sessionId: 
   │  │  ├─ Create new chatbot_sessions row
   │  │  └─ Insert user message
   │  ├─ If sessionId exists:
   │  │  ├─ Insert user message
   │  │  └─ Fetch previous history
   │  ├─ Update session timestamp (async)
   │  └─ Call generateChatResponse()
   │
   ├─ SERVICE: generateChatResponse()
   │  ├─ Fetch context (requests, meetings, participations)
   │  ├─ Build system prompt with role-specific instructions
   │  ├─ Format message history (last 8 messages)
   │  ├─ Call Groq API
   │  │  └─ Send: [system, ...history, user message]
   │  └─ Return: "Your upcoming meetings are: [list from Groq]"
   │
   ├─ INSERT AI message to chatbot_messages
   ├─ Return JSON:
   │  {
   │    sessionId: "abc123",
   │    message: { id, session_id, role: 'model', content: "Your meetings..." }
   │  }

7. FRONTEND: Component receives response
   ├─ sessionId = response.sessionId
   ├─ Find "Thinking..." placeholder by index
   ├─ Replace with real AI message
   ├─ Set isLoading = false
   └─ Auto-scroll to bottom

8. USER SEES AI RESPONSE
   └─ Message displays: "Your upcoming meetings are: ..."

9. USER ASKS FOLLOW-UP: "What's the agenda?"
   ├─ Repeat steps 4-8
   ├─ Backend now has sessionId (from previous)
   ├─ Fetches previous history (all messages in session)
   ├─ Groq receives: [system, prev_user_msg, prev_ai_msg, new_user_msg]
   └─ Groq maintains context and responds contextually
```

### 1.4 Key Code Examples

**Frontend sending message**:
```typescript
async sendMessage() {
  if (!this.newMessage.trim() || this.isLoading) return;

  const userMsg = this.newMessage.trim();
  
  // Add user message to UI immediately
  this.messages.push({
    role: 'user',
    content: userMsg,
    created_at: new Date().toISOString()
  });

  this.newMessage = '';
  this.isLoading = true;

  // Add "Thinking..." placeholder
  this.messages.push({
    role: 'model',
    content: 'Thinking...',
    created_at: new Date().toISOString()
  });
  this.pendingResponseIndex = this.messages.length - 1;

  // Send to backend
  this.chatbotService.sendMessage(userMsg, this.sessionId).subscribe({
    next: (response) => {
      this.sessionId = response.sessionId;
      // Replace "Thinking..." with real response
      this.messages[this.pendingResponseIndex] = response.message;
      this.isLoading = false;
    },
    error: (err) => {
      // Show error message instead of AI response
      this.messages[this.pendingResponseIndex] = {
        role: 'model',
        content: '⚠️ Error: ' + err.message
      };
      this.isLoading = false;
    }
  });
}
```

**Backend handling existing session**:
```javascript
// For existing sessions, fetch both message insert & history in parallel
const [userMsgRes, historyRes] = await Promise.all([
  supabase
    .from('chatbot_messages')
    .insert([{ session_id: currentSessionId, role: 'user', content: message }])
    .select()
    .single(),
  supabase
    .from('chatbot_messages')
    .select('*')
    .eq('session_id', currentSessionId)
    .order('created_at', { ascending: true })
]);

// Filter out the newly inserted message to avoid duplication
const newMsgId = userMsgRes.data.id;
const previousHistory = historyRes.data.filter(h => h.id !== newMsgId);
```

**Groq system prompt with context**:
```javascript
const systemInstruction = `You are a helpful AI assistant for Mosofty.
Your goal is to answer questions about the platform and provide data summaries.

Role Context: ${user.role === 'manager' 
  ? "You are speaking to a Manager. Provide high-level insights..."
  : "You are speaking to an Employee. Focus on their personal tasks..."}

Current User: ${user.fullname} (${user.email})

Here is the current relevant context:
Recent Requests:
${summarizeRequests(recentRequests)}
Upcoming Meetings:
${summarizeMeetings(upcomingMeetings)}
`;
```

### 1.5 Failure Scenarios

**Scenario 1: Groq API Key Invalid**
```
1. User sends message
2. Backend calls generateChatResponse()
3. Groq service detects 401 "Invalid API Key"
4. Returns: "Sorry, AI assistant is disabled. Contact admin."
5. User sees friendly message instead of error crash
```

**Scenario 2: Groq API Timeout**
```
1. User sends message
2. Groq takes too long (>30s typically)
3. Request times out or throws error
4. Controller catches and returns 500 with message
5. Frontend shows: "⚠️ Could not process request"
```

**Scenario 3: User Not Authenticated**
```
1. User sends message without valid token
2. requireAuth middleware rejects (401)
3. Frontend service error caught
4. Component displays error in chat
```

---

## PART 2: NOTIFICATION SYSTEM WALKTHROUGH

### 2.1 What is the Notification System?
- **Purpose**: Notify users of important events (meeting invitations, task assignments, etc.) in real-time.
- **Storage**: `notifications` table in Supabase.
- **Delivery**: Real-time via Supabase Postgres Change subscriptions.
- **UI**: Dropdown widget in top header showing unread count and notification list.

### 2.2 Key Components

#### A. Frontend: NotificationDropdown Component
**File**: `src/app/shared/notification-dropdown/notification-dropdown.ts`

**Responsibilities**:
- Display notification bell icon with unread count badge
- Show dropdown list of notifications
- Allow user to accept/reject meeting invitations
- Allow marking notifications as read
- Close button to dismiss dropdown
- Show action buttons based on notification type

**Key State Variables**:
```typescript
notifications = signal<Notification[]>([])    // All notifications
unreadCount = signal<number>(0)                // Count of unread
isOpen = signal(false)                         // Dropdown open/closed
processing = signal<Record<string, boolean>>({}) // Per-notification loading state
```

**Key Methods**:
```typescript
toggleDropdown()                    // Open/close the dropdown
closeDropdown()                     // Close dropdown
loadNotifications(userId)           // Fetch from backend
markAsRead(notificationId)          // PATCH endpoint
acceptMeeting(meetingId, notifId)  // POST /meeting-requests/:id/accept
rejectMeeting(meetingId, notifId)  // POST /meeting-requests/:id/reject
```

**UI Structure**:
```
Bell Icon [Badge with unread count]
    ↓ (click)
┌─────────────────────────────┐
│ Notifications [X Close Btn] │ ← Header with close button
├─────────────────────────────┤
│ [Notification 1]            │
│ • Title                      │
│ • Message                    │
│ • Time                       │
│ [Accept] [Reject] buttons   │ ← Conditional on type
├─────────────────────────────┤
│ [Notification 2]            │
│ ...                         │
└─────────────────────────────┘
```

**Notification Types**:
```javascript
'meeting_invitation'          // Invite to meeting → [Accept] [Reject]
'instant_meeting_started'     // Instant meeting joined → [Join Now]
'meeting_accepted'            // Someone accepted invite → Read-only
'meeting_rejected'            // Someone rejected invite → Read-only
'meeting_updated'             // Meeting details changed → Read-only
'meeting_cancelled'           // Meeting cancelled → Read-only
```

#### B. Frontend: NotificationsService
**File**: `src/app/core/notifications.service.ts`

**Responsibilities**:
- HTTP layer to backend notification endpoints
- Realtime subscription to new notifications via Supabase Realtime
- Manage `notifications` and `unreadCount` signals
- Provide methods for marking read and accepting/rejecting meetings

**Key Methods**:
```typescript
loadNotifications(userId: string): Promise<{error}>
  → GET /notifications (from backend)
  → Sets notifications signal
  → Calls subscribeToRealtime()

private subscribeToRealtime(userId: string): void
  → Supabase channel: 'notifications_channel'
  → Listens to table: 'notifications'
  → Filter: employee_id=eq.${userId}
  → Events: INSERT, UPDATE
  → Updates signals when changes detected

markAsRead(notificationId: string): Promise<{error}>
  → PATCH /notifications/:id/read
  → Updates local signal

acceptMeeting(meetingId: string): Promise<{error}>
  → POST /meeting-requests/:id/accept
  → Backend updates meeting_participants.status = 'accepted'

rejectMeeting(meetingId: string): Promise<{error}>
  → POST /meeting-requests/:id/reject
  → Backend updates meeting_participants.status = 'rejected'

private updateUnreadCount(notifications): void
  → Counts notifications where is_read = false
  → Updates unreadCount signal
```

**Realtime Subscription Detail**:
```javascript
this.realtimeChannel = this.supabase
  .channel('notifications_channel')
  .on(
    'postgres_changes',
    {
      event: '*',              // All events (INSERT, UPDATE, DELETE)
      schema: 'public',
      table: 'notifications',
      filter: `employee_id=eq.${userId}`  // Only this user's notifications
    },
    (payload) => {
      // When new notification is INSERTed:
      if (payload.eventType === 'INSERT') {
        this.notifications.update(nots => [payload.new, ...nots]);
      }
      // When notification is UPDATEd (e.g., mark as read):
      if (payload.eventType === 'UPDATE') {
        this.notifications.update(nots => 
          nots.map(n => n.id === payload.new.id ? payload.new : n)
        );
      }
      this.updateUnreadCount(this.notifications());
    }
  )
  .subscribe();
```

#### C. Backend: Notifications Controller
**File**: `backend/src/controllers/notifications.controller.js`

**Endpoint 1**: `GET /notifications`
```javascript
1. Get user ID from req.user (from auth middleware)
2. Query: SELECT * FROM notifications 
          WHERE employee_id = req.user.id
          ORDER BY created_at DESC
3. Return JSON array of notifications
```

**Endpoint 2**: `PATCH /notifications/:id/read`
```javascript
1. Get notificationId from req.params.id
2. Get user ID from req.user
3. Update: UPDATE notifications 
           SET is_read = true
           WHERE id = :id AND employee_id = req.user.id
4. Double-check ownership (important for security!)
5. Return success message
```

#### D. Backend: How Notifications are Created

Notifications are inserted from **meetings.controller.js** when certain events happen.

**When is a notification created?**

```javascript
// 1. When creating a meeting with participants
async function createMeeting(req, res) {
  // ... insert meeting ...
  
  // Send notifications to participants (excluding creator)
  for (const employeeId of finalParticipantIds) {
    if (employeeId !== req.user.id) {
      await sendNotification(
        employeeId,
        'meeting_invitation',
        'New Meeting Invitation',
        `You have been invited to "${title}" on ${meeting_date} at ${start_time}.`,
        newMeeting.id  // related_meeting_id
      );
    }
  }
}

// 2. When user accepts meeting
async function acceptMeetingRequest(req, res) {
  // ... update meeting_participants.status = 'accepted' ...
  
  // Notify the meeting creator
  await sendNotification(
    meeting.created_by,
    'meeting_accepted',
    'Meeting Accepted',
    `${req.user.email} has accepted your invitation to "${meeting.title}".`,
    id
  );
}

// 3. When user rejects meeting
async function rejectMeetingRequest(req, res) {
  // ... update meeting_participants.status = 'rejected' ...
  
  // Notify the meeting creator
  await sendNotification(
    meeting.created_by,
    'meeting_rejected',
    'Meeting Rejected',
    `${req.user.email} has rejected your invitation to "${meeting.title}".`,
    id
  );
}

// Helper function that does the actual insert
async function sendNotification(employeeId, type, title, message, relatedMeetingId) {
  const { error } = await supabase.from('notifications').insert({
    employee_id: employeeId,
    type,
    title,
    message,
    related_meeting_id: relatedMeetingId,
    is_read: false
  });
  if (error) console.error('Failed to insert notification:', error);
}
```

### 2.3 Complete User Journey: Notifications

```
SCENARIO: Manager creates meeting with 2 employees (Alice, Bob)

1. MANAGER: POST /meetings
   ├─ Submits form with title, date, participants: [Alice, Bob]
   └─ Backend: createMeeting() called

2. BACKEND: createMeeting()
   ├─ INSERT meeting row to 'meetings' table
   ├─ INSERT 2 rows to meeting_participants:
   │  ├─ manager_id, status='accepted'
   │  └─ alice_id, status='pending'
   │  └─ bob_id, status='pending'
   │
   ├─ For each participant (Alice, Bob):
   │  └─ sendNotification(
   │       employee_id=alice_id,
   │       type='meeting_invitation',
   │       title='New Meeting Invitation',
   │       message='You have been invited to...',
   │       related_meeting_id=meeting_id
   │     )
   │     → Inserts 2 rows to 'notifications' table
   │
   └─ Return success to frontend

3. DATABASE: Notifications are now in 'notifications' table
   ├─ notification_1: employee_id=alice, is_read=false
   └─ notification_2: employee_id=bob, is_read=false

4. SUPABASE REALTIME: Postgres detects INSERT
   ├─ Publishes change to channel 'notifications_channel'
   └─ Only Alice and Bob receive (filter: employee_id=eq.${userId})

5. FRONTEND: Alice's browser (subscribed to realtime)
   ├─ Receives INSERT payload for notification_1
   ├─ NotificationsService.subscribeToRealtime() triggered
   ├─ this.notifications.update() prepends new notification
   ├─ this.updateUnreadCount() increments unreadCount
   │
   ├─ Bell icon updates:
   │  ├─ Badge shows "1" (unread count)
   │  └─ Component re-renders
   │
   └─ Alice sees bell badge light up in real-time!

6. ALICE CLICKS BELL ICON
   ├─ NotificationDropdown opens
   ├─ Shows list with her notification at top
   ├─ Title: "New Meeting Invitation"
   ├─ Message: "You have been invited to..."
   ├─ Buttons: [Accept] [Reject]
   └─ Timestamp: "just now"

7. ALICE CLICKS [Accept]
   ├─ Component: acceptMeeting(meetingId, notificationId)
   ├─ Set processing[notificationId] = true (button shows "Accepting...")
   │
   ├─ SERVICE: POST /meeting-requests/:id/accept
   │  └─ Header: Authorization: Bearer <token>
   │
   ├─ BACKEND: acceptMeetingRequest()
   │  ├─ UPDATE meeting_participants
   │  │  SET status = 'accepted'
   │  │  WHERE meeting_id = id AND employee_id = alice_id
   │  │
   │  ├─ Send notification to MANAGER (creator):
   │  │  └─ sendNotification(
   │  │       manager_id,
   │  │       'meeting_accepted',
   │  │       'Meeting Accepted',
   │  │       'alice@company.com has accepted your invitation...'
   │  │     )
   │  │
   │  └─ Return success: { message: 'Meeting accepted successfully' }
   │
   ├─ COMPONENT: Success received
   │  ├─ Set processing[notificationId] = false
   │  ├─ Call markAsRead(notificationId)
   │  │
   │  ├─ SERVICE: PATCH /notifications/:id/read
   │  │  ├─ Backend updates notification is_read = true
   │  │  └─ Returns success
   │  │
   │  ├─ Update local signal:
   │  │  └─ notification.is_read = true
   │  │
   │  └─ unreadCount decrements by 1
   │
   └─ UI Changes:
      ├─ Notification appearance changes (no longer highlighted as unread)
      ├─ Bell badge updates: "0" (no more unread)
      └─ Button text changes back from "Accepting..." to "Accept"

8. REALTIME: Manager receives notification
   ├─ Manager's browser (subscribed to realtime)
   ├─ Receives INSERT for new notification
   ├─ His bell badge updates to show "1 new"
   ├─ He clicks bell and sees:
   │  └─ "Meeting Accepted"
   │     "alice@company.com has accepted your invitation to [meeting]"
   └─ Notification appears in real-time (no page refresh needed!)

9. BOB MEANWHILE
   ├─ Also received the meeting invitation
   ├─ Saw bell update in real-time
   ├─ Clicked [Reject]
   ├─ Backend sent rejection notification to Manager
   └─ Manager sees both accept and reject notifications
```

### 2.4 Database Diagram

```
┌──────────────────────┐
│   profiles           │
├──────────────────────┤
│ id (PK)              │
│ email                │
│ fullname             │
│ role                 │
└──────────────────────┘
         ▲
         │
    references
         │
┌──────────────────────────────────┐
│   notifications                  │
├──────────────────────────────────┤
│ id (PK)                          │
│ employee_id (FK → profiles.id)   │ ◄─── Identifies recipient
│ type (enum)                      │
│ title                            │
│ message                          │
│ related_meeting_id (FK optional) │
│ is_read (boolean, default false) │
│ created_at                       │
└──────────────────────────────────┘

RLS Policy:
  SELECT: WHERE employee_id = auth.uid()
  UPDATE: WHERE employee_id = auth.uid()
  INSERT: Allow (service role only)
  
This means:
  - Users can only see/modify THEIR OWN notifications
  - Backend (service role) inserts notifications for users
```

### 2.5 Realtime Architecture

```
┌─────────────────────────────────────────────────────────┐
│           Supabase Postgres Database                    │
│  ┌───────────────────────────────────────────────────┐  │
│  │   notifications table                             │  │
│  │   (Realtime publication enabled)                  │  │
│  └───────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
                       ▲
                       │
                   Postgres
                   publishes
                   changes
                       │
┌──────────────────────┴──────────────────────┐
│     Supabase Realtime Server                │
│  (Relays changes to subscribed clients)     │
└──────────────────────┬──────────────────────┘
                       │
        Broadcasts to subscribed channels:
        'notifications_channel' with filter
                       │
        ┌──────────────┼──────────────┐
        ▼              ▼              ▼
  Alice's Browser  Bob's Browser  Manager's Browser
  (subscribed to   (subscribed to  (subscribed to
   employee_id=    employee_id=    employee_id=
   alice)          bob)            manager)
        │              │              │
  Receives updates  Receives updates  Receives updates
  about HER         about HIS         about HIS
  notifications     notifications     notifications
```

### 2.6 Key Code Examples

**NotificationsService subscribing to realtime**:
```typescript
private subscribeToRealtime(userId: string) {
  if (this.realtimeChannel) {
    this.realtimeChannel.unsubscribe();
  }
  
  // Set up listener for this user's notifications
  this.realtimeChannel = this.supabase
    .channel('notifications_channel')
    .on(
      'postgres_changes',
      {
        event: '*',                        // All event types
        schema: 'public',
        table: 'notifications',
        filter: `employee_id=eq.${userId}`  // Only this user
      },
      (payload) => {
        // New notification arrived in real-time!
        if (payload.eventType === 'INSERT') {
          const newNotif = payload.new as Notification;
          // Add to top of list
          this.notifications.update(nots => [newNotif, ...nots]);
          this.updateUnreadCount(this.notifications());
        } 
        // Notification was updated (e.g., marked as read)
        else if (payload.eventType === 'UPDATE') {
          const updated = payload.new as Notification;
          // Replace in list
          this.notifications.update(nots => 
            nots.map(n => n.id === updated.id ? updated : n)
          );
          this.updateUnreadCount(this.notifications());
        }
      }
    )
    .subscribe();
}
```

**Component accepting meeting**:
```typescript
async acceptMeeting(meetingId: string | null, notificationId: string) {
  if (!meetingId) return;
  
  // Show loading state
  this.processing.update(p => ({ ...p, [notificationId]: true }));
  
  // Call backend
  const res = await this.notificationsService.acceptMeeting(meetingId);
  
  if (res.error) {
    console.error('Failed to accept meeting', res.error);
    // Stop loading
    this.processing.update(p => ({ ...p, [notificationId]: false }));
    return;
  }
  
  // Mark the invitation notification as read
  await this.markAsRead(notificationId);
  
  // Stop loading
  this.processing.update(p => ({ ...p, [notificationId]: false }));
}
```

**Backend sending notification helper**:
```javascript
async function sendNotification(
  employeeId,
  type,
  title,
  message,
  relatedMeetingId = null
) {
  const { error } = await supabase.from('notifications').insert({
    employee_id: employeeId,          // Who receives it
    type,                             // meeting_invitation, meeting_accepted, etc.
    title,                            // Display title
    message,                          // Display message
    related_meeting_id: relatedMeetingId,  // Link to meeting
    is_read: false                    // Mark as unread
  });

  if (error) {
    console.error('Failed to insert notification:', error);
  }
}
```

---

## PART 3: DATA FLOW DIAGRAMS

### 3.1 Chatbot Complete Flow

```
USER SENDS MESSAGE
        │
        ▼
┌───────────────────────────────────┐
│ ChatbotComponent.sendMessage()   │
│ • Add user message to UI         │
│ • Show "Thinking..." placeholder │
│ • Set isLoading = true           │
└───────────────────────────────────┘
        │
        ├─→ HTTP POST /chatbot/message
        │    Headers: Authorization: Bearer <token>
        │    Body: { message, sessionId }
        │
        ▼
┌───────────────────────────────────────────┐
│ Backend: POST /chatbot/message            │
│ 1. Middleware: requireAuth validates token│
│ 2. If no sessionId:                       │
│    • CREATE chatbot_sessions row          │
│    • INSERT user message                  │
│ 3. If sessionId exists:                   │
│    • INSERT user message                  │
│    • FETCH previous messages for context  │
│ 4. Call generateChatResponse()            │
│ 5. INSERT AI response message             │
│ 6. Return { sessionId, message }          │
└───────────────────────────────────────────┘
        │
        ├─→ In generateChatResponse():
        │    • FETCH user's recent requests
        │    • FETCH user's upcoming meetings
        │    • Build system prompt with context
        │    • Format message history (last 8)
        │    • Call Groq API
        │    • Return AI text
        │
        ▼
┌───────────────────────────────────┐
│ Frontend Receives Response        │
│ • Replace "Thinking..." with real │
│ • Update sessionId                │
│ • Set isLoading = false           │
│ • Auto-scroll to message          │
└───────────────────────────────────┘
        │
        ▼
USER SEES AI RESPONSE
```

### 3.2 Notification Creation & Delivery Flow

```
MANAGER CREATES MEETING WITH PARTICIPANTS
        │
        ├─→ POST /meetings
        │
        ▼
┌─────────────────────────────────┐
│ Backend: createMeeting()        │
│ • INSERT meeting row            │
│ • INSERT meeting_participants   │
│ • For each participant:         │
│   sendNotification(...)         │
│   → INSERT to notifications     │
└─────────────────────────────────┘
        │
        ▼
NOTIFICATIONS TABLE RECEIVES INSERTS
        │
        ▼ (Postgres publication)
┌─────────────────────────────────┐
│ Supabase Realtime Server        │
│ Detects INSERT events           │
│ Publishes to subscribed clients │
└─────────────────────────────────┘
        │
        ├──→ Alice's browser (subscribed)
        │    └─→ NotificationsService.subscribeToRealtime()
        │        └─→ Triggered by INSERT event
        │            • Update notifications signal
        │            • Increment unreadCount
        │            • UI re-renders: badge shows "1"
        │
        └──→ Bob's browser (subscribed)
             └─→ Same as Alice
```

### 3.3 Accept/Reject Meeting Flow

```
USER CLICKS [Accept] BUTTON
        │
        ▼
┌─────────────────────────────────────┐
│ Component: acceptMeeting()          │
│ • Set processing[notifId] = true    │
│ • Call service.acceptMeeting()      │
└─────────────────────────────────────┘
        │
        ├─→ POST /meeting-requests/:id/accept
        │    Headers: Authorization: Bearer <token>
        │
        ▼
┌──────────────────────────────────────────┐
│ Backend: acceptMeetingRequest()          │
│ 1. requireAuth validates token           │
│ 2. UPDATE meeting_participants:          │
│    SET status = 'accepted'               │
│ 3. sendNotification(creator, ...)        │
│    → INSERT to creator's notifications   │
│ 4. Return success                        │
└──────────────────────────────────────────┘
        │
        ▼ (Realtime)
CREATOR'S BROWSER RECEIVES NOTIFICATION INSERT
        │
        ▼
MANAGER SEES NEW NOTIFICATION: "Alice accepted"
```

---

## PART 4: CODE INTEGRATION POINTS

### 4.1 How Chatbot & Notifications Work Together

**Scenario**: Chatbot asks about meetings, then user gets an invite notification

```
1. User chats with bot: "Show me my meetings"
   → Bot fetches context from DB
   → Shows upcoming meetings
   
2. Another user creates meeting with first user
   → Meeting inserted to DB
   → Notification inserted for first user
   
3. First user's notification dropdown updates in real-time
   → Bell badge shows new unread count
   → User sees new meeting invitation
   
4. User can then:
   a. Accept/reject from notification dropdown
   b. Ask chatbot: "Did anyone respond to my meeting?"
      → Chatbot checks meeting_participants.status
      → Responds with acceptance/rejection statuses
```

### 4.2 Key Endpoints Reference

**Chatbot Endpoints**:
- `GET /chatbot/sessions` — List all sessions for user
- `GET /chatbot/sessions/:sessionId/messages` — Get messages in session
- `POST /chatbot/message` — Send message, get AI response

**Notification Endpoints**:
- `GET /notifications` — List all notifications for user
- `PATCH /notifications/:id/read` — Mark notification as read
- `POST /meeting-requests/:id/accept` — Accept meeting invite
- `POST /meeting-requests/:id/reject` — Reject meeting invite

### 4.3 Authentication Flow

**Both systems use the same auth pattern**:

```
1. Frontend: User logs in
   → AuthService calls Supabase Auth
   → Session stored in localStorage
   
2. Frontend: Want to call backend API
   → Service gets token: await authService.getAccessToken()
   → Headers: Authorization: Bearer <token>
   
3. Backend: Middleware validates
   → requireAuth middleware:
     • Extracts token from header
     • Validates via Supabase
     • Sets req.user = decoded user
   
4. Backend: Use req.user in controllers
   → Ensures all operations are by authenticated user
   → Supabase RLS ensures data isolation
```

### 4.4 Database Security (RLS Policies)

**Notifications RLS**:
```sql
-- Users can only SELECT their own notifications
CREATE POLICY "notifications_select_policy"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (employee_id = auth.uid());

-- Users can only UPDATE their own notifications
CREATE POLICY "notifications_update_policy"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (employee_id = auth.uid());

-- Backend (service role) can INSERT any notification
CREATE POLICY "notifications_insert_policy"
  ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (true);
```

**Chatbot Tables RLS** (similar pattern):
```sql
-- Users can SELECT only their own sessions/messages
-- Service role can insert on behalf of users
```

---

## PART 5: FAILURE HANDLING & EDGE CASES

### 5.1 Chatbot Edge Cases

| Scenario | Handling |
|----------|----------|
| Groq API key invalid | Return friendly message: "AI assistant disabled. Contact admin." |
| Groq API timeout | Throw error, UI shows error message in chat |
| User not authenticated | requireAuth returns 401, frontend catches and shows error |
| Empty message sent | Frontend validation: trim() check, button disabled if empty |
| Session ID null on first message | Backend creates new session and inserts message |
| History query fails | Log warning, continue without context (graceful degradation) |

### 5.2 Notification Edge Cases

| Scenario | Handling |
|----------|----------|
| Notification insert fails | Backend logs error, user doesn't see notification (missing feature not crash) |
| Realtime disconnection | Supabase automatically reconnects, resync on next poll |
| Double-click accept button | `processing` signal prevents double submit (button disabled) |
| Mark as read fails | Rollback local UI change, show error |
| Notification for deleted meeting | Cascading delete removes notification (foreign key) |

---

## STUDY GUIDE SUMMARY

**Chatbot System Summary**:
- User sends message → Component adds to UI
- HTTP POST to backend with Bearer token
- Backend creates/reuses session, calls Groq with context
- Groq returns text, backend persists message, returns to frontend
- Component replaces "Thinking..." with real response
- Conversation history persists across sessions via DB

**Notification System Summary**:
- Backend inserts notification to DB when event occurs
- Supabase Realtime publishes INSERT/UPDATE to subscribed clients
- Frontend's realtime subscription updates signal in real-time
- Bell badge updates immediately (no page refresh)
- User clicks dropdown to see notifications
- Accept/Reject buttons send HTTP POST to backend
- Backend updates meeting_participants status, sends back confirmation
- Frontend marks notification as read locally and via backend

**Key Architectural Patterns**:
1. Services encapsulate HTTP and state management
2. Realtime updates via Postgres publication (not polling)
3. Optimistic UI updates (show placeholder, replace with real data)
4. Bearer token authentication on every request
5. RLS policies enforce data isolation at DB layer
6. Error handling with fallback messages (not crashes)
