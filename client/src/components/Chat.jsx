import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { ChatIcon, SendIcon } from "./Icons.jsx";
import { ChatSkeleton } from "./Skeletons.jsx";

function formatTime(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function Chat({ matchId, messages, loading, session, onRequireAuth }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!session) {
      onRequireAuth();
      return;
    }
    const clean = text.trim();
    if (!clean) return;
    setSending(true);
    setError("");
    try {
      await api.sendChat(matchId, clean, session.token);
      setText("");
    } catch (err) {
      if (err.status === 422) {
        setError("Message blocked by moderation. Keep banter friendly.");
      } else if (err.status === 429) {
        setError("Slow down — max 5 messages per 10 seconds.");
      } else {
        setError(err.message);
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="card">
      <div className="card-header">
        <h2 className="card-title card-title-icon">
          <ChatIcon size={15} />
          Fan Chat
        </h2>
        <span className="muted">Moderated · 5/10s</span>
      </div>

      {loading ? (
        <ChatSkeleton />
      ) : (
        <div className="chat-list" aria-live="polite">
          {messages.length === 0 ? (
            <div className="empty-state">No messages yet. Start the banter.</div>
          ) : (
            messages.map((m) => (
              <div key={m.id || `${m.userId}-${m.createdAt}-${m.text}`} className="chat-msg chat-msg-enter">
                <div className="chat-meta">
                  <span className="chat-name">{m.name}</span>
                  <span className="tabular">{formatTime(m.createdAt)}</span>
                </div>
                <div>{m.text}</div>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>
      )}

      {error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}

      {!session ? (
        <button type="button" className="btn btn-pitch" style={{ width: "100%" }} onClick={onRequireAuth}>
          Log in to chat
        </button>
      ) : (
        <form onSubmit={handleSubmit} className="form-row">
          <input
            type="text"
            className="input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Say something about the match…"
            aria-label="Chat message"
            maxLength={280}
            disabled={sending}
          />
          <button type="submit" className="btn btn-pitch" disabled={sending || !text.trim()}>
            <SendIcon size={15} />
            <span>Send</span>
          </button>
        </form>
      )}
    </div>
  );
}
