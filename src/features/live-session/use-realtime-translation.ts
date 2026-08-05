"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CaptionSegment } from "@/domain/caption-events";
import { OpenAIRealtimeTranslationAdapter } from "@/lib/openai/realtime-translation-adapter";
import { apiFetch } from "@/lib/http/client";

type ConnectionState = "idle" | "connecting" | "live" | "paused" | "reconnecting" | "error" | "ending" | "ended";

export function useRealtimeTranslation(sessionId: string) {
  const [state, setState] = useState<ConnectionState>("idle");
  const [error, setError] = useState("");
  const [partial, setPartial] = useState<{ sourceText?: string; translatedText?: string } | null>(null);
  const [segments, setSegments] = useState<CaptionSegment[]>([]);
  const [level, setLevel] = useState(0);
  const [latency, setLatency] = useState<number | null>(null);
  const [reconnects, setReconnects] = useState(0);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const channelRef = useRef<RTCDataChannel | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const adapterRef = useRef<OpenAIRealtimeTranslationAdapter | null>(null);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const partialTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestPartialRef = useRef<{
    utteranceId: string;
    revision: number;
    sourceText?: string;
    translatedText?: string;
  } | null>(null);
  const closedResolveRef = useRef<(() => void) | null>(null);
  const closingRef = useRef(false);
  const connectingRef = useRef(false);
  const reconnectRef = useRef(0);
  const levelCleanup = useRef<(() => void) | null>(null);

  const cleanupTransport = useCallback(() => {
    if (flushTimer.current) clearTimeout(flushTimer.current);
    if (partialTimer.current) clearTimeout(partialTimer.current);
    channelRef.current?.close();
    pcRef.current?.close();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    levelCleanup.current?.();
    channelRef.current = null;
    pcRef.current = null;
    streamRef.current = null;
  }, []);

  const finalize = useCallback(async () => {
    const adapter = adapterRef.current;
    const item = adapter?.finalize();
    if (!item) return;
    setPartial(null);
    try {
      const result = await apiFetch<{
        segment: {
          sequence_no: number;
          source_text: string | null;
          translated_text: string;
          source_started_at_ms: number | null;
          source_ended_at_ms: number | null;
          finalized_at: string;
        };
      }>(`/api/admin/sessions/${sessionId}/segments/finalize`, {
        method: "POST",
        body: JSON.stringify({
          idempotencyKey: item.utteranceId,
          utteranceId: item.utteranceId,
          sourceText: item.sourceText,
          translatedText: item.translatedText,
          sourceStartedAtMs: item.sourceStartedAtMs,
          sourceEndedAtMs: item.sourceEndedAtMs,
        }),
      });
      const row = result.segment;
      if (item.sourceEndedAtMs) setLatency(Math.max(0, Date.now() - item.sourceEndedAtMs));
      setSegments((current) =>
        [
          ...current,
          {
            sessionId,
            sequenceNo: row.sequence_no,
            utteranceId: item.utteranceId,
            sourceText: row.source_text,
            translatedText: row.translated_text,
            sourceStartedAtMs: row.source_started_at_ms,
            sourceEndedAtMs: row.source_ended_at_ms,
            finalizedAt: row.finalized_at,
          },
        ].slice(-20),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "자막을 저장하지 못했습니다.");
    }
  }, [sessionId]);

  const schedulePartial = useCallback(
    (event: { utteranceId: string; revision: number; sourceText?: string; translatedText?: string }) => {
      latestPartialRef.current = event;
      setPartial({ sourceText: event.sourceText, translatedText: event.translatedText });
      if (!partialTimer.current)
        partialTimer.current = setTimeout(() => {
          partialTimer.current = null;
          const latest = latestPartialRef.current;
          if (latest)
            void apiFetch(`/api/admin/sessions/${sessionId}/segments/partial`, {
              method: "POST",
              body: JSON.stringify(latest),
            }).catch(() => undefined);
        }, 250);
      if (flushTimer.current) clearTimeout(flushTimer.current);
      flushTimer.current = setTimeout(() => void finalize(), 1100);
    },
    [finalize, sessionId],
  );

  const connect = useCallback(
    async (isReconnect = false) => {
      if (connectingRef.current || closingRef.current) return;
      connectingRef.current = true;
      setState(isReconnect ? "reconnecting" : "connecting");
      setError("");
      cleanupTransport();
      try {
        const credentials = await apiFetch<{ clientSecret: string }>(
          `/api/admin/sessions/${sessionId}/realtime-credentials`,
          { method: "POST", body: "{}" },
        );
        const preferred = sessionStorage.getItem("lecture-flow:mic-device") ?? "";
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: preferred ? { exact: preferred } : undefined,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        streamRef.current = stream;
        const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((item) => item.kind === "audioinput");
        setDevices(inputs);
        const activeId = stream.getAudioTracks()[0]?.getSettings().deviceId ?? preferred;
        setDeviceId(activeId);
        stream.getAudioTracks()[0].onended = () => {
          if (!closingRef.current) {
            setState("error");
            setError("마이크 연결이 끊겼습니다. 다른 입력 장치를 선택해 주세요.");
          }
        };
        const audioContext = new AudioContext();
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        audioContext.createMediaStreamSource(stream).connect(analyser);
        const samples = new Uint8Array(analyser.frequencyBinCount);
        let frame = 0;
        const tick = () => {
          analyser.getByteFrequencyData(samples);
          setLevel(Math.min(100, Math.round(samples.reduce((a, b) => a + b, 0) / samples.length / 1.2)));
          frame = requestAnimationFrame(tick);
        };
        tick();
        levelCleanup.current = () => {
          cancelAnimationFrame(frame);
          void audioContext.close();
        };
        const pc = new RTCPeerConnection();
        pcRef.current = pc;
        pc.addTrack(stream.getAudioTracks()[0], stream);
        pc.ontrack = ({ track }) => {
          track.enabled = false;
          track.stop();
        };
        const channel = pc.createDataChannel("oai-events");
        channelRef.current = channel;
        adapterRef.current = new OpenAIRealtimeTranslationAdapter(sessionId);
        channel.onmessage = ({ data }) => {
          try {
            const raw = JSON.parse(data);
            if (raw.type === "session.closed") {
              closedResolveRef.current?.();
              return;
            }
            const events = adapterRef.current?.handle(raw) ?? [];
            for (const event of events) {
              if (event.type === "caption.partial") schedulePartial(event);
              if (event.type === "stream.error") setError(`번역 오류: ${event.code}`);
            }
          } catch {
            setError("번역 이벤트를 읽지 못했습니다.");
          }
        };
        pc.onconnectionstatechange = () => {
          if (closingRef.current) return;
          if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
            const attempt = ++reconnectRef.current;
            setReconnects(attempt);
            if (attempt <= 3) setTimeout(() => void connect(true), Math.min(4000, 500 * 2 ** attempt));
            else {
              setState("error");
              setError("실시간 번역 연결을 복구하지 못했습니다.");
            }
          }
        };
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        const response = await fetch("https://api.openai.com/v1/realtime/translations/calls", {
          method: "POST",
          headers: { Authorization: `Bearer ${credentials.clientSecret}`, "Content-Type": "application/sdp" },
          body: offer.sdp,
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) throw new Error("OpenAI WebRTC 연결을 만들지 못했습니다.");
        await pc.setRemoteDescription({ type: "answer", sdp: await response.text() });
        await new Promise<void>((resolve, reject) => {
          if (channel.readyState === "open") return resolve();
          const timeout = setTimeout(() => reject(new Error("이벤트 채널 연결 시간이 초과되었습니다.")), 15000);
          channel.onopen = () => {
            clearTimeout(timeout);
            resolve();
          };
        });
        await apiFetch(`/api/admin/sessions/${sessionId}/connected`, { method: "POST", body: "{}" });
        reconnectRef.current = 0;
        setReconnects(0);
        setState("live");
      } catch (e) {
        setState("error");
        setError(e instanceof Error ? e.message : "실시간 번역에 연결하지 못했습니다.");
        cleanupTransport();
      } finally {
        connectingRef.current = false;
      }
    },
    [cleanupTransport, schedulePartial, sessionId],
  );

  const pause = useCallback(async () => {
    streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = false));
    await new Promise((r) => setTimeout(r, Math.min(5000, 1200)));
    await finalize();
    await apiFetch(`/api/admin/sessions/${sessionId}/pause`, { method: "POST", body: "{}" });
    setState("paused");
  }, [finalize, sessionId]);
  const resume = useCallback(async () => {
    if (!pcRef.current || pcRef.current.connectionState !== "connected") {
      await connect(true);
      return;
    }
    streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = true));
    await apiFetch(`/api/admin/sessions/${sessionId}/resume`, { method: "POST", body: "{}" });
    setState("live");
  }, [connect, sessionId]);
  const end = useCallback(async () => {
    if (closingRef.current) return;
    closingRef.current = true;
    setState("ending");
    streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = false));
    const endRequest = apiFetch(`/api/admin/sessions/${sessionId}/end`, {
      method: "POST",
      headers: { "Idempotency-Key": crypto.randomUUID() },
      body: "{}",
    });
    void endRequest.catch(() => undefined);
    await finalize();
    if (channelRef.current?.readyState === "open") {
      channelRef.current.send(JSON.stringify({ type: "session.close" }));
      await Promise.race([
        new Promise<void>((resolve) => {
          closedResolveRef.current = resolve;
        }),
        new Promise<void>((resolve) => setTimeout(resolve, 10000)),
      ]);
    }
    await finalize();
    await endRequest;
    cleanupTransport();
    setState("ended");
  }, [cleanupTransport, finalize, sessionId]);
  useEffect(() => {
    if (state !== "live" && state !== "paused") return;
    const timer = setInterval(() => {
      void apiFetch(`/api/admin/sessions/${sessionId}/heartbeat`, { method: "POST", body: "{}" }).catch(
        (heartbeatError) =>
          setError(heartbeatError instanceof Error ? heartbeatError.message : "세션 상태를 확인하지 못했습니다."),
      );
    }, 15000);
    return () => clearInterval(timer);
  }, [sessionId, state]);
  useEffect(() => () => cleanupTransport(), [cleanupTransport]);
  const changeDevice = useCallback(
    async (nextDeviceId: string) => {
      sessionStorage.setItem("lecture-flow:mic-device", nextDeviceId);
      setDeviceId(nextDeviceId);
      await connect(true);
    },
    [connect],
  );
  return {
    state,
    error,
    partial,
    segments,
    level,
    latency,
    reconnects,
    devices,
    deviceId,
    changeDevice,
    connect,
    pause,
    resume,
    end,
  };
}
