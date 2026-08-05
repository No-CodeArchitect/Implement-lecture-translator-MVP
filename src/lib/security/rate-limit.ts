import { createHash } from "node:crypto";
import { AppError } from "@/domain/errors";
import { createServiceSupabase } from "@/lib/supabase/server";

export async function enforcePublicRateLimit(
  request: Request,
  operation: string,
  subject: string,
  limit = 60,
  windowSeconds = 60,
) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const keyHash = createHash("sha256").update(`${operation}:${ip}:${subject}`).digest("hex");
  const { data, error } = await createServiceSupabase().rpc("consume_public_rate_limit", {
    p_key_hash: keyHash,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) throw error;
  if (!data) throw new AppError("RATE_LIMITED", "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.", 429, true);
}
