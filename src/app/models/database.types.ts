export type UserRole = 'manager' | 'employee' | 'admin';

export type TaskStatus = 'To Do' | 'In Progress' | 'Done';

export interface Profile {
  id: string;
  email: string;
  fullname: string;
  role: UserRole;
  phone?: string;
  profile_image?: string;
  created_at?: string;
}

export interface Project {
  id: string;
  name: string;
  description: string | null;
  created_by: string;
  created_at: string;
}

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  due_date: string | null;
  project_id: string | null;
  assigned_to: string;
  created_by: string;
  created_at: string;
}

export interface TaskWithRelations extends Task {
  assignee?: Pick<Profile, 'email' | 'fullname'>;
  project?: Pick<Project, 'name'> | null;
}

export type MeetingType = 'Online' | 'In-person';

export interface Meeting {
  id: string;
  title: string;
  description: string | null;
  meeting_date: string | null;
  start_time: string | null;
  end_time: string | null;
  meeting_type: MeetingType;
  meeting_mode: 'scheduled' | 'instant';
  status: string;
  meeting_link: string | null;
  created_by: string;
  created_at?: string;
}

export interface MeetingParticipant {
  id: string;
  meeting_id: string;
  employee_id: string;
  status: 'pending' | 'accepted' | 'rejected';
  employee?: Pick<Profile, 'email' | 'fullname' | 'id'>;
}

export interface MeetingWithRelations extends Meeting {
  participants?: MeetingParticipant[];
}

export type NotificationType = 'meeting_invitation' | 'meeting_accepted' | 'meeting_rejected' | 'instant_meeting_started' | 'scheduled_meeting_reminder' | 'meeting_updated' | 'meeting_cancelled';

export interface CalendarNote {
  id: string;
  user_id: string;
  note_date: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface Notification {
  id: string;
  employee_id: string;
  type: NotificationType;
  title: string;
  message: string;
  related_meeting_id: string | null;
  is_read: boolean;
  created_at: string;
}

export interface Attendance {
  id: string;
  employee_id: string;
  check_in: string;
  check_out: string | null;
  work_hours: number | null;
  attendance_date: string;
}
