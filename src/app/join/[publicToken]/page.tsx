"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Captions, Clock, Users } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { apiFetch } from "@/lib/http/client";

type PublicRoom = {
  room: { title: string; description: string; status: string };
  session: { status: string } | null;
  connectionCount: number;
};
export default function JoinPage() {
  const { publicToken } = useParams<{ publicToken: string }>();
  const router = useRouter();
  const [data, setData] = useState<PublicRoom | null>(null);
  const [error, setError] = useState("");
  const [joining, setJoining] = useState(false);
  const load = useCallback(async () => {
    try {
      setData(await apiFetch<PublicRoom>(`/api/public/rooms/${publicToken}`));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "강의를 찾을 수 없습니다.");
    }
  }, [publicToken]);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 4000);
    return () => clearInterval(t);
  }, [load]);
  async function join() {
    setJoining(true);
    setError("");
    try {
      const previous = sessionStorage.getItem(`lecture-flow:client:${publicToken}`);
      const result = await apiFetch<{ clientId: string }>(`/api/public/rooms/${publicToken}/join`, {
        method: "POST",
        body: JSON.stringify({ clientId: previous || undefined }),
      });
      sessionStorage.setItem(`lecture-flow:client:${publicToken}`, result.clientId);
      router.push(`/join/${publicToken}/live`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "입장하지 못했습니다.");
      setJoining(false);
    }
  }
  return (
    <main className="auth-shell">
      <section className="auth-card">
        {!data ? (
          <>
            <div className="brand-row">
              <span className="brand-mark">LF</span>
              <span>Lecture Flow</span>
            </div>
            <h1>{error ? "강의를 열 수 없습니다" : "강의 확인 중"}</h1>
            <p>{error || "잠시만 기다려 주세요."}</p>
          </>
        ) : (
          <>
            <StatusBadge status={data.room.status} />
            <h1>{data.room.title}</h1>
            <p>{data.room.description || "영어 강의를 한국어 자막으로 확인하세요."}</p>
            <div className="stack">
              <div className="check-row">
                <span>
                  <Clock size={17} /> 운영 상태
                </span>
                <strong>{data.session?.status ?? "시작 전"}</strong>
              </div>
              <div className="check-row">
                <span>
                  <Users size={17} /> 현재 연결 수
                </span>
                <strong>{data.connectionCount} / 50</strong>
              </div>
              <div className="notice">
                <Captions size={18} />
                <span className="small">교육생 화면은 마이크 권한을 요청하지 않으며 자막만 제공합니다.</span>
              </div>
              {error && (
                <div className="error-box" role="alert">
                  {error}
                </div>
              )}
              {data.room.status === "ENDED" ? (
                <button
                  className="button primary large full"
                  onClick={() => router.push(`/join/${publicToken}/summary`)}
                >
                  강의 요약 보기
                </button>
              ) : (
                <button
                  className="button primary large full"
                  disabled={
                    joining ||
                    !data.session ||
                    !["STARTING", "LIVE", "PAUSED", "RECONNECTING"].includes(data.session.status)
                  }
                  onClick={join}
                >
                  {joining ? "입장 중…" : data.session ? "자막 보기" : "강의 시작 대기 중"}
                </button>
              )}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
