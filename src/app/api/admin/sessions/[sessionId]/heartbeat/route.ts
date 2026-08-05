import { AppError } from "@/domain/errors";
import { requireSessionOwner } from "@/lib/auth/require-admin";
import { serverEnv } from "@/lib/env";
import { apiError, noStoreJson } from "@/lib/http/api-response";

export async function POST(_: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  try {
    const { sessionId } = await params;
    const { session, service } = await requireSessionOwner(sessionId);
    const elapsedMinutes = (Date.now() - new Date(session.created_at).getTime()) / 60_000;
    const allowed = elapsedMinutes < serverEnv().SESSION_MAX_MINUTES;
    const { error } = await service
      .from("lecture_sessions")
      .update({
        last_heartbeat_at: new Date().toISOString(),
        error_code: allowed ? session.error_code : "SESSION_TIME_LIMIT",
      })
      .eq("id", sessionId);
    if (error) throw error;
    if (!allowed) throw new AppError("SESSION_CONFLICT", "최대 강의 시간을 초과했습니다. 강의를 종료해 주세요.", 409);
    return noStoreJson({ alive: true, elapsedMinutes: Math.floor(elapsedMinutes) });
  } catch (error) {
    return apiError(error);
  }
}
