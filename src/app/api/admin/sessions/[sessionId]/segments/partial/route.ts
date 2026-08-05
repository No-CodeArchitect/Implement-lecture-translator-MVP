import { requireSessionOwner } from "@/lib/auth/require-admin";
import { apiError, noStoreJson } from "@/lib/http/api-response";
import { SupabaseCaptionBroadcaster } from "@/lib/realtime/caption-broadcaster";
import { partialSegmentSchema } from "@/lib/validation/schemas";
import { cleanTranscript } from "@/domain/caption-events";

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  try {
    const { sessionId } = await params;
    const { session } = await requireSessionOwner(sessionId);
    const input = partialSegmentSchema.parse(await request.json());
    await new SupabaseCaptionBroadcaster().broadcast(`session:${session.public_ref}`, {
      type: "caption.partial",
      sessionId,
      utteranceId: input.utteranceId,
      revision: input.revision,
      sourceText: cleanTranscript(input.sourceText) || undefined,
      translatedText: cleanTranscript(input.translatedText) || undefined,
      emittedAt: new Date().toISOString(),
    });
    return noStoreJson({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
