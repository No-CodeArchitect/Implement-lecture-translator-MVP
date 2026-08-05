import { describe, expect, it, vi } from "vitest";
import { OpenAIRealtimeTranslationAdapter } from "@/lib/openai/realtime-translation-adapter";

describe("OpenAI realtime translation adapter", () => {
  it("normalizes documented transcript delta events", () => {
    vi.stubGlobal("crypto", { randomUUID: vi.fn().mockReturnValueOnce("u1").mockReturnValueOnce("u2") });
    const adapter = new OpenAIRealtimeTranslationAdapter("s1");
    expect(adapter.handle({ type: "session.input_transcript.delta", delta: " Hello " })[0]).toMatchObject({
      type: "caption.partial",
      sourceText: "Hello",
    });
    expect(adapter.handle({ type: "session.output_transcript.delta", delta: " 안녕하세요 " })[0]).toMatchObject({
      type: "caption.partial",
      translatedText: "안녕하세요",
    });
    expect(adapter.finalize()).toMatchObject({ utteranceId: "u1", sourceText: "Hello", translatedText: "안녕하세요" });
    vi.unstubAllGlobals();
  });
  it("ignores unknown and audio output events", () => {
    const adapter = new OpenAIRealtimeTranslationAdapter("s1");
    expect(adapter.handle({ type: "session.output_audio.delta", delta: "base64" })).toEqual([]);
    expect(adapter.handle({ type: "future.event", private: "value" })).toEqual([]);
  });
});
