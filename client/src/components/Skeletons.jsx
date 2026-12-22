export function ScoreboardSkeleton() {
  return (
    <div className="scoreboard-wrap" aria-busy="true" aria-label="Loading scoreboard">
      <section className="scoreboard">
        <div className="skeleton skel-line" style={{ width: "38%", height: 12, marginBottom: 10 }} />
        <div className="score-row" style={{ marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div className="skeleton skel-line" style={{ width: 64, height: 18 }} />
            <div className="skeleton skel-line" style={{ width: 92, height: 34 }} />
            <div className="skeleton skel-line" style={{ width: 58, height: 16 }} />
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <div className="skeleton skel-line" style={{ width: 68, height: 14 }} />
            <div className="skeleton skel-line" style={{ width: 68, height: 14 }} />
          </div>
        </div>
        <div className="crease-strip">
          <div className="skeleton skel-line" style={{ width: 220, height: 14 }} />
          <div className="skeleton skel-line" style={{ width: 140, height: 14 }} />
        </div>
        <div className="over-pills-row">
          <div className="skeleton skel-line" style={{ width: 52, height: 14 }} />
          <div style={{ display: "flex", gap: 5 }}>
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="skeleton skel-pill" />
            ))}
          </div>
        </div>
        <div className="skeleton skel-box" style={{ height: 42, marginTop: 10 }} />
      </section>
    </div>
  );
}

export function FeedSkeleton() {
  return (
    <div className="card" aria-busy="true" aria-label="Loading ball-by-ball feed">
      <div className="card-header">
        <div className="skeleton skel-line" style={{ width: 112, height: 14 }} />
        <div className="skeleton skel-line" style={{ width: 110, height: 26 }} />
      </div>
      <ul className="feed-list">
        {Array.from({ length: 6 }).map((_, i) => (
          <li key={i} className="feed-item">
            <div className="skeleton skel-line" style={{ width: 32, height: 14 }} />
            <div className="skeleton skel-pill" />
            <div>
              <div className="skeleton skel-line" style={{ width: "52%", height: 13, marginBottom: 7 }} />
              <div className="skeleton skel-line" style={{ width: "88%", height: 12 }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LeaderboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading leaderboard">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="skel-row">
          <div className="skeleton skel-line" style={{ width: 20, height: 13 }} />
          <div className="skeleton skel-line" style={{ width: "50%", height: 13 }} />
          <div className="skeleton skel-line" style={{ width: 34, height: 13 }} />
        </div>
      ))}
    </div>
  );
}

export function ChatSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading chat">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="chat-msg">
          <div className="skeleton skel-line" style={{ width: 84, height: 11, marginBottom: 6 }} />
          <div
            className="skeleton skel-line"
            style={{ width: i % 2 === 0 ? "78%" : "56%", height: 13 }}
          />
        </div>
      ))}
    </div>
  );
}
