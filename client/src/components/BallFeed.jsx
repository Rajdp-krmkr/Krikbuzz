import { useState } from "react";

function badgeToken(ball) {
  if (!ball.legal) return ball.extraType === "no-ball" ? "Nb" : "Wd";
  if (ball.wicket) return "W";
  return String(ball.runs);
}

function badgeClass(token) {
  if (token === "W") return "pill wicket";
  if (token === "6") return "pill six";
  if (token === "4") return "pill four";
  if (token === "Wd" || token === "Nb") return "pill extra";
  return "pill";
}

export function BallFeed({ balls, scorecard, inningsSummary }) {
  const [subView, setSubView] = useState("feed");
  const recent = [...balls].reverse().slice(0, 60);

  return (
    <div>
      {inningsSummary && (
        <aside className="summary-box" aria-label="Innings summary">
          <h3>Innings {inningsSummary.innings} Summary</h3>
          <p style={{ margin: 0, fontWeight: 600 }}>{inningsSummary.summary}</p>
          <ul>
            {inningsSummary.highlights.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </aside>
      )}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{subView === "feed" ? "Ball-by-Ball" : "Scorecard"}</h2>
          <div className="segmented" role="tablist" aria-label="Live view switch">
            <button
              type="button"
              role="tab"
              aria-selected={subView === "feed"}
              className={subView === "feed" ? "active" : ""}
              onClick={() => setSubView("feed")}
            >
              Feed
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === "card"}
              className={subView === "card" ? "active" : ""}
              onClick={() => setSubView("card")}
            >
              Scorecard
            </button>
          </div>
        </div>

        {subView === "feed" ? (
          recent.length === 0 ? (
            <div className="empty-state">Waiting for the opening delivery…</div>
          ) : (
            <ul className="feed-list">
              {recent.map((ball, idx) => {
                const token = badgeToken(ball);
                return (
                  <li
                    key={`${ball.innings}-${ball.seq}`}
                    className={`feed-item${idx === 0 ? " feed-item-enter" : ""}`}
                  >
                    <span className="feed-over tabular">
                      {ball.over}.{ball.ballInOver}
                    </span>
                    <span className={badgeClass(token)}>{token}</span>
                    <div className="feed-text">
                      <div className="feed-matchup">
                        {ball.bowler} to {ball.batsman}
                      </div>
                      <div className="feed-comm">
                        {ball.commentary ? (
                          ball.commentary
                        ) : (
                          <span className="comm-pending">Commentary incoming…</span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        ) : (
          <div className="table-wrap">
            <h3 className="card-title" style={{ marginBottom: 6 }}>Batting</h3>
            {scorecard.batting.length === 0 ? (
              <div className="empty-state">No batting figures yet.</div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Batter</th>
                    <th className="num">R</th>
                    <th className="num">B</th>
                    <th className="num">4s</th>
                    <th className="num">6s</th>
                    <th className="num">SR</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {scorecard.batting.map((b) => (
                    <tr key={b.name}>
                      <td>
                        {b.name}
                        {b.name === scorecard.striker ? "*" : b.out ? " (out)" : ""}
                      </td>
                      <td className="num"><strong>{b.runs}</strong></td>
                      <td className="num">{b.balls}</td>
                      <td className="num">{b.fours}</td>
                      <td className="num">{b.sixes}</td>
                      <td className="num">{b.balls ? ((b.runs / b.balls) * 100).toFixed(1) : "0.0"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <h3 className="card-title" style={{ margin: "14px 0 6px" }}>Bowling</h3>
            {scorecard.bowling.length === 0 ? (
              <div className="empty-state">No bowling figures yet.</div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Bowler</th>
                    <th className="num">O</th>
                    <th className="num">R</th>
                    <th className="num">W</th>
                    <th className="num">Econ</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {scorecard.bowling.map((bw) => (
                    <tr key={bw.name}>
                      <td>{bw.name}</td>
                      <td className="num">{bw.overs}</td>
                      <td className="num">{bw.runs}</td>
                      <td className="num"><strong>{bw.wickets}</strong></td>
                      <td className="num">
                        {bw.legalBalls ? ((bw.runs / bw.legalBalls) * 6).toFixed(2) : "0.00"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
