import Groq from 'groq-sdk';
import { supabase } from '../config/supabase.js';

let groqClient;

const createGroqClient = () => {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
        console.warn('[Groq Service] GROQ_API_KEY is not configured. AI responses will be disabled.');
        return null;
    }
    return new Groq({ apiKey });
};

const isInvalidApiKeyError = (error) => {
    if (!error) return false;
    const message = String(error.message || error).toLowerCase();
    return error.status === 401 || message.includes('invalid api key') || message.includes('invalid_api_key');
};

const summarizeRequests = (requests) => {
    if (!requests || requests.length === 0) return 'None.';
    return requests
        .slice(0, 3)
        .map(r => `• ${r.title || 'Request'} (${r.status || 'unknown'}) on ${new Date(r.created_at || r.requested_at || Date.now()).toLocaleDateString()}`)
        .join('\n');
};

const summarizeMeetings = (meetings) => {
    if (!meetings || meetings.length === 0) return 'None.';
    return meetings
        .slice(0, 3)
        .map(m => `• ${m.title || 'Meeting'} on ${m.meeting_date || 'unknown date'} at ${m.start_time || 'unknown time'}`)
        .join('\n');
};

export const generateChatResponse = async (user, message, sessionHistory) => {
    if (!groqClient) {
        groqClient = createGroqClient();
    }

    if (!groqClient) {
        throw new Error('AI chat is unavailable because the Groq API key is not configured or invalid.');
    }

    const tDbStart = Date.now();
    let recentRequests = [];
    let participations = [];

    try {
        const [requestsRes, participationsRes] = await Promise.all([
            supabase.from('requests').select('id,title,status,created_at').eq('employee_id', user.id).limit(5),
            supabase.from('meeting_participants').select('meeting_id').eq('employee_id', user.id)
        ]);

        if (requestsRes.data) recentRequests = requestsRes.data;
        if (participationsRes.data) participations = participationsRes.data;
    } catch (e) {
        console.warn('Could not fetch requests or participations context in parallel', e?.message || e);
    }

    let upcomingMeetings = [];
    try {
        const meetingIds = (participations || []).map(p => p.meeting_id).filter(Boolean);
        let query = supabase
            .from('meetings')
            .select('id,title,meeting_date,start_time')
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
        console.warn('Could not fetch meetings context', e?.message || e);
    }
    console.log(`[Groq Service] Context DB fetch (requests + meetings) took ${Date.now() - tDbStart}ms`);

    const roleSpecificInstructions = user.role === 'manager'
        ? "You are speaking to a Manager. Provide high-level insights, focus on team statistics when asked, and assist with approvals or management tasks."
        : "You are speaking to an Employee. Focus on their personal tasks, requests, and upcoming meetings.";

    const systemInstruction = `You are a helpful AI assistant for the Mosofty Internal Project Management Platform.
Your goal is to answer questions about the platform, explain functionalities, and provide data summaries.
Be concise and professional.

Role Context: ${roleSpecificInstructions}
Current User: ${user.fullname} (${user.email})

Here is the current relevant context for the user:
Recent Requests:
${summarizeRequests(recentRequests)}
Upcoming Meetings:
${summarizeMeetings(upcomingMeetings)}
`;

    const formattedHistory = sessionHistory
        .slice(-8)
        .map(msg => ({ role: msg.role === 'model' ? 'assistant' : 'user', content: msg.content }));

    const messages = [
        { role: 'system', content: systemInstruction },
        ...formattedHistory,
        { role: 'user', content: message }
    ];

    const tApiStart = Date.now();
    try {
        console.log(`[Groq Service] Sending request to Groq API... messageCount=${messages.length}`);

        const response = await groqClient.chat.completions.create({
            model: 'llama-3.1-8b-instant',
            messages,
            temperature: 0.7,
            max_tokens: 256
        });

        console.log(`[Groq Service] Received raw response from Groq in ${Date.now() - tApiStart}ms`);
        const responseText = response.choices?.[0]?.message?.content || '';
        console.log(`[Groq Service] Extracted final response text length=${responseText.length}`);

        return responseText;
    } catch (error) {
        console.error(`[Groq Service] Error calling Groq API after ${Date.now() - tApiStart}ms:`, error);

        if (isInvalidApiKeyError(error)) {
            return 'Sorry, the AI assistant is currently disabled because the Groq API key is invalid or missing. Please contact your administrator to configure the key.';
        }

        throw new Error(`Failed to generate AI response: ${error?.message || 'Unknown error'}`);
    }
};
