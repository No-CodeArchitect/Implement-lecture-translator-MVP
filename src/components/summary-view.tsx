export type SummaryContent = {
  overview: string;
  keyPoints: string[];
  keyTerms: Array<{ term: string; definition: string }>;
  followUps: string[];
};
export function SummaryView({ content }: { content: SummaryContent }) {
  return (
    <div className="summary-section">
      <h2>강의 개요</h2>
      <p>{content.overview}</p>
      <h2>핵심 포인트</h2>
      <ul>
        {content.keyPoints.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
      <h2>주요 용어</h2>
      <div className="stack">
        {content.keyTerms.map((item, i) => (
          <div className="notice" key={i}>
            <strong>{item.term}</strong>
            <div className="small">{item.definition}</div>
          </div>
        ))}
      </div>
      <h2>후속 학습 항목</h2>
      <ul>
        {content.followUps.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
