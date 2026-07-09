import { supabase } from '../config/supabase.js';
import { oauth2Client } from '../config/google.js';
import {
  createGoogleMeetEvent,
  updateGoogleMeetEvent,
  deleteGoogleMeetEvent
} from '../services/google-calendar.service.js';
import { sendInvitationEmail } from '../services/email.service.js';

// Helper to get participant emails
async function getParticipantEmails(userIds = []) {
  if (userIds.length === 0) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select('email')
    .in('id', userIds);
  if (error || !data) return [];
  return data.map(p => p.email);
}

// Helper to send notifications
async function sendNotification(employeeId, type, title, message, relatedMeetingId = null) {
  const { error } = await supabase.from('notifications').insert({
    employee_id: employeeId,
    type,
    title,
    message,
    related_meeting_id: relatedMeetingId,
    is_read: false
  });

  if (error) {
    console.error('Failed to insert notification:', error);
  }
}

// OAuth Flow start
export function googleAuthStart(req, res) {
  const url = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: ['https://www.googleapis.com/auth/calendar'],
    prompt: 'consent' // Request consent screen to force returning refresh token
  });
  res.redirect(url);
}

// OAuth Flow Callback
export async function googleAuthCallback(req, res) {
  const { code } = req.query;
  if (!code) {
    return res.status(400).send('Authorization code missing.');
  }

  try {
    const { tokens } = await oauth2Client.getToken(code);
    const refreshToken = tokens.refresh_token;

    if (refreshToken) {
      // Store in system_settings table
      const { error } = await supabase
        .from('system_settings')
        .upsert({ key: 'google_refresh_token', value: refreshToken, updated_at: new Date() }, { onConflict: 'key' });

      if (error) {
        throw new Error('Database save failed: ' + error.message);
      }

      res.send(`
        <div style="font-family: sans-serif; text-align: center; margin-top: 50px; background: #0f172a; color: white; padding: 30px; border-radius: 12px; max-width: 600px; margin-left: auto; margin-right: auto; border: 1px solid #1e293b;">
          <h1 style="color: #3b82f6;">✓ Authentication Successful</h1>
          <p style="font-size: 1.1rem; color: #94a3b8;">Google Calendar OAuth is configured and the refresh token is stored in Supabase.</p>
          <p style="color: #64748b; font-size: 0.9rem;">You can now close this tab and start scheduling meetings.</p>
        </div>
      `);
    } else {
      res.send(`
        <div style="font-family: sans-serif; text-align: center; margin-top: 50px; background: #0f172a; color: white; padding: 30px; border-radius: 12px; max-width: 600px; margin-left: auto; margin-right: auto; border: 1px solid #e11d48;">
          <h1 style="color: #e11d48;">⚠️ Authentication Warning</h1>
          <p style="font-size: 1.1rem; color: #94a3b8;">Google OAuth succeeded but did not return a refresh token.</p>
          <p style="color: #e2e8f0; font-size: 0.95rem; background: #31151b; padding: 12px; border-radius: 6px; border: 1px solid #e11d48;">
            This happens if you previously authorized the app. To fix this, revoke access for the app in your Google Account security page (Third-party apps) and authenticate again, or add prompt=consent.
          </p>
        </div>
      `);
    }
  } catch (err) {
    console.error('Google OAuth Callback error:', err);
    res.status(500).send('OAuth verification failed: ' + err.message);
  }
}

// GET /meetings
export async function getMeetings(req, res) {
  try {
    let meetings = [];
    if (req.user.role === 'manager') {
      const { data, error } = await supabase
        .from('meetings')
        .select('*, meeting_participants(employee_id, employee:profiles(id, fullname, email))')
        .order('meeting_date', { ascending: false })
        .order('start_time', { ascending: false });

      if (error) throw error;
      meetings = data || [];
    } else {
      // Find IDs of meetings where user is a participant
      const { data: participations, error: partError } = await supabase
        .from('meeting_participants')
        .select('meeting_id')
        .eq('employee_id', req.user.id);

      if (partError) throw partError;
      const meetingIds = (participations || []).map(p => p.meeting_id);

      let query = supabase
        .from('meetings')
        .select('*, meeting_participants(employee_id, employee:profiles(id, fullname, email))')
        .order('meeting_date', { ascending: false })
        .order('start_time', { ascending: false });

      if (meetingIds.length > 0) {
        query = query.or(`created_by.eq.${req.user.id},id.in.(${meetingIds.join(',')})`);
      } else {
        query = query.eq('created_by', req.user.id);
      }

      const { data, error } = await query;
      if (error) throw error;
      meetings = data || [];
    }

    // Format output
    const formatted = meetings.map(m => ({
      ...m,
      participants: (m.meeting_participants || []).map(mp => ({
        id: mp.employee_id,
        meeting_id: m.id,
        employee_id: mp.employee_id,
        employee: mp.employee
      }))
    }));

    res.json(formatted);
  } catch (err) {
    console.error('Error fetching meetings:', err);
    res.status(500).json({ error: 'Failed to fetch meetings' });
  }
}

