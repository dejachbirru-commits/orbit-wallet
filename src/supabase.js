import { createClient } from '@supabase/supabase-js';

// Public client configuration supplied for the ORBIT project.
// These values are intentionally client-visible; never place a service-role
// or Supabase secret key in this file or in a browser/Android build.
const DEFAULT_SUPABASE_URL = 'https://yreldfrbqpocgymszoif.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX';

const url = import.meta.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL;
const key =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  DEFAULT_SUPABASE_PUBLISHABLE_KEY;

export const supabaseConfigured = Boolean(url && key);
export const supabase = supabaseConfigured
  ? createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;
