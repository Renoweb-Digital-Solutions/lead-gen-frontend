"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Bug, CheckCircle, Lightbulb, Loader2, MessageSquare, Send, X } from "lucide-react";
import { submitSupportTicket, suggestFaqs } from "../lib/api";
import FaqSuggestions, { AiBadge } from "./support/FaqSuggestions";
import { MicButton, VoiceBar } from "./support/VoiceControls";
import { useVoiceInput } from "./support/useVoiceInput";
import styles from "./support/support.module.css";

const MIN_QUERY = 5;
const MAX_DESCRIPTION = 2000;

const TOPICS = [
  { value: "feedback", label: "Share feedback", icon: Lightbulb },
  { value: "error", label: "Report a problem", icon: Bug },
];

const PAGE_NAMES = {
  "/": "Home",
  "/dashboard": "Main Dashboard",
  "/youtube": "YouTube Pipeline",
  "/gmaps": "Google Maps Pipeline",
  "/b2b": "B2B Leads Pipeline",
  "/instagram": "Instagram Pipeline",
  "/profile": "User Profile",
  "/admin": "Admin Panel",
  "/admin/login": "Admin Login",
};

function currentPageName() {
  const path = window.location.pathname;
  return PAGE_NAMES[path] || (path.startsWith("/jobs/") ? "Job Details Page" : path);
}

// # Dictation adds to what is already written instead of replacing it.
const appendText = (existing, spoken) => (existing.trim() ? `${existing.trimEnd()} ${spoken}` : spoken);

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } };

// # The result remembers its query, so an older answer never shows for newer text.
function useFaqSearch(text) {
  const query = text.trim();
  const active = query.length >= MIN_QUERY;
  const [result, setResult] = useState({ query: "", faqs: [] });

  useEffect(() => {
    if (!active) return;
    let stale = false;
    const timer = setTimeout(async () => {
      let faqs = [];
      try {
        faqs = (await suggestFaqs(query)).faqs || [];
      } catch (error) {
        console.error(error);
      }
      if (!stale) setResult({ query, faqs });
    }, 500);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, active]);

  if (!active) return { status: "idle", faqs: [] };
  return result.query === query ? { status: "done", faqs: result.faqs } : { status: "searching", faqs: [] };
}