// GET /meetings/:id
export async function getMeetingById(req, res) {
  const { id } = req.params;
  console.log('[API GET /meetings/:id] Fetching meeting ID:', id);
  try {
    const { data: meeting, error } = await supabase
      .from('meetings')
      .select('*, meeting_participants(employee_id, employee:profiles(id, fullname, email))')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    if (!meeting) {
      console.warn('[API GET /meetings/:id] Meeting not found:', id);
      return res.status(404).json({ error: 'Meeting not found' });
    }

    console.log('[API GET /meetings/:id] Meeting found:', meeting.id, 'meeting_link:', meeting.meeting_link);

    // Permission check
    const isParticipant = (meeting.meeting_participants || []).some(
      mp => mp.employee_id === req.user.id
    );
    const isCreator = meeting.created_by === req.user.id;
    const isManager = req.user.role === 'manager';

    if (!isParticipant && !isCreator && !isManager) {
      console.warn('[API GET /meetings/:id] Access denied for user', req.user.id, 'meeting:', id);
      return res.status(403).json({ error: 'Forbidden: Access denied to this meeting' });
    }

    const formatted = {
      ...meeting,
      participants: (meeting.meeting_participants || []).map(mp => ({
        id: mp.employee_id,
        meeting_id: meeting.id,
        employee_id: mp.employee_id,
        employee: mp.employee
      }))
    };

    console.log('[API GET /meetings/:id] Returning formatted meeting with link:', formatted.meeting_link);
    res.json(formatted);
  } catch (err) {
    console.error('Error fetching meeting by ID:', err);
    res.status(500).json({ error: 'Failed to fetch meeting details' });
  }
}

// POST /meetings
export async function createMeeting(req, res) {
  const { title, description, meeting_date, start_time, end_time, meeting_type, meeting_link: requestedLink, participant_ids = [] } = req.body;

  if (!title || !meeting_date || !start_time || !end_time || !meeting_type) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  try {
    let meeting_link = requestedLink || null;
    let google_event_id = null;

    // Auto add creator to participants list
    const finalParticipantIds = Array.from(new Set([...participant_ids, req.user.id]));

    if (meeting_type === 'Online' && !meeting_link) {
      try {
        const emails = await getParticipantEmails(finalParticipantIds);
        const calendarResult = await createGoogleMeetEvent({
          title,
          description,
          meeting_date,
          start_time,
          end_time
        }, emails);
        
        meeting_link = calendarResult.meetingLink;
        google_event_id = calendarResult.googleEventId;
      } catch (err) {
        console.warn('Google Meet link generation skipped or failed. Falling back to local meeting room link.', err);
      }
    }

    // Insert meeting
    const { data: newMeeting, error: insertError } = await supabase
      .from('meetings')
      .insert({
        title,
        description,
        meeting_date,
        start_time,
        end_time,
        meeting_type,
        meeting_link,
        google_event_id,
        created_by: req.user.id,
        meeting_mode: 'scheduled',
        status: 'active'
      })
      .select()
      .single();

    if (insertError) throw insertError;

    // Ensure online meetings always have a valid join URL fallback
    if (meeting_type === 'Online' && !meeting_link) {
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:4200';
      meeting_link = `${frontendUrl}/meetings/${newMeeting.id}`;
      const { error: updateError } = await supabase
        .from('meetings')
        .update({ meeting_link })
        .eq('id', newMeeting.id);
      if (updateError) {
        console.warn('Failed to update meeting with fallback link:', updateError);
      }
      newMeeting.meeting_link = meeting_link;
    }

    // Add participants
    if (finalParticipantIds.length > 0) {
      const inserts = finalParticipantIds.map(id => ({
        meeting_id: newMeeting.id,
        employee_id: id,
        status: id === req.user.id ? 'accepted' : 'pending'
      }));

      const { error: partError } = await supabase
        .from('meeting_participants')
        .insert(inserts);

      if (partError) throw partError;
    }

    // Send notifications to participants (excluding the creator)
    for (const employeeId of finalParticipantIds) {
      if (employeeId !== req.user.id) {
        await sendNotification(
          employeeId,
          'meeting_invitation',
          'New Meeting Invitation',
          `You have been invited to "${title}" on ${meeting_date} at ${start_time}.`,
          newMeeting.id
        );
      }
    }

    res.status(201).json(newMeeting);
  } catch (err) {
    console.error('Error creating meeting:', err);
    res.status(500).json({ error: 'Failed to create meeting: ' + err.message });
  }
}

