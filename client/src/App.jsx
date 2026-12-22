import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { FeedSkeleton, ScoreboardSkeleton } from "./components/Skeletons.jsx";
import { ManhattanChart } from "./components/ManhattanChart.jsx";
import {
  ArrowUpIcon,
  BellIcon,
  ChartIcon,
  ChatIcon,
  LogInIcon,
  LogOutIcon,
  RadioIcon,
  RefreshIcon,
  SearchIcon,
  UserIcon,
} from "./components/Icons.jsx";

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
  const [socketStatus, setSocketStatus] = useState(() =>
    typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "connecting"
  );
  const [syncing, setSyncing] = useState(false);
  const [tab, setTab] = useState("live");
  const [session, setSession] = useState(() => loadSession());
  const [showAuth, setShowAuth] = useState(false);

  const [leaderboard, setLeaderboard] = useState([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [myPredictions, setMyPredictions] = useState([]);

  const [chatMessages, setChatMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(true);
  const [unreadChat, setUnreadChat] = useState(0);
  const [toast, setToast] = useState("");
  const [showTop, setShowTop] = useState(false);
  const [inningsSummary, setInningsSummary] = useState(null);
  const [runup, setRunup] = useState(null);
  const [voteUpdate, setVoteUpdate] = useState(null);
  const [alertsEnabled, setAlertsEnabled] = useState(
    () => typeof Notification !== "undefined" && Notification.permission === "granted"
  );

  const lastSeqRef = useRef(0);
  const socketHandleRef = useRef(null);
  const alertsRef = useRef(alertsEnabled);
  alertsRef.current = alertsEnabled;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const toastTimerRef = useRef(null);

  const showToast = useCallback((text) => {
    setToast(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(""), 2400);
  }, []);

  const selectTab = useCallback((nextTab) => {
    setTab(nextTab);
    if (nextTab === "chat") setUnreadChat(0);
  }, []);

  const scorecard = useMemo(() => enrich(computeScorecard(balls), match), [balls, match]);
  const latestBall = balls.length ? balls[balls.length - 1] : null;

  const bootstrap = useCallback(async ({ isRetry = false } = {}) => {
    if (isRetry) {
      setSyncing(true);
      setLoadError("");
    }
    try {
      const [matchesRes, ballsRes, chatRes, lbRes] = await Promise.all([
        api.getMatches(),
        api.getBallsSince(MATCH_ID, 0),
        api.getChat(MATCH_ID).catch(() => ({ messages: [] })),
        api.getLeaderboard(MATCH_ID).catch(() => ({ leaderboard: [] })),
      ]);

      const demo = matchesRes.matches.find((m) => m.id === MATCH_ID) || matchesRes.matches[0];
      setMatch(demo || null);

      const initialBalls = ballsRes.balls || [];
      setBalls(initialBalls);
      const maxSeq = initialBalls.length ? initialBalls[initialBalls.length - 1].seq : readStoredSeq();
      lastSeqRef.current = initialBalls.length ? maxSeq : 0;
      if (lastSeqRef.current > 0) storeSeq(lastSeqRef.current);

      setChatMessages(chatRes.messages || []);
      setLeaderboard(lbRes.leaderboard || []);
      setLoadError("");
    } catch (err) {
      setLoadError(err.message || "Could not load match data");
    } finally {
      setChatLoading(false);
      setLeaderboardLoading(false);
      setLoading(false);
      setSyncing(false);
    }
  }, []);

  // Initial load (works completely logged out / in incognito).
  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // Show "Back to top" button when scrolled down.
  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 320);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Manual soft-refresh: catch up missed balls, chat, leaderboard & re-establish WS without reloading page.
  const handleSoftRefresh = useCallback(async () => {
    if (loadError || balls.length === 0) {
      await bootstrap({ isRetry: true });
      socketHandleRef.current?.reconnectNow();
      return;
    }

    setSyncing(true);
    try {
      const [missedRes, chatRes, lbRes] = await Promise.all([
        api.getBallsSince(MATCH_ID, lastSeqRef.current),
        api.getChat(MATCH_ID).catch(() => null),
        api.getLeaderboard(MATCH_ID).catch(() => null),
      ]);

      const missed = missedRes?.balls || [];
      if (missed.length > 0) {
        setBalls((prev) => {
          const seen = new Set(prev.map((b) => b.seq));
          const merged = [...prev];
          for (const ball of missed) {
            if (!seen.has(ball.seq)) {
              merged.push(ball);
              seen.add(ball.seq);
            }
          }
          merged.sort((a, b) => a.seq - b.seq);
          return merged;
        });
        const newest = missed[missed.length - 1].seq;
        if (newest > lastSeqRef.current) {
          lastSeqRef.current = newest;
          storeSeq(newest);
        }
      }

      if (chatRes?.messages) setChatMessages(chatRes.messages);
      if (lbRes?.leaderboard) setLeaderboard(lbRes.leaderboard);
      if (sessionRef.current?.token) {
        api
          .getMyPredictions(MATCH_ID, sessionRef.current.token)
          .then((res) => setMyPredictions(res.predictions || []))
          .catch(() => {});
      }
      setLoadError("");
      showToast(missed.length > 0 ? `Synced +${missed.length} ball${missed.length === 1 ? "" : "s"}` : "Synced just now");
    } catch {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setSocketStatus("offline");
      }
      showToast("Could not refresh — check connection");
    } finally {
      socketHandleRef.current?.reconnectNow();
      setTimeout(() => setSyncing(false), 350);
    }
  }, [bootstrap, loadError, balls.length, showToast]);

  // Recover automatically if user opened the page offline and then regained internet.
  useEffect(() => {
    const onOffline = () => setSocketStatus("offline");
    const onOnline = () => {
      if (loadError) {
        void handleSoftRefresh();
      }
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [loadError, handleSoftRefresh]);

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

  // Live WebSocket connection with automatic reconnect replay (no full page refresh needed).
  useEffect(() => {
    if (loading || loadError) return undefined;

    const handle = connectMatchSocket({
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
          if (
            msg.wicket &&
            alertsRef.current &&
            typeof Notification !== "undefined" &&
            Notification.permission === "granted"
          ) {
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
          if (tabRef.current !== "chat") {
            setUnreadChat((c) => Math.min(99, c + 1));
          }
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

    socketHandleRef.current = handle;
    return () => {
      socketHandleRef.current = null;
      handle.disconnect();
    };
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
    { id: "live", label: "Live", Icon: RadioIcon },
    { id: "predict", label: "Predict", Icon: ChartIcon },
    { id: "chat", label: "Chat", Icon: ChatIcon },
    { id: "ask", label: "Ask", Icon: SearchIcon },
  ];

  function handleTabKeyDown(e) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const idx = tabs.findIndex((t) => t.id === tab);
    const delta = e.key === "ArrowRight" ? 1 : -1;
    const next = tabs[(idx + delta + tabs.length) % tabs.length];
    e.preventDefault();
    selectTab(next.id);
  }

  return (
    <div>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">K</span>
            <span>Krikbuzz Live</span>
            {socketStatus === "live" && !loading && !loadError && (
              <span className="header-live-pill" role="status" aria-live="polite">
                <span className="live-dot connected" aria-hidden="true" />
                LIVE
              </span>
            )}
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn-top btn-top-icon"
              onClick={handleSoftRefresh}
              disabled={syncing}
              aria-label="Refresh live feed"
              title="Refresh live feed & reconnect"
            >
              <RefreshIcon size={15} className={syncing ? "spin" : ""} />
            </button>
            {typeof Notification !== "undefined" && !alertsEnabled && (
              <button
                type="button"
                className="btn-top"
                onClick={handleEnableAlerts}
                title="Enable wicket notifications"
              >
                <BellIcon size={14} />
                <span className="hide-xs">Alerts</span>
              </button>
            )}
            {session?.user?.role === "admin" && (
              <button type="button" className="btn-top" onClick={handleSimulateStep}>
                Bowl +1
              </button>
            )}
            {session ? (
              <>
                <span className="user-chip">
                  <UserIcon size={13} />
                  <span className="hide-xs">{session.user.name}</span>
                </span>
                <button
                  type="button"
                  className="btn-top"
                  onClick={handleLogout}
                  aria-label="Log out"
                >
                  <LogOutIcon size={14} />
                  <span className="hide-xs">Log out</span>
                </button>
              </>
            ) : (
              <button type="button" className="btn-top" onClick={() => setShowAuth(true)}>
                <LogInIcon size={14} />
                <span>Log in</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <StatusBanner
        loading={loading}
        error={loadError}
        socketStatus={socketStatus}
        onReconnect={handleSoftRefresh}
        syncing={syncing}
      />

      {loading ? (
        <ScoreboardSkeleton />
      ) : (
        <Scoreboard match={match} scorecard={scorecard} latestBall={latestBall} runup={runup} />
      )}

      <nav className="desktop-tabs" role="tablist" aria-label="Match centre sections" onKeyDown={handleTabKeyDown}>
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`desktop-tab${tab === id ? " active" : ""}`}
            onClick={() => selectTab(id)}
          >
            <Icon size={15} />
            <span>{label}</span>
            {id === "chat" && unreadChat > 0 && (
              <span className="tab-badge tabular" aria-label={`${unreadChat} unread`}>
                {unreadChat}
              </span>
            )}
          </button>
        ))}
      </nav>

      <main className="app-main">
        <div key={tab} className={`tab-panel-enter ${tab === "live" ? "desktop-grid" : ""}`}>
          <div>
            {tab === "live" &&
              (loading ? (
                <FeedSkeleton />
              ) : (
                <>
                  <ManhattanChart balls={balls} innings={scorecard.innings || 1} />
                  <BallFeed balls={balls} scorecard={scorecard} inningsSummary={inningsSummary} />
                </>
              ))}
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

      <nav className="bottom-nav" role="tablist" aria-label="Match centre navigation" onKeyDown={handleTabKeyDown}>
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`nav-tab${tab === id ? " active" : ""}`}
            onClick={() => selectTab(id)}
          >
            <span className="nav-icon-wrap">
              <Icon size={18} />
              {id === "chat" && unreadChat > 0 && (
                <span className="tab-badge-dot" aria-label={`${unreadChat} unread`} />
              )}
            </span>
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      {showTop && (
        <button
          type="button"
          className="scroll-top-btn"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="Scroll back to top"
          title="Back to top"
        >
          <ArrowUpIcon size={18} />
        </button>
      )}

      {showAuth && (
        <AuthForm onSuccess={handleAuthSuccess} onClose={() => setShowAuth(false)} />
      )}
    </div>
  );
}
