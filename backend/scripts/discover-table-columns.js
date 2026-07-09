import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

async function discoverTableColumns() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

  try {
    console.log('Discovering notifications table columns...\n');

    // Try selecting with each possible column name individually
    const possibleColumns = [
      'id',
      'employee_id',
      'type',
      'title',
      'message',
      'related_meeting_id',
      'meeting_id',
      'is_read',
      'created_at'
    ];

    console.log('Testing individual column selections:\n');
    for (const col of possibleColumns) {
      const { data, error } = await supabaseAdmin
        .from('notifications')
        .select(col)
        .limit(1);

      if (error) {
        console.log(`❌ ${col}: ${error.message}`);
      } else {
        console.log(`✓ ${col}: exists`);
      }
    }

    // Try selecting all with wildcard
    console.log('\n\nTrying wildcard select...');
    const { data: wildcard, error: wildcardError } = await supabaseAdmin
      .from('notifications')
      .select('*')
      .limit(1);

    if (wildcardError) {
      console.log('❌ Wildcard select error:', wildcardError);
    } else {
      console.log('✓ Wildcard select works');
      if (wildcard && wildcard.length > 0) {
        console.log('Sample row keys:', Object.keys(wildcard[0]));
      } else {
        console.log('(no rows in table)');
      }
    }
  } catch (err) {
    console.error('Error:', err.message);
  }

  process.exit(0);
}

discoverTableColumns();
