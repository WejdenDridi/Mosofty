import { createClient } from '@supabase/supabase-js';

const url = 'https://pvmkjrfrvruoyknjanns.supabase.co';
const key = 'sb_secret_15f5k8o2mU-2PbPfm7uo-g_V9nPjpqe';

const supabase = createClient(url, key);

async function test() {
  const { data, error } = await supabase.from('profiles').select('id').limit(1);
  if (error) {
    console.error('Test Failed:', error.message);
    process.exit(1);
  } else {
    console.log('Test Passed. Data:', data);
  }
}

test();
