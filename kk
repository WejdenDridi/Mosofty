# Mosofty: Full Reverse-Engineering Analysis & Technical Documentation

This document provides a complete technical analysis and reverse-engineering breakdown of **Mosofty**, an internal enterprise project and meeting management platform. It includes architectural descriptions, database schemas, frontend state-management designs, backend endpoints, user workflows, UML diagrams, and specific internship defense preparation questions.

---

## 1. Project Overview

### Purpose of the Application
**Mosofty** is a role-based, real-time Internal Management System (IMS) designed to streamline project tracking, task delegation, meeting organization, employee attendance, and AI-driven workflow assistance within a single digital workspace. It seeks to bridge the gap between static task-tracking sheets and separate web-conferencing software by integrating the two directly.

### Main Business Objectives
*   **Centralized Task Tracking**: Eliminate email-based task assignment. Provide managers a unified interface to track progress and employees a clear dashboard of what they need to accomplish.
*   **Automated Scheduling and Synchronization**: Standardize company calendar syncs by integrating directly with the Google Calendar API and Google Meet to auto-generate conferencing entries.
*   **Auditing and Compliance**: Enable daily attendance auditing (check-in/check-out tracking with exact duration logic).
*   **Role-Based Segregation**: Securely separate management privileges (creating projects, deleting tasks, reviewing team stats) from employee actions (updating task status, signing in/out).
*   **Contextual Assistance**: Provide an AI-enabled assistant that understands the logged-in user's role, recent task board, and upcoming meeting calendar to answer operational questions.

### User Roles and Permissions

| Role | Permissions & Operations |
| :--- | :--- |
| **Manager** | Full CRUD on projects; full CRUD on tasks; view all employee profiles; schedule and manage all meetings; view global dashboard statistics (e.g., project completion percentages); read all chatbot histories; view system settings (Google OAuth). |
| **Employee** | Read assigned projects; view assigned tasks; modify task status (`To Do` $\rightarrow$ `In Progress` $\rightarrow$ `Done`); check in/check out for attendance; view personal upcoming/past meetings; accept or reject meeting invitations; message the operational AI chatbot. |

---

## 2. Technology Stack

Mosofty is built using a modern decoupled architecture consisting of an Angular single-page application (SPA), a lightweight Express API gateway, and a Supabase backend-as-a-service.

```mermaid
graph TD
    A[Angular 17+ SPA] <-->|HTTP REST / WebRTC| B[Node.js Express API]
    A <-->|Direct Database Client / Realtime Websocket| C[Supabase BaaS]
    B <-->|Server-to-Server Admin API| C
    B <-->|OAuth2 / Calendar v3 REST API| D[Google Cloud API / Google Meet]
    B <-->|Chat Completions SDK| E[Groq API Llama 3.1 8B]
```

### Frontend Technologies
*   **Core Framework**: **Angular 17+** (using Standalone Components, Reactive Forms, and the modern **Signals API** for state management).
*   **Styling**: Vanilla CSS utilizing customized custom variables (`--bg`, `--surface`, `--accent`) to render a dark-themed glassmorphic aesthetic.
*   **Networking**: Angular `HttpClient` for API interaction and `@supabase/supabase-js` for raw client-side read/write bindings.
*   **WebRTC**: HTML5 `MediaStream` APIs for video and microphone hardware previews.

### Backend Technologies
*   **Core Engine**: **Node.js** with **Express** (written in ES Modules format).
*   **Security & Gatekeeping**: `cors` for cross-origin configuration, `express-rate-limit` to prevent brute-force attacks on sensitive endpoints.
*   **Integration Utilities**: `@supabase/supabase-js` for database synchronization (configured with administrative keys bypassing RLS).

### Database Technologies
*   **Database Engine**: **PostgreSQL** hosted via **Supabase**.
*   **Security Layer**: PostgreSQL **Row Level Security (RLS)** ensuring that data remains protected at the engine level even if clients make direct connections.
*   **Realtime Communication**: Supabase PostgreSQL replication channels (using WebSocket protocols) to push immediate database updates to the client.

### External Services & APIs
*   **Google Cloud Platform**:
    *   **OAuth 2.0**: To authenticate company managers and store long-lived `google_refresh_token` credentials.
    *   **Google Calendar API (v3)**: To insert, update, and delete calendar events.
    *   **Google Meet**: Embedded to generate video conference entries on the fly.
*   **Groq SDK**:
    *   **Llama-3.1-8b-instant**: To generate fast, low-latency, context-aware AI chatbot responses based on the employee's exact workspace context.

---

