import { AppError } from "@/domain/errors";
import { requireRoomOwner } from "@/lib/auth/require-admin";
import { serverEnv } from "@/lib/env";
import { apiError, noStoreJson } from "@/lib/http/api-response";
import { createPublicToken } from "@/lib/security/tokens";

export async function POST(request: Request, { params }: { params: Promise<{ roomId: string }> }) {
  try {
    const { roomId } = await params;
    const { service } = await requireRoomOwner(roomId);
    const key = request.headers.get("Idempotency-Key");
    if (!key || key.length < 8) throw new AppError("VALIDATION_ERROR", "Idempotency-Key 헤더가 필요합니다.", 400);
    const { data: existing } = await service
      .from("lecture_sessions")
      .select("*")
      .eq("room_id", roomId)
      .eq("idempotency_key", key)
      .maybeSingle();
    if (existing) return noStoreJson({ session: existing });
    const { data: active } = await service
      .from("lecture_sessions")
      .select("*")
      .eq("room_id", roomId)
      .in("status", ["STARTING", "LIVE", "PAUSED", "RECONNECTING", "ENDING"])
      .maybeSingle();
    if (active) throw new AppError("SESSION_CONFLICT", "이미 진행 중인 강의가 있습니다.", 409);
    const env = serverEnv();
    const { data, error } = await service
      .from("lecture_sessions")
      .insert({
        room_id: roomId,
        public_ref: createPublicToken(),
        idempotency_key: key,
        status: "STARTING",
        model_id: env.OPENAI_REALTIME_TRANSLATION_MODEL,
        app_version: process.env.NEXT_PUBLIC_APP_VERSION ?? "0.1.0",
      })
      .select()
      .single();
    if (error) {
      if (error.code === "23505") throw new AppError("SESSION_CONFLICT", "이미 진행 중인 강의가 있습니다.", 409);
      throw error;
    }
    await service.from("rooms").update({ status: "STARTING" }).eq("id", roomId);
    return noStoreJson({ session: data }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
