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
 * Uses conferenceData to automatically generate a Google Meet video conference.
 */
export async function createGoogleMeetEvent(meeting, participantEmails = []) {
  const requestId = crypto.randomUUID();
  console.log(`[GoogleCalendar] Creating Google Meet event for "${meeting.title}" with requestId: ${requestId}`);
  
  try {
    const authClient = await getGoogleAuthClient();
    if (!authClient || !authClient.credentials) {
      console.warn('[GoogleCalendar] WARNING: No valid Google OAuth credentials. Google Meet link generation may fail.');
    }
    
    const calendar = google.calendar({ version: 'v3', auth: authClient });

    const startDateTime = formatDateTime(meeting.meeting_date, meeting.start_time);
    const endDateTime = formatDateTime(meeting.meeting_date, meeting.end_time);

    console.log(`[GoogleCalendar] Meeting times: ${startDateTime} to ${endDateTime}`);
    console.log(`[GoogleCalendar] Attendees count: ${participantEmails.length}`);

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
      attendees: participantEmails.map(email => ({ email, responseStatus: 'needsAction' })),
      conferenceData: {
        createRequest: {
          requestId: requestId,
          conferenceSolutionKey: {
            type: 'hangoutsMeet'
          }
        }
      }
    };

    console.log('[GoogleCalendar] Sending request to Google Calendar API...');
    const response = await calendar.events.insert({
      calendarId: 'primary',
      resource: event,
      conferenceDataVersion: 1,
      sendNotifications: true
    });

    const googleEventId = response.data.id;
    console.log(`[GoogleCalendar] Event created successfully. EventId: ${googleEventId}`);
    
    // Extract the video meet link from conferenceData
    let meetingLink = null;
    if (response.data.conferenceData?.entryPoints) {
      console.log(`[GoogleCalendar] Conference entry points available: ${response.data.conferenceData.entryPoints.length}`);
      const meetEntryPoint = response.data.conferenceData.entryPoints.find(
        entry => entry.entryPointType === 'video'
      );
      meetingLink = meetEntryPoint?.uri;
      console.log(`[GoogleCalendar] Extracted Meet link: ${meetingLink}`);
    } else if (response.data.hangoutLink) {
      meetingLink = response.data.hangoutLink;
      console.log(`[GoogleCalendar] Using hangoutLink: ${meetingLink}`);
    } else {
      console.warn('[GoogleCalendar] No conferenceData in response. Falling back to htmlLink.');
      meetingLink = response.data.htmlLink;
    }

    if (!meetingLink) {
      throw new Error('Google Calendar returned event but no Meet link was generated. Please check your Google OAuth configuration.');
    }

    console.log(`[GoogleCalendar] Successfully created Google Meet. Link: ${meetingLink}`);
    return { googleEventId, meetingLink };
  } catch (err) {
    console.error('[GoogleCalendar] Error creating Google Calendar Event:', {
      message: err.message,
      code: err.code,
      status: err.status,
      errors: err.errors
    });
    throw new Error('Google Calendar Integration failed: ' + (err.message || 'Unknown error'));
  }
}

/**
 * Updates an existing Google Calendar Event.
 */
export async function updateGoogleMeetEvent(googleEventId, meeting, participantEmails = []) {
  if (!googleEventId) {
    console.warn('[GoogleCalendar] updateGoogleMeetEvent called with empty googleEventId');
    return null;
  }
  
  try {
    console.log(`[GoogleCalendar] Updating Google Meet event: ${googleEventId}`);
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
      attendees: participantEmails.map(email => ({ email, responseStatus: 'needsAction' }))
    };

    const response = await calendar.events.patch({
      calendarId: 'primary',
      eventId: googleEventId,
      resource: event
    });

    console.log(`[GoogleCalendar] Event ${googleEventId} updated successfully`);
    return response.data;
  } catch (err) {
    console.error('[GoogleCalendar] Error updating Google Calendar Event:', err.message);
    // Log error but don't crash, to keep database operations smooth
    return null;
  }
}

/**
 * Deletes a Google Calendar Event.
 */
export async function deleteGoogleMeetEvent(googleEventId) {
  if (!googleEventId) {
    console.warn('[GoogleCalendar] deleteGoogleMeetEvent called with empty googleEventId');
    return null;
  }
  
  try {
    console.log(`[GoogleCalendar] Deleting Google Meet event: ${googleEventId}`);
    const authClient = await getGoogleAuthClient();
    const calendar = google.calendar({ version: 'v3', auth: authClient });

    await calendar.events.delete({
      calendarId: 'primary',
      eventId: googleEventId
    });

    console.log(`[GoogleCalendar] Event ${googleEventId} deleted successfully`);
    return true;
  } catch (err) {
    console.error('[GoogleCalendar] Error deleting Google Calendar Event:', err.message);
    return null;
  }
}
