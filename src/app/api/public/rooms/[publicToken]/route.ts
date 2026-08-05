import { apiError, noStoreJson } from "@/lib/http/api-response";
import { findPublicRoom } from "@/lib/rooms/public-room";
import { enforcePublicRateLimit } from "@/lib/security/rate-limit";

export async function GET(request: Request, { params }: { params: Promise<{ publicToken: string }> }) {
  try {
    const { publicToken } = await params;
    await enforcePublicRateLimit(request, "room-read", publicToken.slice(0, 8), 120);
    const { service, room, session } = await findPublicRoom(publicToken);
    let connectionCount = 0;
    if (session) {
      const activeSince = new Date(Date.now() - 30_000).toISOString();
      const { count } = await service
        .from("participant_connections")
        .select("id", { count: "exact", head: true })
        .eq("session_id", session.id)
        .is("disconnected_at", null)
        .gte("last_seen_at", activeSince);
      connectionCount = count ?? 0;
    }
    return noStoreJson({
      room: { title: room.title, description: room.description, status: room.status, createdAt: room.created_at },
      session: session ? { status: session.status, startedAt: session.started_at, endedAt: session.ended_at } : null,
      connectionCount,
    });
  } catch (error) {
    return apiError(error);
  }
}