## 3. Project Structure Analysis

The project layout separates client UI views from backend infrastructure, dividing operations between client-side rendering (CSR) and server-side processing.

### Repository Folders and Responsibilities

```
Mosofty/
│
├── .agents/                          # Agent skill profiles and execution logs
├── .angular/                         # Local Angular builder cache
├── angular.json                      # Workspace configuration for Angular CLI
├── package.json                      # Root client package specifications
├── tsconfig.json                     # TypeScript compiler root configs
│
├── supabase/
│   └── schema.sql                    # Main PostgreSQL schemas, index models, and RLS definitions
│
├── backend/                          # Express.js REST API Server
│   ├── .env.example                  # Template variables for client secrets
│   ├── package.json                  # Backend library dependencies (Groq, Express, Google APIs)
│   └── src/
│       ├── index.js                  # App bootstrap, CORS setup, port bindings, and route endpoints
│       ├── config/
│       │   ├── google.js             # OAuth2Client setup & refresh token loader
│       │   └── supabase.js           # Supabase service role client bootstrap
│       ├── controllers/
│       │   ├── auth.controller.js    # OTP reset verification handlers
│       │   ├── chatbot.controller.js # AI message dispatchers & context wrappers
│       │   ├── meetings.controller.js# Meeting life-cycle & Google Meet sync managers
│       │   └── notifications.controller.js # Notification statuses
│       ├── middlewares/
│       │   └── auth.middleware.js    # JWT decrypters & role injectors (requireAuth, requireManager)
│       └── services/
│           ├── google-calendar.service.js # Google Calendar Event mappings (v3 API wrapper)
│           └── groq.service.js       # Contextual prompt construction & Llama-3.1 AI generator
│
└── src/                              # Angular Frontend Code
    ├── index.html                    # Root index entry page
    ├── main.ts                       # Angular application bootstrapping entrypoint
    ├── styles.css                    # Design system colors, fonts, scrollbars, and global grid layouts
    └── app/
        ├── app.config.ts             # Application routing & interceptor configurations
        ├── app.html                  # Global UI shell (contains routing tags and the floating AI chatbot)
        ├── app.ts                    # Core App module
        │
        ├── core/                     # Singletons and services for data pipelines
        │   ├── attendance.service.ts # Checks in/out and computes working durations
        │   ├── auth.service.ts       # Manages Supabase sessions & retrieves user profiles
        │   ├── chatbot.service.ts    # Bridges frontend UI chat messages to the Express API
        │   ├── meetings.service.ts   # Connects meeting component CRUD to backend
        │   ├── notifications.service.ts # Controls system notifications and PostgreSQL realtime channels
        │   ├── supabase.service.ts   # Instantiates client-side Supabase connection
        │   ├── task.service.ts       # Direct Supabase bindings for listing tasks and projects
        │   └── guards/
        │       ├── auth.guard.ts     # Redirects anonymous users to /login
        │       ├── guest.guard.ts    # Protects login/register views from active sessions
        │       └── role.guard.ts     # Routes users based on 'manager' or 'employee' roles
        │
        ├── models/
        │   └── database.types.ts     # Strong TypeScript mappings representing database objects
        │
        ├── pages/                    # Routed components representing views
        │   ├── auth-callback/        # Handles OAuth callbacks
        │   ├── forgot-password/      # Initiates password recovery OTP emails
        │   ├── login/                # Form validation, signing in, routing
        │   ├── register/             # Form validation, signs up default employees
        │   ├── reset-password/       # Submits OTP reset values to backend
        │   ├── verify-otp/           # Standard 6-digit confirmation code verification
        │   ├── manager-dashboard/    # Manager-exclusive project and task boards
        │   ├── employee/             # Shell dashboard containing sidebar, header, and child views
        │   └── meeting-room/         # HTML5 WebRTC hardware check and live call room
        │
        └── shared/                   # Custom UI components imported on multiple screens
            ├── chatbot/              # Global floating chatbot panel
            ├── meetings/             # Shared schedules board (available to employees & managers)
            └── notification-dropdown/# Real-time notification lists with action triggers
```

### Architectural Patterns

