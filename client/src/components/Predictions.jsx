import { useState } from "react";
import { api } from "../api.js";

const BUCKETS = [
  { id: "0-5", label: "0–5", sub: "Tight over" },
  { id: "6-10", label: "6–10", sub: "Par over" },
  { id: "11+", label: "11+", sub: "Big over" },
];

export function Predictions({ matchId, scorecard, session, myPredictions, onPredicted, onRequireAuth }) {
  const [bucket, setBucket] = useState("6-10");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const innings = scorecard.innings || 1;
  // Next over open for prediction:
  // - 0.0 (no balls yet): over 0 (Over 1)
  // - exact over break (e.g. 1.0, legalBalls=6): over 1 (Over 2)
  // - mid-over (e.g. 1.2): next over (over 2 / Over 3)
  const legalBalls = scorecard.legalBalls || 0;
  const hasAnyBall = legalBalls > 0 || (scorecard.thisOver && scorecard.thisOver.length > 0);
  const atOverBreak = legalBalls > 0 && legalBalls % 6 === 0;
  const targetOver = !hasAnyBall
    ? 0
    : atOverBreak
    ? legalBalls / 6
    : Math.floor(legalBalls / 6) + 1;

  const alreadyPicked = myPredictions.find(
    (p) => p.innings === innings && p.over === targetOver
  );

  async function handleSubmit(e) {
    e.preventDefault();
    if (!session) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const { prediction } = await api.predict(
        matchId,
        { innings, over: targetOver, bucket },
        session.token
      );
      setFeedback({ type: "ok", text: `Locked in ${bucket} for Over ${targetOver + 1}.` });
      onPredicted(prediction);
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="card">
      <div className="card-header">
        <h2 className="card-title">Predict Over {targetOver + 1}</h2>
        <span className="tag">Innings {innings}</span>
      </div>

      <p className="muted" style={{ marginTop: 0 }}>
        Guess runs in the next over before its first ball. Exact bucket: <strong>10 pts</strong>. Adjacent: <strong>3 pts</strong>.
      </p>

      {feedback && (
        <div className={`alert ${feedback.type}`} role="status">
          {feedback.text}
        </div>
      )}

      {!session ? (
        <div className="empty-state">
          <p style={{ margin: "0 0 10px" }}>Log in to lock your over prediction and climb the leaderboard.</p>
          <button type="button" className="btn btn-pitch" onClick={onRequireAuth}>
            Log in / Sign up
          </button>
        </div>
      ) : alreadyPicked ? (
        <div className="alert info">
          Prediction locked for Over {targetOver + 1}: <strong>{alreadyPicked.bucket}</strong> runs.
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="bucket-grid" role="radiogroup" aria-label="Runs bucket prediction">
            {BUCKETS.map((b) => (
              <button
                key={b.id}
                type="button"
                role="radio"
                aria-checked={bucket === b.id}
                className={`bucket-btn${bucket === b.id ? " selected" : ""}`}
                onClick={() => setBucket(b.id)}
              >
                {b.label}
                <span className="bucket-sub">{b.sub}</span>
              </button>
            ))}
          </div>
          <button type="submit" className="btn btn-pitch" style={{ width: "100%" }} disabled={submitting}>
            {submitting ? "Locking…" : `Lock ${bucket} for Over ${targetOver + 1}`}
          </button>
        </form>
      )}

      {session && myPredictions.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <h3 className="card-title" style={{ marginBottom: 6 }}>Your Picks</h3>
          <ul className="pick-list">
            {myPredictions.slice(0, 6).map((p) => (
              <li key={p.id} className="pick-item tabular">
                <span>
                  Inn {p.innings} · Over {p.over + 1} · <strong>{p.bucket}</strong>
                </span>
                {p.points === null ? (
                  <span className="tag">Pending</span>
                ) : (
                  <span className={`tag pts-${p.points}`}>+{p.points} pts</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
