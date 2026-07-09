import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

async function testNotificationInsert() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  // Create service role client (bypasses RLS)
  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

  try {
    console.log('Testing notification insert with SERVICE ROLE (bypassing RLS)...\n');

    // Get an employee ID
    const { data: profiles } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .limit(1);

    if (!profiles || profiles.length === 0) {
      console.error('No profiles found in database');
      process.exit(1);
    }

    const employeeId = profiles[0].id;
    console.log('Using employee ID:', employeeId);

    // Test 1: Simple insert
    console.log('\nTest 1: Simple insert with all fields\n');
    const { data: data1, error: error1 } = await supabaseAdmin
      .from('notifications')
      .insert({
        employee_id: employeeId,
        type: 'test',
        title: 'Test Title',
        message: 'Test Message',
        related_meeting_id: null,
        is_read: false
      })
      .select();

    if (error1) {
      console.error('❌ Error with related_meeting_id = null:');
      console.error(error1);
    } else {
      console.log('✓ Success! Inserted notification:');
      console.log(JSON.stringify(data1, null, 2));
    }

    // Test 2: Without related_meeting_id field
    console.log('\nTest 2: Insert without specifying related_meeting_id\n');
    const { data: data2, error: error2 } = await supabaseAdmin
      .from('notifications')
      .insert({
        employee_id: employeeId,
        type: 'test_without_field',
        title: 'Test Without Field',
        message: 'Test Message 2',
        is_read: false
      })
      .select();

    if (error2) {
      console.error('❌ Error without related_meeting_id field:');
      console.error(error2);
    } else {
      console.log('✓ Success! Inserted notification:');
      console.log(JSON.stringify(data2, null, 2));
    }

    // Test 3: With meeting ID
    console.log('\nTest 3: Insert with actual meeting ID\n');
    const { data: meetings } = await supabaseAdmin
      .from('meetings')
      .select('id')
      .limit(1);

    if (meetings && meetings.length > 0) {
      const meetingId = meetings[0].id;
      const { data: data3, error: error3 } = await supabaseAdmin
        .from('notifications')
        .insert({
          employee_id: employeeId,
          type: 'meeting_invite',
          title: 'You are invited',
          message: 'Test Meeting Invite',
          related_meeting_id: meetingId,
          is_read: false
        })
        .select();

      if (error3) {
        console.error('❌ Error with meeting ID:');
        console.error(error3);
      } else {
        console.log('✓ Success! Inserted notification with meeting:');
        console.log(JSON.stringify(data3, null, 2));
      }
    }
  } catch (err) {
    console.error('Unexpected error:', err);
  }

  process.exit(0);
}

testNotificationInsert();
