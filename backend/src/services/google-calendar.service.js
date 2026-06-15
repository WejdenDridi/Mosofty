import { google } from 'googleapis';
import { getGoogleAuthClient } from '../config/google.js';
import crypto from 'crypto';

function formatDateTime(dateStr, timeStr) {
  let formattedTime = timeStr;
  if (formattedTime.split(':').length === 2) {
    formattedTime += ':00';
  }
  return `${dateStr}T${formattedTime}`;
}

/**
 * Creates a Google Calendar Event and generates a Google Meet link.
 */
export async function createGoogleMeetEvent(meeting, participantEmails = []) {
  try {
    const authClient = await getGoogleAuthClient();
    const calendar = google.calendar({ version: 'v3', auth: authClient });

    const startDateTime = formatDateTime(meeting.meeting_date, meeting.start_time);
    const endDateTime = formatDateTime(meeting.meeting_date, meeting.end_time);

    const event = {
      summary: meeting.title,
      description: meeting.description || 'Internal Company Meeting',
      start: {
        dateTime: startDateTime,
        timeZone: 'UTC' // Standardize to UTC or your default zone
      },
      end: {
        dateTime: endDateTime,
        timeZone: 'UTC'
      },
      attendees: participantEmails.map(email => ({ email })),
      conferenceData: {
        createRequest: {
          requestId: crypto.randomUUID(),
          conferenceSolutionKey: {
            type: 'hangoutsMeet'
          }
        }
      }
    };

    const response = await calendar.events.insert({
      calendarId: 'primary',
      resource: event,
      conferenceDataVersion: 1
    });

    const googleEventId = response.data.id;
    // Extract the video meet link
    const meetEntryPoint = response.data.conferenceData?.entryPoints?.find(
      entry => entry.entryPointType === 'video'
    );
    const meetingLink = meetEntryPoint?.uri || response.data.htmlLink;

    return { googleEventId, meetingLink };
  } catch (err) {
    console.error('Error creating Google Calendar Event:', err);
    throw new Error('Google Calendar Integration failed: ' + err.message);
  }
}

/**
 * Updates an existing Google Calendar Event.
 */
export async function updateGoogleMeetEvent(googleEventId, meeting, participantEmails = []) {
  if (!googleEventId) return null;
  try {
    const authClient = await getGoogleAuthClient();
    const calendar = google.calendar({ version: 'v3', auth: authClient });

    const startDateTime = formatDateTime(meeting.meeting_date, meeting.start_time);
    const endDateTime = formatDateTime(meeting.meeting_date, meeting.end_time);

    const event = {
      summary: meeting.title,
      description: meeting.description || 'Internal Company Meeting',
      start: {
        dateTime: startDateTime,
        timeZone: 'UTC'
      },
      end: {
        dateTime: endDateTime,
        timeZone: 'UTC'
      },
      attendees: participantEmails.map(email => ({ email }))
    };

    const response = await calendar.events.patch({
      calendarId: 'primary',
      eventId: googleEventId,
      resource: event
    });

    return response.data;
  } catch (err) {
    console.error('Error updating Google Calendar Event:', err);
    // Log error but don't crash, to keep database operations smooth
    return null;
  }
}

/**
 * Deletes a Google Calendar Event.
 */
export async function deleteGoogleMeetEvent(googleEventId) {
  if (!googleEventId) return null;
  try {
    const authClient = await getGoogleAuthClient();
    const calendar = google.calendar({ version: 'v3', auth: authClient });

    await calendar.events.delete({
      calendarId: 'primary',
      eventId: googleEventId
    });

    return true;
  } catch (err) {
    console.error('Error deleting Google Calendar Event:', err);
    return null;
  }
}
