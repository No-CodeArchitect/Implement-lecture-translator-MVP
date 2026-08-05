"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowDown, Languages, Minus, Plus, Radio, ScrollText } from "lucide-react";
import { useParticipantCaptions } from "@/features/captions/use-participant-captions";
import { apiFetch } from "@/lib/http/client";

type Preferences = { showEnglish: boolean; fontSize: number; autoScroll: boolean };
const defaults: Preferences = { showEnglish: false, fontSize: 1, autoScroll: true };
const sizes = [22, 28, 34, 42];
export default function ParticipantLivePage() {
  const { publicToken } = useParams<{ publicToken: string }>();
  const router = useRouter();
  const live = useParticipantCaptions(publicToken);
  const [title, setTitle] = useState("실시간 강의");
  const [prefs, setPrefs] = useState<Preferences>(defaults);
  const [manualScroll, setManualScroll] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void apiFetch<{ room: { title: string } }>(`/api/public/rooms/${publicToken}`).then((d) => setTitle(d.room.title));
    try {
      const raw = localStorage.getItem("lecture-flow:preferences");
      if (raw) setPrefs({ ...defaults, ...JSON.parse(raw) });
    } catch {}
  }, [publicToken]);
  useEffect(() => {
    localStorage.setItem("lecture-flow:preferences", JSON.stringify(prefs));
  }, [prefs]);
  useEffect(() => {
    if (prefs.autoScroll && !manualScroll) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [live.captions.segments.length, live.captions.partials, prefs.autoScroll, manualScroll]);
  useEffect(() => {
    if (live.connection === "ended") setTimeout(() => router.push(`/join/${publicToken}/summary`), 2500);
  }, [live.connection, publicToken, router]);
  const partial = useMemo(() => Object.values(live.captions.partials).at(-1), [live.captions.partials]);
  const connectionLabel = {
    connecting: "연결 중",
    live: "LIVE",
    reconnecting: "재연결 중",
    error: "연결 오류",
    ended: "종료됨",
  }[live.connection];
  return (
    <main
      className="participant-shell"
      style={{ "--caption-size": `${sizes[prefs.fontSize]}px` } as React.CSSProperties}
    >
      <header className="participant-top">
        <div>
          <strong>{title}</strong>
          <div className="small subtle">한국어 실시간 자막</div>
        </div>
        <span
          className={`badge ${live.connection === "live" ? "live" : live.connection === "error" ? "error" : "paused"}`}
        >
          <Radio size={13} />
          {connectionLabel}
        </span>
      </header>
      <section
        className="participant-main"
        onWheel={() => setManualScroll(true)}
        onTouchMove={() => setManualScroll(true)}
        aria-live="polite"
      >
        {live.error && <div className="error-box">{live.error}</div>}
        {live.captions.segments.length === 0 && !partial ? (
          <div className="empty" style={{ borderColor: "#3d4a41" }}>
            <ScrollText />
            <h2>첫 자막을 기다리고 있습니다</h2>
            <p className="subtle">연결이 끊겨도 마지막 자막은 화면에 남습니다.</p>
          </div>
        ) : null}
        {live.captions.segments.map((segment) => (
          <article className="participant-segment" key={segment.sequenceNo}>
            <div className="ko">{segment.translatedText}</div>
            {prefs.showEnglish && segment.sourceText && <div className="en">{segment.sourceText}</div>}
          </article>
        ))}
        {partial && (
          <article className="participant-segment partial">
            <div className="small">번역 중</div>
            <div className="ko">{partial.translatedText}</div>
            {prefs.showEnglish && <div className="en">{partial.sourceText}</div>}
          </article>
        )}
        <div ref={bottomRef} />
      </section>
      <nav className="participant-controls" aria-label="자막 표시 설정">
        <button
          className="button"
          aria-pressed={prefs.showEnglish}
          onClick={() => setPrefs((p) => ({ ...p, showEnglish: !p.showEnglish }))}
        >
          <Languages size={16} /> 원문 {prefs.showEnglish ? "ON" : "OFF"}
        </button>
        <button
          className="button icon"
          aria-label="글자 작게"
          disabled={prefs.fontSize === 0}
          onClick={() => setPrefs((p) => ({ ...p, fontSize: Math.max(0, p.fontSize - 1) }))}
        >
          <Minus size={16} />
        </button>
        <span className="small">글자</span>
        <button
          className="button icon"
          aria-label="글자 크게"
          disabled={prefs.fontSize === 3}
          onClick={() => setPrefs((p) => ({ ...p, fontSize: Math.min(3, p.fontSize + 1) }))}
        >
          <Plus size={16} />
        </button>
        <button
          className="button"
          aria-pressed={prefs.autoScroll && !manualScroll}
          onClick={() => {
            setPrefs((p) => ({ ...p, autoScroll: !p.autoScroll }));
            setManualScroll(false);
          }}
        >
          <ArrowDown size={16} /> 자동 {prefs.autoScroll ? "ON" : "OFF"}
        </button>
        {manualScroll && (
          <button
            className="button primary"
            onClick={() => {
              setManualScroll(false);
              bottomRef.current?.scrollIntoView({ behavior: "smooth" });
            }}
          >
            최신 자막으로
          </button>
        )}
      </nav>
    </main>
  );
}