function SearchStep({ query, setQuery, onContact }) {
  const { status, faqs } = useFaqSearch(query);
  const voice = useVoiceInput((text) => setQuery((current) => appendText(current, text)));
  const input = useRef(null);
  const searching = status === "searching";

  // # Grow with the text so a spoken question stays fully visible.
  useEffect(() => {
    const element = input.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 144)}px`;
  }, [query]);

  return (
    <motion.div {...fade}>
      <div className={styles.labelRow}>
        <label htmlFor="support-query" className={styles.label}>How can we help?</label>
        <AiBadge searching={searching} />
      </div>
      <div className={`${styles.field} ${searching ? styles.fieldSearching : ""}`}>
        <textarea
          ref={input}
          id="support-query"
          rows={1}
          autoFocus
          maxLength={MAX_DESCRIPTION}
          placeholder="Describe your issue or question…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
        />
        <div className={styles.fieldFooter}>
          {voice.busy ? <VoiceBar voice={voice} /> : <MicButton voice={voice} label="Describe your issue by voice" />}
        </div>
      </div>
      {voice.error && <p className={styles.notice} role="alert">{voice.error}</p>}

      <FaqSuggestions status={status} faqs={faqs} showEmpty />

      <div className={styles.escalate}>
        <span>Still need help?</span>
        <button type="button" onClick={onContact} disabled={voice.busy} className={styles.link}>
          Contact support team
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </motion.div>
  );
}

function TicketStep({ ticket, setTicket, loading, error, onSubmit }) {
  const { status, faqs } = useFaqSearch(ticket.title);
  const update = (field, value) => setTicket((current) => ({ ...current, [field]: value }));
  const voice = useVoiceInput((text) =>
    setTicket((current) => ({
      ...current,
      description: appendText(current.description, text).slice(0, MAX_DESCRIPTION),
    })),
  );

  return (
    <motion.form {...fade} onSubmit={onSubmit} className="space-y-5">
      <fieldset>
        <legend className={`${styles.label} mb-2`}>What is this about?</legend>
        <div className={styles.topics}>
          {TOPICS.map(({ value, label, icon: Icon }) => (
            <label key={value} className={styles.topic}>
              <input
                type="radio"
                name="support-type"
                value={value}
                checked={ticket.type === value}
                onChange={() => update("type", value)}
                className="sr-only"
              />
              <span className={styles.topicIcon}><Icon className="w-[18px] h-[18px]" /></span>
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <div className={styles.labelRow}>
          <label htmlFor="support-title" className={styles.label}>Title</label>
          <AiBadge searching={status === "searching"} />
        </div>
        <div className={`${styles.field} ${status === "searching" ? styles.fieldSearching : ""}`}>
          <input
            id="support-title"
            type="text"
            required
            minLength={3}
            maxLength={150}
            placeholder="Sum it up in a few words"
            value={ticket.title}
            onChange={(event) => update("title", event.target.value)}
          />
        </div>
        <FaqSuggestions status={status} faqs={faqs} />
      </div>

      <div>
        <div className={styles.labelRow}>
          <label htmlFor="support-description" className={styles.label}>Details</label>
        </div>
        <div className={styles.field}>
          <textarea
            id="support-description"
            required
            minLength={10}
            maxLength={MAX_DESCRIPTION}
            rows={5}
            placeholder="Tell us what happened, or tap Speak and say it."
            value={ticket.description}
            onChange={(event) => update("description", event.target.value)}
          />
          <div className={styles.fieldFooter}>
            {voice.busy ? (
              <VoiceBar voice={voice} />
            ) : (
              <>
                <MicButton voice={voice} label="Dictate the details" />
                <span className={styles.count}>{ticket.description.length}/{MAX_DESCRIPTION}</span>
              </>
            )}
          </div>
        </div>
        {voice.error && <p className={styles.notice} role="alert">{voice.error}</p>}
      </div>

      {error && <p className={styles.notice} role="alert">{error}</p>}
      <button type="submit" disabled={loading || voice.busy} className={styles.submit}>
        {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-4 h-4" />}
        {loading ? "Sending…" : "Send to support"}
      </button>
    </motion.form>
  );
}

const EMPTY_TICKET = { title: "", type: "feedback", description: "" };

export default function SupportTicketModal({ isOpen, onClose }) {
  const [step, setStep] = useState("search");
  const [query, setQuery] = useState("");
  const [ticket, setTicket] = useState(EMPTY_TICKET);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleClose = useCallback(() => {
    if (loading) return;
    setError("");
    setStep("search");
    setQuery("");
    onClose();
  }, [loading, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event) => event.key === "Escape" && handleClose();
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, handleClose]);

  // # Automatically close shortly after the confirmation.
  useEffect(() => {
    if (!isOpen || step !== "success") return;
    const timer = setTimeout(handleClose, 3000);
    return () => clearTimeout(timer);
  }, [isOpen, step, handleClose]);

  if (!isOpen) return null;

  const openTicket = () => {
    // # Carry the question over without overwriting details already written.
    setTicket((current) => (current.description.trim() ? current : { ...current, description: query }));
    setStep("ticket");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      await submitSupportTicket(ticket.title, ticket.type, ticket.description, currentPageName());
      setTicket(EMPTY_TICKET);
      setStep("success");
    } catch (failure) {
      setError(failure.message || "Your message could not be sent. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    // # Sits above the floating theme toggle (z-120).
    <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="support-heading"
        className={styles.dialog}
      >
        <div className={styles.header}>
          {step === "ticket" ? (
            <button type="button" onClick={() => setStep("search")} disabled={loading} className={`${styles.iconButton} -ml-2`} aria-label="Back to search">
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <span className={styles.topicIcon}><MessageSquare className="w-[18px] h-[18px]" /></span>
          )}
          <div className="flex-1 min-w-0">
            <h3 id="support-heading">{step === "ticket" ? "Message our team" : "Contact support"}</h3>
            {step !== "success" && (
              <p>{step === "ticket" ? "The more detail you share, the faster we can help." : "Type or say what you need."}</p>
            )}
          </div>
          <button type="button" onClick={handleClose} disabled={loading} className={styles.iconButton} aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className={styles.body}>
          <AnimatePresence mode="wait" initial={false}>
            {step === "search" && <SearchStep key="search" query={query} setQuery={setQuery} onContact={openTicket} />}
            {step === "ticket" && (
              <TicketStep key="ticket" ticket={ticket} setTicket={setTicket} loading={loading} error={error} onSubmit={handleSubmit} />
            )}
            {step === "success" && (
              <motion.div key="success" {...fade} role="status" className="flex flex-col items-center py-10 text-center">
                <CheckCircle className="w-14 h-14 mb-4 text-[var(--rw-success)]" />
                <h4 className="text-xl font-bold text-[var(--rw-text)] mb-2">Message sent</h4>
                <p className="text-sm text-[var(--rw-text-secondary)]">Our support team has it and will get back to you.</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}