Mosofty implements a **Decoupled Client-Server Architecture** alongside a **Service-Oriented Design**:
1.  **Frontend Layout Shell Pattern**: Layout views (like `EmployeeShellComponent`) serve as navigation wrappers. Sub-views load dynamically in `<router-outlet>` placeholders, separating navigation code from page state.
2.  **Angular Signals State Management**: The application uses Signals (`signal`, `computed`) to achieve clean, reactive rendering without the overhead of heavy third-party stores. Signals emit state changes immediately across the components (e.g. `unreadCount` re-computes dynamically as the `notifications` array updates).
3.  **Controller-Service Layering (Backend)**: Express separates request handling (`controllers/`) from business logic and external APIs (`services/`).
4.  **Bypassing Row-Level Security (RLS) via Middleware**: While the Angular client binds directly to Supabase for quick reads (controlled by strict PostgreSQL RLS policies), complex integrations (like Google Calendar synchronizations) are proxied through the Express backend. The backend uses the administrative `SUPABASE_SERVICE_ROLE_KEY` to bypass client limitations, wrapping database actions in structured routes.

---

## 4. Database Analysis

The PostgreSQL database schemas define the relationships between tasks, projects, meetings, notifications, and user logs.

### Entity Relationship Diagram (ERD) Representation

```
+------------------+          +-------------------+          +------------------+
|     profiles     |1        N|     projects      |1        N|      tasks       |
|------------------|----------|-------------------|----------|------------------|
| id (uuid) (PK)   |          | id (uuid) (PK)    |          | id (uuid) (PK)   |
| email (text)     |          | name (text)       |          | title (text)     |
| fullname (text)  |          | description (text)|          | description (text)|
| role (text)      |          | created_by (FK)   |          | status (text)    |
+------------------+          +-------------------+          | due_date (date)  |
       |1                                                    | project_id (FK)  |
       |                                                     | assigned_to (FK) |
       |1                                                    | created_by (FK)  |
+------------------+                                         +------------------+
|    attendance    |                                                  |
|------------------|                                                  |N
| id (uuid) (PK)   |                                                  |
| employee_id (FK) |                                                  |
| check_in (tz)    |                                                  |
| check_out (tz)   |                                                  |
| work_hours (num) |                                                  |
| att_date (date)  |                                                  |
+------------------+                                                  |
                                                                      |
+--------------------------+          +------------------+            |
|   meeting_participants   |N        1|     meetings     |1           |
|--------------------------|----------|------------------|------------+
| id (uuid) (PK)           |          | id (uuid) (PK)   |
| meeting_id (uuid) (FK)   |          | title (text)     |
| employee_id (uuid) (FK)  |          | description(text)|
| status (text)            |          | meeting_date(date|
+--------------------------+          | start_time (time)|
                                      | end_time (time)  |
                                      | meeting_link(text|
                                      | google_evt_id(txt|
                                      | created_by (FK)  |
                                      +------------------+
                                               |1
                                               |
                                               |N
                                      +------------------+
                                      |  notifications   |
                                      |------------------|
                                      | id (uuid) (PK)   |
                                      | employee_id (FK) |
                                      | type (text)      |
                                      | title (text)     |
                                      | message (text)   |
                                      | is_read (bool)   |
                                      | related_meet(FK) |
                                      +------------------+
```

### Table Definitions and Schemas

#### 1. `public.profiles`
Represents the user records synced from the authentication core.
*   `id`: `uuid` (Primary Key, references `auth.users` on cascade delete)
*   `email`: `text` (Not Null)
*   `fullname`: `text` (Not Null)
*   `role`: `text` (Not Null, default `'employee'`, checked against `('manager', 'employee')`)

#### 2. `public.projects`
Represents project categories managed by managers.
*   `id`: `uuid` (Primary Key, default `gen_random_uuid()`)
*   `name`: `text` (Not Null)
*   `description`: `text` (Default `''`)
*   `created_by`: `uuid` (Foreign Key, references `public.profiles(id)`)
*   `created_at`: `timestamptz` (Default `now()`)

#### 3. `public.tasks`
Individual tasks assigned to employees.
*   `id`: `uuid` (Primary Key, default `gen_random_uuid()`)
*   `title`: `text` (Not Null)
*   `description`: `text` (Default `''`)
*   `status`: `text` (Default `'todo'`, checked against `('todo', 'in progress', 'done')`)
*   `due_date`: `date` (Nullable)
*   `project_id`: `uuid` (Foreign Key, references `public.projects(id)` on delete set null)
*   `assigned_to`: `uuid` (Foreign Key, references `public.profiles(id)`)
*   `created_by`: `uuid` (Foreign Key, references `public.profiles(id)`)
*   `created_at`: `timestamptz` (Default `now()`)

