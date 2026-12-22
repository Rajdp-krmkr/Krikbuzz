import { useEffect, useMemo, useRef, useState } from "react";
import { computeScorecard } from "../../server/scorecard.js";
import { api, clearSession, loadSession, saveSession } from "./api.js";
import { connectMatchSocket } from "./socket.js";
import { StatusBanner } from "./components/StatusBanner.jsx";
import { Scoreboard } from "./components/Scoreboard.jsx";
import { BallFeed } from "./components/BallFeed.jsx";
import { Predictions } from "./components/Predictions.jsx";
import { Leaderboard } from "./components/Leaderboard.jsx";
import { Chat } from "./components/Chat.jsx";
import { AskMatch } from "./components/AskMatch.jsx";
import { AuthForm } from "./components/AuthForm.jsx";

const MATCH_ID = "demo";
const SEQ_STORAGE_KEY = `krikbuzz_seq_${MATCH_ID}`;

function readStoredSeq() {
  try {
    return Number(sessionStorage.getItem(SEQ_STORAGE_KEY) || 0) || 0;
  } catch {
    return 0;
  }
}

function storeSeq(seq) {
  try {
    sessionStorage.setItem(SEQ_STORAGE_KEY, String(seq));
  } catch {
    // Ignore storage errors in strict incognito modes.
  }
}

function enrich(card, match) {
  if (!match) return card;
  const second = card.innings === 2;
  return {
    ...card,
    battingTeam: second ? match.teamB : match.teamA,
    bowlingTeam: second ? match.teamA : match.teamB,
  };
}

