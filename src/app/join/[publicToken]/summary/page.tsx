"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { BookOpen, LoaderCircle } from "lucide-react";
import { SummaryView, type SummaryContent } from "@/components/summary-view";
import { apiFetch } from "@/lib/http/client";

type Data = {
  room: { title: string };
  session?: { startedAt: string | null; endedAt: string | null };
  summary: { status: string; content: SummaryContent; last_error_code: string | null } | null;
};
export default function PublicSummaryPage() {
  const { publicToken } = useParams<{ publicToken: string }>();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setData(await apiFetch<Data>(`/api/public/rooms/${publicToken}/summary`));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "요약을 불러오지 못했습니다.");
    }
  }, [publicToken]);
  useEffect(() => {
    void load();
    if (data?.summary?.status === "COMPLETED" || data?.summary?.status === "FAILED") return;
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [data?.summary?.status, load]);
  return (
    <main className="auth-shell">
      <section className="auth-card" style={{ width: "min(760px,100%)" }}>
        <div className="brand-row">
          <span className="brand-mark">LF</span>
          <span>Lecture Flow</span>
        </div>
        <h1>{data?.room.title ?? "강의 요약"}</h1>
        <p>강의가 종료되었습니다. 교육생에게는 전체 자막이 아닌 요약만 제공됩니다.</p>
        {error && <div className="error-box">{error}</div>}
        {!data || !data.summary || ["PENDING", "PROCESSING"].includes(data.summary.status) ? (
          <div className="notice">
            <LoaderCircle size={18} /> 요약을 생성하고 있습니다. 잠시 후 자동으로 갱신됩니다.
          </div>
        ) : data.summary.status === "FAILED" ? (
          <div className="error-box">
            <BookOpen size={18} /> 요약을 생성하지 못했습니다. 운영자에게 문의해 주세요.
          </div>
        ) : (
          <SummaryView content={data.summary.content} />
        )}
      </section>
    </main>
  );
}
