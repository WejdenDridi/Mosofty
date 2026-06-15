import { supabase } from '../config/supabase.js';

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized: Missing or invalid token format' });
    }

    const token = authHeader.split(' ')[1];
    
    // Verify the JWT token with Supabase Auth
    const { data: { user }, error } = await supabase.auth.getUser(token);
    
    if (error || !user) {
      console.warn('Authentication failed. Error:', error?.message);
      return res.status(401).json({ error: 'Unauthorized: Invalid or expired session', details: error?.message });
    }

    // Retrieve user role from profiles table
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('fullname, email, role')
      .eq('id', user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return res.status(401).json({ error: 'Unauthorized: User profile not found' });
    }

    // Attach user profile to the request object
    req.user = {
      id: user.id,
      email: profile.email,
      fullname: profile.fullname,
      role: profile.role // 'manager' or 'employee'
    };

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
