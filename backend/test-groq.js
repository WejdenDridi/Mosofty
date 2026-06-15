import dotenv from 'dotenv';
dotenv.config();

import { generateChatResponse } from './src/services/groq.service.js';

async function test() {
  try {
    const user = { id: 'test-user-id', fullname: 'Test User', email: 'test@example.com', role: 'employee' };
    const res = await generateChatResponse(user, "hello", []);
    console.log("Success:", res);
  } catch (err) {
    console.error("Error:", err);
  }
}
test();
