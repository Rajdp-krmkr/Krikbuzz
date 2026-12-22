export function connectMatchSocket({ matchId, getLastSeq, onMessage, onStatus }) {
  let ws = null;
  let closedByUser = false;
  let retryAttempt = 0;
  let retryTimer = null;
  let watchdogTimer = null;
  let lastActivityAt = Date.now();
  const STALE_MS = 10_000;

  function clearRetry() {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  function closeCurrentSocket() {
    if (!ws) return;
    const old = ws;
    ws = null;
    old.onopen = null;
    old.onmessage = null;
    old.onclose = null;
    old.onerror = null;
    try {
      old.close();
    } catch {
      // Already closed.
    }
  }

  function buildUrl() {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const since = Math.max(0, Number(getLastSeq() || 0));
    return `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
  }

  function connect() {
    if (closedByUser) return;
    clearRetry();
    closeCurrentSocket();

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      onStatus("offline");
      return;
    }

    onStatus(retryAttempt === 0 ? "connecting" : "reconnecting");

    try {
      ws = new WebSocket(buildUrl());
    } catch {
      scheduleReconnect();
      return;
    }

    const activeWs = ws;

    activeWs.onopen = () => {
      if (ws !== activeWs || closedByUser) return;
      retryAttempt = 0;
      lastActivityAt = Date.now();
      onStatus("live");
    };

    activeWs.onmessage = (event) => {
      if (ws !== activeWs || closedByUser) return;
      lastActivityAt = Date.now();
      try {
        const msg = JSON.parse(event.data);
        onMessage(msg);
      } catch {
        // Ignore malformed frames.
      }
    };

    activeWs.onclose = () => {
      if (ws !== activeWs || closedByUser) return;
      ws = null;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        onStatus("offline");
        return;
      }
      onStatus("reconnecting");
      scheduleReconnect();
    };

    activeWs.onerror = () => {
      if (ws !== activeWs || closedByUser) return;
      try {
        activeWs.close();
      } catch {
        // Already closing.
      }
    };
  }

  function scheduleReconnect() {
    if (closedByUser) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      onStatus("offline");
      return;
    }
    clearRetry();
    const delay = Math.min(8000, 500 * Math.pow(1.6, retryAttempt));
    retryAttempt += 1;
    retryTimer = setTimeout(connect, delay);
  }

  function reconnectNow() {
    if (closedByUser) return;
    retryAttempt = 0;
    clearRetry();
    connect();
  }

  function handleOnline() {
    if (closedByUser) return;
    reconnectNow();
  }

  function handleOffline() {
    if (closedByUser) return;
    clearRetry();
    closeCurrentSocket();
    onStatus("offline");
  }

  function handleVisibilityChange() {
    if (closedByUser || document.visibilityState !== "visible") return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      onStatus("offline");
      return;
    }
    if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
      reconnectNow();
    }
  }

  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);
  document.addEventListener("visibilitychange", handleVisibilityChange);

  // Detect half-open dead Wi-Fi sockets where TCP hasn't emitted `close` yet.
  watchdogTimer = setInterval(() => {
    if (closedByUser) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      clearRetry();
      closeCurrentSocket();
      onStatus("offline");
      return;
    }
    if (ws && ws.readyState === WebSocket.OPEN && Date.now() - lastActivityAt > STALE_MS) {
      lastActivityAt = Date.now();
      onStatus("reconnecting");
      connect();
    }
  }, 3000);

  connect();

  return {
    reconnectNow,
    disconnect: () => {
      closedByUser = true;
      clearRetry();
      if (watchdogTimer) {
        clearInterval(watchdogTimer);
        watchdogTimer = null;
      }
      closeCurrentSocket();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    },
  };
}
