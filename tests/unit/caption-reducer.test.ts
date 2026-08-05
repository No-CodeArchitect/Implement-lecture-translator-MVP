import { describe, expect, it } from "vitest";
import { initialCaptionState, reduceCaption } from "@/domain/caption-reducer";
import type { CaptionEvent } from "@/domain/caption-events";

const partial = (revision: number): CaptionEvent => ({
  type: "caption.partial",
  sessionId: "s",
  utteranceId: "u",
  revision,
  translatedText: `p${revision}`,
  emittedAt: "2026-08-03T00:00:00Z",
});
const final = (sequenceNo: number): CaptionEvent => ({
  type: "caption.final",
  sessionId: "s",
  utteranceId: "u",
  sequenceNo,
  translatedText: `f${sequenceNo}`,
  finalizedAt: "2026-08-03T00:00:00Z",
});

describe("caption reducer", () => {
  it("keeps only the latest partial revision and removes it on final", () => {
    let state = reduceCaption(initialCaptionState, partial(2));
    state = reduceCaption(state, partial(1));
    expect(state.partials.u.revision).toBe(2);
    state = reduceCaption(state, final(1));
    expect(state.partials.u).toBeUndefined();
    expect(state.segments).toHaveLength(1);
  });
  it("ignores duplicates and reports sequence gaps", () => {
    let state = reduceCaption(initialCaptionState, final(1));
    state = reduceCaption(state, final(1));
    expect(state.segments).toHaveLength(1);
    state = reduceCaption(state, final(3));
    expect(state.gapAfter).toBe(1);
  });
});
