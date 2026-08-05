import type { CaptionEvent } from "@/domain/caption-events";
import { serverEnv } from "@/lib/env";

export interface CaptionBroadcaster {
  broadcast(topic: string, event: CaptionEvent): Promise<void>;
}

export class SupabaseCaptionBroadcaster implements CaptionBroadcaster {
  async broadcast(topic: string, event: CaptionEvent) {
    const env = serverEnv();
    const response = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ messages: [{ topic, event: "caption", payload: event, private: true }] }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error(`Broadcast failed (${response.status})`);
  }
}
