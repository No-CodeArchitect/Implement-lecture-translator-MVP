import { AppError } from "@/domain/errors";
import { apiError, noStoreJson } from "@/lib/http/api-response";
import { createServiceSupabase } from "@/lib/supabase/server";
import { enforcePublicRateLimit } from "@/lib/security/rate-limit";

export async function GET(request: Request, { params }: { params: Promise<{ sessionPublicRef: string }> }) {
  try {
    const { sessionPublicRef } = await params;
    await enforcePublicRateLimit(request, "segment-sync", sessionPublicRef.slice(0, 8), 120);
    if (!/^[A-Za-z0-9_-]{32,}$/.test(sessionPublicRef))
      throw new AppError("NOT_FOUND", "세션을 찾을 수 없습니다.", 404);
    const after = Number(new URL(request.url).searchParams.get("after") ?? "0");
    if (!Number.isInteger(after) || after < 0)
      throw new AppError("VALIDATION_ERROR", "after 값이 올바르지 않습니다.", 400);
    const service = createServiceSupabase();
    const { data: session } = await service
      .from("lecture_sessions")
      .select("id,status")
      .eq("public_ref", sessionPublicRef)
      .maybeSingle();
    if (!session) throw new AppError("NOT_FOUND", "세션을 찾을 수 없습니다.", 404);
    const { data, error } = await service
      .from("caption_segments")
      .select(
        "sequence_no,utterance_id,source_text,translated_text,source_started_at_ms,source_ended_at_ms,finalized_at",
      )
      .eq("session_id", session.id)
      .gt("sequence_no", after)
      .order("sequence_no")
      .limit(250);
    if (error) throw error;
    return noStoreJson({
      sessionStatus: session.status,
      segments: (data ?? []).map((row) => ({
        sessionId: session.id,
        sequenceNo: row.sequence_no,
        utteranceId: row.utterance_id,
        sourceText: row.source_text,
        translatedText: row.translated_text,
        sourceStartedAtMs: row.source_started_at_ms,
        sourceEndedAtMs: row.source_ended_at_ms,
        finalizedAt: row.finalized_at,
      })),
    });
  } catch (error) {
    return apiError(error);
  }
}
