import type { SessionState } from "./caption-events";

export type SessionAction =
  | "configure"
  | "start"
  | "connected"
  | "startFailed"
  | "pause"
  | "resume"
  | "transportLost"
  | "reconnected"
  | "retriesExhausted"
  | "end"
  | "drained"
  | "cancel";

const transitions: Partial<Record<SessionState, Partial<Record<SessionAction, SessionState>>>> = {
  DRAFT: { configure: "READY", cancel: "CANCELLED" },
  READY: { start: "STARTING", cancel: "CANCELLED" },
  STARTING: { connected: "LIVE", startFailed: "ERROR", end: "ENDING" },
  LIVE: { pause: "PAUSED", transportLost: "RECONNECTING", end: "ENDING" },
  PAUSED: { resume: "LIVE", transportLost: "RECONNECTING", end: "ENDING" },
  RECONNECTING: { reconnected: "LIVE", retriesExhausted: "ERROR", end: "ENDING" },
  ERROR: { start: "STARTING", end: "ENDING" },
  ENDING: { drained: "ENDED" },
};

export function transitionSession(state: SessionState, action: SessionAction): SessionState {
  const next = transitions[state]?.[action];
  if (!next) throw new Error(`Invalid session transition: ${state} -> ${action}`);
  return next;
}

export function canTransition(state: SessionState, action: SessionAction): boolean {
  return Boolean(transitions[state]?.[action]);
}
