import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Sparkles } from "lucide-react";
import styles from "./support.module.css";

export function AiBadge({ searching }) {
  return (
    <span className={`${styles.badge} ${searching ? styles.badgeActive : ""}`}>
      <Sparkles className="w-3.5 h-3.5" />
      {searching ? "Thinking" : "AI Assisted"}
    </span>
  );
}

const reveal = {
  initial: { height: 0, opacity: 0 },
  animate: { height: "auto", opacity: 1 },
  exit: { height: 0, opacity: 0 },
  transition: { duration: 0.25, ease: [0.4, 0, 0.2, 1] },
};

function FaqItem({ faq, index }) {
  const [open, setOpen] = useState(false);
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.06 }}
      className={styles.faq}
    >
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={styles.faqQuestion}>
        {faq.question}
        <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div {...reveal} className="overflow-hidden">
            <p className={styles.faqAnswer}>{faq.answer}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// # status: idle | searching | done
export default function FaqSuggestions({ status, faqs, showEmpty }) {
  const empty = status === "done" && faqs.length === 0;
  return (
    <AnimatePresence initial={false} mode="wait">
      {status === "searching" && (
        <motion.div key="searching" {...reveal} className="overflow-hidden" role="status">
          <div className={styles.thinking}>
            <div className={styles.orb} aria-hidden="true">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className={styles.shimmerText}>Finding answers for you…</p>
              <div className={styles.skeleton} aria-hidden="true">
                <span />
                <span />
              </div>
            </div>
          </div>
        </motion.div>
      )}
      {status === "done" && faqs.length > 0 && (
        <motion.div key="results" {...reveal} className="overflow-hidden">
          <p className={styles.resultsTitle}>These might help</p>
          <div className="space-y-2">
            {faqs.map((faq, index) => (
              <FaqItem key={faq.id} faq={faq} index={index} />
            ))}
          </div>
        </motion.div>
      )}
      {empty && showEmpty && (
        <motion.p key="empty" {...reveal} className={styles.empty} role="status">
          No matching answer yet. Our support team can help you with this one.
        </motion.p>
      )}
    </AnimatePresence>
  );
}
