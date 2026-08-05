import { createClient } from "@supabase/supabase-js";

const baseUrl = process.env.SOAK_BASE_URL ?? "http://127.0.0.1:3000";
const publicToken = process.env.SOAK_PUBLIC_TOKEN;
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const participantCount = Number(process.env.SOAK_PARTICIPANTS ?? 50);
const durationMinutes = Number(process.env.SOAK_DURATION_MINUTES ?? 60);

if (!publicToken || !supabaseUrl || !anonKey) {
  throw new Error("SOAK_PUBLIC_TOKEN, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY are required");
}

const metrics = { connected: 0, channelErrors: 0, messages: 0, duplicates: 0, gaps: 0, heartbeatErrors: 0 };
const participants = [];
const authClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
const { data: anonymousAuth, error: anonymousAuthError } = await authClient.auth.signInAnonymously();
if (anonymousAuthError || !anonymousAuth.session) throw new Error("anonymous Realtime authentication failed");
const realtimeAccessToken = anonymousAuth.session.access_token;

async function join(index) {
  const response = await fetch(`${baseUrl}/api/public/rooms/${publicToken}/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!response.ok) throw new Error(`participant ${index} join failed: ${response.status}`);
  const joined = await response.json();
  const supabase = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
  await supabase.realtime.setAuth(realtimeAccessToken);
  let lastSequence = 0;
  const channel = supabase
    .channel(`session:${joined.sessionPublicRef}`, { config: { private: true } })
    .on("broadcast", { event: "caption" }, ({ payload }) => {
      if (payload.type !== "caption.final") return;
      metrics.messages += 1;
      if (payload.sequenceNo <= lastSequence) metrics.duplicates += 1;
      if (payload.sequenceNo > lastSequence + 1) metrics.gaps += 1;
      lastSequence = Math.max(lastSequence, payload.sequenceNo);
    })
    .subscribe((status) => {
      if (status === "SUBSCRIBED") metrics.connected += 1;
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") metrics.channelErrors += 1;
    });
  const heartbeat = setInterval(async () => {
    try {
      const result = await fetch(`${baseUrl}/api/public/rooms/${publicToken}/heartbeat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: joined.clientId }),
      });
      if (!result.ok) metrics.heartbeatErrors += 1;
    } catch {
      metrics.heartbeatErrors += 1;
    }
  }, 10_000);
  participants.push({ supabase, channel, heartbeat, clientId: joined.clientId });
}

await Promise.all(Array.from({ length: participantCount }, (_, index) => join(index + 1)));
await new Promise((resolve) => setTimeout(resolve, durationMinutes * 60_000));

for (const participant of participants) {
  clearInterval(participant.heartbeat);
  await participant.supabase.removeChannel(participant.channel);
  await fetch(`${baseUrl}/api/public/rooms/${publicToken}/leave`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId: participant.clientId }),
  });
}
await authClient.auth.signOut();

console.log(JSON.stringify({ ...metrics, participantCount, durationMinutes }, null, 2));
if (
  metrics.connected !== participantCount ||
  metrics.channelErrors ||
  metrics.duplicates ||
  metrics.gaps ||
  metrics.heartbeatErrors
)
  process.exitCode = 1;