// PUT /meetings/:id
export async function updateMeeting(req, res) {
  const { id } = req.params;
  const { title, description, meeting_date, start_time, end_time, meeting_type, participant_ids = [] } = req.body;

  try {
    // 1. Fetch current meeting
    const { data: meeting, error: fetchError } = await supabase
      .from('meetings')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchError) throw fetchError;
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found' });
    }

    // Permission check
    const isCreator = meeting.created_by === req.user.id;
    const isManager = req.user.role === 'manager';
    if (!isCreator && !isManager) {
      return res.status(403).json({ error: 'Forbidden: You do not have permission to edit this meeting' });
    }

    const finalParticipantIds = Array.from(new Set([...participant_ids, meeting.created_by]));
    let meeting_link = meeting.meeting_link;
    let google_event_id = meeting.google_event_id;

    // 2. Google Calendar Update
    const emails = await getParticipantEmails(finalParticipantIds);
    if (meeting_type === 'Online') {
      if (google_event_id) {
        // Update existing calendar event
        await updateGoogleMeetEvent(google_event_id, {
          title,
          description,
          meeting_date,
          start_time,
          end_time
        }, emails);
      } else {
        // Create new calendar event
        try {
          const calendarResult = await createGoogleMeetEvent({
            title,
            description,
            meeting_date,
            start_time,
            end_time
          }, emails);
          meeting_link = calendarResult.meetingLink;
          google_event_id = calendarResult.googleEventId;
        } catch (calErr) {
          console.error('Google calendar addition failed during update:', calErr);
        }
      }
    } else {
      // If switched from Online to In-person, delete old event
      if (google_event_id) {
        await deleteGoogleMeetEvent(google_event_id);
        google_event_id = null;
        meeting_link = null;
      }
    }

    // 3. Update database
    const { data: updatedMeeting, error: updateError } = await supabase
      .from('meetings')
      .update({
        title,
        description,
        meeting_date,
        start_time,
        end_time,
        meeting_type,
        meeting_link,
        google_event_id
      })
      .eq('id', id)
      .select()
      .single();

    if (updateError) throw updateError;

    // 4. Update participants
    // Delete existing
    const { error: delError } = await supabase
      .from('meeting_participants')
      .delete()
      .eq('meeting_id', id);

    if (delError) throw delError;

    // Insert new
    if (finalParticipantIds.length > 0) {
      const inserts = finalParticipantIds.map(eId => ({
        meeting_id: id,
        employee_id: eId
      }));

      const { error: partError } = await supabase
        .from('meeting_participants')
        .insert(inserts);

      if (partError) throw partError;
    }

    // Send notifications to newly added participants
    for (const employeeId of finalParticipantIds) {
      if (employeeId !== req.user.id) {
        await sendNotification(
          employeeId,
          'meeting_updated',
          'Meeting Updated',
          `The meeting "${title}" has been updated. New time: ${meeting_date} at ${start_time}.`,
          id
        );
      }
    }

    res.json(updatedMeeting);
  } catch (err) {
    console.error('Error updating meeting:', err);
    res.status(500).json({ error: 'Failed to update meeting: ' + err.message });
  }
}

