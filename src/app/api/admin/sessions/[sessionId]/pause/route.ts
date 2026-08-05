import { AppError } from "@/domain/errors";
import { requireSessionOwner } from "@/lib/auth/require-admin";
import { apiError, noStoreJson } from "@/lib/http/api-response";
import { SupabaseCaptionBroadcaster } from "@/lib/realtime/caption-broadcaster";

export async function POST(_: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  try {
    const { sessionId } = await params;
    const { session, room, service } = await requireSessionOwner(sessionId);
    if (session.status === "PAUSED") return noStoreJson({ session });
    if (session.status !== "LIVE")
      throw new AppError("INVALID_TRANSITION", "라이브 상태에서만 일시정지할 수 있습니다.", 409);
    const { data, error } = await service
      .from("lecture_sessions")
      .update({ status: "PAUSED", paused_at: new Date().toISOString() })
      .eq("id", sessionId)
      .eq("status", "LIVE")
      .select()
      .single();
    if (error) throw error;
    await service.from("rooms").update({ status: "PAUSED" }).eq("id", room.id);
    await new SupabaseCaptionBroadcaster().broadcast(`session:${session.public_ref}`, {
      type: "session.state",
      sessionId,
      state: "PAUSED",
      emittedAt: new Date().toISOString(),
    });
    return noStoreJson({ session: data });
  } catch (error) {
    return apiError(error);
  }
}
