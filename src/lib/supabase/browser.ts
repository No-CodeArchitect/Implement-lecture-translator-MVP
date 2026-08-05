import { createBrowserClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

let client: ReturnType<typeof createBrowserClient> | undefined;
let participantClient: ReturnType<typeof createClient> | undefined;

export function createBrowserSupabase() {
  const env = publicEnv();
  client ??= createBrowserClient(env.url, env.anonKey);
  return client;
}

export function createParticipantSupabase() {
  const env = publicEnv();
  participantClient ??= createClient(env.url, env.anonKey, {
    auth: {
      storageKey: "lecture-flow-participant-auth",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
  return participantClient;
}
