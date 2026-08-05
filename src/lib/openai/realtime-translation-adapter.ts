import { cleanTranscript, type CaptionEvent } from "@/domain/caption-events";

export type RealtimeRawEvent = Record<string, unknown> & { type?: unknown };

export interface RealtimeTranslationAdapter {
  handle(raw: unknown): CaptionEvent[];
  finalize(): {
    utteranceId: string;
    sourceText: string;
    translatedText: string;
    sourceStartedAtMs?: number;
    sourceEndedAtMs?: number;
  } | null;
}

export class OpenAIRealtimeTranslationAdapter implements RealtimeTranslationAdapter {
  private source = "";
  private translated = "";
  private revision = 0;
  private utteranceId = crypto.randomUUID();
  private sourceStartedAtMs: number | undefined;
  private sourceEndedAtMs: number | undefined;

  constructor(private sessionId: string) {}

  handle(input: unknown): CaptionEvent[] {
    if (!input || typeof input !== "object") return [];
    const raw = input as RealtimeRawEvent;
    const type = typeof raw.type === "string" ? raw.type : "";
    if (type === "session.input_transcript.delta") {
      this.sourceStartedAtMs ??= Date.now();
      this.sourceEndedAtMs = Date.now();
      this.source += cleanTranscript(raw.delta);
      return [this.partial()];
    }
    if (type === "session.output_transcript.delta") {
      this.translated += cleanTranscript(raw.delta);
      return [this.partial()];
    }
    if (type === "error") {
      const error = typeof raw.error === "object" && raw.error ? (raw.error as Record<string, unknown>) : {};
      const code = typeof error.code === "string" ? error.code : "OPENAI_REALTIME_ERROR";
      return [
        {
          type: "stream.error",
          sessionId: this.sessionId,
          code,
          retryable: code.includes("rate_limit"),
          emittedAt: new Date().toISOString(),
        },
      ];
    }
    return [];
  }

  finalize() {
    const sourceText = cleanTranscript(this.source);
    const translatedText = cleanTranscript(this.translated);
    if (!translatedText) return null;
    const result = {
      utteranceId: this.utteranceId,
      sourceText,
      translatedText,
      sourceStartedAtMs: this.sourceStartedAtMs,
      sourceEndedAtMs: this.sourceEndedAtMs,
    };
    this.source = "";
    this.translated = "";
    this.revision = 0;
    this.sourceStartedAtMs = undefined;
    this.sourceEndedAtMs = undefined;
    this.utteranceId = crypto.randomUUID();
    return result;
  }

  private partial(): Extract<CaptionEvent, { type: "caption.partial" }> {
    this.revision += 1;
    return {
      type: "caption.partial",
      sessionId: this.sessionId,
      utteranceId: this.utteranceId,
      revision: this.revision,
      sourceText: cleanTranscript(this.source) || undefined,
      translatedText: cleanTranscript(this.translated) || undefined,
      emittedAt: new Date().toISOString(),
    };
  }
}
