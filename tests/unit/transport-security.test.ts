import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../../proxy";
import { SupabaseCaptionBroadcaster } from "@/lib/realtime/caption-broadcaster";

describe("transport security", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("rejects cross-site admin mutations before authentication", async () => {
    const response = await proxy(
      new NextRequest("https://lecture.example/api/admin/rooms", {
        method: "POST",
        headers: { origin: "https://attacker.example", "sec-fetch-site": "cross-site" },
      }),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "CSRF_REJECTED" } });
  });

  it("publishes captions only to private Realtime channels", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-openai-key");
    vi.stubEnv("OPENAI_SUMMARY_MODEL", "test-summary-model");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);

    await new SupabaseCaptionBroadcaster().broadcast("session:opaque", {
      type: "session.state",
      sessionId: "session-id",
      state: "LIVE",
      emittedAt: "2026-08-03T00:00:00.000Z",
    });

    const request = fetchMock.mock.calls[0];
    const body = JSON.parse(String(request[1]?.body));
    expect(body.messages[0]).toMatchObject({ topic: "session:opaque", event: "caption", private: true });
  });
});
