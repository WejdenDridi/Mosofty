import { supabase } from '../src/config/supabase.js';
import dotenv from 'dotenv';

dotenv.config();

async function checkTableSchema() {
  try {
    console.log('Checking if notifications table exists...\n');

    // Try a simple select to see if table exists
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .limit(1);

    if (error) {
      console.error('Error querying notifications table:');
      console.error(error);
      console.log('\nThe table likely does not exist or schema is not loaded.');
    } else {
      console.log('✓ Notifications table exists and is queryable');
      console.log('Current rows:', data);
    }

    // Try to get table info from Supabase meta
    console.log('\nChecking Supabase meta tables...');
    const { data: tables, error: tablesError } = await supabase
      .from('information_schema.tables')
      .select('table_name')
      .eq('table_schema', 'public')
      .like('table_name', '%notif%');

    if (tablesError) {
      console.error('Error querying schema:', tablesError);
    } else {
      console.log('Tables matching "notif":', tables);
    }
  } catch (err) {
    console.error('Error:', err);
  }

  process.exit(0);
}

checkTableSchema();
