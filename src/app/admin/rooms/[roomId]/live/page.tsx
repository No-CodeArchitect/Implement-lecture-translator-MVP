"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Clock, Copy, Mic, Pause, Play, Radio, RotateCcw, Square } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { StatusBadge } from "@/components/status-badge";
import { useRealtimeTranslation } from "@/features/live-session/use-realtime-translation";
import { apiFetch } from "@/lib/http/client";

type Detail = {
  room: { title: string; status: string; public_token: string };
  joinUrl: string;
  sessions: Array<{ id: string; started_at: string | null }>;
  connectionCount: number;
};
function LiveConsoleContent() {
  const { roomId } = useParams<{ roomId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const sessionId = search.get("session") ?? "";
  const [detail, setDetail] = useState<Detail | null>(null);
  const [now, setNow] = useState(Date.now());
  const rt = useRealtimeTranslation(sessionId);
  const rtState = rt.state;
  const connectRealtime = rt.connect;
  const endRealtime = rt.end;
  useEffect(() => {
    const load = () => void apiFetch<Detail>(`/api/admin/rooms/${roomId}`).then(setDetail);
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [roomId]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (sessionId && rtState === "idle") void connectRealtime();
  }, [sessionId, rtState, connectRealtime]);
  const started = detail?.sessions.find((s) => s.id === sessionId)?.started_at;
  const elapsed = useMemo(
    () => (started ? Math.max(0, Math.floor((now - new Date(started).getTime()) / 1000)) : 0),
    [now, started],
  );
  const time = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;
  const end = useCallback(async () => {
    if (!confirm("강의를 종료하면 음성 입력이 멈추고 요약 생성을 시작합니다. 종료할까요?")) return;
    await endRealtime();
    router.push(`/admin/rooms/${roomId}/history`);
  }, [roomId, router, endRealtime]);
  if (!sessionId)
    return (
      <AdminShell>
        <div className="error-box">세션 정보가 없습니다.</div>
      </AdminShell>
    );
  const status =
    rt.state === "live"
      ? "LIVE"
      : rt.state === "paused"
        ? "PAUSED"
        : rt.state === "reconnecting"
          ? "RECONNECTING"
          : rt.state === "error"
            ? "ERROR"
            : rt.state === "ending"
              ? "ENDING"
              : rt.state === "ended"
                ? "ENDED"
                : "STARTING";
  return (
    <AdminShell>
      <div className="page-head">
        <div>
          <StatusBadge status={status} />
          <h1 style={{ marginTop: 12 }}>{detail?.room.title ?? "라이브 콘솔"}</h1>
        </div>
        <button className="button" onClick={() => detail && void navigator.clipboard.writeText(detail.joinUrl)}>
          <Copy size={16} /> 참가 링크 복사
        </button>
      </div>
      <div className="status-bar">
        <div className="metric">
          <div className="metric-label">경과 시간</div>
          <div className="metric-value">
            <Clock size={20} /> {time}
          </div>
        </div>
        <div className="metric">
          <div className="metric-label">입력 레벨</div>
          <div className="metric-value">
            <Mic size={20} /> {rt.level}%
          </div>
        </div>
        <div className="metric">
          <div className="metric-label">연결 수</div>
          <div className="metric-value">{detail?.connectionCount ?? 0}</div>
        </div>
        <div className="metric">
          <div className="metric-label">추정 자막 지연</div>
          <div className="metric-value">{rt.latency == null ? "—" : `${(rt.latency / 1000).toFixed(1)}s`}</div>
        </div>
        <div className="metric">
          <div className="metric-label">재연결 시도</div>
          <div className="metric-value">{rt.reconnects}</div>
        </div>
      </div>
      {rt.error && (
        <div className="error-box" style={{ marginTop: 18 }} role="alert">
          {rt.error}{" "}
          {rt.state === "error" && (
            <button className="button" onClick={() => void rt.connect(true)}>
              <RotateCcw size={15} /> 다시 연결
            </button>
          )}
        </div>
      )}
      <div className="live-layout" style={{ marginTop: 18 }}>
        <section className="caption-stage" aria-live="polite">
          <div className={`ko ${rt.partial ? "partial" : ""}`}>
            {rt.partial?.translatedText ||
              rt.segments.at(-1)?.translatedText ||
              "마이크의 영어 음성을 기다리고 있습니다."}
          </div>
          <div className="en">
            {rt.partial?.sourceText || rt.segments.at(-1)?.sourceText || "English transcript preview"}
          </div>
        </section>
        <aside className="card">
          <h2 className="card-title">최근 확정 자막</h2>
          <div className="transcript-list">
            {rt.segments.length === 0 ? (
              <p className="subtle small">확정된 자막이 없습니다.</p>
            ) : (
              rt.segments.toReversed().map((seg) => (
                <article className="segment" key={seg.sequenceNo}>
                  <div className="ko">{seg.translatedText}</div>
                  <div className="en">{seg.sourceText}</div>
                </article>
              ))
            )}
          </div>
        </aside>
      </div>
      <div className="controls">
        {rt.state === "live" ? (
          <button className="button" onClick={() => void rt.pause()}>
            <Pause size={17} /> 일시정지
          </button>
        ) : rt.state === "paused" ? (
          <button className="button primary" onClick={() => void rt.resume()}>
            <Play size={17} /> 재개
          </button>
        ) : null}
        {rt.devices.length > 0 && (
          <select
            aria-label="라이브 입력 장치"
            value={rt.deviceId}
            onChange={(e) => void rt.changeDevice(e.target.value)}
          >
            {rt.devices.map((device, index) => (
              <option key={device.deviceId} value={device.deviceId}>
                {device.label || `마이크 ${index + 1}`}
              </option>
            ))}
          </select>
        )}
        <button className="button danger" disabled={["ending", "ended"].includes(rt.state)} onClick={() => void end()}>
          <Square size={17} /> 종료
        </button>
        <span className="small subtle">
          <Radio size={14} /> 번역 음성은 재생·저장되지 않습니다.
        </span>
      </div>
    </AdminShell>
  );
}

export default function LiveConsolePage() {
  return (
    <Suspense
      fallback={
        <AdminShell>
          <div className="card">라이브 콘솔을 준비 중입니다…</div>
        </AdminShell>
      }
    >
      <LiveConsoleContent />
    </Suspense>
  );
}
