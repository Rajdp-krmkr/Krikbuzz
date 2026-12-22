import { AlertIcon, RefreshIcon, WifiOffIcon } from "./Icons.jsx";

export function StatusBanner({ loading, error, socketStatus, onReconnect, syncing }) {
  if (loading) {
    return (
      <div className="status-banner connecting" role="status" aria-live="polite">
        <RefreshIcon size={14} className="spin" />
        <span>Loading live match centre…</span>
      </div>
    );
  }

  if (socketStatus === "offline") {
    return (
      <div className="status-banner error" role="alert">
        <WifiOffIcon size={15} />
        <span>No internet connection — showing last synced score</span>
        {onReconnect && (
          <button
            type="button"
            className="banner-btn"
            onClick={onReconnect}
            disabled={syncing}
          >
            <RefreshIcon size={13} className={syncing ? "spin" : ""} />
            {syncing ? "Checking…" : "Reconnect"}
          </button>
        )}
      </div>
    );
  }

  if (error) {
    return (
      <div className="status-banner error" role="alert">
        <AlertIcon size={15} />
        <span>{error}</span>
        {onReconnect && (
          <button
            type="button"
            className="banner-btn"
            onClick={onReconnect}
            disabled={syncing}
          >
            <RefreshIcon size={13} className={syncing ? "spin" : ""} />
            {syncing ? "Retrying…" : "Retry"}
          </button>
        )}
      </div>
    );
  }

  if (socketStatus === "reconnecting") {
    return (
      <div className="status-banner reconnecting" role="status" aria-live="polite">
        <RefreshIcon size={14} className="spin" />
        <span>Connection lost — reconnecting to live feed…</span>
        {onReconnect && (
          <button
            type="button"
            className="banner-btn"
            onClick={onReconnect}
            disabled={syncing}
          >
            Retry now
          </button>
        )}
      </div>
    );
  }

  if (socketStatus === "connecting") {
    return (
      <div className="status-banner connecting" role="status" aria-live="polite">
        <RefreshIcon size={14} className="spin" />
        <span>Connecting to live ball feed…</span>
      </div>
    );
  }

  return (
    <div className="status-banner live" role="status" aria-live="polite">
      <span className="live-dot connected" aria-hidden="true" />
      <span>Live · Ball-by-ball updates active</span>
    </div>
  );
}
