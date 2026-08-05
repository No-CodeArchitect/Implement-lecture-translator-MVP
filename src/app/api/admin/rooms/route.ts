import { apiError, noStoreJson } from "@/lib/http/api-response";
import { requireAdmin } from "@/lib/auth/require-admin";
import { createPublicToken } from "@/lib/security/tokens";
import { roomInputSchema } from "@/lib/validation/schemas";
import { createServiceSupabase } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/env";

export async function GET(request: Request) {
  try {
    const user = await requireAdmin();
    const service = createServiceSupabase();
    const cursor = new URL(request.url).searchParams.get("cursor");
    let query = service
      .from("rooms")
      .select("*, lecture_sessions(id,status,started_at,ended_at,created_at,lecture_summaries(status))")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20);
    if (cursor) query = query.lt("created_at", cursor);
    const { data, error } = await query;
    if (error) throw error;
    return noStoreJson({ rooms: data ?? [], nextCursor: data?.length === 20 ? data.at(-1)?.created_at : null });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAdmin();
    const input = roomInputSchema.parse(await request.json());
    const service = createServiceSupabase();
    const publicToken = createPublicToken();
    const { data, error } = await service
      .from("rooms")
      .insert({
        owner_id: user.id,
        title: input.title,
        description: input.description,
        public_token: publicToken,
        status: "READY",
      })
      .select()
      .single();
    if (error) throw error;
    return noStoreJson({ room: data, joinUrl: `${serverEnv().PUBLIC_APP_URL}/join/${publicToken}` }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
