import { supabase } from '../config/supabase.js';
import { generateChatResponse } from '../services/groq.service.js';

export const getSessions = async (req, res) => {
    try {
        console.log(`[Chatbot GET /sessions] User: ${req.user.email}`);
        const { data, error } = await supabase
            .from('chatbot_sessions')
            .select('*')
            .eq('user_id', req.user.id)
            .order('updated_at', { ascending: false });

        if (error) throw error;
        res.json(data);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

export const getSessionMessages = async (req, res) => {
    try {
        console.log(`[Chatbot GET /sessions/:sessionId/messages] User: ${req.user.email}, Session: ${req.params.sessionId}`);
        const { data, error } = await supabase
            .from('chatbot_messages')
            .select('*')
            .eq('session_id', req.params.sessionId)
            .order('created_at', { ascending: true });

        if (error) throw error;
        res.json(data);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

export const sendMessage = async (req, res) => {
    const startTime = Date.now();
    try {
        console.log(`[Chatbot POST /message] Start processing message from user: ${req.user?.email}`);
        const { message, sessionId } = req.body;
        const user = req.user; // from auth middleware

        console.log(`[Chatbot POST /message] Input -> message: "${message}", sessionId: ${sessionId}`);

        if (!message) {
            console.log(`[Chatbot POST /message] Error: Message is required`);
            return res.status(400).json({ error: 'Message is required' });
        }

        let currentSessionId = sessionId;
        let previousHistory = [];

        const tDbStart = Date.now();
        if (!currentSessionId) {
            // create session
            const { data: session, error: sessionError } = await supabase
                .from('chatbot_sessions')
                .insert([{ user_id: user.id }])
                .select()
                .single();
            if (sessionError) throw sessionError;
            currentSessionId = session.id;

            // save user message (new session, so history is empty)
            const { data: userMsgData, error: msgError } = await supabase
                .from('chatbot_messages')
                .insert([{ session_id: currentSessionId, role: 'user', content: message }])
                .select()
                .single();
            if (msgError) throw msgError;
        } else {
            // For existing sessions, insert the new message and fetch previous history in parallel!
            const [userMsgRes, historyRes] = await Promise.all([
                supabase
                    .from('chatbot_messages')
                    .insert([{ session_id: currentSessionId, role: 'user', content: message }])
                    .select()
                    .single(),
                supabase
                    .from('chatbot_messages')
                    .select('*')
                    .eq('session_id', currentSessionId)
                    .order('created_at', { ascending: true })
            ]);

            if (userMsgRes.error) throw userMsgRes.error;
            if (historyRes.error) throw historyRes.error;

            // Filter out the newly inserted message in case the parallel select fetched it
            const newMsgId = userMsgRes.data.id;
            previousHistory = historyRes.data.filter(h => h.id !== newMsgId);
        }
        console.log(`[Chatbot POST /message] DB message saving & history retrieval took ${Date.now() - tDbStart}ms`);

        // update session timestamp (non-blocking fire-and-forget to avoid round-trip latency)
        supabase
            .from('chatbot_sessions')
            .update({ updated_at: new Date() })
            .eq('id', currentSessionId)
            .then(({ error }) => {
                if (error) console.error('Error updating session timestamp:', error);
            });

        const tGroqStart = Date.now();
        console.log(`[Chatbot POST /message] Calling generateChatResponse...`);
        const aiResponseText = await generateChatResponse(user, message, previousHistory);
        console.log(`[Chatbot POST /message] generateChatResponse took ${Date.now() - tGroqStart}ms`);

        const tDbSaveAiStart = Date.now();
        // save AI message
        console.log(`[Chatbot POST /message] Saving AI response to database...`);
        const { data: aiMessageRow, error: aiMsgError } = await supabase
            .from('chatbot_messages')
            .insert([{ session_id: currentSessionId, role: 'model', content: aiResponseText }])
            .select()
            .single();

        if (aiMsgError) {
            console.error(`[Chatbot POST /message] Supabase insertion error for AI message:`, aiMsgError);
            throw aiMsgError;
        }
        console.log(`[Chatbot POST /message] Saving AI response to DB took ${Date.now() - tDbSaveAiStart}ms`);

        console.log(`[Chatbot POST /message] Returning final JSON to frontend. AI Message ID: ${aiMessageRow.id}`);
        console.log(`[Chatbot POST /message] Total request execution took ${Date.now() - startTime}ms`);
        res.json({
            sessionId: currentSessionId,
            message: aiMessageRow
        });
        console.log(`[Chatbot POST /message] Successfully completed request for session ${currentSessionId}`);
    } catch (error) {
        console.error('[Chatbot POST /message] Error:', error);
        res.status(500).json({ error: error.message || 'Internal Server Error', stack: error.stack });
    }
};