#### 4. `public.meetings`
Scheduled and instant conferencing entries.
*   `id`: `uuid` (Primary Key, default `gen_random_uuid()`)
*   `title`: `text` (Not Null)
*   `description`: `text` (Default `''`)
*   `meeting_date`: `date` (Nullable)
*   `start_time`: `time` (Nullable)
*   `end_time`: `time` (Nullable)
*   `meeting_type`: `text` (Default `'Online'`, checked against `('Online', 'In-person')`)
*   `meeting_mode`: `text` (Default `'scheduled'`, checked against `('scheduled', 'instant')`)
*   `status`: `text` (Default `'active'`)
*   `meeting_link`: `text` (Nullable, holds generated Google Meet link)
*   `google_event_id`: `text` (Nullable, references the synchronized calendar entity)
*   `created_by`: `uuid` (Foreign Key, references `public.profiles(id)` on delete cascade)
*   `created_at`: `timestamptz` (Default `now()`)

#### 5. `public.meeting_participants`
Join table connecting employees to meetings.
*   `id`: `uuid` (Primary Key, default `gen_random_uuid()`)
*   `meeting_id`: `uuid` (Foreign Key, references `public.meetings(id)` on delete cascade)
*   `employee_id`: `uuid` (Foreign Key, references `public.profiles(id)` on delete cascade)
*   `status`: `text` (Default `'pending'`, checked against `('pending', 'accepted', 'rejected')`)
*   `created_at`: `timestamptz` (Default `now()`)
*   *Constraints*: Unique composite constraint on (`meeting_id`, `employee_id`)

#### 6. `public.notifications`
Tracks user notifications.
*   `id`: `uuid` (Primary Key, default `gen_random_uuid()`)
*   `employee_id`: `uuid` (Foreign Key, references `public.profiles(id)` on delete cascade)
*   `type`: `text` (Not Null)
*   `title`: `text` (Not Null)
*   `message`: `text` (Not Null)
*   `related_meeting_id`: `uuid` (Foreign Key, references `public.meetings(id)` on delete cascade)
*   `is_read`: `boolean` (Default `false`)
*   `created_at`: `timestamptz` (Default `now()`)

#### 7. `public.attendance`
Daily attendance tracking.
*   `id`: `uuid` (Primary Key, default `gen_random_uuid()`)
*   `employee_id`: `uuid` (Foreign Key, references `public.profiles(id)` on delete cascade)
*   `attendance_date`: `date` (Not Null)
*   `check_in`: `timestamptz` (Not Null)
*   `check_out`: `timestamptz` (Nullable)
*   `work_hours`: `numeric` (Nullable, stores total hours worked)

#### 8. `public.chatbot_sessions` & `chatbot_messages`
Chat history for the AI assistant.
*   **Sessions**: `id` (PK), `user_id` (FK), `created_at`, `updated_at`
*   **Messages**: `id` (PK), `session_id` (FK), `role` (`'user'` | `'model'`), `content`, `created_at`

---

## 5. Backend Analysis

The backend operates as an Express.js API gateway, handles integrations, and provides database wrappers.

### Services, Controllers, and Repositories

```
+-----------------------------------------------------------------------------------+
|                              Express Entry (index.js)                             |
+-----------------------------------------------------------------------------------+
                                          |
                   +----------------------+----------------------+
                   | (Routing Match)                             | (Routing Match)
                   v                                             v
+------------------------------------+         +------------------------------------+
|  meetings.controller (Controller)  |         |  chatbot.controller (Controller)   |
+------------------------------------+         +------------------------------------+
                   |                                             |
    +--------------+--------------+                              v
    | (External Integration)      |                     +--------------------+
    v                             v                     | groq.service (AI)  |
+-----------------------+ +------------------+          +--------------------+
| google-calendar       | | Supabase Admin   |                   |
| service (Integration) | | Client           |                   | (Queries context)
+-----------------------+ +------------------+                   v
                                          +-----------------------------------------+
                                          |           Supabase DB Tables            |
                                          +-----------------------------------------+
```

1.  **google-calendar.service.js**: Wraps GCP calendar interactions, using formatting helpers to prepare JavaScript timestamps into the format required by Google Calendar.
2.  **groq.service.js**: Gathers context dynamically by running parallel Supabase queries (e.g. fetching recent meeting lists and project details for the active user). It combines these metrics with instructions to construct the context-aware prompt sent to the LLM.
3.  **meetings.controller.js**: Manages scheduled and instant meetings, triggers Google Meet API integrations, stores results in PostgreSQL, and generates user notifications.
4.  **chatbot.controller.js**: Coordinates chat message storage. To minimize response times, it updates session history timestamps asynchronously while requesting responses from Groq in parallel.

