export function StatusBanner({ loading, error, socketStatus }) {
  if (loading) {
    return (
      <div className="status-banner connecting" role="status" aria-live="polite">
        Loading live match centre…
      </div>
    );
  }
  if (error) {
    return (
      <div className="status-banner error" role="alert">
        {error}
      </div>
    );
  }
  if (socketStatus === "reconnecting") {
    return (
      <div className="status-banner reconnecting" role="status" aria-live="polite">
        Reconnecting to live feed — catching up missed balls…
      </div>
    );
  }
  if (socketStatus === "connecting") {
    return (
      <div className="status-banner connecting" role="status" aria-live="polite">
        Connecting to live ball feed…
      </div>
    );
  }
  return (
    <div className="status-banner live" role="status" aria-live="polite">
      <span className="live-dot connected" aria-hidden="true" />
      Live · Ball-by-ball updates active
    </div>
  );
}
