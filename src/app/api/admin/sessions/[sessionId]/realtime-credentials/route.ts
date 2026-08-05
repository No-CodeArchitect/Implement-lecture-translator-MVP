import { AppError } from "@/domain/errors";
import { requireSessionOwner } from "@/lib/auth/require-admin";
import { serverEnv } from "@/lib/env";
import { apiError, noStoreJson } from "@/lib/http/api-response";
import { hashClientId } from "@/lib/security/tokens";

export async function POST(_: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  try {
    const { sessionId } = await params;
    const { user, session } = await requireSessionOwner(sessionId);
    if (!["STARTING", "LIVE", "RECONNECTING", "PAUSED"].includes(session.status)) {
      throw new AppError("SESSION_CONFLICT", "현재 상태에서는 실시간 연결을 만들 수 없습니다.", 409);
    }
    const env = serverEnv();
    if (Date.now() - new Date(session.created_at).getTime() > env.SESSION_MAX_MINUTES * 60_000) {
      throw new AppError("SESSION_CONFLICT", "설정된 최대 강의 시간을 초과했습니다. 현재 강의를 종료해 주세요.", 409);
    }
    const response = await fetch("https://api.openai.com/v1/realtime/translations/client_secrets", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
        "OpenAI-Safety-Identifier": hashClientId(user.id),
      },
      body: JSON.stringify({
        session: {
          model: env.OPENAI_REALTIME_TRANSLATION_MODEL,
          audio: {
            input: { transcription: { language: "en" } },
            output: { language: "ko" },
          },
        },
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      throw new AppError(
        "UPSTREAM_ERROR",
        "실시간 번역 연결을 준비하지 못했습니다.",
        503,
        response.status >= 500 || response.status === 429,
      );
    }
    const data = (await response.json()) as { value?: string; expires_at?: number };
    if (!data.value) throw new AppError("UPSTREAM_ERROR", "단기 연결 키가 반환되지 않았습니다.", 503, true);
    return noStoreJson({
      clientSecret: data.value,
      expiresAt: data.expires_at,
      model: env.OPENAI_REALTIME_TRANSLATION_MODEL,
    });
  } catch (error) {
    return apiError(error);
  }
}
