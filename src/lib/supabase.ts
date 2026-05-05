/// <reference types="vite/client" />
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://uofwwsisnrypyzpixlzu.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVvZnd3c2lzbnJ5cHl6cGl4bHp1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc5NTc3ODgsImV4cCI6MjA5MzUzMzc4OH0.RF2Tyyh3u7t6M7mub2Ne6OKheFNIjL6LtYyGYnvOEAA';

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