// DELETE /meetings/:id
export async function deleteMeeting(req, res) {
  const { id } = req.params;

  try {
    // 1. Fetch meeting details
    const { data: meeting, error: fetchError } = await supabase
      .from('meetings')
      .select('*, meeting_participants(employee_id)')
      .eq('id', id)
      .maybeSingle();

    if (fetchError) throw fetchError;
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found' });
    }

    // Permission check
    const isCreator = meeting.created_by === req.user.id;
    const isManager = req.user.role === 'manager';
    if (!isCreator && !isManager) {
      return res.status(403).json({ error: 'Forbidden: You do not have permission to delete this meeting' });
    }

    // 2. Delete Google Event
    if (meeting.google_event_id) {
      await deleteGoogleMeetEvent(meeting.google_event_id);
    }

    // 3. Notify participants before deleting from DB
    const participantIds = (meeting.meeting_participants || []).map(p => p.employee_id);
    for (const empId of participantIds) {
      if (empId !== req.user.id) {
        await sendNotification(
          empId,
          'meeting_cancelled',
          'Meeting Cancelled',
          `The meeting "${meeting.title}" originally scheduled on ${meeting.meeting_date} has been cancelled.`,
          null
        );
      }
    }

    // 4. Delete meeting (foreign key cascade deletes meeting_participants)
    const { error: deleteError } = await supabase
      .from('meetings')
      .delete()
      .eq('id', id);

    if (deleteError) throw deleteError;

    res.json({ message: 'Meeting successfully deleted' });
  } catch (err) {
    console.error('Error deleting meeting:', err);
    res.status(500).json({ error: 'Failed to delete meeting: ' + err.message });
  }
}

export async function createInstantMeeting(req, res) {
  console.log('[API POST /meetings/instant] Start Instant Meeting Request from user:', req.user?.email);
  try {
    let meeting_link = null;
    let google_event_id = null;
    let meetGenerationError = null;

    const now = new Date();
    const oneHourLater = new Date(now.getTime() + 60 * 60 * 1000);

    const dateStr = now.toISOString().split('T')[0];
    const startTimeStr = now.toISOString().split('T')[1].slice(0, 8);
    const endTimeStr = oneHourLater.toISOString().split('T')[1].slice(0, 8);

    // Attempt to create Google Meet link
    try {
      const creatorEmail = req.user.email;
      console.log(`[API POST /meetings/instant] Attempting to create Google Meet for ${creatorEmail}`);
      console.log(`[API POST /meetings/instant] Meeting time window: ${dateStr} ${startTimeStr} to ${endTimeStr}`);
      
      const calendarResult = await createGoogleMeetEvent({
        title: 'Instant Meeting',
        description: 'Instant meeting created via Mosofty',
        meeting_date: dateStr,
        start_time: startTimeStr,
        end_time: endTimeStr
      }, [creatorEmail]);

      meeting_link = calendarResult.meetingLink;
      google_event_id = calendarResult.googleEventId;
      console.log('[API POST /meetings/instant] ✓ Google Meet created successfully');
      console.log('[API POST /meetings/instant] EventId:', google_event_id);
      console.log('[API POST /meetings/instant] MeetingLink:', meeting_link);
    } catch (err) {
      meetGenerationError = err.message;
      console.warn('[API POST /meetings/instant] Google Meet generation failed:', err.message);
      console.warn('[API POST /meetings/instant] Meeting will be created without Google Meet link. Users can use in-app meeting room.');
    }

    console.log('[API POST /meetings/instant] Inserting meeting record to Supabase...');
    const { data: newMeeting, error: insertError } = await supabase
      .from('meetings')
      .insert({
        title: 'Instant Meeting',
        description: 'Instant meeting created via Mosofty',
        meeting_date: dateStr,
        start_time: startTimeStr,
        end_time: endTimeStr,
        meeting_type: 'Online',
        meeting_mode: 'instant',
        status: 'active',
        meeting_link,
        google_event_id,
        created_by: req.user.id
      })
      .select()
      .single();

    if (insertError) {
      console.error('[API POST /meetings/instant] Supabase insert error:', insertError);
      throw insertError;
    }

    console.log('[API POST /meetings/instant] Meeting record created with ID:', newMeeting.id);

    // Add fallback in-app meeting room link if no Google Meet link was generated
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:4200';
    if (!meeting_link) {
      meeting_link = `${frontendUrl}/meetings/${newMeeting.id}`;
      console.log('[API POST /meetings/instant] No Google Meet link; using fallback in-app link:', meeting_link);
      
      const { error: linkError } = await supabase
        .from('meetings')
        .update({ meeting_link })
        .eq('id', newMeeting.id);

      if (linkError) {
        console.error('[API POST /meetings/instant] Failed to update meeting link:', linkError);
      } else {
        newMeeting.meeting_link = meeting_link;
        console.log('[API POST /meetings/instant] Fallback link saved to database');
      }
    }

    const { participant_ids = [] } = req.body || {};
    const normalizedParticipantIds = Array.isArray(participant_ids) ? participant_ids : [];
    const finalParticipantIds = Array.from(new Set([...normalizedParticipantIds, req.user.id]));

    console.log('[API POST /meetings/instant] Adding participants to meeting_participants...', { count: finalParticipantIds.length });
    const inserts = finalParticipantIds.map(id => ({
      meeting_id: newMeeting.id,
      employee_id: id,
      status: id === req.user.id ? 'accepted' : 'pending'
    }));

    const { error: partError } = await supabase.from('meeting_participants').insert(inserts);
    if (partError) {
      console.error('[API POST /meetings/instant] Participant insert error:', partError);
      await supabase.from('meetings').delete().eq('id', newMeeting.id);
      return res.status(500).json({
        error: 'Failed to add meeting participants',
        details: partError.message
      });
    }

    console.log('[API POST /meetings/instant] Participants added successfully');

    // Send notifications to all participants
    for (const employeeId of finalParticipantIds) {
      if (employeeId !== req.user.id) {
        await sendNotification(
          employeeId,
          'instant_meeting_started',
          'Instant Meeting Started',
          `${req.user.email} started an instant meeting and invited you to join.`,
          newMeeting.id
        );
      }
    }

    const response = {
      meeting: newMeeting,
      meetingLinkType: google_event_id ? 'google_meet' : 'in_app_room'
    };

    if (meetGenerationError) {
      response.warning = `Google Meet link generation encountered an issue (${meetGenerationError}). An in-app meeting room link has been provided as fallback.`;
    }

    console.log('[API POST /meetings/instant] ✓ Successfully created instant meeting:', newMeeting.id);
    console.log('[API POST /meetings/instant] Meeting link type:', response.meetingLinkType);
    
    res.status(201).json(response);
  } catch (err) {
    console.error('[API POST /meetings/instant] ✗ Fatal error creating instant meeting:', err);
    res.status(500).json({ 
      error: 'Failed to create instant meeting', 
      details: err.message 
    });
  }
}