### Authentication & Authorization Logic
Mosofty enforces a token-based access system:
*   **Token Extraction**: The `requireAuth` middleware extracts JWTs from incoming HTTP `Authorization: Bearer <JWT>` headers.
*   **Token Verification**: The backend calls `supabase.auth.getUser(token)` to verify the signature. If the token is valid, it retrieves user attributes (such as `role` and `fullname`) from `public.profiles`.
*   **Role Enforcement**: The `requireManager` middleware blocks non-manager accounts at the gateway level, returning `403 Forbidden` for restricted paths.

### API Endpoints Catalog

| Method | Endpoint | Auth | Purpose | Payload |
| :--- | :--- | :--- | :--- | :--- |
| **GET** | `/health` | Public | Server health check | None |
| **GET** | `/auth/google` | Public | Starts Google OAuth consent flow | None |
| **GET** | `/auth/google/callback` | Public | Callback for OAuth, stores refresh tokens | Query: `code` |
| **POST**| `/auth/forgot-password` | Public | Rate-limited OTP password reset request | `{ email }` |
| **POST**| `/auth/reset-password` | Public | Verifies OTP and resets user password | `{ email, token, newPassword }` |
| **GET** | `/meetings` | Protected | Lists user-accessible meetings | None |
| **GET** | `/meetings/:id` | Protected | Gets details for a specific meeting | None |
| **POST**| `/meetings` | Protected | Schedules a new meeting (creates Meet event) | `{ title, description, meeting_date, start_time, end_time, meeting_type, participant_ids }` |
| **POST**| `/meetings/instant` | Protected | Creates an instant meeting room | `{ participant_ids }` |
| **PUT** | `/meetings/:id` | Protected | Edits meeting and updates Calendar event | `{ title, description, meeting_date, start_time, end_time, meeting_type, participant_ids }` |
| **DELETE**| `/meetings/:id` | Protected | Deletes meeting and removes Calendar event | None |
| **POST**| `/meeting-requests/:id/accept`| Protected | Accepts a meeting invitation | None |
| **POST**| `/meeting-requests/:id/reject`| Protected | Rejects a meeting invitation | None |
| **GET** | `/notifications` | Protected | Gets notifications for logged-in user | None |
| **PATCH**| `/notifications/:id/read` | Protected | Marks notification as read | None |
| **GET** | `/chatbot/sessions` | Protected | Lists user's chatbot sessions | None |
| **GET** | `/chatbot/sessions/:sessionId/messages`| Protected | Gets message history for a session | None |
| **POST**| `/chatbot/message` | Protected | Sends a message to the AI assistant | `{ message, sessionId }` |

---

## 6. Frontend Analysis

The Angular single-page application organizes views into layouts and monitors state dynamically using Signals.

### Application Routing Map

```
             [ Root / ]
                 |
         +-------+-------+
         | (Guest)       | (Auth & Role Guarded)
         v               v
  +--------------+  +-------------------------------------------------------------+
  |  /login      |  | /manager-dashboard (Manager View)                           |
  |  /register   |  +-------------------------------------------------------------+
  |  /verify-otp |  | /employee-dashboard (Employee Shell Router)                 |
  |  /reset-pass |  |    |-- /dashboard (Home Panel)                              |
  +--------------+  |    |-- /tasks (Task Board)                                  |
                    |    |-- /projects (Assigned Categories)                      |
                    |    |-- /meetings (Schedules Component)                      |
                    |    |-- /messages (Fallback mock chat)                       |
                    |    `-- /settings (Profile Adjustments)                      |
                    +-------------------------------------------------------------+
                    | /meetings/:id (Live HTML5 Video Room)                       |
                    +-------------------------------------------------------------+
