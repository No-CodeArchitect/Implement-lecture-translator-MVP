export function StatusBadge({ status }: { status: string }) {
  const variant = status === "LIVE" ? "live" : status === "PAUSED" ? "paused" : status === "ERROR" ? "error" : "";
  const label: Record<string, string> = {
    DRAFT: "초안",
    READY: "준비됨",
    STARTING: "연결 중",
    LIVE: "라이브",
    PAUSED: "일시정지",
    RECONNECTING: "재연결 중",
    ENDING: "종료 중",
    ENDED: "종료됨",
    ERROR: "오류",
    CANCELLED: "취소됨",
  };
  return (
    <span className={`badge ${variant}`}>
      <span className="dot" />
      {label[status] ?? status}
    </span>
  );
}
