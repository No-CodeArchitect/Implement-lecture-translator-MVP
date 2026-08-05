import { cleanTranscript } from "@/domain/caption-events";
import { AppError } from "@/domain/errors";
import { requireSessionOwner } from "@/lib/auth/require-admin";
import { apiError, noStoreJson } from "@/lib/http/api-response";
import { SupabaseCaptionBroadcaster } from "@/lib/realtime/caption-broadcaster";
import { finalizeSegmentSchema } from "@/lib/validation/schemas";

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  try {
    const { sessionId } = await params;
    const { session, service } = await requireSessionOwner(sessionId);
    const input = finalizeSegmentSchema.parse(await request.json());
    const translatedText = cleanTranscript(input.translatedText);
    if (!translatedText) throw new AppError("VALIDATION_ERROR", "빈 자막은 저장할 수 없습니다.", 400);
    const { data, error } = await service.rpc("finalize_caption_segment", {
      p_session_id: sessionId,
      p_idempotency_key: input.idempotencyKey,
      p_utterance_id: input.utteranceId,
      p_source_text: cleanTranscript(input.sourceText),
      p_translated_text: translatedText,
      p_source_started_at_ms: input.sourceStartedAtMs ?? null,
      p_source_ended_at_ms: input.sourceEndedAtMs ?? null,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    const event = {
      type: "caption.final" as const,
      sessionId,
      utteranceId: row.utterance_id,
      sequenceNo: row.sequence_no,
      sourceText: row.source_text ?? undefined,
      translatedText: row.translated_text,
      sourceStartedAtMs: row.source_started_at_ms ?? undefined,
      sourceEndedAtMs: row.source_ended_at_ms ?? undefined,
      finalizedAt: row.finalized_at,
    };
    await new SupabaseCaptionBroadcaster().broadcast(`session:${session.public_ref}`, event);
    return noStoreJson({ segment: row, event });
  } catch (error) {
    return apiError(error);
  }
}
