# Mosofty Backend API — Meeting Management

This Express API handles meeting creation, listings, updates, deletions, and synchronizes automatically with Google Calendar to generate Google Meet links.

## 🛠️ Google Cloud Console Setup

To enable automated Google Meet generation, you need to configure a Google Cloud Console Project.

### 1. Create a Google Cloud Project
1. Go to the [Google Cloud Console](https://console.cloud.google.com/).
2. Click on the project dropdown and select **New Project**. Name it `Mosofty System` (or similar) and click **Create**.

### 2. Enable Google Calendar API
1. Navigate to **APIs & Services > Library** via the left sidebar.
2. Search for `Google Calendar API`.
3. Click on **Google Calendar API** and select **Enable**.

### 3. Configure OAuth Consent Screen
1. Go to **APIs & Services > OAuth consent screen**.
2. Select **External** (or **Internal** if you have a Google Workspace account) and click **Create**.
3. Fill out the required App Details (e.g., App Name: `Mosofty`, User support email, Developer contact email) and click **Save and Continue**.
4. In the **Scopes** step, click **Add or Remove Scopes**, search for `.../auth/calendar` scope, check it, and click **Update**.
5. In the **Test users** step, add the specific Google email account that you plan to link to the system. Click **Save and Continue** and finish.

### 4. Create OAuth 2.0 Credentials
1. Go to **APIs & Services > Credentials**.
2. Click **+ Create Credentials** at the top and select **OAuth client ID**.
3. Set **Application type** to `Web application`.
4. Name it `Mosofty Web Server`.
5. Under **Authorized redirect URIs**, click **+ Add URI** and enter:
   `http://localhost:3000/auth/google/callback`
6. Click **Create**.
7. Copy the generated **Client ID** and **Client Secret**.

---

## 🚀 Backend Setup & Execution

### 1. Configure Environment Variables
Rename the `.env.example` in the backend folder to `.env` (already created locally for you) and paste your credentials:
```env
PORT=3000
SUPABASE_URL=https://your-project.id.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
GOOGLE_CLIENT_ID=your-copied-google-client-id
GOOGLE_CLIENT_SECRET=your-copied-google-client-secret
GOOGLE_REDIRECT_URI=http://localhost:3000/auth/google/callback
```

### 2. Install Dependencies & Start Server
Run the following commands in the `backend` folder:
```bash
npm install
npm run dev
```

### 3. Link Google Calendar Account (One-Time Setup)
To grant the backend server access to generate links on behalf of your Google Account:
1. Make sure your server is running.
2. Open your web browser and navigate to:
   `http://localhost:3000/auth/google`
3. Log in with the Google Account that you added as a test user and click **Allow** (ignore warning screen if in testing mode).
4. Upon successful redirection, you will see a confirmation screen. The refresh token is now securely saved in your Supabase `system_settings` table!
