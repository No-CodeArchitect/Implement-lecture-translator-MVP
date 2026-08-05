import { z } from "zod";

export const sessionStateSchema = z.enum([
  "DRAFT",
  "READY",
  "STARTING",
  "LIVE",
  "PAUSED",
  "RECONNECTING",
  "ENDING",
  "ENDED",
  "ERROR",
  "CANCELLED",
]);

export type SessionState = z.infer<typeof sessionStateSchema>;

export type CaptionEvent =
  | {
      type: "caption.partial";
      sessionId: string;
      utteranceId: string;
      revision: number;
      sourceText?: string;
      translatedText?: string;
      emittedAt: string;
    }
  | {
      type: "caption.final";
      sessionId: string;
      utteranceId: string;
      sequenceNo: number;
      sourceText?: string;
      translatedText?: string;
      sourceStartedAtMs?: number;
      sourceEndedAtMs?: number;
      finalizedAt: string;
    }
  | {
      type: "session.state";
      sessionId: string;
      state: Exclude<SessionState, "DRAFT" | "READY" | "CANCELLED">;
      emittedAt: string;
    }
  | {
      type: "room.presence";
      sessionId: string;
      connectionCount: number;
      emittedAt: string;
    }
  | {
      type: "stream.error";
      sessionId: string;
      code: string;
      retryable: boolean;
      emittedAt: string;
    };

export type CaptionSegment = {
  id?: string;
  sessionId: string;
  sequenceNo: number;
  utteranceId: string;
  sourceText: string | null;
  translatedText: string;
  sourceStartedAtMs?: number | null;
  sourceEndedAtMs?: number | null;
  finalizedAt: string;
};

export function cleanTranscript(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}
