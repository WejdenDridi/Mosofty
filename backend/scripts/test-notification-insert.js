import { supabase } from '../src/config/supabase.js';
import dotenv from 'dotenv';

dotenv.config();

async function testNotificationInsert() {
  try {
    console.log('Testing direct notification insert...\n');

    // Get a profile to use as the target
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id')
      .limit(1);

    if (!profiles || profiles.length === 0) {
      console.error('No profiles found');
      process.exit(1);
    }

    const employeeId = profiles[0].id;
    console.log(`Using employee ID: ${employeeId}`);

    // Try to insert a test notification WITHOUT related_meeting_id
    console.log('Test 1: Insert without related_meeting_id\n');
    const { data, error } = await supabase
      .from('notifications')
      .insert({
        employee_id: employeeId,
        type: 'test_notification',
        title: 'Test Notification',
        message: 'This is a test',
        is_read: false
      })
      .select();

    // If that works, try WITH related_meeting_id
    let data2 = null, error2 = null;
    if (!error && data) {
      console.log('✓ Insert without related_meeting_id succeeded\n');
      console.log('Test 2: Insert with related_meeting_id\n');

      // Get a meeting ID
      const { data: meetings } = await supabase
        .from('meetings')
        .select('id')
        .limit(1);

      if (meetings && meetings.length > 0) {
        const meetingId = meetings[0].id;
        const insertRes = await supabase
          .from('notifications')
          .insert({
            employee_id: employeeId,
            type: 'test_notification_with_meeting',
            title: 'Test with Meeting',
            message: 'This is a test with meeting',
            related_meeting_id: meetingId,
            is_read: false
          })
          .select();
        data2 = insertRes.data;
        error2 = insertRes.error;
      }
    }

    if (error) {
      console.error('Error inserting notification without meeting:');
      console.error(error);
    } else {
      console.log('✓ Successfully inserted notification:');
      console.log(JSON.stringify(data, null, 2));
    }

    if (error2) {
      console.error('\nError inserting notification with meeting:');
      console.error(error2);
    } else if (data2) {
      console.log('\n✓ Successfully inserted notification with meeting:');
      console.log(JSON.stringify(data2, null, 2));
    }
  } catch (err) {
    console.error('Error:', err);
  }

  process.exit(0);
}

testNotificationInsert();