export async function acceptMeetingRequest(req, res) {
  const { id } = req.params;
  try {
    const { data: meeting, error: meetingError } = await supabase
      .from('meetings')
      .select('title, created_by')
      .eq('id', id)
      .single();

    if (meetingError) throw meetingError;

    const { error: updateError } = await supabase
      .from('meeting_participants')
      .update({ status: 'accepted' })
      .eq('meeting_id', id)
      .eq('employee_id', req.user.id);

    if (updateError) throw updateError;

    // Notify the meeting creator
    if (meeting.created_by !== req.user.id) {
      await sendNotification(
        meeting.created_by,
        'meeting_accepted',
        'Meeting Accepted',
        `${req.user.email} has accepted your invitation to "${meeting.title}".`,
        id
      );
    }

    res.json({ message: 'Meeting accepted successfully' });
  } catch (err) {
    console.error('Error accepting meeting:', err);
    res.status(500).json({ error: 'Failed to accept meeting request: ' + err.message });
  }
}

export async function rejectMeetingRequest(req, res) {
  const { id } = req.params;
  try {
    const { data: meeting, error: meetingError } = await supabase
      .from('meetings')
      .select('title, created_by')
      .eq('id', id)
      .single();

    if (meetingError) throw meetingError;

    const { error: updateError } = await supabase
      .from('meeting_participants')
      .update({ status: 'rejected' })
      .eq('meeting_id', id)
      .eq('employee_id', req.user.id);

    if (updateError) throw updateError;

    // Notify the meeting creator
    if (meeting.created_by !== req.user.id) {
      await sendNotification(
        meeting.created_by,
        'meeting_rejected',
        'Meeting Rejected',
        `${req.user.email} has rejected your invitation to "${meeting.title}".`,
        id
      );
    }

    res.json({ message: 'Meeting rejected successfully' });
  } catch (err) {
    console.error('Error rejecting meeting:', err);
    res.status(500).json({ error: 'Failed to reject meeting request: ' + err.message });
  }
}

