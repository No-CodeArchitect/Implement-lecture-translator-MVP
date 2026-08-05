import { AppError } from "@/domain/errors";
import { createServiceSupabase } from "@/lib/supabase/server";

export async function findPublicRoom(publicToken: string) {
  if (!/^[A-Za-z0-9_-]{32,}$/.test(publicToken)) throw new AppError("NOT_FOUND", "강의를 찾을 수 없습니다.", 404);
  const service = createServiceSupabase();
  const { data: room } = await service.from("rooms").select("*").eq("public_token", publicToken).maybeSingle();
  if (!room) throw new AppError("NOT_FOUND", "강의를 찾을 수 없습니다.", 404);
  const { data: session } = await service
    .from("lecture_sessions")
    .select("*")
    .eq("room_id", room.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return { service, room, session };
}
