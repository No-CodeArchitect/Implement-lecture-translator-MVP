import { AppError } from "@/domain/errors";
import { requireSessionOwner } from "@/lib/auth/require-admin";
import { apiError, noStoreJson } from "@/lib/http/api-response";
import { SupabaseCaptionBroadcaster } from "@/lib/realtime/caption-broadcaster";

export async function POST(_: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  try {
    const { sessionId } = await params;
    const { session, room, service } = await requireSessionOwner(sessionId);
    if (session.status === "LIVE") return noStoreJson({ session });
    if (session.status !== "PAUSED")
      throw new AppError("INVALID_TRANSITION", "일시정지 상태에서만 재개할 수 있습니다.", 409);
    const { data, error } = await service
      .from("lecture_sessions")
      .update({ status: "LIVE", paused_at: null, last_heartbeat_at: new Date().toISOString() })
      .eq("id", sessionId)
      .eq("status", "PAUSED")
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
