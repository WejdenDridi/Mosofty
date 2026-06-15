import fetch from 'node-fetch';

async function run() {
  const res = await fetch('http://localhost:3000/auth/forgot-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'dridiwejden863@gmail.com' })
  });

  const text = await res.text();
  console.log('Status:', res.status);
  console.log('Body:', text);
}

run().catch(err => { console.error('Request failed:', err); process.exit(1); });
