fetch('http://localhost:3000/chatbot/message', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer TEST_TOKEN'
  },
  body: JSON.stringify({ message: 'test' })
}).then(res => res.json()).then(data => console.log('Response:', data)).catch(err => console.error('Error:', err));
