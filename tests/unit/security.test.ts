import { describe, expect, it } from "vitest";
import { createPublicToken, hashToken } from "@/lib/security/tokens";
import { safeMetadata } from "@/lib/observability/logger";

describe("security helpers", () => {
  it("creates high entropy public tokens", () => {
    const a = createPublicToken();
    const b = createPublicToken();
    expect(a.length).toBeGreaterThanOrEqual(32);
    expect(a).not.toBe(b);
    expect(hashToken(a)).toHaveLength(64);
  });
  it("redacts secrets and transcript fields from log metadata", () => {
    expect(
      safeMetadata({ requestId: "r", Authorization: "secret", translatedText: "text", audio: "bytes", status: 200 }),
    ).toEqual({ requestId: "r", status: 200 });
  });
});
