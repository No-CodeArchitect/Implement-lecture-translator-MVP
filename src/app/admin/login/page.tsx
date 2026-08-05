"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase/browser";

function LoginForm() {
  const router = useRouter();
  const search = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const result = await createBrowserSupabase().auth.signInWithPassword({ email, password });
    if (result.error) {
      setError("로그인 정보를 확인해 주세요.");
      setLoading(false);
      return;
    }
    router.replace(search.get("next") ?? "/admin/rooms");
    router.refresh();
  }
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <Link href="/" className="subtle small">
          <ArrowLeft size={14} style={{ verticalAlign: "middle" }} /> 홈으로
        </Link>
        <h1>운영자 로그인</h1>
        <p>강의실을 만들고 실시간 자막을 시작하세요.</p>
        <form className="stack" onSubmit={submit}>
          <div className="field">
            <label htmlFor="email">이메일</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="password">비밀번호</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {error && (
            <div className="error-box" role="alert" aria-live="polite">
              {error}
            </div>
          )}
          <button className="button primary full large" disabled={loading}>
            {loading && <LoaderCircle className="spin" size={18} />}
            {loading ? "로그인 중" : "로그인"}
          </button>
        </form>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="auth-shell">
          <section className="auth-card">로그인 화면을 준비 중입니다…</section>
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
