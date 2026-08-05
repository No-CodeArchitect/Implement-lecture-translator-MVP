"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { apiFetch } from "@/lib/http/client";

export default function NewRoomPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const data = await apiFetch<{ room: { id: string } }>("/api/admin/rooms", {
        method: "POST",
        body: JSON.stringify({ title, description }),
      });
      router.push(`/admin/rooms/${data.room.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "생성하지 못했습니다.");
      setLoading(false);
    }
  }
  return (
    <AdminShell>
      <div className="page-head">
        <div>
          <Link className="subtle small" href="/admin/rooms">
            <ArrowLeft size={14} /> 목록으로
          </Link>
          <h1>새 강의 만들기</h1>
          <p>언어 방향은 English → 한국어로 고정됩니다.</p>
        </div>
      </div>
      <form className="card stack" style={{ maxWidth: 700 }} onSubmit={submit}>
        <div className="field">
          <label htmlFor="title">
            강의 제목 <span className="subtle">(필수)</span>
          </label>
          <input
            id="title"
            required
            minLength={1}
            maxLength={100}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="예: AI 제품 전략 입문"
          />
          <span className="small subtle">{title.trim().length}/100</span>
        </div>
        <div className="field">
          <label htmlFor="description">
            설명 <span className="subtle">(선택)</span>
          </label>
          <textarea
            id="description"
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="교육생에게 보여 줄 간단한 안내"
          />
          <span className="small subtle">{description.length}/500</span>
        </div>
        <div className="notice">
          <strong>English → 한국어</strong>
          <br />
          <span className="small">영어 음성을 한국어 자막으로만 제공합니다.</span>
        </div>
        {error && (
          <div className="error-box" role="alert">
            {error}
          </div>
        )}
        <div className="controls">
          <button className="button primary" disabled={loading || !title.trim()}>
            {loading ? "만드는 중…" : "강의 만들기"}
          </button>
          <button type="button" className="button" onClick={() => router.back()}>
            취소
          </button>
        </div>
      </form>
    </AdminShell>
  );
}
