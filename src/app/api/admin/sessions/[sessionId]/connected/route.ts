import { requireSessionOwner } from "@/lib/auth/require-admin";
import { apiError, noStoreJson } from "@/lib/http/api-response";
import { SupabaseCaptionBroadcaster } from "@/lib/realtime/caption-broadcaster";

export async function POST(_: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  try {
    const { sessionId } = await params;
    const { session, room, service } = await requireSessionOwner(sessionId);
    if (session.status === "LIVE") return noStoreJson({ session });
    const startedAt = session.started_at ?? new Date().toISOString();
    const { data, error } = await service
      .from("lecture_sessions")
      .update({ status: "LIVE", started_at: startedAt, last_heartbeat_at: new Date().toISOString(), error_code: null })
      .eq("id", sessionId)
      .in("status", ["STARTING", "RECONNECTING", "PAUSED"])
      .select()
      .single();
    if (error) throw error;
    await service.from("rooms").update({ status: "LIVE" }).eq("id", room.id);
    await new SupabaseCaptionBroadcaster().broadcast(`session:${session.public_ref}`, {
      type: "session.state",
      sessionId,
      state: "LIVE",
      emittedAt: new Date().toISOString(),
    });
    return noStoreJson({ session: data });
  } catch (error) {
    return apiError(error);
  }
}
