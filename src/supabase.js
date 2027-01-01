import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { createClient } from '@supabase/supabase-js';

const publicConfig = Constants.expoConfig?.extra?.supabase ?? {};
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || publicConfig.url;
const supabasePublishableKey =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || publicConfig.publishableKey;

export const supabase =
  supabaseUrl && supabasePublishableKey
    ? createClient(supabaseUrl, supabasePublishableKey, {
        auth: {
          storage: AsyncStorage,
          autoRefreshToken: true,
          persistSession: true,
          flowType: 'pkce',
          detectSessionInUrl: false,
        },
      })
    : null;
