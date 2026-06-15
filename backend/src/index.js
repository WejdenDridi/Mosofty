import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';
import { requireAuth } from './middlewares/auth.middleware.js';
import {
  getMeetings,
  getMeetingById,
  createMeeting,
  updateMeeting,
  deleteMeeting,
  googleAuthStart,
  googleAuthCallback,
  createInstantMeeting,
  acceptMeetingRequest,
  rejectMeetingRequest
} from './controllers/meetings.controller.js';
import { getNotifications, markAsRead } from './controllers/notifications.controller.js';
import { getSessions, getSessionMessages, sendMessage } from './controllers/chatbot.controller.js';
import { forgotPassword, resetPassword } from './controllers/auth.controller.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS for frontend requests
const allowedOrigins = [
  'http://localhost:4200',
  'http://127.0.0.1:4200',
  'http://localhost:55008',
  'http://127.0.0.1:55008',
  'http://localhost:52073',
  'http://127.0.0.1:52073',
  'http://[::1]:52073',
  'http://192.168.1.27:4200'
];

app.use(cors({
  origin: function (origin, callback) {
    if (!origin) {
      // Allow requests with no origin (like curl or server-to-server calls)
      return callback(null, true);
    }

    try {
      const url = new URL(origin);
      const normalizedHost = url.hostname.toLowerCase();
      const isLocalhost = ['localhost', '127.0.0.1', '::1'].includes(normalizedHost);
      const isLocalNetwork = normalizedHost.startsWith('192.168.');

      if (allowedOrigins.includes(origin) || isLocalhost || isLocalNetwork) {
        return callback(null, true);
      }
    } catch (err) {
      // If the origin header isn't a valid URL, reject it.
    }

    callback(new Error('Not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'Origin', 'X-Requested-With'],
  credentials: true
}));

app.use(express.json());

// Public Health Check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date() });
});

// Google Calendar OAuth Endpoints
app.get('/auth/google', googleAuthStart);
app.get('/auth/google/callback', googleAuthCallback);

// Custom Auth Endpoints (Forgot / Reset Password)
const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // Limit each IP to 5 requests per windowMs
  message: { error: 'Too many password reset attempts from this IP, please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

app.post('/auth/forgot-password', forgotPasswordLimiter, forgotPassword);
app.post('/auth/reset-password', resetPassword);

// Protected Meeting Management Endpoints
app.get('/meetings', requireAuth, getMeetings);
app.get('/meetings/:id', requireAuth, getMeetingById);
app.post('/meetings', requireAuth, createMeeting);
app.post('/meetings/instant', requireAuth, createInstantMeeting);
app.put('/meetings/:id', requireAuth, updateMeeting);
app.delete('/meetings/:id', requireAuth, deleteMeeting);

// Invite users to meeting
import { inviteToMeeting } from './controllers/meetings.controller.js';
app.post('/meetings/:id/invite', requireAuth, inviteToMeeting);

// Meeting Actions
app.post('/meeting-requests/:id/accept', requireAuth, acceptMeetingRequest);
app.post('/meeting-requests/:id/reject', requireAuth, rejectMeetingRequest);

// Notifications Endpoints
app.get('/notifications', requireAuth, getNotifications);
app.patch('/notifications/:id/read', requireAuth, markAsRead);

// Chatbot Endpoints
app.get('/chatbot/sessions', requireAuth, getSessions);
app.get('/chatbot/sessions/:sessionId/messages', requireAuth, getSessionMessages);
app.post('/chatbot/message', requireAuth, sendMessage);

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled Server Error:', err);
  res.status(500).json({
    error: 'Internal Server Error',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

let server;
let currentPort = parseInt(PORT, 10);
const maxPort = currentPort + 10;

const startServer = (port) => {
  server = app.listen(port, () => {
    console.log(`Mosofty Backend API running on port ${port}`);
  }).on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Error: EADDRINUSE: address already in use :::${port}`);
      if (port < maxPort) {
        console.log(`Automatically falling back to port ${port + 1}...`);
        startServer(port + 1);
      } else {
        console.error('All fallback ports are in use. Could not start server.');
        process.exit(1);
      }
    } else {
      console.error('Server error:', err);
    }
  });
};

// Prevent duplicate executions
if (!global.__SERVER_STARTED__) {
  global.__SERVER_STARTED__ = true;
  startServer(currentPort);
}

// Graceful Shutdown Handling
const gracefulShutdown = (signal) => {
  console.log(`\nReceived ${signal}. Shutting down gracefully...`);
  if (server) {
    server.close(() => {
      console.log('Server closed out remaining connections.');
      process.exit(0);
    });

    // Force close after 5 seconds
    setTimeout(() => {
      console.error('Could not close connections in time, forcefully shutting down');
      process.exit(1);
    }, 5000).unref();
  } else {
    process.exit(0);
  }
};

// Handle nodemon / node --watch restarts
process.once('SIGUSR2', () => {
  if (server) {
    server.close(() => {
      process.kill(process.pid, 'SIGUSR2');
    });
  } else {
    process.kill(process.pid, 'SIGUSR2');
  }
});

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
