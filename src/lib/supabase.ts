/// <reference types="vite/client" />
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://uofwwsisnrypyzpixlzu.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVvZnd3c2lzbnJ5cHl6cGl4bHp1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc5NTc3ODgsImV4cCI6MjA5MzUzMzc4OH0.RF2Tyyh3u7t6M7mub2Ne6OKheFNIjL6LtYyGYnvOEAA';

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables');
}

let cleanUrl = supabaseUrl.trim();
try {
  const urlObj = new URL(cleanUrl);
  cleanUrl = urlObj.origin;
} catch (e) {
  cleanUrl = cleanUrl.replace(/\/rest\/v1\/?$/, '');
}

export const supabase = createClient(cleanUrl, supabaseAnonKey.trim(), {
  global: {
    fetch: (...args: Parameters<typeof fetch>) => {
      return fetch(...args).catch(err => {
        console.warn('Supabase fetch failed. This may be caused by an AdBlocker (like uBlock Origin or Brave Shields) blocking the .supabase.co domain, or a network disconnection.', err);
        throw err;
      });
    }
  }
});
