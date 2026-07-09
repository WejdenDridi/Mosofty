import { supabase } from '../src/config/supabase.js';
import dotenv from 'dotenv';

dotenv.config();

async function checkNotifications() {
  try {
    console.log('Checking notifications table...\n');

    // Get all notifications
    const { data: allNotifs, error: allError } = await supabase
      .from('notifications')
      .select('*')
      .limit(5);

    if (allError) {
      console.error('Error querying notifications:', allError);
    } else {
      console.log('All notifications (last 5):');
      console.log(JSON.stringify(allNotifs, null, 2));
    }

    // Get notifications by meeting_id
    const { data: meetingNotifs, error: meetingError } = await supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(10);

    if (meetingError) {
      console.error('Error querying meeting notifications:', meetingError);
    } else {
      console.log('\nAll notifications (last 10):');
      console.log(JSON.stringify(meetingNotifs, null, 2));
    }

    // Get recent meetings
    const { data: meetings, error: meetingListError } = await supabase
      .from('meetings')
      .select('id, title, created_at')
      .order('created_at', { ascending: false })
      .limit(3);

    if (meetingListError) {
      console.error('Error querying meetings:', meetingListError);
    } else {
      console.log('\nRecent meetings:');
      console.log(JSON.stringify(meetings, null, 2));

      // Try to get notifications for each meeting
      if (meetings && meetings.length > 0) {
        for (const meeting of meetings) {
          const { data: notifs } = await supabase
            .from('notifications')
            .select('*')
            .eq('related_meeting_id', meeting.id);
          console.log(`\nNotifications for meeting ${meeting.id}:`);
          console.log(JSON.stringify(notifs, null, 2));
        }
      }
    }
  } catch (err) {
    console.error('Error:', err);
  }

  process.exit(0);
}

checkNotifications();
