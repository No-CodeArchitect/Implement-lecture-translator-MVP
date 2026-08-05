import { after } from "next/server";
import { AppError } from "@/domain/errors";
import { requireSessionOwner } from "@/lib/auth/require-admin";
import { apiError, noStoreJson } from "@/lib/http/api-response";
import { processSummary } from "@/lib/summaries/process-summary";

export async function POST(_: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  try {
    const { sessionId } = await params;
    const { session, service } = await requireSessionOwner(sessionId);
    if (session.status !== "ENDED") throw new AppError("SESSION_CONFLICT", "종료된 강의만 요약할 수 있습니다.", 409);
    await service
      .from("lecture_summaries")
      .upsert(
        { session_id: sessionId, status: "PENDING", attempt_count: 0, last_error_code: null },
        { onConflict: "session_id" },
      );
    after(() => processSummary(sessionId));
    return noStoreJson({ status: "PENDING" }, { status: 202 });
  } catch (error) {
    return apiError(error);
  }
}
