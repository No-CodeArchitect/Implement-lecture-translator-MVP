import type { CaptionEvent, CaptionSegment } from "./caption-events";

export type CaptionState = {
  segments: CaptionSegment[];
  partials: Record<string, Extract<CaptionEvent, { type: "caption.partial" }>>;
  lastAppliedSequence: number;
  gapAfter: number | null;
};

export const initialCaptionState: CaptionState = {
  segments: [],
  partials: {},
  lastAppliedSequence: 0,
  gapAfter: null,
};

export function reduceCaption(state: CaptionState, event: CaptionEvent): CaptionState {
  if (event.type === "caption.partial") {
    const current = state.partials[event.utteranceId];
    if (current && current.revision >= event.revision) return state;
    return { ...state, partials: { ...state.partials, [event.utteranceId]: event } };
  }
  if (event.type !== "caption.final") return state;
  if (event.sequenceNo <= state.lastAppliedSequence) return state;
  if (event.sequenceNo > state.lastAppliedSequence + 1) {
    return { ...state, gapAfter: state.lastAppliedSequence };
  }
  const partials = { ...state.partials };
  delete partials[event.utteranceId];
  return {
    segments: [
      ...state.segments,
      {
        sessionId: event.sessionId,
        sequenceNo: event.sequenceNo,
        utteranceId: event.utteranceId,
        sourceText: event.sourceText ?? null,
        translatedText: event.translatedText ?? "",
        sourceStartedAtMs: event.sourceStartedAtMs,
        sourceEndedAtMs: event.sourceEndedAtMs,
        finalizedAt: event.finalizedAt,
      },
    ].slice(-250),
    partials,
    lastAppliedSequence: event.sequenceNo,
    gapAfter: null,
  };
}
