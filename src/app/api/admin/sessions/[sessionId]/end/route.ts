import { after } from "next/server";
import { AppError } from "@/domain/errors";
import { requireSessionOwner } from "@/lib/auth/require-admin";
import { apiError, noStoreJson } from "@/lib/http/api-response";
import { SupabaseCaptionBroadcaster } from "@/lib/realtime/caption-broadcaster";
import { processSummary } from "@/lib/summaries/process-summary";
import { logError, logEvent } from "@/lib/observability/logger";

export const maxDuration = 30;

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  try {
    const { sessionId } = await params;
    const { session, room, service } = await requireSessionOwner(sessionId);
    const waitForEnded = async () => {
      for (let attempt = 0; attempt < 44; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        const { data: current } = await service.from("lecture_sessions").select("*").eq("id", sessionId).single();
        if (current?.status === "ENDED") return noStoreJson({ session: current });
      }
      throw new AppError("SESSION_CONFLICT", "강의 종료 처리가 진행 중입니다.", 409);
    };
    if (!request.headers.get("Idempotency-Key"))
      throw new AppError("VALIDATION_ERROR", "Idempotency-Key 헤더가 필요합니다.", 400);
    if (session.status === "ENDED") return noStoreJson({ session });
    if (session.status === "ENDING") return waitForEnded();
    if (!["STARTING", "LIVE", "PAUSED", "RECONNECTING", "ERROR", "ENDING"].includes(session.status)) {
      throw new AppError("INVALID_TRANSITION", "현재 상태에서는 종료할 수 없습니다.", 409);
    }
    const requestedAt = Date.now();
    const { data: claimed } = await service
      .from("lecture_sessions")
      .update({ status: "ENDING" })
      .eq("id", sessionId)
      .eq("status", session.status)
      .select("id")
      .maybeSingle();
    if (!claimed) return waitForEnded();
    await service.from("rooms").update({ status: "ENDING" }).eq("id", room.id);
    const broadcaster = new SupabaseCaptionBroadcaster();
    try {
      await broadcaster.broadcast(`session:${session.public_ref}`, {
        type: "session.state",
        sessionId,
        state: "ENDING",
        emittedAt: new Date(requestedAt).toISOString(),
      });
    } catch (broadcastError) {
      logError("session.ending_broadcast_failed", {
        sessionId,
        errorType: broadcastError instanceof Error ? broadcastError.name : typeof broadcastError,
      });
    }

    await new Promise((resolve) => setTimeout(resolve, 10_000));
    const endedAt = new Date().toISOString();
    const { data, error } = await service
      .from("lecture_sessions")
      .update({ status: "ENDED", ended_at: endedAt, drain_ms: Date.now() - requestedAt })
      .eq("id", sessionId)
      .select()
      .single();
    if (error) throw error;
    await service.from("rooms").update({ status: "ENDED" }).eq("id", room.id);
    await service
      .from("lecture_summaries")
      .upsert({ session_id: sessionId, status: "PENDING", attempt_count: 0 }, { onConflict: "session_id" });
    try {
      await broadcaster.broadcast(`session:${session.public_ref}`, {
        type: "session.state",
        sessionId,
        state: "ENDED",
        emittedAt: endedAt,
      });
    } catch (broadcastError) {
      logError("session.ended_broadcast_failed", {
        sessionId,
        errorType: broadcastError instanceof Error ? broadcastError.name : typeof broadcastError,
      });
    }
    logEvent("session.ended", { sessionId, drainMs: Date.now() - requestedAt });
    after(() => processSummary(sessionId));
    return noStoreJson({ session: data });
  } catch (error) {
    return apiError(error);
  }
}
