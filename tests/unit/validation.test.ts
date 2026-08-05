import { describe, expect, it } from "vitest";
import { roomInputSchema, summarySchema } from "@/lib/validation/schemas";

describe("validation", () => {
  it("trims and validates room input boundaries", () => {
    expect(roomInputSchema.parse({ title: "  강의  " }).title).toBe("강의");
    expect(() => roomInputSchema.parse({ title: " " })).toThrow();
    expect(() => roomInputSchema.parse({ title: "a".repeat(101) })).toThrow();
    expect(() => roomInputSchema.parse({ title: "ok", description: "a".repeat(501) })).toThrow();
  });
  it("validates structured summaries", () => {
    expect(
      summarySchema.safeParse({ overview: "개요", keyPoints: ["핵심"], keyTerms: [], followUps: [] }).success,
    ).toBe(true);
    expect(summarySchema.safeParse({ overview: "", keyPoints: [], keyTerms: [], followUps: [] }).success).toBe(false);
  });
});
