import { createClient } from '@supabase/supabase-js';

const url = 'https://pvmkjrfrvruoyknjanns.supabase.co';
const key = 'sb_secret_15f5k8o2mU-2PbPfm7uo-g_V9nPjpqe';
const supabase = createClient(url, key);

async function run() {
  const queries = [
    { label: 'employee_id', cols: 'id,employee_id' },
    { label: 'user_id', cols: 'id,user_id' },
    { label: 'created_at', cols: 'id,created_at' },
  ];

  for (const q of queries) {
    const { data, error } = await supabase.from('calendar_notes').select(q.cols).limit(1);
    console.log('Query', q.label, { error: error ? error.message : null, data });
  }
}

run().catch((err) => { console.error(err); process.exit(1); });
