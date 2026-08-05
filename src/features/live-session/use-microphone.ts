"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function useMicrophone() {
  const [permission, setPermission] = useState<PermissionState | "unknown">("unknown");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [level, setLevel] = useState(0);
  const [error, setError] = useState("");
  const [hasStream, setHasStream] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const contextRef = useRef<AudioContext | null>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setHasStream(false);
    if (frameRef.current) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    void contextRef.current?.close();
    contextRef.current = null;
    setLevel(0);
  }, []);

  const start = useCallback(
    async (selected?: string) => {
      stop();
      setError("");
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("이 브라우저는 마이크 입력을 지원하지 않습니다.");
        return null;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: selected ? { deviceId: { exact: selected } } : true,
        });
        streamRef.current = stream;
        setHasStream(true);
        setPermission("granted");
        const all = await navigator.mediaDevices.enumerateDevices();
        const inputs = all.filter((item) => item.kind === "audioinput");
        setDevices(inputs);
        const actual = stream.getAudioTracks()[0]?.getSettings().deviceId ?? selected ?? "";
        setDeviceId(actual);
        const context = new AudioContext();
        contextRef.current = context;
        const analyser = context.createAnalyser();
        analyser.fftSize = 256;
        context.createMediaStreamSource(stream).connect(analyser);
        const values = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(values);
          setLevel(Math.min(100, Math.round(values.reduce((a, b) => a + b, 0) / values.length / 1.2)));
          frameRef.current = requestAnimationFrame(tick);
        };
        tick();
        return stream;
      } catch {
        setPermission("denied");
        setError("마이크 권한을 허용하고 다시 시도해 주세요.");
        return null;
      }
    },
    [stop],
  );

  useEffect(() => {
    const changed = () => void start(deviceId);
    navigator.mediaDevices?.addEventListener("devicechange", changed);
    return () => {
      navigator.mediaDevices?.removeEventListener("devicechange", changed);
      stop();
    };
  }, [deviceId, start, stop]);
  return {
    permission,
    devices,
    deviceId,
    level,
    error,
    hasStream,
    start,
    stop,
    selectDevice: (id: string) => void start(id),
  };
}
