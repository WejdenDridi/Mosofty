import { supabase } from '../config/supabase.js';

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    console.log('[Auth] requireAuth invoked. authorization present?', !!authHeader);
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.warn('[Auth] Missing or invalid Authorization header. Header value:', authHeader);
      return res.status(401).json({ error: 'Unauthorized: Missing or invalid token format' });
    }

    const token = authHeader.split(' ')[1];
    console.log('[Auth] Token length:', token ? token.length : 0);

    // Verify the JWT token with Supabase Auth
    const { data: getUserData, error: getUserError } = await supabase.auth.getUser(token);
    const user = getUserData?.user;

    if (getUserError || !user) {
      console.warn('[Auth] Authentication failed. getUser error:', getUserError?.message, 'user:', user);
      return res.status(401).json({ error: 'Unauthorized: Invalid or expired session', details: getUserError?.message });
    }

    // Retrieve user role from profiles table
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('fullname, email, role')
      .eq('id', user.id)
      .maybeSingle();

    if (profileError || !profile) {
      console.warn('[Auth] Profile lookup failed for user id:', user.id, 'error:', profileError?.message);
      // Attempt to auto-create a profile record to avoid permission errors (server has service role)
      try {
        const fullname = user.user_metadata?.full_name || user.email || 'Unknown User';
        const email = user.email || '';
        const role = 'employee';
        const { data: created, error: createErr } = await supabase
          .from('profiles')
          .insert({ id: user.id, email, fullname, role })
          .select()
          .maybeSingle();

        if (createErr) {
          console.error('[Auth] Failed to auto-create profile for user:', user.id, 'error:', createErr.message);
          return res.status(401).json({ error: 'Unauthorized: User profile not found', details: profileError?.message });
        }

        req.user = {
          id: created.id,
          email: created.email,
          fullname: created.fullname,
          role: created.role
        };
        console.log('[Auth] Auto-created profile for user:', req.user.id, req.user.email);
        return next();
      } catch (createCatchErr) {
        console.error('[Auth] Exception while auto-creating profile:', createCatchErr);
        return res.status(401).json({ error: 'Unauthorized: User profile not found', details: profileError?.message });
      }
    }

    // Attach user profile to the request object
    req.user = {
      id: user.id,
      email: profile.email,
      fullname: profile.fullname,
      role: profile.role // 'manager' or 'employee'
    };
    console.log('[Auth] Authenticated user:', req.user.id, req.user.email, 'role:', req.user.role);

    next();
  } catch (err) {
    console.error('Authentication middleware error:', err);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

export function requireManager(req, res, next) {
  if (req.user?.role !== 'manager') {
    return res.status(403).json({ error: 'Forbidden: Managers only' });
  }
  next();
}
