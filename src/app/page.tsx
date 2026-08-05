import Link from "next/link";
import { ArrowRight, Captions, Radio, ShieldCheck } from "lucide-react";

export default function Home() {
  return (
    <main className="landing-shell">
      <nav className="brand-row">
        <span className="brand-mark">LF</span>
        <span>Lecture Flow</span>
      </nav>
      <section className="hero">
        <div className="eyebrow">
          <Radio size={14} /> LIVE TRANSLATION
        </div>
        <h1>
          강의의 언어 장벽을
          <br />
          <em>자막 한 줄</em>로 낮춥니다.
        </h1>
        <p>영어 강의를 한 번만 번역해 최대 50명의 교육생에게 한국어 자막으로 실시간 전달합니다.</p>
        <Link className="button primary large" href="/admin/login">
          운영자 시작하기 <ArrowRight size={18} />
        </Link>
      </section>
      <section className="principle-grid" aria-label="서비스 원칙">
        <article>
          <Captions />
          <h2>자막에 집중</h2>
          <p>번역 음성이나 채팅 없이, 읽기 좋은 실시간 자막만 제공합니다.</p>
        </article>
        <article>
          <Radio />
          <h2>한 번의 번역</h2>
          <p>강의실당 하나의 번역 세션 결과를 모든 교육생에게 방송합니다.</p>
        </article>
        <article>
          <ShieldCheck />
          <h2>음성 미저장</h2>
          <p>마이크 음성은 실시간 처리에만 쓰고 파일과 데이터베이스에 남기지 않습니다.</p>
        </article>
      </section>
    </main>
  );
}
