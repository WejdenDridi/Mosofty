import { createClient } from '@supabase/supabase-js';

const url = 'https://pvmkjrfrvruoyknjanns.supabase.co';
const key = 'sb_secret_15f5k8o2mU-2PbPfm7uo-g_V9nPjpqe';
const supabase = createClient(url, key);

async function run() {
  const { data, error } = await supabase
    .from('information_schema.columns')
    .select('column_name')
    .eq('table_name', 'calendar_notes')
    .order('ordinal_position', { ascending: true });

  if (error) {
    console.error('Error:', error);
    process.exit(1);
  }

  console.log('Columns:', data.map((row) => row.column_name));
}

run();
