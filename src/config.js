// The online database. Both values are meant to be public: the access rules in supabase/setup.sql decide what
// each signed-in person can see and do. Find them in Supabase: Project Settings -> API (Project URL, and the
// "anon" or "publishable" key).
// NEVER put the "service_role" or "secret" key here.
export default {
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL || 'https://mqbqhqocgoupbclmhirl.supabase.co',
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_h6gxXQJXfCuUeqJccpjf4g_RWyYWuzS',
}
