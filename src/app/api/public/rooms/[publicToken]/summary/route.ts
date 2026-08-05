import { apiError, noStoreJson } from "@/lib/http/api-response";
import { findPublicRoom } from "@/lib/rooms/public-room";

export async function GET(_: Request, { params }: { params: Promise<{ publicToken: string }> }) {
  try {
    const { publicToken } = await params;
    const { service, room, session } = await findPublicRoom(publicToken);
    if (!session) return noStoreJson({ room: { title: room.title }, summary: null });
    const { data } = await service
      .from("lecture_summaries")
      .select("status,content,last_error_code,updated_at")
      .eq("session_id", session.id)
      .maybeSingle();
    return noStoreJson({
      room: { title: room.title },
      session: { startedAt: session.started_at, endedAt: session.ended_at },
      summary: data,
    });
  } catch (error) {
    return apiError(error);
  }
}