export function App() {
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [socketStatus, setSocketStatus] = useState("connecting");
  const [tab, setTab] = useState("live");
  const [session, setSession] = useState(() => loadSession());
  const [showAuth, setShowAuth] = useState(false);

  const [leaderboard, setLeaderboard] = useState([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [myPredictions, setMyPredictions] = useState([]);

  const [chatMessages, setChatMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(true);
  const [inningsSummary, setInningsSummary] = useState(null);
  const [runup, setRunup] = useState(null);
  const [voteUpdate, setVoteUpdate] = useState(null);
  const [alertsEnabled, setAlertsEnabled] = useState(
    () => typeof Notification !== "undefined" && Notification.permission === "granted"
  );

  const lastSeqRef = useRef(0);
  const alertsRef = useRef(alertsEnabled);
  alertsRef.current = alertsEnabled;
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const scorecard = useMemo(() => enrich(computeScorecard(balls), match), [balls, match]);
  const latestBall = balls.length ? balls[balls.length - 1] : null;

  // Initial load (works completely logged out / in incognito).
  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const [matchesRes, ballsRes, chatRes, lbRes] = await Promise.all([
          api.getMatches(),
          api.getBallsSince(MATCH_ID, 0),
          api.getChat(MATCH_ID).catch(() => ({ messages: [] })),
          api.getLeaderboard(MATCH_ID).catch(() => ({ leaderboard: [] })),
        ]);
        if (!active) return;

        const demo = matchesRes.matches.find((m) => m.id === MATCH_ID) || matchesRes.matches[0];
        setMatch(demo || null);

        const initialBalls = ballsRes.balls || [];
        setBalls(initialBalls);
        const maxSeq = initialBalls.length ? initialBalls[initialBalls.length - 1].seq : readStoredSeq();
        lastSeqRef.current = initialBalls.length ? maxSeq : 0;
        if (lastSeqRef.current > 0) storeSeq(lastSeqRef.current);

        setChatMessages(chatRes.messages || []);
        setChatLoading(false);
        setLeaderboard(lbRes.leaderboard || []);
        setLeaderboardLoading(false);
        setLoading(false);
      } catch (err) {
        if (!active) return;
        setLoadError(err.message || "Could not load match data");
        setLoading(false);
        setChatLoading(false);
        setLeaderboardLoading(false);
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  // Load user predictions when logged in.
  useEffect(() => {
    if (!session) {
      setMyPredictions([]);
      return;
    }
    let active = true;
    api
      .getMyPredictions(MATCH_ID, session.token)
      .then((res) => {
        if (active) setMyPredictions(res.predictions || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session]);

  // Live WebSocket connection with automatic reconnect replay.
  useEffect(() => {
    if (loading || loadError) return undefined;

    const disconnect = connectMatchSocket({
      matchId: MATCH_ID,
      getLastSeq: () => lastSeqRef.current,
      onStatus: setSocketStatus,
      onMessage: (msg) => {
        if (msg.type === "ball") {
          setBalls((prev) => {
            if (prev.some((b) => b.seq === msg.seq)) return prev;
            const next = [...prev, msg].sort((a, b) => a.seq - b.seq);
            return next;
          });
          if (msg.seq > lastSeqRef.current) {
            lastSeqRef.current = msg.seq;
            storeSeq(msg.seq);
          }
          if (msg.wicket && alertsRef.current && typeof Notification !== "undefined" && Notification.permission === "granted") {
            new Notification("WICKET! Krikbuzz Live", {
              body: `${msg.bowler} gets ${msg.batsman} (${msg.over}.${msg.ballInOver})`,
            });
          }
        } else if (msg.type === "runup") {
          setRunup(msg);
        } else if (msg.type === "commentary") {
          setBalls((prev) =>
            prev.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b))
          );
          setRunup(null);
        } else if (msg.type === "chat") {
          setChatMessages((prev) => {
            if (msg.id && prev.some((m) => m.id === msg.id)) return prev;
            return [...prev.slice(-99), msg];
          });
        } else if (msg.type === "leaderboard") {
          setLeaderboard(msg.leaderboard || []);
          // Refresh the logged-in user's picks so Pending flips to +10/+3/+0 live.
          if (sessionRef.current?.token) {
            api
              .getMyPredictions(MATCH_ID, sessionRef.current.token)
              .then((res) => setMyPredictions(res.predictions || []))
              .catch(() => {});
          }
        } else if (msg.type === "prediction_votes") {
          setVoteUpdate({ innings: msg.innings, over: msg.over, counts: msg.counts });
        } else if (msg.type === "innings_summary") {
          setInningsSummary(msg);
        } else if (msg.type === "match_reset") {
          setBalls([]);
          setInningsSummary(null);
          setMyPredictions([]);
          setRunup(null);
          lastSeqRef.current = 0;
          storeSeq(0);
        }
      },
    });

    return disconnect;
  }, [loading, loadError]);

  async function handleEnableAlerts() {
    if (typeof Notification === "undefined") return;
    const perm = await Notification.requestPermission();
    setAlertsEnabled(perm === "granted");
  }

  function handleAuthSuccess(data) {
    saveSession(data);
    setSession(data);
    setShowAuth(false);
  }

  function handleLogout() {
    clearSession();
    setSession(null);
  }

  async function handleSimulateStep() {
    if (!session || session.user.role !== "admin") return;
    try {
      await api.simulate(MATCH_ID, session.token, true);
    } catch {
      // Ignore manual trigger failure in UI.
    }
  }

  const tabs = [
    { id: "live", label: "Live" },
    { id: "predict", label: "Predict" },
    { id: "chat", label: "Chat" },
    { id: "ask", label: "Ask" },
  ];

  return (
    <div>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">K</span>
            <span>Krikbuzz Live</span>
          </div>

          <div className="topbar-actions">
            {typeof Notification !== "undefined" && !alertsEnabled && (
              <button type="button" className="btn-top" onClick={handleEnableAlerts}>
                Wicket alerts
              </button>
            )}
            {session?.user?.role === "admin" && (
              <button type="button" className="btn-top" onClick={handleSimulateStep}>
                Bowl +1
              </button>
            )}
            {session ? (
              <>
                <span className="user-chip">{session.user.name}</span>
                <button type="button" className="btn-top" onClick={handleLogout}>
                  Log out
                </button>
              </>
            ) : (
              <button type="button" className="btn-top" onClick={() => setShowAuth(true)}>
                Log in
              </button>
            )}
          </div>
        </div>
      </header>

      <StatusBanner loading={loading} error={loadError} socketStatus={socketStatus} />

      <Scoreboard match={match} scorecard={scorecard} latestBall={latestBall} runup={runup} />

      <nav className="desktop-tabs" role="tablist" aria-label="Match centre sections">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`desktop-tab${tab === t.id ? " active" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <main className="app-main">
        <div className={tab === "live" ? "desktop-grid" : ""}>
          <div>
            {tab === "live" && (
              <BallFeed balls={balls} scorecard={scorecard} inningsSummary={inningsSummary} />
            )}
            {tab === "predict" && (
              <div className="desktop-grid">
                <Predictions
                  matchId={MATCH_ID}
                  scorecard={scorecard}
                  session={session}
                  myPredictions={myPredictions}
                  voteUpdate={voteUpdate}
                  onPredicted={(p) => setMyPredictions((prev) => [p, ...prev])}
                  onRequireAuth={() => setShowAuth(true)}
                />
                <Leaderboard
                  leaderboard={leaderboard}
                  loading={leaderboardLoading}
                  currentUserId={session?.user?.id}
                />
              </div>
            )}
            {tab === "chat" && (
              <Chat
                matchId={MATCH_ID}
                messages={chatMessages}
                loading={chatLoading}
                session={session}
                onRequireAuth={() => setShowAuth(true)}
              />
            )}
            {tab === "ask" && <AskMatch matchId={MATCH_ID} />}
          </div>

          {tab === "live" && (
            <aside>
              <Predictions
                matchId={MATCH_ID}
                scorecard={scorecard}
                session={session}
                myPredictions={myPredictions}
                voteUpdate={voteUpdate}
                onPredicted={(p) => setMyPredictions((prev) => [p, ...prev])}
                onRequireAuth={() => setShowAuth(true)}
              />
              <AskMatch matchId={MATCH_ID} />
            </aside>
          )}
        </div>
      </main>

      <nav className="bottom-nav" role="tablist" aria-label="Match centre navigation">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`nav-tab${tab === t.id ? " active" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {showAuth && (
        <AuthForm onSuccess={handleAuthSuccess} onClose={() => setShowAuth(false)} />
      )}
    </div>
  );
}
