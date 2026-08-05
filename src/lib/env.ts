import { z } from "zod";

const serverSchema = z.object({
  OPENAI_API_KEY: z.string().min(1),
  OPENAI_REALTIME_TRANSLATION_MODEL: z.string().default("gpt-realtime-translate"),
  OPENAI_SUMMARY_MODEL: z.string().min(1),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  SESSION_CAPACITY: z.coerce.number().int().min(1).max(50).default(50),
  SESSION_MAX_MINUTES: z.coerce.number().int().min(5).default(90),
  SUMMARY_MAX_RETRIES: z.coerce.number().int().min(1).max(5).default(3),
  CAPTION_RETENTION_DAYS: z.coerce.number().int().min(1).default(90),
});

export function serverEnv() {
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `환경변수 설정이 올바르지 않습니다: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`,
    );
  }
  return parsed.data;
}

export function publicEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error("Supabase 공개 환경변수가 필요합니다.");
  return { url, anonKey };
}
