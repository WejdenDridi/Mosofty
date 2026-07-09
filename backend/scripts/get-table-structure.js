import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

async function getActualTableStructure() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

  try {
    console.log('Querying actual table structure from Postgres...\n');

    // Use Supabase SQL editor via RPC or direct Postgres query
    // We'll use a raw fetch to the Supabase REST API with the right headers
    const response = await fetch(`${supabaseUrl}/rest/v1/`, {
      method: 'GET',
      headers: {
        'apikey': serviceRoleKey,
        'Authorization': `Bearer ${serviceRoleKey}`,
      },
    });

    console.log('API Check:', response.status);

    // Alternative: query information_schema directly if possible
    const { data, error } = await supabaseAdmin
      .rpc('pg_get_tabledef', { 'tablename': 'notifications' });

    if (error) {
      console.log('RPC approach not available');
      
      // Let's just try to insert a minimal row and see what error we get
      console.log('\nTrying to insert with only existing columns...');
      const { data: profiles } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .limit(1);

      if (profiles && profiles.length > 0) {
        const { data: inserted, error: insertError } = await supabaseAdmin
          .from('notifications')
          .insert({
            employee_id: profiles[0].id,
            title: 'Test Notification',
            message: 'This is a test message',
            is_read: false
          })
          .select();

        if (insertError) {
          console.error('Insert error:', insertError);
        } else {
          console.log('✓ Insert successful with core columns!');
          console.log('Inserted:', inserted);
        }
      }
    } else {
      console.log('Table definition:', data);
    }
  } catch (err) {
    console.error('Error:', err.message);
  }

  process.exit(0);
}

getActualTableStructure();
