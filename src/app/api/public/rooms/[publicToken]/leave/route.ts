import { apiError, noStoreJson } from "@/lib/http/api-response";
import { findPublicRoom } from "@/lib/rooms/public-room";
import { hashClientId } from "@/lib/security/tokens";
import { heartbeatSchema } from "@/lib/validation/schemas";

export async function POST(request: Request, { params }: { params: Promise<{ publicToken: string }> }) {
  try {
    const { publicToken } = await params;
    const input = heartbeatSchema.parse(await request.json());
    const { service, session } = await findPublicRoom(publicToken);
    if (session)
      await service
        .from("participant_connections")
        .update({ disconnected_at: new Date().toISOString() })
        .eq("session_id", session.id)
        .eq("client_id_hash", hashClientId(input.clientId));
    return noStoreJson({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
