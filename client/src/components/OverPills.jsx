function pillClass(token) {
  if (token === "W") return "pill wicket";
  if (token === "6") return "pill six";
  if (token === "4") return "pill four";
  if (token === "Wd" || token === "Nb" || token === "Ex") return "pill extra";
  return "pill";
}

export function OverPills({ tokens, overNumber }) {
  return (
    <div className="over-pills-row">
      <span className="over-label">Over {overNumber}</span>
      <div className="over-pills" aria-label={`Balls in over ${overNumber}`}>
        {tokens.length === 0 ? (
          <span className="muted">Waiting for first ball…</span>
        ) : (
          tokens.map((token, idx) => (
            <span key={`${overNumber}-${idx}`} className={pillClass(token)}>
              {token}
            </span>
          ))
        )}
      </div>
    </div>
  );
}