```

### Component Architecture
Mosofty uses **Standalone Components**, importing modules directly instead of declaring them in a central `NgModule`.
*   **Routing Layout Shell**: The `EmployeeShellComponent` acts as a master layout. It provides a sidebar navigation menu and a top header containing search bars, greeting logs, and a real-time `NotificationDropdown`. Child routes render dynamically inside its `<router-outlet>`.
*   **Encapsulation**: Shared views (like `MeetingsComponent`) are structured to load in both employee shell routes and manager dashboard containers.
*   **Floating Widgets**: The `ChatbotComponent` is mounted globally in `app.html` (`<app-chatbot></app-chatbot>`), allowing users to toggle the floating panel without losing their active page state.

### State Management (Angular Signals)
Mosofty leverages Angular's native Signals API:
*   `sessionSignal = signal<Session | null>(null)`: Tracks active JWT credentials.
*   `profileSignal = signal<Profile | null>(null)`: Caches database metadata (role, fullname).
*   `meetingsSignal = signal<MeetingWithRelations[]>([]);`: Holds active scheduling data.
*   `notifications = signal<Notification[]>([]);`: Tracks incoming user alerts.
*   `unreadCount = computed(() => notifications().filter(n => !n.is_read).length)`: Derives unread notification counts automatically.

---

## 7. Complete User Workflows

### 1. Login & OTP Verification

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Angular as Angular App (Client)
    participant SupabaseAuth as Supabase Auth
    participant Db as Supabase Database

    User->>Angular: Enters credentials on /login
    Angular->>SupabaseAuth: signInWithPassword(email, password)
    alt Email Confirmation Required
        SupabaseAuth-->>Angular: Returns Session Required / Confirmation Pending
        Angular->>User: Redirects to /verify-otp?email=user@email.com
        User->>Angular: Inputs 6-digit OTP code
        Angular->>SupabaseAuth: verifyOtp(email, token, type='signup')
        SupabaseAuth-->>Angular: Validates OTP & returns session payload
    else Session Active
        SupabaseAuth-->>Angular: Returns session payload immediately
    end
    Angular->>Db: Queries public.profiles for profile (fullname, role)
    Db-->>Angular: Returns profile row
    Angular->>Angular: Sets profileSignal and sessionSignal
    Angular->>User: Routes to dashboard path (/manager-dashboard or /employee-dashboard)
```

### 2. Create a Scheduled Online Meeting

```mermaid
sequenceDiagram
    autonumber
    actor Manager
    participant Client as Angular Client
    participant API as Express API
    participant GCP as Google Calendar API
    participant Db as Supabase DB

    Manager->>Client: Inputs meeting info & invites employees
    Client->>API: HTTP POST /meetings (with Bearer JWT)
    API->>Db: Queries system_settings for 'google_refresh_token'
    Db-->>API: Returns token
    API->>GCP: Inserts Event into primary calendar with attendees (G Meet requested)
    GCP-->>API: Confirms entry & returns conference URI + event ID
    API->>Db: Inserts row into public.meetings
    API->>Db: Inserts participant rows (pending status)
    API->>Db: Inserts notifications for each invitee
    API-->>Client: Returns 201 Created (updates meetings list)
    Client->>Manager: Displays new scheduled meeting on timeline
```

### 3. Real-Time Notification & Meeting Actions

```mermaid
sequenceDiagram
    autonumber
    actor Invitee as Invited Employee
    participant Client as Invitee Client
    participant Db as Supabase DB
    participant API as Express API

    Db-->>Client: Real-time trigger: INSERT notification row
    Note over Client: Subscribed via websocket channel 'notifications_channel'
    Client->>Invitee: Updates unread count & shows alert dot
    Invitee->>Client: Opens dropdown & clicks "Accept"
    Client->>API: HTTP POST /meeting-requests/:id/accept (with JWT)
    API->>Db: Updates status in meeting_participants to 'accepted'
    API->>Db: Inserts notification for meeting creator
    API-->>Client: Returns HTTP 200 Success
    Client->>Invitee: Hides invitation actions and updates status to Accepted
```

### 4. Employee Daily Attendance check-in/out

```mermaid
sequenceDiagram
    autonumber
    actor Employee
    participant Client as Angular Client
    participant Db as Supabase DB

    Employee->>Client: Click "Check In" on dashboard
    Client->>Db: INSERT public.attendance (employee_id, today, check_in_time)
    Db-->>Client: Confirms insertion
    Client->>Employee: Updates UI status to Active (displays duration tracker)
    ... Later in the day ...
    Employee->>Client: Click "Check Out"
    Client->>Db: SELECT today's attendance row
    Db-->>Client: Returns row with check_in timestamp
    Client->>Client: Calculates duration: CheckOut - CheckIn (in hours)
    Client->>Db: UPDATE public.attendance (set check_out & work_hours)
    Db-->>Client: Confirms update
    Client->>Employee: Changes status to Checked Out (displays total hours worked)
```

### 5. Interactive AI Chatbot Workflow

```mermaid
sequenceDiagram
    autonumber
    actor Employee
    participant Client as Angular Client
    participant API as Express API
    participant Db as Supabase DB
    participant Groq as Groq AI API

    Employee->>Client: Types operational query & clicks Send
    Client->>API: HTTP POST /chatbot/message (message, sessionId)
    alt Session ID missing (New Session)
        API->>Db: Inserts new chatbot_session row
        API->>Db: Inserts user message row
    else Session ID exists (Active History)
        API->>Db: Inserts message & fetches history (run in parallel)
    end
    API->>Db: Fetch recent employee requests & upcoming meetings (context)
    Db-->>API: Returns context data
    API->>API: Builds system prompt with role instructions & database context
    API->>Groq: Requests chat completion (Llama 3.1 8B, context + message history)
    Groq-->>API: Returns response content
    API->>Db: Inserts model message row
    API-->>Client: Returns sessionId & AI message
    Client->>Employee: Displays AI response (scrolls view to bottom)
```

