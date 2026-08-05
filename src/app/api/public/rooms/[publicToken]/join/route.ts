import { AppError } from "@/domain/errors";
import { serverEnv } from "@/lib/env";
import { apiError, noStoreJson } from "@/lib/http/api-response";
import { findPublicRoom } from "@/lib/rooms/public-room";
import { hashClientId } from "@/lib/security/tokens";
import { joinSchema } from "@/lib/validation/schemas";
import { enforcePublicRateLimit } from "@/lib/security/rate-limit";

export async function POST(request: Request, { params }: { params: Promise<{ publicToken: string }> }) {
  try {
    const { publicToken } = await params;
    await enforcePublicRateLimit(request, "room-join", publicToken.slice(0, 8), 20);
    const input = joinSchema.parse(await request.json().catch(() => ({})));
    const { service, room, session } = await findPublicRoom(publicToken);
    if (!session || !["STARTING", "LIVE", "PAUSED", "RECONNECTING"].includes(session.status)) {
      throw new AppError(
        "SESSION_CONFLICT",
        room.status === "ENDED" ? "이미 종료된 강의입니다." : "아직 시작하지 않은 강의입니다.",
        409,
      );
    }
    const clientId = input.clientId ?? crypto.randomUUID();
    const clientHash = hashClientId(clientId);
    const activeSince = new Date(Date.now() - 30_000).toISOString();
    const { count } = await service
      .from("participant_connections")
      .select("id", { count: "exact", head: true })
      .eq("session_id", session.id)
      .is("disconnected_at", null)
      .gte("last_seen_at", activeSince)
      .neq("client_id_hash", clientHash);
    if ((count ?? 0) >= serverEnv().SESSION_CAPACITY)
      throw new AppError("CAPACITY_REACHED", "현재 강의실의 연결 정원이 가득 찼습니다.", 429);
    const now = new Date().toISOString();
    const { error } = await service.from("participant_connections").upsert(
      {
        session_id: session.id,
        client_id_hash: clientHash,
        connected_at: now,
        last_seen_at: now,
        disconnected_at: null,
      },
      { onConflict: "session_id,client_id_hash" },
    );
    if (error) throw error;
    return noStoreJson({
      clientId,
      sessionPublicRef: session.public_ref,
      sessionStatus: session.status,
      capacity: serverEnv().SESSION_CAPACITY,
    });
  } catch (error) {
    return apiError(error);
  }
}
