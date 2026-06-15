-- Add missing columns to notifications table
-- This migration adds the 'type' and 'related_meeting_id' columns that are defined in schema.sql

ALTER TABLE public.notifications
ADD COLUMN IF NOT EXISTS type text NOT NULL DEFAULT 'notification';

ALTER TABLE public.notifications
ADD COLUMN IF NOT EXISTS related_meeting_id uuid REFERENCES public.meetings(id) ON DELETE CASCADE;

-- Add comment to table to help with identification
COMMENT ON TABLE public.notifications IS 'User notifications with optional meeting references';
COMMENT ON COLUMN public.notifications.type IS 'Notification type (e.g., meeting_invite, reminder)';
COMMENT ON COLUMN public.notifications.related_meeting_id IS 'Optional reference to related meeting';
