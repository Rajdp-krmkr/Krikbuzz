import { useState } from "react";
import { api } from "../api.js";

const QUICK_QUESTIONS = [
  "Who is the top scorer?",
  "Current run rate?",
  "Best bowler?",
  "What happened in the last over?",
];

export function AskMatch({ matchId }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [listening, setListening] = useState(false);

  const SpeechRecognition =
    typeof window !== "undefined"
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  async function askQuestion(q) {
    const clean = String(q || "").trim();
    if (!clean) return;
    setQuestion(clean);
    setLoading(true);
    setError("");
    setAnswer("");
    try {
      const data = await api.ask(matchId, clean);
      setAnswer(data.answer);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleVoice() {
    if (!SpeechRecognition) return;
    const recognition = new SpeechRecognition();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setListening(true);
    setError("");

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      setListening(false);
      if (transcript) void askQuestion(transcript);
    };
    recognition.onerror = () => {
      setListening(false);
      setError("Voice input failed. Please type your question.");
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  }

  return (
    <div className="card">
      <div className="card-header">
        <h2 className="card-title">Ask the Match</h2>
        <span className="tag">Grounded AI</span>
      </div>

      <p className="muted" style={{ marginTop: 0 }}>
        Answers come strictly from stored ball data. Out-of-scope stats are refused.
      </p>

      <div className="chip-row">
        {QUICK_QUESTIONS.map((q) => (
          <button key={q} type="button" className="chip" onClick={() => void askQuestion(q)}>
            {q}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void askQuestion(question);
        }}
        className="form-row"
      >
        <input
          type="text"
          className="input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about score, batters, bowlers…"
          aria-label="Ask the match a question"
          disabled={loading}
        />
        {SpeechRecognition && (
          <button
            type="button"
            className="btn btn-outline"
            onClick={handleVoice}
            aria-label="Ask by voice"
            title="Ask by voice"
          >
            {listening ? "…" : "Mic"}
          </button>
        )}
        <button type="submit" className="btn btn-pitch" disabled={loading || !question.trim()}>
          {loading ? "…" : "Ask"}
        </button>
      </form>

      {error && (
        <div className="alert error" role="alert" style={{ marginTop: 10 }}>
          {error}
        </div>
      )}

      {answer && (
        <div className="answer-box" role="status" aria-live="polite">
          {answer}
        </div>
      )}
    </div>
  );
}
