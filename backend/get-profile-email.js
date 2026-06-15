import { createClient } from '@supabase/supabase-js';

const url = 'https://pvmkjrfrvruoyknjanns.supabase.co';
const key = 'sb_secret_15f5k8o2mU-2PbPfm7uo-g_V9nPjpqe';

const supabase = createClient(url, key);

async function run() {
  const { data, error } = await supabase.from('profiles').select('id, email').limit(1);
  if (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
  console.log('Profile:', data);
}

run();
