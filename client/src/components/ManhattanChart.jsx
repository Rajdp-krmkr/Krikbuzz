import { useMemo, useState } from "react";

// Flat zero-gradient Manhattan bar chart showing runs per over & wicket dots.
export function ManhattanChart({ balls, innings }) {
  const [selectedOver, setSelectedOver] = useState(null);

  const overs = useMemo(() => {
    const inningsBalls = balls.filter((b) => b.innings === innings);
    const map = new Map();
    for (const ball of inningsBalls) {
      if (!map.has(ball.over)) {
        map.set(ball.over, { over: ball.over, runs: 0, wickets: 0 });
      }
      const entry = map.get(ball.over);
      entry.runs += ball.runs ?? 0;
      if (ball.wicket) entry.wickets += 1;
    }
    return [...map.values()].sort((a, b) => a.over - b.over);
  }, [balls, innings]);

  if (overs.length === 0) return null;

  const maxRuns = Math.max(10, ...overs.map((o) => o.runs));
  const currentOver = overs[overs.length - 1];
  const active =
    selectedOver !== null
      ? overs.find((o) => o.over === selectedOver) || currentOver
      : currentOver;

  return (
    <div
      className="card manhattan-card"
      aria-label={`Innings ${innings} runs per over chart`}
      onMouseLeave={() => setSelectedOver(null)}
    >
      <div className="card-header" style={{ marginBottom: 8, paddingBottom: 6 }}>
        <h2 className="card-title">Runs Per Over</h2>
        <span className="muted tabular" style={{ fontWeight: 600 }}>
          Ov {active.over + 1}: <strong>{active.runs}</strong>
          {active.wickets > 0 ? ` · ${active.wickets}W` : ""}
        </span>
      </div>

      <div className="manhattan-bars" role="list">
        {overs.map((o) => {
          const heightPct = Math.max(6, Math.round((o.runs / maxRuns) * 100));
          const isSelected = active.over === o.over;
          return (
            <button
              key={o.over}
              type="button"
              role="listitem"
              className={`manhattan-col${isSelected ? " selected" : ""}`}
              onClick={() => setSelectedOver(o.over)}
              onMouseEnter={() => setSelectedOver(o.over)}
              aria-label={`Over ${o.over + 1}: ${o.runs} runs${o.wickets ? `, ${o.wickets} wicket` : ""}`}
              title={`Over ${o.over + 1}: ${o.runs} runs${o.wickets ? ` (${o.wickets}W)` : ""}`}
            >
              <span className="manhattan-dots">
                {o.wickets > 0 && (
                  <span className="wicket-dot" aria-hidden="true" />
                )}
              </span>
              <span className="manhattan-track">
                <span
                  className={`manhattan-bar${o.wickets > 0 ? " has-wicket" : ""}${o.runs >= 11 ? " big-over" : ""}`}
                  style={{ height: `${heightPct}%` }}
                />
              </span>
              <span className="manhattan-label tabular">{o.over + 1}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
