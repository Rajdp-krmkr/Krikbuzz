import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { MicIcon, SendIcon, StopIcon } from "./Icons.jsx";

const QUICK_QUESTIONS = [
  "Who is the top scorer?",
  "Current RR?",
  "Best bowler?",
  "What happened in the last over?",
];

function voiceErrorMessage(code) {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission denied. Allow mic access in browser settings and try again.";
    case "no-speech":
      return "No speech detected. Tap Mic and speak clearly.";
    case "audio-capture":
      return "No microphone found on this device.";
    case "network":
      return "Speech service unreachable. Check your connection or type your question.";
    default:
      return "Voice input failed. Please type your question.";
  }
}

export function AskMatch({ matchId }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");

  const recognitionRef = useRef(null);
  const finalTranscriptRef = useRef("");

  const SpeechRecognition =
    typeof window !== "undefined"
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Already stopped.
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  async function askQuestion(q) {
    const clean = String(q || "").trim();
    if (!clean) return;
    setQuestion(clean);
    setInterim("");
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

  function stopVoice() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors.
      }
    }
    setListening(false);
  }

  function handleVoice() {
    if (!SpeechRecognition) return;

    // Toggle off cleanly if already listening.
    if (listening) {
      stopVoice();
      return;
    }

    // Check secure context (Web Speech API requires HTTPS or localhost).
    if (typeof window !== "undefined" && !window.isSecureContext) {
      setError("Voice input requires HTTPS or localhost.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "en-IN";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognitionRef.current = recognition;
    finalTranscriptRef.current = "";
    setInterim("");
    setError("");
    setListening(true);

    recognition.onresult = (event) => {
      let interimText = "";
      let finalText = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const piece = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) {
          finalText += piece;
        } else {
          interimText += piece;
        }
      }
      if (interimText) {
        setInterim(interimText.trim());
        setQuestion(interimText.trim());
      }
      if (finalText) {
        finalTranscriptRef.current = (finalTranscriptRef.current + " " + finalText).trim();
        setQuestion(finalTranscriptRef.current);
      }
    };

    recognition.onerror = (event) => {
      if (event.error === "aborted") {
        setListening(false);
        setInterim("");
        return;
      }
      setListening(false);
      setInterim("");
      setError(voiceErrorMessage(event.error));
    };

    recognition.onend = () => {
      setListening(false);
      setInterim("");
      recognitionRef.current = null;
      const spoken = finalTranscriptRef.current.trim();
      finalTranscriptRef.current = "";
      if (spoken) {
        void askQuestion(spoken);
      }
    };

    try {
      recognition.start();
    } catch {
      setListening(false);
      setInterim("");
      recognitionRef.current = null;
      setError("Could not start microphone. Please try again.");
    }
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
          if (listening) stopVoice();
          void askQuestion(question);
        }}
        className="form-row"
      >
        <input
          type="text"
          className="input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={listening ? "Listening… speak your question" : "Ask about score, batters, bowlers…"}
          aria-label="Ask the match a question"
          disabled={loading}
        />
        {SpeechRecognition && (
          <button
            type="button"
            className={`btn btn-icon ${listening ? "btn-listening" : "btn-outline"}`}
            onClick={handleVoice}
            aria-label={listening ? "Stop listening" : "Ask by voice"}
            aria-pressed={listening}
            title={listening ? "Stop listening" : "Ask by voice"}
            disabled={loading}
          >
            {listening ? <StopIcon size={16} /> : <MicIcon size={16} />}
          </button>
        )}
        <button type="submit" className="btn btn-pitch" disabled={loading || !question.trim()}>
          <SendIcon size={15} />
          <span>{loading ? "…" : "Ask"}</span>
        </button>
      </form>

      {listening && (
        <div className="alert info" role="status" aria-live="polite" style={{ marginTop: 10 }}>
          {interim ? `Hearing: "${interim}"` : "Listening… speak your cricket question now."}
        </div>
      )}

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
