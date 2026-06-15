import { google } from 'googleapis';
import { supabase } from './supabase.js';
import dotenv from 'dotenv';

dotenv.config();

const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT_URI
);

/**
 * Fetches the Google Refresh Token from the database system_settings
 * or falls back to the environment variable.
 */
export async function getGoogleAuthClient() {
  try {
    // 1. Try to fetch from Supabase system_settings
    const { data, error } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', 'google_refresh_token')
      .maybeSingle();

    let refreshToken = data?.value;

    // 2. Fall back to environment variable if database doesn't have it
    if (!refreshToken) {
      refreshToken = process.env.GOOGLE_REFRESH_TOKEN;
    }

    if (!refreshToken) {
      console.warn('Google Calendar API Warning: No refresh token found. Google Meet generation will fail. Please authenticate via /auth/google.');
      return oauth2Client;
    }

    oauth2Client.setCredentials({
      refresh_token: refreshToken
    });

    return oauth2Client;
  } catch (err) {
    console.error('Error fetching Google Refresh Token:', err);
    return oauth2Client;
  }
}

export { oauth2Client };
