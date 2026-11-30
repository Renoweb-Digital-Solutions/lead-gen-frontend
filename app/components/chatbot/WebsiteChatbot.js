"use client";

import { useEffect, useId, useRef, useState } from "react";
import { RotateCcw, Send, Square, X } from "lucide-react";
import styles from "./WebsiteChatbot.module.css";
import { createTypingRenderer } from "./chatTyping";
import { followUpQuestions } from "./chatSuggestions";

const STARTERS = [
  "What can I do with SimpleAds?",
  "How does lead scoring work?",
  "Help me choose a discovery tool",
];

function Robot({ small = false }) {
  // # Original vector mascot: asymmetric antenna, ear bolts, a winking face,
  // # and a tiny yellow tooth. SVG stays crisp without downloading an image.
  return (
    <svg
      className={small ? styles.smallRobot : styles.robot}
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
    >
      <g className={styles.antenna}>
        <path
          d="M57 25 65 12"
          stroke="#DCEAFF"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <circle cx="67" cy="10" r="6" fill="#FFC857" />
      </g>
      <path
        d="M12 46h10v25H12a5 5 0 0 1-5-5V51a5 5 0 0 1 5-5ZM79 45h9a5 5 0 0 1 5 5v15a5 5 0 0 1-5 5h-9"
        fill="#FFC857"
      />
      <path
        d="M22 34c0-8 8-13 28-13s30 5 30 13l4 38c1 12-13 19-34 19S15 84 16 72l6-38Z"
        fill="#EFF6FF"
      />
      <path
        d="M27 42c0-7 7-10 23-10s25 3 25 10l2 22c0 9-10 13-27 13S23 73 24 64l3-22Z"
        fill="#0B2458"
      />
      <g className={styles.eyes}>
        <rect x="34" y="45" width="8" height="14" rx="4" fill="#72E5FF" />
        <path
          d="m57 52 5-4 6 4"
          stroke="#72E5FF"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <path
        d="M41 64q10 9 20-1"
        stroke="#EFF6FF"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M50 65h6v5h-6z" fill="#FFC857" />
      <ellipse cx="30" cy="66" rx="4" ry="2" fill="#FF8EA7" opacity=".7" />
      <circle cx="70" cy="82" r="3" fill="#023DBB" />
    </svg>
  );
}

