import { AppError } from "@/domain/errors";
import { requireRoomOwner } from "@/lib/auth/require-admin";
import { apiError, noStoreJson } from "@/lib/http/api-response";
import { serverEnv } from "@/lib/env";

export async function GET(_: Request, { params }: { params: Promise<{ roomId: string }> }) {
  try {
    const { roomId } = await params;
    const { room, service } = await requireRoomOwner(roomId);
    const { data: sessions, error } = await service
      .from("lecture_sessions")
      .select("*, lecture_summaries(*)")
      .eq("room_id", roomId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    const sessionIds = (sessions ?? []).map((s) => s.id);
    const { data: segments } = sessionIds.length
      ? await service.from("caption_segments").select("*").in("session_id", sessionIds).order("sequence_no")
      : { data: [] };
    const activeSession = (sessions ?? []).find((item) =>
      ["STARTING", "LIVE", "PAUSED", "RECONNECTING", "ENDING"].includes(item.status),
    );
    let connectionCount = 0;
    if (activeSession) {
      const { count } = await service
        .from("participant_connections")
        .select("id", { count: "exact", head: true })
        .eq("session_id", activeSession.id)
        .is("disconnected_at", null)
        .gte("last_seen_at", new Date(Date.now() - 30_000).toISOString());
      connectionCount = count ?? 0;
    }
    return noStoreJson({
      room,
      sessions: sessions ?? [],
      segments: segments ?? [],
      connectionCount,
      joinUrl: `${serverEnv().PUBLIC_APP_URL}/join/${room.public_token}`,
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(_: Request, { params }: { params: Promise<{ roomId: string }> }) {
  try {
    const { roomId } = await params;
    const { room, service } = await requireRoomOwner(roomId);
    if (["STARTING", "LIVE", "PAUSED", "RECONNECTING", "ENDING"].includes(room.status)) {
      throw new AppError("SESSION_CONFLICT", "진행 중인 강의를 먼저 종료해 주세요.", 409);
    }
    const { error } = await service.from("rooms").delete().eq("id", roomId);
    if (error) throw error;
    return new Response(null, { status: 204 });
  } catch (error) {
    return apiError(error);
  }
}