// POST /meetings/:id/invite
export async function inviteToMeeting(req, res) {
  const { id } = req.params;
  const { emails = [] } = req.body || {};

  const normalizedEmails = Array.from(
    new Set(
      (emails || [])
        .map((email) => typeof email === 'string' ? email.trim().toLowerCase() : '')
        .filter(Boolean)
    )
  );

  if (normalizedEmails.length === 0) {
    return res.status(400).json({ error: 'Provide an array of email addresses to invite' });
  }

  try {
    // 1. Fetch meeting and permission check
    const { data: meeting, error: meetingError } = await supabase
      .from('meetings')
      .select('id, title, created_by')
      .eq('id', id)
      .maybeSingle();

    if (meetingError) throw meetingError;
    if (!meeting) return res.status(404).json({ error: 'Meeting not found' });

    const isCreator = meeting.created_by === req.user.id;
    const isManager = req.user.role === 'manager';
    if (!isCreator && !isManager) {
      return res.status(403).json({ error: 'Forbidden: You do not have permission to invite users to this meeting' });
    }

    // 2. Resolve emails to profile IDs using case-insensitive matching
    const emailClauses = normalizedEmails.map(email => `email.ilike.${email}`).join(',');
    const { data: profiles, error: profileError } = await supabase
      .from('profiles')
      .select('id, email')
      .or(emailClauses);

    if (profileError) throw profileError;

    const profileIds = (profiles || []).map(p => p.id);
    const foundEmails = (profiles || []).map(p => p.email?.trim().toLowerCase()).filter(Boolean);
    const missingEmails = normalizedEmails.filter(email => !foundEmails.includes(email));

    if (profileIds.length === 0) {
      return res.status(404).json({ error: `No matching registered users found for: ${missingEmails.join(', ')}` });
    }

    // Filter out existing participants
    const { data: existing, error: existErr } = await supabase
      .from('meeting_participants')
      .select('employee_id')
      .eq('meeting_id', id)
      .in('employee_id', profileIds);

    if (existErr) throw existErr;

    const existingIds = (existing || []).map(e => e.employee_id);
    const toInsert = profileIds.filter(pid => !existingIds.includes(pid)).map(pid => ({
      meeting_id: id,
      employee_id: pid,
      status: 'pending'
    }));

    if (toInsert.length > 0) {
      const { error: insertErr } = await supabase.from('meeting_participants').insert(toInsert);
      if (insertErr) throw insertErr;
    }

    // 4. Send notifications to all invited users
    for (const pid of profileIds) {
      if (!existingIds.includes(pid)) {
        await sendNotification(pid, 'meeting_invitation', 'You have been invited', `You were invited to ${meeting.title}`, id);
        // Send email if possible
        try {
          const profile = (profiles || []).find(p => p.id === pid);
          if (profile && profile.email) {
            const subject = `You have been invited to ${meeting.title}`;
            const html = `<p>You have been invited to <strong>${meeting.title}</strong>.</p><p><a href=\"${process.env.FRONTEND_URL || 'http://localhost:4200'}/meetings/${id}\">Join Meeting</a></p>`;
            await sendInvitationEmail(profile.email, subject, html);
          }
        } catch (e) {
          console.error('Failed to send invitation email:', e);
        }
      }
    }

    // 5. Return updated meeting
    const { data: updatedMeeting, error: updatedErr } = await supabase
      .from('meetings')
      .select('*, meeting_participants(employee_id, employee:profiles(id, fullname, email))')
      .eq('id', id)
      .maybeSingle();

    if (updatedErr) throw updatedErr;

    const formatted = {
      ...updatedMeeting,
      participants: (updatedMeeting.meeting_participants || []).map(mp => ({
        id: mp.employee_id,
        meeting_id: updatedMeeting.id,
        employee_id: mp.employee_id,
        employee: mp.employee
      }))
    };

    const responsePayload = { meeting: formatted };
    if (missingEmails.length > 0) {
      responsePayload.warning = `The following email(s) were not registered and were skipped: ${missingEmails.join(', ')}`;
    }

    res.json(responsePayload);
  } catch (err) {
    console.error('Error inviting users to meeting:', err);
    res.status(500).json({ error: 'Failed to invite users: ' + err.message });
  }
}
