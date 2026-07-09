import { supabase } from '../src/config/supabase.js';
import { inviteToMeeting, acceptMeetingRequest } from '../src/controllers/meetings.controller.js';
import dotenv from 'dotenv';

dotenv.config();

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in the environment to run this script.');
  process.exit(1);
}

async function ensureProfile(email) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email')
    .eq('email', email)
    .maybeSingle();

  if (error) {
    console.error('Supabase select profile error for', email, error);
    throw error;
  }

  if (data && data.id) return data;

  const id = crypto?.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2);
  const { data: created, error: createErr } = await supabase
    .from('profiles')
    .insert({ id, email, fullname: email.split('@')[0], role: 'employee' })
    .select()
    .maybeSingle();

  if (createErr) {
    console.error('Supabase insert profile error for', email, createErr);
    throw createErr;
  }

  return created;
}

async function run() {
  try {
    // Try to select two existing profiles from the DB to avoid foreign-key constraints
    const { data: profilesList, error: profileListErr } = await supabase
      .from('profiles')
      .select('id, email')
      .limit(2);

    if (profileListErr) {
      console.error('Failed to list existing profiles:', profileListErr);
      process.exit(1);
    }

    if (!profilesList || profilesList.length < 2) {
      console.error('Need at least two existing profiles in the database to run this test. Create two users via the app and retry.');
      process.exit(1);
    }

    const creator = profilesList[0];
    const invitee = profilesList[1];
    console.log('Using creator:', creator, 'invitee:', invitee);

    // Create a meeting as the creator
    const now = new Date();
    const dateStr = now.toISOString().split('T')[0];
    const startTime = now.toISOString().split('T')[1].slice(0,8);
    const endTime = new Date(now.getTime() + 60*60*1000).toISOString().split('T')[1].slice(0,8);

    const { data: meeting, error: meetingErr } = await supabase
      .from('meetings')
      .insert({
        title: 'Scripted Test Meeting',
        description: 'Created by invite-test script',
        meeting_date: dateStr,
        start_time: startTime,
        end_time: endTime,
        meeting_type: 'Online',
        meeting_mode: 'instant',
        status: 'active',
        created_by: creator.id
      })
      .select()
      .maybeSingle();

    if (meetingErr) {
      console.error('Supabase insert meeting error:', meetingErr);
      process.exit(1);
    }

    if (!meeting || !meeting.id) {
      console.error('Failed to create meeting, response:', meeting);
      process.exit(1);
    }
    console.log('Created meeting ID:', meeting.id);

    // Mock req/res
    const req = {
      params: { id: meeting.id },
      body: { emails: [invitee.email] },
      user: { id: creator.id, email: creator.email, role: 'manager' }
    };

    const res = {
      status(code) { this._status = code; return this; },
      json(obj) { console.log('inviteToMeeting result:', JSON.stringify(obj, null, 2)); process.exit(0); }
    };

    await inviteToMeeting(req, res);

    // Verify participant is pending
    const { data: partsBefore } = await supabase
      .from('meeting_participants')
      .select('employee_id, status')
      .eq('meeting_id', meeting.id);
    console.log('Participants before accept:', partsBefore);

    // Simulate the invitee accepting the meeting
    const acceptReq = {
      params: { id: meeting.id },
      user: { id: invitee.id, email: invitee.email }
    };
    const acceptRes = {
      status(code) { this._status = code; return this; },
      json(obj) { console.log('acceptMeetingRequest result:', obj); }
    };

    await acceptMeetingRequest(acceptReq, acceptRes);

    // Verify participant status updated
    const { data: partsAfter } = await supabase
      .from('meeting_participants')
      .select('employee_id, status')
      .eq('meeting_id', meeting.id);
    console.log('Participants after accept:', partsAfter);
  } catch (err) {
    console.error('Test script error:', err);
    process.exit(1);
  }
}

import crypto from 'crypto';

run();
