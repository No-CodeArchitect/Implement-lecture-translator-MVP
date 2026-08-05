import { z } from "zod";

export const roomInputSchema = z.object({
  title: z.string().trim().min(1, "제목을 입력하세요.").max(100),
  description: z.string().trim().max(500).optional().default(""),
});

export const finalizeSegmentSchema = z
  .object({
    idempotencyKey: z.string().min(8).max(200),
    utteranceId: z.string().min(1).max(200),
    sourceText: z.string().max(20_000).optional().default(""),
    translatedText: z.string().trim().min(1).max(20_000),
    sourceStartedAtMs: z.number().nonnegative().optional(),
    sourceEndedAtMs: z.number().nonnegative().optional(),
  })
  .refine((v) => !v.sourceStartedAtMs || !v.sourceEndedAtMs || v.sourceEndedAtMs >= v.sourceStartedAtMs, {
    message: "종료 시각은 시작 시각보다 빨라서는 안 됩니다.",
  });

export const partialSegmentSchema = z.object({
  utteranceId: z.string().min(1).max(200),
  revision: z.number().int().positive(),
  sourceText: z.string().max(20_000).optional(),
  translatedText: z.string().max(20_000).optional(),
});

export const joinSchema = z.object({ clientId: z.string().uuid().optional() });
export const heartbeatSchema = z.object({ clientId: z.string().uuid() });

export const summarySchema = z.object({
  overview: z.string().min(1),
  keyPoints: z.array(z.string().min(1)).max(12),
  keyTerms: z.array(z.object({ term: z.string().min(1), definition: z.string().min(1) })).max(20),
  followUps: z.array(z.string().min(1)).max(10),
});

export type LectureSummary = z.infer<typeof summarySchema>;
