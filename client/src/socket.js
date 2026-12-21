export function connectMatchSocket({ matchId, getLastSeq, onMessage, onStatus }) {
  let ws = null;
  let closedByUser = false;
  let retryAttempt = 0;
  let retryTimer = null;

  function buildUrl() {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const since = Math.max(0, Number(getLastSeq() || 0));
    return `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
  }

  function connect() {
    if (closedByUser) return;
    onStatus(retryAttempt === 0 ? "connecting" : "reconnecting");

    try {
      ws = new WebSocket(buildUrl());
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      retryAttempt = 0;
      onStatus("live");
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        onMessage(msg);
      } catch {
        // Ignore malformed frames.
      }
    };

    ws.onclose = () => {
      if (closedByUser) return;
      onStatus("reconnecting");
      scheduleReconnect();
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        // Already closing.
      }
    };
  }

  function scheduleReconnect() {
    if (closedByUser) return;
    const delay = Math.min(8000, 500 * Math.pow(1.6, retryAttempt));
    retryAttempt += 1;
    retryTimer = setTimeout(connect, delay);
  }

  connect();

  return () => {
    closedByUser = true;
    if (retryTimer) clearTimeout(retryTimer);
    if (ws) {
      try {
        ws.close();
      } catch {
        // Ignore close errors.
      }
    }
  };
}