export default function WebsiteChatbot() {
  const titleId = useId();
  const dialog = useRef(null);
  const launcher = useRef(null);
  const input = useRef(null);
  const transcript = useRef(null);
  const followTranscript = useRef(true);
  const request = useRef(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    // # Native modal dialogs provide focus containment, Escape support, and an
    // # inert background without a fragile hand-written keyboard trap.
    if (open) dialog.current?.showModal();
    else if (dialog.current?.open) dialog.current.close();
  }, [open]);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    // # Follow streamed text only while the reader is near the newest message.
    const node = transcript.current;
    if (node && followTranscript.current) {
      node.scrollTop = node.scrollHeight;
    }
  }, [messages, busy]);

  function close() {
    request.current?.abort();
    setOpen(false);
    launcher.current?.focus();
  }

  function reset() {
    if (busy) return;
    followTranscript.current = true;
    setMessages([]);
    setError("");
    setDraft("");
    setAnnouncement("New conversation started.");
    input.current?.focus();
  }

  async function send(text) {
    const question = text.trim();
    // # A ref prevents duplicate submissions before React commits busy state.
    if (!question || question.length > 2000 || request.current) return;
    followTranscript.current = true;
    const controller = new AbortController();
    request.current = controller;
    const answerId = crypto.randomUUID();
    const history = messages
      .filter((message) => message.complete)
      .slice(-6)
      .map(({ role, content }) => ({ role, content: content.slice(0, 1500) }));
    setMessages((previous) => [
      ...previous.slice(-38),
      {
        id: crypto.randomUUID(),
        role: "user",
        content: question,
        complete: true,
      },
      { id: answerId, role: "assistant", content: "", complete: false },
    ]);
    setDraft("");
    setBusy(true);
    setError("");
    setAnnouncement("SimpleAds assistant is thinking.");
    let reader;
    let receivedDone = false;
    let answer = "";
    const deadline = setTimeout(() => controller.abort(), 60000);
    const update = (patch) =>
      setMessages((previous) =>
        previous.map((message) =>
          message.id === answerId ? { ...message, ...patch } : message,
        ),
      );
    const typing = createTypingRenderer({
      signal: controller.signal,
      onUpdate: (content) => update({ content }),
    });
    try {
      // # The browser knows only this same-origin route. Backend URLs and all
      // # credentials exist exclusively in the Next.js server environment.
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, history }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        throw new Error(
          response.status === 429
            ? "A little breather, please. Try again in a minute."
            : "I couldn't connect just now. Please try again shortly.",
        );
      }
      reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let bytes = 0;
      const processLine = (line) => {
        if (!line.trim()) return;
        const event = JSON.parse(line);
        if (event.type === "error")
          throw new Error("Something interrupted my reply. Please try again.");
        if (event.type === "delta" && typeof event.text === "string") {
          answer += event.text;
          if (answer.length > 12000)
            throw new Error(
              "This reply was too long. Please try a narrower question.",
            );
          typing.setText(answer);
        }
        if (event.type === "done") {
          receivedDone = true;
          // # Completion is committed only after the visible text catches up.
        }
      };
      // # A JSON event can span any number of network chunks. Keep incomplete
      // # lines and UTF-8 characters until the next read, and require done.
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 131072)
          throw new Error("The reply could not be read. Please try again.");
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();
        lines.forEach(processLine);
      }
      buffer += decoder.decode();
      if (buffer.trim()) processLine(buffer);
      if (!receivedDone || !answer.trim())
        throw new Error("The reply was interrupted. Please try again.");
      // # Network completion and visual completion are separate. Keep Stop
      // # available while typing drains, and show suggestions only afterwards.
      clearTimeout(deadline);
      await typing.finish();
      update({
        complete: true,
        suggestions: followUpQuestions(question, answer, messages),
      });
      setAnnouncement("Reply ready.");
    } catch (failure) {
      typing.dispose();
      update({ complete: false, interrupted: true });
      if (controller.signal.aborted) {
        setAnnouncement("Reply stopped.");
      } else {
        setError(
          failure instanceof SyntaxError
            ? "I couldn't read that reply. Please try again."
            : failure.message,
        );
        setAnnouncement("The reply could not be completed.");
      }
    } finally {
      typing.dispose();
      clearTimeout(deadline);
      await reader?.cancel().catch(() => {});
      reader?.releaseLock();
      request.current = null;
      setBusy(false);
    }
  }

  return (
    <>
      <button
        ref={launcher}
        type="button"
        className={styles.launcher}
        onClick={() => setOpen(true)}
        aria-label="Ask the SimpleAds assistant"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className={styles.launcherLabel}>A little help?</span>
        <span className={styles.orbit} />
        <Robot />
        <span className={styles.spark}>✦</span>
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby={titleId}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <div className={styles.panel}>
          <header className={styles.header}>
            <div className={styles.portrait}>
              <Robot small />
            </div>
            <div className={styles.heading}>
              <span className={styles.eyebrow}>SIMPLEADS / LITTLE HELPER</span>
              <h2 id={titleId}>Your Simpleads helper</h2>
            </div>
            <button
              type="button"
              className={styles.iconButton}
              onClick={close}
              aria-label="Close assistant"
            >
              <X size={19} />
            </button>
          </header>

          <div
            ref={transcript}
            className={styles.transcript}
            onScroll={(event) => {
              // # Remember scroll intent before text/chips change the height.
              // # Follow-ups stay visible unless the reader has scrolled away.
              const node = event.currentTarget;
              followTranscript.current =
                node.scrollHeight - node.scrollTop - node.clientHeight < 100;
            }}
            role="region"
            aria-label="Conversation"
            tabIndex={0}
          >
            {messages.length === 0 ? (
              <div className={styles.welcome}>
                <h3>How can I help?</h3>
                <p>Ask me about Simpleads.</p>
                <div className={styles.starters}>
                  {STARTERS.map((question) => (
                    <button
                      key={question}
                      type="button"
                      onClick={() => send(question)}
                    >
                      {question}
                      <span aria-hidden="true">+</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message) => (
                <div
                  key={message.id}
                  className={
                    message.role === "user"
                      ? styles.userMessage
                      : styles.botMessage
                  }
                >
                  <span className={styles.speaker}>
                    {message.role === "user" ? "YOU" : "LITTLE HELPER"}
                  </span>
                  {/* # React text nodes deliberately avoid HTML/Markdown rendering of model output. */}
                  <p aria-busy={busy && message.id === messages.at(-1)?.id}>
                    {message.content ||
                      (message.interrupted
                        ? "Reply stopped."
                        : "Checking the product guide…")}
                  </p>
                  {message.interrupted && message.content && (
                    <span className={styles.interrupted}>Reply incomplete</span>
                  )}
                </div>
              ))
            )}
            {!busy &&
              !error &&
              messages.at(-1)?.complete &&
              messages.at(-1)?.suggestions?.length > 0 && (
                <div
                  className={styles.followUps}
                  role="group"
                  aria-label="Suggested follow-up questions"
                >
                  <span className={styles.followUpLabel}>You could ask</span>
                  {messages.at(-1).suggestions.map((question) => (
                    <button
                      key={question}
                      type="button"
                      onClick={() => send(question)}
                    >
                      {question}
                      <span aria-hidden="true">+</span>
                    </button>
                  ))}
                </div>
              )}
            {error && (
              <div className={styles.error} role="alert">
                {error}
                <button
                  type="button"
                  onClick={() => {
                    setDraft(
                      [...messages]
                        .reverse()
                        .find((message) => message.role === "user")?.content ||
                        "",
                    );
                    input.current?.focus();
                  }}
                >
                  Edit and retry
                </button>
              </div>
            )}
          </div>

          <footer className={styles.footer}>
            <div className={styles.toolbar}>
              <span>AI answers · Check important details</span>
              <button
                type="button"
                onClick={reset}
                disabled={busy || messages.length === 0}
                aria-label="Start a new conversation"
              >
                <RotateCcw size={14} /> Reset
              </button>
            </div>
            <form
              className={styles.composer}
              onSubmit={(event) => {
                event.preventDefault();
                send(draft);
              }}
            >
              <label className={styles.srOnly} htmlFor={`${titleId}-input`}>
                Your SimpleAds question
              </label>
              <textarea
                ref={input}
                id={`${titleId}-input`}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="What are you curious about?"
                maxLength={2000}
                rows={2}
                autoFocus
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    send(draft);
                  }
                }}
              />
              {busy ? (
                <button
                  type="button"
                  className={styles.send}
                  onClick={() => request.current?.abort()}
                  aria-label="Stop reply"
                >
                  <Square size={16} fill="currentColor" />
                </button>
              ) : (
                <button
                  type="submit"
                  className={styles.send}
                  disabled={!draft.trim()}
                  aria-label="Send message"
                >
                  <Send size={19} />
                </button>
              )}
            </form>
            <p className={styles.privacy}>
              Keep passwords and personal details out of chat.
            </p>
          </footer>
        </div>
      </dialog>
      <span className={styles.srOnly} role="status" aria-live="polite">
        {announcement}
      </span>
    </>
  );
}
