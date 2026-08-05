import type { User } from "@supabase/supabase-js";
import { AppError } from "@/domain/errors";
import { createServerSupabase, createServiceSupabase } from "@/lib/supabase/server";

export async function requireAdmin(): Promise<User> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user || data.user.is_anonymous) {
    throw new AppError("AUTH_REQUIRED", "로그인이 필요합니다.", 401);
  }
  return data.user;
}

export async function requireRoomOwner(roomId: string) {
  const user = await requireAdmin();
  const service = createServiceSupabase();
  const { data: room } = await service.from("rooms").select("*").eq("id", roomId).eq("owner_id", user.id).maybeSingle();
  if (!room) throw new AppError("NOT_FOUND", "강의실을 찾을 수 없습니다.", 404);
  return { user, room, service };
}

export async function requireSessionOwner(sessionId: string) {
  const user = await requireAdmin();
  const service = createServiceSupabase();
  const { data: session } = await service
    .from("lecture_sessions")
    .select("*, rooms!inner(*)")
    .eq("id", sessionId)
    .eq("rooms.owner_id", user.id)
    .maybeSingle();
  if (!session) throw new AppError("NOT_FOUND", "강의 세션을 찾을 수 없습니다.", 404);
  return { user, session, room: session.rooms, service };
}