---

## 8. Development Process Reconstruction

This section reconstructs the probable development path based on feature dependencies.

```
[Phase 1: Database & RLS] ──> [Phase 2: Auth & OTP Engine] ──> [Phase 3: Core Dashboards]
                                                                        |
[Phase 5: AI & WebRTC] <── [Phase 4: Google Meet Integration] <─────────+
```

### Suggested Chronological Sprint Breakdown

#### Sprint 1: Database Foundation & Auth Core (Weeks 1-2)
*   **Backend Tasks**: Setup Supabase project, write `schema.sql`, configure table schemas (profiles, tasks, projects), and write functions/policies for Row Level Security (RLS).
*   **Frontend Tasks**: Setup Angular CLI, establish global design stylesheets, build routes, and create the `AuthService` using Supabase authentication.
*   **Milestone**: Sign up a new user, automatically trigger a `profiles` row insertion, and log in with JWT storage.

#### Sprint 2: OTP Verification & Dashboard Layouts (Weeks 3-4)
*   **Backend Tasks**: Implement custom reset routes using the Supabase Admin API. Set up `requireAuth` gateway routing checks.
*   **Frontend Tasks**: Create the `/verify-otp` view and build the role-protected dashboard views (`/manager-dashboard` and `/employee-dashboard`).
*   **Milestone**: Require a 6-digit OTP code confirmation upon signup before allowing access to user dashboards.

#### Sprint 3: Task & Project Boards (Weeks 5-6)
*   **Backend Tasks**: Apply RLS policies to profiles and tasks.
*   **Frontend Tasks**: Build task boards, task creation forms for managers, and status toggles for employees. Set up computed filters for task states.
*   **Milestone**: Managers can assign tasks to employees, and employees can transition tasks from `To Do` to `Done` in real time.

#### Sprint 4: Meeting Management & Google Meet Sync (Weeks 7-8)
*   **Backend Tasks**: Connect Express routes to the Google Calendar API. Add OAuth callback routes to save authorization codes in `system_settings`. Implement regular and instant meeting creation.
*   **Frontend Tasks**: Build the shared `MeetingsComponent` displaying scheduling timelines.
*   **Milestone**: Generating an online meeting automatically schedules it on Google Calendar and creates a Google Meet URL.

#### Sprint 5: Real-Time Notifications, Attendance & AI Chatbot (Weeks 9-10)
*   **Backend Tasks**: Set up the Groq AI service. Build context gathering queries and link notifications to database triggers.
*   **Frontend Tasks**: Implement client-side notifications subscribing to database updates. Build the floating chatbot panel and the WebRTC meeting room preview.
*   **Milestone**: Employees receive real-time notifications for meeting invites, can track attendance checks, and can consult the AI assistant for workspace help.

---

## 9. UML Documentation

### Use Case Diagram Description
*   **Actors**: `Manager`, `Employee`, `Supabase Auth System`, `Google Calendar System`, `Groq AI System`.
*   **Use Cases**:
    *   *Manager*: Create Projects, Assign Tasks, Delete Tasks, Schedule Online Meetings (includes Google Meet integration), View Team Progress, Configure Google OAuth.
    *   *Employee*: Register/Login via OTP, Check-in/Check-out for attendance, View Assigned Tasks, Update Task Status, Accept/Reject Meeting Invites, Join WebRTC Meeting Room, Chat with AI Assistant.

### Class Diagram Description
*   **Core Classes**:
    *   `AuthService`: Tracks active login sessions and profiles.
    *   `TaskService`: Connects task management views to the database.
    *   `MeetingsService`: Calls the backend API to handle meeting CRUD operations.
    *   `NotificationsService`: Listens for real-time notifications using WebSocket triggers.
    *   `AttendanceService`: Manages attendance logs and duration tracking.
    *   `ChatbotService`: Bridges user inputs to the Groq AI assistant.
*   **Controller Classes (Express)**:
    *   `MeetingsController`, `ChatbotController`, `AuthController`, `NotificationsController`.

### Sequence Diagram Descriptions
*(Detailed sequence flows are illustrated in Section 7 above, visualizing the system workflows).*

