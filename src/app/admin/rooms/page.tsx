"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus, Radio } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { StatusBadge } from "@/components/status-badge";
import { apiFetch } from "@/lib/http/client";

type Room = {
  id: string;
  title: string;
  status: string;
  created_at: string;
  lecture_sessions: Array<{
    started_at: string | null;
    ended_at: string | null;
    lecture_summaries: Array<{ status: string }>;
  }>;
};

export default function RoomsPage() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const data = await apiFetch<{ rooms: Room[] }>("/api/admin/rooms");
      setRooms(data.rooms);
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <AdminShell>
      <div className="page-head">
        <div>
          <h1>강의실</h1>
          <p>최근 강의와 실시간 운영 상태를 확인합니다.</p>
        </div>
        <Link className="button primary" href="/admin/rooms/new">
          <Plus size={17} /> 새 강의 만들기
        </Link>
      </div>
      {error && (
        <div className="error-box">
          <span>{error}</span>{" "}
          <button className="button" onClick={load}>
            다시 시도
          </button>
        </div>
      )}
      {loading ? (
        <div className="stack" aria-label="불러오는 중">
          {[1, 2, 3].map((n) => (
            <div className="card" key={n} style={{ height: 78, opacity: 0.45 }} />
          ))}
        </div>
      ) : rooms.length === 0 ? (
        <div className="empty">
          <Radio size={30} />
          <h2>첫 강의를 만들어 보세요</h2>
          <p className="subtle">제목만 입력하면 참가 링크와 QR 코드가 준비됩니다.</p>
          <Link className="button primary" href="/admin/rooms/new">
            강의 만들기
          </Link>
        </div>
      ) : (
        <div className="room-list">
          {rooms.map((room) => {
            const latest = room.lecture_sessions?.[0];
            return (
              <Link className="room-row" href={`/admin/rooms/${room.id}`} key={room.id}>
                <div>
                  <div className="room-title">{room.title}</div>
                  <div className="small subtle">
                    {latest?.started_at ? new Date(latest.started_at).toLocaleString() : "아직 실행하지 않음"}
                  </div>
                </div>
                <StatusBadge status={room.status} />
                <span className="room-date small subtle">{new Date(room.created_at).toLocaleDateString()}</span>
                <ArrowRight size={17} />
              </Link>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
