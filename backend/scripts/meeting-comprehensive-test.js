import { supabase } from '../src/config/supabase.js';
import { createInstantMeeting, inviteToMeeting, acceptMeetingRequest, rejectMeetingRequest } from '../src/controllers/meetings.controller.js';
import dotenv from 'dotenv';
import crypto from 'crypto';

dotenv.config();

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in the environment to run this script.');
  process.exit(1);
}

let testsPassed = 0;
let testsFailed = 0;

async function assert(condition, message) {
  if (condition) {
    console.log(`✓ ${message}`);
    testsPassed++;
  } else {
    console.error(`✗ ${message}`);
    testsFailed++;
  }
}

async function testInstantMeetingCreation() {
  console.log('\n=== Test: Instant Meeting Creation ===');
  try {
    const { data: profiles } = await supabase.from('profiles').select('id, email').limit(1);
    const creator = profiles[0];

    const req = {
      params: {},
      body: {},
      user: { id: creator.id, email: creator.email, role: 'employee' }
    };

    let meetingCreated = null;
    const res = {
      status(code) { this._status = code; return this; },
      json(obj) { meetingCreated = obj.meeting; }
    };

    await createInstantMeeting(req, res);

    await assert(meetingCreated !== null, 'Instant meeting created successfully');
    await assert(meetingCreated.title === 'Instant Meeting', 'Meeting has correct title');
    await assert(meetingCreated.meeting_mode === 'instant', 'Meeting mode is instant');
    await assert(meetingCreated.status === 'active', 'Meeting status is active');
    await assert(meetingCreated.meeting_link !== null, 'Meeting has a link (in-app fallback)');

    return meetingCreated;
  } catch (err) {
    console.error('Test failed:', err);
    testsFailed++;
    return null;
  }
}

async function testInviteFlow(meeting, creatorId) {
  console.log('\n=== Test: Invite Flow (Single + Multiple Users) ===');
  try {
    const { data: profiles } = await supabase.from('profiles').select('id, email').limit(3);
    if (profiles.length < 2) {
      console.error('Need at least 2 profiles for invite test');
      testsFailed++;
      return [];
    }

    const invitees = profiles.filter(p => p.id !== creatorId).slice(0, 2);

    // Test single invite
    const req1 = {
      params: { id: meeting.id },
      body: { emails: [invitees[0].email] },
      user: { id: creatorId, email: 'creator@test.local', role: 'manager' }
    };

    let inviteResult1 = null;
    const res1 = {
      status(code) { this._status = code; return this; },
      json(obj) { inviteResult1 = obj.meeting; }
    };

    await inviteToMeeting(req1, res1);
    await assert(inviteResult1 !== null, 'Single invite successful');
    await assert(inviteResult1.participants.some(p => p.employee_id === invitees[0].id), 'Invitee added to participants');

    // Test multi-user invite
    const req2 = {
      params: { id: meeting.id },
      body: { emails: [invitees[1].email] },
      user: { id: creatorId, email: 'creator@test.local', role: 'manager' }
    };

    let inviteResult2 = null;
    const res2 = {
      status(code) { this._status = code; return this; },
      json(obj) { inviteResult2 = obj.meeting; }
    };

    await inviteToMeeting(req2, res2);
    await assert(inviteResult2 !== null, 'Second invite successful');
    await assert(inviteResult2.participants.length >= 2, 'Multiple participants added');

    // Verify pending status
    const { data: participants } = await supabase
      .from('meeting_participants')
      .select('employee_id, status')
      .eq('meeting_id', meeting.id);

    const pendingCount = participants.filter(p => p.status === 'pending').length;
    await assert(pendingCount >= 2, 'Invitees have pending status');

    return invitees;
  } catch (err) {
    console.error('Test failed:', err);
    testsFailed++;
    return [];
  }
}

