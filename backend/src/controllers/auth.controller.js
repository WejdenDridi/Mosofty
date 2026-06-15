import { supabase } from '../config/supabase.js';

export const forgotPassword = async (req, res) => {
  const { email } = req.body;
  
  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }

  try {
    console.log(`[Auth POST /forgot-password] Request received for: ${email}`);
    
    // Supabase built-in method to send an OTP via email for password recovery
    if (typeof supabase.auth.resetPasswordForEmail === 'function') {
      const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: 'http://localhost:4200/reset-password'
      });

      if (error) {
        console.warn(`[Auth POST /forgot-password] Supabase returned an error for ${email}:`, error.message || error);
      } else {
        console.log(`[Auth POST /forgot-password] Supabase response for ${email}:`, data);
      }
    } else {
      console.warn('[Auth POST /forgot-password] supabase.auth.resetPasswordForEmail is not available on this client.');
    }

    // Always return 200 OK to prevent user enumeration
    res.status(200).json({ message: 'If an account exists with this email, a password reset code has been sent.' });
  } catch (error) {
    console.error(`[Auth POST /forgot-password] Error processing request for ${email}:`, error);
    // Continue to return 200 OK to prevent user enumeration
    res.status(200).json({ message: 'If an account exists with this email, a password reset code has been sent.' });
  }
};

export const resetPassword = async (req, res) => {
  // We use 'token' as per the user's prompt (supabase.auth.verifyOtp({ email, token, type: 'recovery' }))
  const { email, token, newPassword } = req.body;

  if (!email || !token || !newPassword) {
    return res.status(400).json({ error: 'Email, token, and newPassword are required' });
  }

  try {
    console.log(`[Auth POST /reset-password] Verifying OTP for: ${email}`);
    
    // 1. First attempt: Verify the OTP (works when Supabase is configured to send codes)
    const { data: verifyData, error: verifyError } = await supabase.auth.verifyOtp({
      email,
      token,
      type: 'recovery'
    });

    let userId = verifyData?.user?.id;

    if (!userId) {
      console.warn(`[Auth POST /reset-password] OTP Verification did not return a user for ${email}:`, verifyError?.message);

      // 2. Fallback: support magic-link style tokens by trying to retrieve the user associated with the access token
      if (typeof supabase.auth.getUser === 'function') {
        try {
          const { data: userData, error: userError } = await supabase.auth.getUser(token);
          if (userError) {
            console.warn('[Auth POST /reset-password] supabase.auth.getUser returned error:', userError.message || userError);
          } else if (userData?.user?.id) {
            userId = userData.user.id;
            console.log(`[Auth POST /reset-password] Retrieved user via access token: ${userId}`);
          }
        } catch (e) {
          console.warn('[Auth POST /reset-password] Error calling supabase.auth.getUser:', e?.message || e);
        }
      }
    } else {
      console.log(`[Auth POST /reset-password] OTP verified successfully for user ID: ${userId}`);
    }

    if (!userId) {
      return res.status(400).json({ error: 'Invalid or expired reset code.' });
    }

    // 3. Update the password via Admin API
    const { error: updateError } = await supabase.auth.admin.updateUserById(
      userId,
      { password: newPassword }
    );

    if (updateError) {
      console.error(`[Auth POST /reset-password] Error updating password for ${userId}:`, updateError);
      return res.status(500).json({ error: 'Failed to update password. Please try again later.' });
    }

    console.log(`[Auth POST /reset-password] Password successfully updated for: ${email}`);
    res.status(200).json({ message: 'Password updated successfully.' });
  } catch (error) {
    console.error(`[Auth POST /reset-password] Unexpected error:`, error);
    res.status(500).json({ error: 'Internal server error.' });
  }
};
