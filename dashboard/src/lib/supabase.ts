import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL ?? '';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';

/** Null when the dashboard was built without a Supabase project. Access control is RLS in supabase/migrations. */
export const supabase = url.startsWith('https://') || url.startsWith('http://localhost') ? createClient(url, key) : null;
