import { createClient } from '@supabase/supabase-js';

const url = 'https://pvmkjrfrvruoyknjanns.supabase.co';
const key = 'sb_secret_15f5k8o2mU-2PbPfm7uo-g_V9nPjpqe';
const supabase = createClient(url, key, {
  auth: {
    persistSession: false,
    autoRefreshToken: false
  }
});

async function run() {
  const email = 'test@example.com';
  console.log('1. Requesting password reset...');
  const { error: resetError } = await supabase.auth.resetPasswordForEmail(email);
  if (resetError) {
    console.error('Reset error:', resetError.message);
    return;
  }
  console.log('Reset requested successfully. Now trying to verify dummy OTP...');
  
  const { data, error: verifyError } = await supabase.auth.verifyOtp({
    email,
    token: '123456',
    type: 'recovery'
  });
  
  if (verifyError) {
    console.log('Verify OTP expectedly failed (invalid token), error:', verifyError.message);
  } else {
    console.log('Verify OTP succeeded:', data);
  }
}

run();