### Component Diagram Description
*   **Angular Frontend Application**:
    *   *Routing module*: Controls access using role guards.
    *   *Views/Pages Components*: Renders UI screens.
    *   *Shared Components*: Reusable components (e.g., `ChatbotComponent`, `MeetingsComponent`).
    *   *Core Service Singletons*: Handles data synchronization.
*   **Express API Server (Middleware Core)**:
    *   *Auth Gatekeeper*: Validates JWTs using Supabase client hooks.
    *   *Third-Party Connectors*: Google OAuth, Google Calendar, Groq SDK.
*   **Cloud Backend (Supabase Services)**:
    *   *PostgreSQL Engine*: Manages application data.
    *   *Auth Engine*: Handles user sessions and verification.
    *   *Realtime Engine*: Pushes data changes to clients.

---

## 10. Internship Defense Preparation (PFE Guidelines)

This section prepares you for questions commonly asked during a Graduation Thesis (Projet de Fin d'Études) defense.

```carousel
### 1. Role-Based Access Control (RBAC)
*   **Problem Solved**: Prevents employees from editing managers' configurations, deleting project tasks, or accessing system tokens.
*   **Design Rationale**: Applied at both the client and server levels. Angular guards block unauthorized UI access, while database RLS policies protect database records even if client-side security is bypassed.
*   **Alternative Solutions**: Role validation using custom JWT claims (e.g., Auth0). While effective, this approach increases configuration complexity compared to storing roles directly in the profiles table.
*   **Advantages**: Dual-layer security ensures data integrity.
*   **Limitations**: Changing a user's role requires manually updating database records.
<!-- slide -->
### 2. OTP Authentication
*   **Problem Solved**: Standard email links can get blocked by corporate security filters or spam scanners, preventing users from logging in.
*   **Design Rationale**: A 6-digit verification code sent to the user's inbox avoids spam filter issues and simplifies logins on mobile devices.
*   **Alternative Solutions**: Passwordless magic links or multi-factor authentication (MFA) apps. While secure, magic links suffer from the same spam filter issues, and MFA apps require additional setup.
*   **Advantages**: High delivery rates and standard user experience.
*   **Limitations**: Code validity is short (typically 15 minutes), requiring quick user input.
<!-- slide -->
### 3. Task Management Board
*   **Problem Solved**: Keeps task delegation and project progress visible without relying on manual status updates.
*   **Design Rationale**: A simple state model (`To Do` $\rightarrow$ `In Progress` $\rightarrow$ `Done`) provides a clear, real-time board view for managers.
*   **Alternative Solutions**: A full Kanban board library (e.g., Trello clone). While visually rich, a custom-built solution avoids heavy dependency weight.
*   **Advantages**: Lightweight, customized, and updates in real time.
*   **Limitations**: Lacks advanced features like drag-and-drop or dependencies between tasks.
<!-- slide -->
### 4. Meeting Scheduler & Google Calendar
*   **Problem Solved**: Automates scheduling and generates conferencing links without leaving the application.
*   **Design Rationale**: Integrating Google Calendar handles timezone differences and calendar invites, while generating Google Meet links simplifies video calls.
*   **Alternative Solutions**: Custom Jitsi or WebRTC video servers. While customizable, self-hosted video servers require high server bandwidth and maintenance.
*   **Advantages**: Reliable video infrastructure with automatic calendar updates.
*   **Limitations**: Requires users to authorize Google account access.
<!-- slide -->
### 5. Daily Attendance Logs
*   **Problem Solved**: Replaces manual sign-in sheets with automated tracking.
*   **Design Rationale**: Storing check-in and check-out timestamps directly in the database allows the system to compute exact work hours automatically.
*   **Alternative Solutions**: IP-address restrictions or biometric logs. While secure, these require specialized hardware or network configurations.
*   **Advantages**: Simple user experience and accurate time logs.
*   **Limitations**: Trust-based; does not prevent users from checking in remotely unless IP restrictions are added.
<!-- slide -->
### 6. Operational AI Chatbot
*   **Problem Solved**: Quickly answers user questions about their schedule, tasks, or platform features.
*   **Design Rationale**: Providing the LLM with database context (meetings, tasks) allows it to give relevant, context-aware answers.
*   **Alternative Solutions**: Custom keywords or search systems. While fast, search systems cannot summarize data or handle natural language queries.
*   **Advantages**: Fast, interactive assistance tailored to each user.
*   **Limitations**: LLM responses depend on API availability and can occasionally contain inaccuracies.
```
