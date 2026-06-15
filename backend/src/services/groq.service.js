import Groq from 'groq-sdk';
import { supabase } from '../config/supabase.js';

let groqClient;

export const generateChatResponse = async (user, message, sessionHistory) => {
    if (!groqClient) {
        if (!process.env.GROQ_API_KEY) {
            throw new Error('GROQ_API_KEY environment variable is not set.');
        }
        groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
    }

    const tDbStart = Date.now();
    // Fetch requests and meeting participants in parallel
    let recentRequests = [];
    let participations = [];

    try {
        const [requestsRes, participationsRes] = await Promise.all([
            supabase.from('requests').select('*').eq('employee_id', user.id).limit(5),
            supabase.from('meeting_participants').select('meeting_id').eq('employee_id', user.id)
        ]);

        if (requestsRes.data) recentRequests = requestsRes.data;
        if (participationsRes.data) participations = participationsRes.data;
    } catch (e) {
        console.warn('Could not fetch requests or participations context in parallel', e.message);
    }

    // Fetch meetings based on retrieved participant IDs
    let upcomingMeetings = [];
    try {
        const meetingIds = (participations || []).map(p => p.meeting_id);
        
        let query = supabase
            .from('meetings')
            .select('*')
            .order('meeting_date', { ascending: false })
            .limit(5);
            
        if (meetingIds.length > 0) {
            query = query.or(`created_by.eq.${user.id},id.in.(${meetingIds.join(',')})`);
        } else {
            query = query.eq('created_by', user.id);
        }

        const { data } = await query;
        if (data) upcomingMeetings = data;
    } catch (e) {
        console.warn('Could not fetch meetings context', e.message);
    }
    console.log(`[Groq Service] Context DB fetch (requests + meetings) took ${Date.now() - tDbStart}ms`);

    // 3. System instructions
    let roleSpecificInstructions = '';
    if (user.role === 'manager') {
        roleSpecificInstructions = "You are speaking to a Manager. Provide high-level insights, focus on team statistics when asked, and assist with approvals or management tasks.";
    } else {
        roleSpecificInstructions = "You are speaking to an Employee. Focus on their personal tasks, requests, and upcoming meetings.";
    }

    const systemInstruction = `You are a helpful AI assistant for the Mosofty Internal Project Management Platform.
Your goal is to answer questions about the platform, explain functionalities, and provide data summaries.
Be concise and professional.
    
Role Context: ${roleSpecificInstructions}
Current User: ${user.fullname} (${user.email})
    
Here is the current relevant context for the user:
- Recent Requests: ${JSON.stringify(recentRequests)}
- Upcoming Meetings: ${JSON.stringify(upcomingMeetings)}
    `;

    // Map history to Groq format
    const formattedHistory = sessionHistory.map(msg => ({
        role: msg.role === 'model' ? 'assistant' : 'user',
        content: msg.content
    }));

    // Construct the final message array
    const messages = [
        { role: 'system', content: systemInstruction },
        ...formattedHistory,
        { role: 'user', content: message }
    ];

    const tApiStart = Date.now();
    try {
        console.log(`[Groq Service] Sending request to Groq API...`);
        console.log(`[Groq Service] Full Messages Array Payload:`, JSON.stringify(messages, null, 2));

        const response = await groqClient.chat.completions.create({
            model: 'llama-3.1-8b-instant',
            messages: messages,
            temperature: 0.7,
        });

        console.log(`[Groq Service] Received raw response from Groq in ${Date.now() - tApiStart}ms:`, JSON.stringify(response, null, 2));
        
        const responseText = response.choices[0].message.content;
        console.log(`[Groq Service] Extracted final response text:`, responseText);

        return responseText;
    } catch (error) {
        console.error(`[Groq Service] Error calling Groq API after ${Date.now() - tApiStart}ms:`, error);
        throw new Error(`Failed to generate AI response: ${error.message}`);
    }
};