async function testAcceptRejectFlow(meeting, invitee1, invitee2) {
  console.log('\n=== Test: Accept/Reject Flow ===');
  try {
    // Test accept
    const acceptReq = {
      params: { id: meeting.id },
      user: { id: invitee1.id, email: invitee1.email }
    };

    let acceptResult = null;
    const acceptRes = {
      status(code) { this._status = code; return this; },
      json(obj) { acceptResult = obj; }
    };

    await acceptMeetingRequest(acceptReq, acceptRes);
    await assert(acceptResult !== null, 'Accept request processed');

    // Verify status updated
    const { data: afterAccept } = await supabase
      .from('meeting_participants')
      .select('status')
      .eq('meeting_id', meeting.id)
      .eq('employee_id', invitee1.id)
      .maybeSingle();

    await assert(afterAccept.status === 'accepted', 'Participant status updated to accepted');

    // Test reject
    const rejectReq = {
      params: { id: meeting.id },
      user: { id: invitee2.id, email: invitee2.email }
    };

    let rejectResult = null;
    const rejectRes = {
      status(code) { this._status = code; return this; },
      json(obj) { rejectResult = obj; }
    };

    await rejectMeetingRequest(rejectReq, rejectRes);
    await assert(rejectResult !== null, 'Reject request processed');

    // Verify status updated
    const { data: afterReject } = await supabase
      .from('meeting_participants')
      .select('status')
      .eq('meeting_id', meeting.id)
      .eq('employee_id', invitee2.id)
      .maybeSingle();

    await assert(afterReject.status === 'rejected', 'Participant status updated to rejected');
  } catch (err) {
    console.error('Test failed:', err);
    testsFailed++;
  }
}

async function testNotifications(meeting) {
  console.log('\n=== Test: Notifications ===');
  try {
    const { data: notifications } = await supabase
      .from('notifications')
      .select('*')
      .eq('related_meeting_id', meeting.id)
      .limit(10);

    const notifList = notifications || [];
    await assert(notifList.length > 0, 'Notifications created for meeting');
    
    const invitationNotifs = notifList.filter(n => n.type === 'meeting_invitation');
    await assert(invitationNotifs.length > 0, 'Meeting invitation notifications present');

    const unreadNotifs = notifList.filter(n => !n.is_read);
    await assert(unreadNotifs.length > 0, 'Unread notifications exist');
  } catch (err) {
    console.error('Test failed:', err);
    testsFailed++;
  }
}

async function run() {
  console.log('Starting Comprehensive Meeting Tests...\n');

  // Get creator profile
  const { data: profiles } = await supabase.from('profiles').select('id, email').limit(1);
  if (!profiles || profiles.length === 0) {
    console.error('No profiles found in database');
    process.exit(1);
  }

  const creator = profiles[0];
  console.log(`Using creator profile: ${creator.email}`);

  // Test 1: Instant Meeting Creation
  const meeting = await testInstantMeetingCreation();
  if (!meeting) {
    console.error('Failed to create meeting, aborting remaining tests');
    process.exit(1);
  }

  // Test 2: Invite Flow
  const invitees = await testInviteFlow(meeting, creator.id);
  if (invitees.length < 2) {
    console.error('Failed to invite users, aborting remaining tests');
    process.exit(1);
  }

  // Test 3: Accept/Reject Flow
  await testAcceptRejectFlow(meeting, invitees[0], invitees[1]);

  // Test 4: Notifications
  await testNotifications(meeting);

  // Summary
  console.log('\n=== Test Summary ===');
  console.log(`✓ Tests passed: ${testsPassed}`);
  console.log(`✗ Tests failed: ${testsFailed}`);
  console.log(`Total: ${testsPassed + testsFailed}`);

  if (testsFailed === 0) {
    console.log('\n✓ All tests passed!');
    process.exit(0);
  } else {
    console.log('\n✗ Some tests failed');
    process.exit(1);
  }
}

run().catch(err => {
  console.error('Test runner error:', err);
  process.exit(1);
});
