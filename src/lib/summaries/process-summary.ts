import { OpenAISummaryGenerator } from "@/lib/openai/summary-generator";
import { createServiceSupabase } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/env";
import { logError, logEvent } from "@/lib/observability/logger";

export async function processSummary(sessionId: string) {
  const service = createServiceSupabase();
  const env = serverEnv();
  const { data: segments, error } = await service
    .from("caption_segments")
    .select("source_text, translated_text")
    .eq("session_id", sessionId)
    .order("sequence_no");
  if (error) throw error;
  const korean = (segments ?? [])
    .map((s) => s.translated_text)
    .join("\n")
    .trim();
  const english = (segments ?? [])
    .map((s) => s.source_text)
    .filter(Boolean)
    .join("\n")
    .trim();
  if (korean.length < 40) {
    await service
      .from("lecture_summaries")
      .update({ status: "FAILED", last_error_code: "TRANSCRIPT_TOO_SHORT" })
      .eq("session_id", sessionId);
    return;
  }
  const generator = new OpenAISummaryGenerator();
  for (let attempt = 1; attempt <= env.SUMMARY_MAX_RETRIES; attempt += 1) {
    await service
      .from("lecture_summaries")
      .update({ status: "PROCESSING", attempt_count: attempt, last_error_code: null })
      .eq("session_id", sessionId);
    try {
      const content = await generator.generate(korean, english);
      await service
        .from("lecture_summaries")
        .update({ status: "COMPLETED", content, last_error_code: null, next_attempt_at: null })
        .eq("session_id", sessionId);
      logEvent("summary.completed", { sessionId, attempt });
      return;
    } catch (error) {
      const final = attempt === env.SUMMARY_MAX_RETRIES;
      await service
        .from("lecture_summaries")
        .update({
          status: final ? "FAILED" : "PENDING",
          last_error_code: "SUMMARY_UPSTREAM_ERROR",
          next_attempt_at: final ? null : new Date(Date.now() + 2 ** attempt * 1_000).toISOString(),
        })
        .eq("session_id", sessionId);
      logError("summary.failed", { sessionId, attempt, errorType: error instanceof Error ? error.name : typeof error });
      if (!final) await new Promise((resolve) => setTimeout(resolve, 2 ** attempt * 250));
    }
  }
}
