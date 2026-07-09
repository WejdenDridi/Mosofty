import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config();

const API_URL = 'http://localhost:3003';
const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Create supabase client with service role
const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

let managerUserId = null;
let managerToken = null;
let meetingId = null;

// Helper to get manager user and token
async function setupTest() {
  try {
    console.log('🔍 Finding manager user...');
    const { data: users, error: userError } = await supabase
      .from('profiles')
      .select('id, email, role')
      .eq('email', 'manager@example.com')
      .single();

    if (userError) throw userError;
    managerUserId = users.id;
    console.log('✅ Found manager:', users.email, '(ID:', managerUserId, ')');

    // Create a signed JWT token for testing
    // For now, we'll use a hardcoded token from the environment or create a simple JWT
    // Actually, let's use service role key directly in Supabase client for server operations
    return managerUserId;
  } catch (err) {
    console.error('Failed to setup:', err.message);
    throw err;
  }
}

async function test() {
  try {
    console.log('🔐 Getting test token...');
    managerToken = await getTestToken();
    console.log('✅ Got token:', managerToken.substring(0, 20) + '...');

    // Step 1: Create a meeting
    console.log('\n📅 Creating test meeting...');
    let meetingRes = await fetch(`${API_URL}/meetings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${managerToken}`
      },
      body: JSON.stringify({
        title: 'Test Meeting for Invitations',
        description: 'Testing invitation functionality',
        meeting_date: '2026-06-20',
        start_time: '10:00',
        end_time: '11:00',
        meeting_type: 'Online',
        participant_ids: []
      })
    });

    if (!meetingRes.ok) {
      throw new Error(`Failed to create meeting: ${meetingRes.statusText}`);
    }

    const meetingData = await meetingRes.json();
    meetingId = meetingData.id;
    console.log('✅ Meeting created:', meetingId);
    console.log('   Meeting link:', meetingData.meeting_link);

    // Step 2: Invite users by email
    console.log('\n📧 Sending invitations to emails...');
    let inviteRes = await fetch(`${API_URL}/meetings/${meetingId}/invite`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${managerToken}`
      },
      body: JSON.stringify({
        emails: ['employee1@example.com', 'employee2@example.com']
      })
    });

    const inviteData = await inviteRes.json();
    console.log('Invitation endpoint status:', inviteRes.status);
    console.log('✅ Invitation endpoint responded');
    if (!inviteRes.ok) {
      console.log('❌ Error:', inviteData);
      return;
    }
    console.log('   Response data (participants):', 
      inviteData.participants?.length, 'participants');

    // Step 3: Check if invitations were added to DB
    console.log('\n🔍 Checking meeting participants in DB...');
    let checkRes = await fetch(`${API_URL}/meetings/${meetingId}`, {
      headers: { 'Authorization': `Bearer ${managerToken}` }
    });

    const checkData = await checkRes.json();
    console.log('✅ Meeting participants:');
    (checkData.participants || []).forEach(p => {
      console.log(`   - ${p.employee?.email || p.employee_id} (${p.status})`);
    });

    console.log('\n✅ Test completed!');
  } catch (err) {
    console.error('\n❌ Test failed:', err.message);
    console.error('Stack:', err.stack);
  }
}

test();
