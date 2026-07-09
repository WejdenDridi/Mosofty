import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

async function refreshSchemaCache() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

  try {
    console.log('Attempting to refresh schema cache...\n');

    // Execute raw SQL to update table comment (this triggers schema cache refresh)
    const { data, error } = await supabaseAdmin.rpc('query', {
      sql: "COMMENT ON TABLE public.notifications IS 'User notifications with meeting references';"
    });

    if (error) {
      console.log('Note: rpc approach not available, trying alternative...');
      console.log('Error was:', error);
    } else {
      console.log('✓ Schema cache refresh triggered via comment update');
      console.log('Result:', data);
    }

    // Alternative: Try to drop and recreate the table comment
    console.log('\nTrying to access Supabase SQL execution...');
    
    // The notifications table already exists and is accessible
    // This error suggests PostgREST schema cache is stale
    // Try a simple query that might trigger cache refresh
    const { data: tableInfo, error: tableError } = await supabaseAdmin
      .from('notifications')
      .select('id,employee_id,type,title,message,related_meeting_id,is_read,created_at')
      .limit(0);

    if (tableError) {
      console.error('Error with explicit column list:', tableError);
    } else {
      console.log('✓ Explicit column select succeeded');
    }
  } catch (err) {
    console.error('Error:', err.message);
  }

  process.exit(0);
}

refreshSchemaCache();
