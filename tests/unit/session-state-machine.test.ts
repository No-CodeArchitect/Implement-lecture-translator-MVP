import { describe, expect, it } from "vitest";
import { canTransition, transitionSession } from "@/domain/session-state-machine";

describe("session state machine", () => {
  it("follows the happy path", () => {
    expect(transitionSession("READY", "start")).toBe("STARTING");
    expect(transitionSession("STARTING", "connected")).toBe("LIVE");
    expect(transitionSession("LIVE", "pause")).toBe("PAUSED");
    expect(transitionSession("PAUSED", "resume")).toBe("LIVE");
    expect(transitionSession("LIVE", "end")).toBe("ENDING");
    expect(transitionSession("ENDING", "drained")).toBe("ENDED");
  });
  it("rejects invalid transitions", () => {
    expect(canTransition("ENDED", "start")).toBe(false);
    expect(() => transitionSession("READY", "pause")).toThrow("Invalid session transition");
  });
});
