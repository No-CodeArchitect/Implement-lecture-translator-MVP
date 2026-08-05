"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, RefreshCw, Trash2 } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { SummaryView, type SummaryContent } from "@/components/summary-view";
import { StatusBadge } from "@/components/status-badge";
import { apiFetch } from "@/lib/http/client";

type Summary = { status: string; content: SummaryContent; last_error_code: string | null; attempt_count: number };
type Session = {
  id: string;
  status: string;
  started_at: string | null;
  ended_at: string | null;
  model_id: string;
  final_segment_count: number;
  reconnect_count: number;
  estimated_latency_ms: number | null;
  lecture_summaries: Summary[];
};
type Segment = {
  id: string;
  session_id: string;
  sequence_no: number;
  source_text: string | null;
  translated_text: string;
  finalized_at: string;
};
type Detail = { room: { title: string; status: string }; sessions: Session[]; segments: Segment[] };
export default function HistoryPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const router = useRouter();
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState("");
  const load = useCallback(async () => {
    try {
      const result = await apiFetch<Detail>(`/api/admin/rooms/${roomId}`);
      setData(result);
      setSelected((current) => current || result.sessions[0]?.id || "");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "기록을 불러오지 못했습니다.");
    }
  }, [roomId]);
  useEffect(() => {
    void load();
  }, [load]);
  const session = useMemo(() => data?.sessions.find((s) => s.id === selected), [data, selected]);
  const segments = useMemo(() => data?.segments.filter((s) => s.session_id === selected) ?? [], [data, selected]);
  const summary = session?.lecture_summaries?.[0];
  async function retry() {
    if (!session) return;
    await apiFetch(`/api/admin/sessions/${session.id}/summary/retry`, { method: "POST", body: "{}" });
    await load();
  }
  async function remove() {
    if (!data || !confirm(`“${data.room.title}” 강의와 자막·요약을 영구 삭제합니다. 복구할 수 없습니다. 계속할까요?`))
      return;
    try {
      await apiFetch(`/api/admin/rooms/${roomId}`, { method: "DELETE" });
      router.push("/admin/rooms");
    } catch (e) {
      setError(e instanceof Error ? e.message : "삭제하지 못했습니다.");
    }
  }
  return (
    <AdminShell>
      <div className="page-head">
        <div>
          <Link className="subtle small" href={`/admin/rooms/${roomId}`}>
            <ArrowLeft size={14} /> 강의실로
          </Link>
          <h1>{data?.room.title ?? "강의 기록"}</h1>
          <p>확정된 영어 원문, 한국어 번역과 요약을 확인합니다.</p>
        </div>
        {data && (
          <button
            className="button danger"
            onClick={remove}
            disabled={!["ENDED", "READY", "CANCELLED"].includes(data.room.status)}
          >
            <Trash2 size={16} /> 기록 삭제
          </button>
        )}
      </div>
      {error && <div className="error-box">{error}</div>}
      {!data ? (
        <div className="card">불러오는 중…</div>
      ) : data.sessions.length === 0 ? (
        <div className="empty">
          <h2>실행 기록이 없습니다.</h2>
        </div>
      ) : (
        <>
          <div className="field" style={{ maxWidth: 420, marginBottom: 18 }}>
            <label htmlFor="session">실행 선택</label>
            <select id="session" value={selected} onChange={(e) => setSelected(e.target.value)}>
              {data.sessions.map((s, i) => (
                <option value={s.id} key={s.id}>
                  {i + 1}회차 · {s.started_at ? new Date(s.started_at).toLocaleString() : "시작 전"}
                </option>
              ))}
            </select>
          </div>
          {session && (
            <div className="grid-3">
              <div className="metric">
                <div className="metric-label">상태</div>
                <div className="metric-value">
                  <StatusBadge status={session.status} />
                </div>
              </div>
              <div className="metric">
                <div className="metric-label">확정 세그먼트</div>
                <div className="metric-value">{session.final_segment_count}</div>
              </div>
              <div className="metric">
                <div className="metric-label">재연결 횟수</div>
                <div className="metric-value">{session.reconnect_count}</div>
              </div>
            </div>
          )}
          <section className="card" style={{ marginTop: 18 }}>
            <h2 className="card-title">자막 타임라인</h2>
            {segments.length === 0 ? (
              <p className="subtle">저장된 자막이 없습니다.</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table className="history-table">
                  <thead>
                    <tr>
                      <th>순번</th>
                      <th>영어 원문</th>
                      <th>한국어 번역</th>
                      <th>확정 시각</th>
                    </tr>
                  </thead>
                  <tbody>
                    {segments.map((seg) => (
                      <tr key={seg.id}>
                        <td>{seg.sequence_no}</td>
                        <td>{seg.source_text || "—"}</td>
                        <td>{seg.translated_text}</td>
                        <td className="small">{new Date(seg.finalized_at).toLocaleTimeString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="card" style={{ marginTop: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
              <div>
                <h2 className="card-title">강의 요약</h2>
                <p className="small subtle">상태: {summary?.status ?? "없음"}</p>
              </div>
              {summary?.status === "FAILED" && (
                <button className="button" onClick={retry}>
                  <RefreshCw size={16} /> 요약 재시도
                </button>
              )}
            </div>
            {summary?.status === "COMPLETED" ? (
              <SummaryView content={summary.content} />
            ) : (
              <div className={summary?.status === "FAILED" ? "error-box" : "notice"}>
                {summary?.status === "FAILED"
                  ? `요약 실패: ${summary.last_error_code}`
                  : "요약을 생성 중이거나 아직 요청되지 않았습니다."}
              </div>
            )}
          </section>
        </>
      )}
    </AdminShell>
  );
}
