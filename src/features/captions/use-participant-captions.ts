"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { initialCaptionState, reduceCaption } from "@/domain/caption-reducer";
import type { CaptionEvent } from "@/domain/caption-events";
import { createParticipantSupabase } from "@/lib/supabase/browser";
import { apiFetch } from "@/lib/http/client";

type PublicSegment = {
  sessionId: string;
  utteranceId: string;
  sequenceNo: number;
  sourceText: string | null;
  translatedText: string;
  sourceStartedAtMs: number | null;
  sourceEndedAtMs: number | null;
  finalizedAt: string;
};

export function useParticipantCaptions(publicToken: string) {
  const [captions, dispatch] = useReducer(reduceCaption, initialCaptionState);
  const [connection, setConnection] = useState<"connecting" | "live" | "reconnecting" | "error" | "ended">(
    "connecting",
  );
  const [sessionStatus, setSessionStatus] = useState("");
  const [error, setError] = useState("");
  const clientIdRef = useRef("");
  const sessionRef = useRef("");
  const sequenceRef = useRef(0);
  const channelRef = useRef<RealtimeChannel | null>(null);

  const applySegment = useCallback(
    (segment: PublicSegment) => {
      const event: CaptionEvent = {
        type: "caption.final",
        sessionId: segment.sessionId ?? "public",
        utteranceId: segment.utteranceId,
        sequenceNo: segment.sequenceNo,
        sourceText: segment.sourceText ?? undefined,
        translatedText: segment.translatedText,
        sourceStartedAtMs: segment.sourceStartedAtMs ?? undefined,
        sourceEndedAtMs: segment.sourceEndedAtMs ?? undefined,
        finalizedAt: segment.finalizedAt,
      };
      if (event.sequenceNo > sequenceRef.current + 1) return false;
      dispatch(event);
      sequenceRef.current = Math.max(sequenceRef.current, event.sequenceNo);
      localStorage.setItem(`lecture-flow:last:${publicToken}`, String(sequenceRef.current));
      return true;
    },
    [publicToken],
  );

  const sync = useCallback(
    async (after = sequenceRef.current) => {
      if (!sessionRef.current) return;
      try {
        for (let attempt = 1; attempt <= 3; attempt += 1) {
          try {
            let cursor = after;
            for (let page = 0; page < 100; page += 1) {
              const data = await apiFetch<{ sessionStatus: string; segments: PublicSegment[] }>(
                `/api/public/sessions/${sessionRef.current}/segments?after=${cursor}`,
              );
              for (const segment of data.segments) applySegment(segment);
              setSessionStatus(data.sessionStatus);
              if (data.sessionStatus === "ENDED") setConnection("ended");
              const last = data.segments.at(-1);
              if (!last || data.segments.length < 250) return;
              cursor = last.sequenceNo;
              if (page === 99) throw new Error("자막 기록이 너무 커서 일부만 동기화했습니다.");
            }
          } catch (attemptError) {
            if (attempt === 3) throw attemptError;
            await new Promise((resolve) => setTimeout(resolve, attempt * 300));
          }
        }
      } catch (syncError) {
        setError(syncError instanceof Error ? syncError.message : "자막을 동기화하지 못했습니다.");
        throw syncError;
      }
    },
    [applySegment],
  );

  useEffect(() => {
    let cancelled = false;
    const supabase = createParticipantSupabase();
    async function begin() {
      try {
        const current = await supabase.auth.getSession();
        let accessToken = current.data.session?.access_token;
        if (!accessToken) {
          const anonymous = await supabase.auth.signInAnonymously();
          if (anonymous.error || !anonymous.data.session) {
            throw new Error("실시간 자막 인증을 시작하지 못했습니다.");
          }
          accessToken = anonymous.data.session.access_token;
        }
        await supabase.realtime.setAuth(accessToken);
        const previous = sessionStorage.getItem(`lecture-flow:client:${publicToken}`) ?? undefined;
        const joined = await apiFetch<{ clientId: string; sessionPublicRef: string; sessionStatus: string }>(
          `/api/public/rooms/${publicToken}/join`,
          { method: "POST", body: JSON.stringify({ clientId: previous }) },
        );
        if (cancelled) return;
        clientIdRef.current = joined.clientId;
        sessionRef.current = joined.sessionPublicRef;
        sessionStorage.setItem(`lecture-flow:client:${publicToken}`, joined.clientId);
        setSessionStatus(joined.sessionStatus);
        await sync(0);
        const channel = supabase.channel(`session:${joined.sessionPublicRef}`, {
          config: { private: true, broadcast: { self: false } },
        });
        channelRef.current = channel;
        channel
          .on("broadcast", { event: "caption" }, (message: { payload: CaptionEvent }) => {
            const event = message.payload;
            if (event.type === "caption.final") {
              if (event.sequenceNo > sequenceRef.current + 1) {
                setConnection("reconnecting");
                void sync(sequenceRef.current)
                  .then(() => setConnection("live"))
                  .catch(() => setConnection("reconnecting"));
                return;
              }
              if (event.sequenceNo <= sequenceRef.current) return;
              sequenceRef.current = event.sequenceNo;
              localStorage.setItem(`lecture-flow:last:${publicToken}`, String(event.sequenceNo));
            }
            dispatch(event);
            if (event.type === "session.state") {
              setSessionStatus(event.state);
              if (event.state === "ENDED") setConnection("ended");
            }
          })
          .subscribe((status: string) => {
            if (status === "SUBSCRIBED") setConnection("live");
            else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setConnection("reconnecting");
          });
      } catch (joinError) {
        setConnection("error");
        setError(joinError instanceof Error ? joinError.message : "강의에 연결하지 못했습니다.");
      }
    }
    void begin();
    const heartbeat = setInterval(() => {
      if (!clientIdRef.current) return;
      void apiFetch<{ alive: boolean; status: string }>(`/api/public/rooms/${publicToken}/heartbeat`, {
        method: "POST",
        body: JSON.stringify({ clientId: clientIdRef.current }),
      })
        .then((result) => {
          setSessionStatus(result.status);
          if (!result.alive) setConnection("ended");
        })
        .catch(() => setConnection("reconnecting"));
    }, 10_000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        setConnection("reconnecting");
        void sync()
          .then(() => setConnection("live"))
          .catch(() => setConnection("reconnecting"));
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      cancelled = true;
      clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", handleVisibility);
      if (channelRef.current) void supabase.removeChannel(channelRef.current);
      if (clientIdRef.current) {
        navigator.sendBeacon(
          `/api/public/rooms/${publicToken}/leave`,
          new Blob([JSON.stringify({ clientId: clientIdRef.current })], { type: "application/json" }),
        );
      }
    };
  }, [publicToken, sync]);

  return { captions, connection, sessionStatus, error, resync: sync };
}
