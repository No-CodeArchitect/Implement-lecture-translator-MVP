"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Copy, History, Mic, Radio, Wifi } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { AdminShell } from "@/components/admin-shell";
import { StatusBadge } from "@/components/status-badge";
import { useMicrophone } from "@/features/live-session/use-microphone";
import { apiFetch } from "@/lib/http/client";

type Detail = {
  room: { id: string; title: string; description: string; status: string };
  sessions: Array<{ id: string; status: string }>;
  joinUrl: string;
  connectionCount: number;
};
export default function RoomLobbyPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const router = useRouter();
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const mic = useMicrophone();
  const load = useCallback(async () => {
    try {
      setData(await apiFetch<Detail>(`/api/admin/rooms/${roomId}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오지 못했습니다.");
    }
  }, [roomId]);
  useEffect(() => {
    void load();
  }, [load]);
  async function startSession() {
    if (!mic.hasStream) return;
    setStarting(true);
    setError("");
    try {
      sessionStorage.setItem("lecture-flow:mic-device", mic.deviceId);
      const key = crypto.randomUUID();
      const result = await apiFetch<{ session: { id: string } }>(`/api/admin/rooms/${roomId}/sessions`, {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: "{}",
      });
      mic.stop();
      router.push(`/admin/rooms/${roomId}/live?session=${result.session.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "시작하지 못했습니다.");
      setStarting(false);
    }
  }
  const active = data?.sessions.find((s) =>
    ["STARTING", "LIVE", "PAUSED", "RECONNECTING", "ENDING"].includes(s.status),
  );
  if (!data)
    return (
      <AdminShell>
        <div className="card">{error || "강의실을 불러오는 중…"}</div>
      </AdminShell>
    );
  return (
    <AdminShell>
      <div className="page-head">
        <div>
          <StatusBadge status={data.room.status} />
          <h1 style={{ marginTop: 12 }}>{data.room.title}</h1>
          <p>{data.room.description || "설명이 없습니다."}</p>
        </div>
        <Link className="button" href={`/admin/rooms/${roomId}/history`}>
          <History size={17} /> 기록 보기
        </Link>
      </div>
      <div className="grid-2">
        <section className="card stack">
          <div>
            <h2 className="card-title">참가 링크</h2>
            <p className="small subtle">QR 코드는 교육생 입장 화면으로 연결됩니다.</p>
          </div>
          <div className="qr-wrap">
            <QRCodeSVG value={data.joinUrl} size={210} level="M" includeMargin aria-label="교육생 참가 QR 코드" />
          </div>
          <div className="url-row">
            <input aria-label="참가 링크" readOnly value={data.joinUrl} />
            <button
              className="button icon"
              onClick={() => void navigator.clipboard.writeText(data.joinUrl)}
              aria-label="참가 링크 복사"
            >
              <Copy size={17} />
            </button>
          </div>
        </section>
        <section className="card stack">
          <div>
            <h2 className="card-title">사전 점검</h2>
            <p className="small subtle">점검 음성은 저장하거나 자막으로 만들지 않습니다.</p>
          </div>
          <div className="check-row">
            <span>
              <Wifi size={17} /> 네트워크
            </span>
            <span className="badge live">
              <CheckCircle2 size={14} /> 온라인
            </span>
          </div>
          <div className="check-row">
            <span>
              <Mic size={17} /> 마이크 권한
            </span>
            <span
              className={`badge ${mic.permission === "granted" ? "live" : mic.permission === "denied" ? "error" : ""}`}
            >
              {mic.permission === "granted" ? "허용됨" : mic.permission === "denied" ? "거부됨" : "확인 필요"}
            </span>
          </div>
          <div className="check-row">
            <span>현재 연결 수</span>
            <strong>{data.connectionCount} / 50</strong>
          </div>
          {mic.devices.length > 0 && (
            <div className="field">
              <label htmlFor="device">입력 장치</label>
              <select id="device" value={mic.deviceId} onChange={(e) => mic.selectDevice(e.target.value)}>
                {mic.devices.map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `마이크 ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <div className="check-row">
              <span>입력 레벨</span>
              <strong>{mic.level}%</strong>
            </div>
            <div className="meter" aria-label={`입력 레벨 ${mic.level}%`}>
              <span style={{ width: `${mic.level}%` }} />
            </div>
          </div>
          {mic.error && (
            <div className="error-box" role="alert">
              {mic.error}
            </div>
          )}
          <button className="button" onClick={() => void mic.start(mic.deviceId)}>
            <Mic size={17} />
            {mic.hasStream ? "마이크 다시 점검" : "마이크 권한 요청·점검"}
          </button>
        </section>
      </div>
      {error && (
        <div className="error-box" style={{ marginTop: 18 }}>
          {error}
        </div>
      )}
      <div
        className="card"
        style={{
          marginTop: 18,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 18,
          flexWrap: "wrap",
        }}
      >
        <div>
          <strong>{active ? "진행 중인 세션이 있습니다." : "준비가 끝났나요?"}</strong>
          <div className="small subtle">마이크 권한과 입력 장치가 확인되어야 시작할 수 있습니다.</div>
        </div>
        {active ? (
          <Link className="button primary" href={`/admin/rooms/${roomId}/live?session=${active.id}`}>
            <Radio size={17} /> 라이브 콘솔 열기
          </Link>
        ) : (
          <button className="button primary large" onClick={startSession} disabled={!mic.hasStream || starting}>
            <Radio size={17} />
            {starting ? "세션 준비 중…" : "통역 시작"}
          </button>
        )}
      </div>
    </AdminShell>
  );
}
