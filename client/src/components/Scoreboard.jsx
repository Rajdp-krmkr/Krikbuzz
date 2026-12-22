import { useEffect, useState } from "react";
import { OverPills } from "./OverPills.jsx";

function batterLine(batting, name) {
  if (!name) return null;
  const row = batting.find((b) => b.name === name);
  return row ? `${row.runs} (${row.balls})` : "0 (0)";
}

function bowlerLine(bowling, name) {
  if (!name) return null;
  const row = bowling.find((b) => b.name === name);
  return row ? `${row.wickets}/${row.runs} (${row.overs})` : "0/0 (0.0)";
}

function latestBadgeToken(ball) {
  if (!ball) return "";
  if (!ball.legal) return ball.extraType === "no-ball" ? "Nb" : "Wd";
  if (ball.wicket) return "W";
  return String(ball.runs);
}

function latestBadgeClass(token) {
  if (token === "W") return "pill wicket";
  if (token === "6") return "pill six";
  if (token === "4") return "pill four";
  if (token === "Wd" || token === "Nb") return "pill extra";
  return "pill";
}

function momentClass(token) {
  if (token === "W") return "header-comm moment-wicket";
  if (token === "6") return "header-comm moment-six";
  if (token === "4") return "header-comm moment-four";
  return "header-comm";
}

export function Scoreboard({ match, scorecard, latestBall, runup }) {
  const currentOverNumber = Math.floor((scorecard.legalBalls || 0) / 6) + (scorecard.legalBalls > 0 && scorecard.legalBalls % 6 === 0 ? 0 : 1);
  const target = scorecard.target;
  const runsNeeded = target ? Math.max(0, target - scorecard.runs) : null;
  const maxBalls = (match?.oversLimit || 20) * 6;
  const ballsLeft = Math.max(0, maxBalls - (scorecard.legalBalls || 0));
  const reqRate = runsNeeded !== null && ballsLeft > 0 ? ((runsNeeded / ballsLeft) * 6).toFixed(2) : null;
  const latestToken = latestBadgeToken(latestBall);
  const scoreKey = `${scorecard.innings}-${scorecard.runs}-${scorecard.wickets}-${scorecard.legalBalls}`;
  const [compact, setCompact] = useState(false);
  const [moment, setMoment] = useState(null);

  useEffect(() => {
    const onScroll = () => setCompact(window.scrollY > 140);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!latestBall || runup) return undefined;
    let info = null;
    if (latestBall.wicket) {
      info = { kind: "wicket", label: "WICKET!", sub: `${latestBall.bowler} gets ${latestBall.batsman}` };
    } else if (latestBall.legal && latestBall.runs === 6) {
      info = { kind: "six", label: "SIX!", sub: `${latestBall.batsman} clears the ropes` };
    } else if (latestBall.legal && latestBall.runs === 4) {
      info = { kind: "four", label: "FOUR!", sub: `${latestBall.batsman} finds the boundary` };
    }
    if (!info) return undefined;
    setMoment(info);
    const timer = setTimeout(() => setMoment(null), 1800);
    return () => clearTimeout(timer);
  }, [latestBall?.seq, latestBall?.wicket, latestBall?.runs, latestBall?.legal, runup]);

  return (
    <div className={`scoreboard-wrap${compact ? " compact" : ""}`}>
      {/* Fixed-height slot prevents layout shift when WICKET! / SIX! / FOUR! flashes */}
      <div className="moment-slot">
        {moment ? (
          <div className={`moment-banner ${moment.kind}`} role="status" aria-live="assertive">
            <strong>{moment.label}</strong>
            <span>{moment.sub}</span>
          </div>
        ) : (
          <div className="moment-banner idle" aria-hidden="true" />
        )}
      </div>
      <section className="scoreboard" aria-label="Live scoreboard">
        <div className="scoreboard-head">
          <span className="match-title">{match?.title || "IND vs AUS — Live T20"}</span>
          <span className="match-venue">{match?.venue || "Wankhede Stadium, Mumbai"}</span>
        </div>

        <div className="score-row" aria-live="polite" aria-atomic="true">
          <div className="score-main">
            <span className="team-code">{scorecard.battingTeam || match?.battingTeam || "IND"}</span>
            <span key={scoreKey} className="score-figure tabular score-pop">
              {scorecard.runs}/{scorecard.wickets}
            </span>
            <span className="score-overs tabular">({scorecard.overs} ov)</span>
          </div>

          <div className="score-meta tabular">
            <span>
              CRR <strong>{Number(scorecard.runRate || 0).toFixed(2)}</strong>
            </span>
            {target !== null && (
              <span>
                Target <strong>{target}</strong>
              </span>
            )}
            {reqRate !== null && (
              <span>
                RRR <strong>{reqRate}</strong>
              </span>
            )}
          </div>
        </div>

        {runsNeeded !== null && (
          <div className="chase-line tabular">
            {runsNeeded === 0
              ? `${scorecard.battingTeam || "Batting side"} won the chase`
              : `Need ${runsNeeded} run${runsNeeded === 1 ? "" : "s"} in ${ballsLeft} ball${ballsLeft === 1 ? "" : "s"}`}
          </div>
        )}

        {(scorecard.striker || scorecard.nonStriker || scorecard.bowler) && (
          <div className="crease-strip">
            <div className="crease-batters">
              {scorecard.striker && (
                <span className="crease-item">
                  <span className="crease-name striker">{scorecard.striker}*</span>
                  <span className="crease-stat tabular">{batterLine(scorecard.batting, scorecard.striker)}</span>
                </span>
              )}
              {scorecard.nonStriker && (
                <span className="crease-item">
                  <span className="crease-name">{scorecard.nonStriker}</span>
                  <span className="crease-stat tabular">{batterLine(scorecard.batting, scorecard.nonStriker)}</span>
                </span>
              )}
            </div>
            {scorecard.bowler && (
              <span className="crease-item">
                <span className="crease-name">{scorecard.bowler}</span>
                <span className="crease-stat tabular">{bowlerLine(scorecard.bowling, scorecard.bowler)}</span>
              </span>
            )}
          </div>
        )}

        <OverPills tokens={scorecard.thisOver || []} overNumber={currentOverNumber} />

        {runup ? (
          <div className="header-comm header-comm-runup" aria-live="polite">
            <span className="pill runup">LIVE</span>
            <span className="header-comm-text">
              <strong className="tabular">{runup.over}.{runup.ballInOver}</strong>{" "}
              {runup.text}
            </span>
          </div>
        ) : latestBall ? (
          <div key={latestBall.seq} className={`${momentClass(latestToken)} comm-enter`} aria-live="polite">
            <span className={latestBadgeClass(latestToken)}>{latestToken}</span>
            <span className="header-comm-text">
              <strong className="tabular">{latestBall.over}.{latestBall.ballInOver}</strong>{" "}
              {latestBall.commentary ? (
                latestBall.commentary
              ) : (
                <span className="comm-pending">
                  {latestBall.bowler} to {latestBall.batsman} — commentary incoming…
                </span>
              )}
            </span>
          </div>
        ) : null}
      </section>
    </div>
  );
}
