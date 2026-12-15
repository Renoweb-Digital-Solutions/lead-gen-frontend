"use client";
/**
 * # Coverflow bundle browser used by both products' dedicated checkout.
 * Browsing is local UI state. Only the explicit Add/Switch or Plan only buttons
 * emit onChange, so gestures, keyboard navigation and slide previews never alter
 * the priced basket. Checkout owns the single selected bundle and API requests.
 * CSS perspective supplies depth without WebGL, autoplay, or extra dependencies.
 */
import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  FileText,
  Layers3,
  MoveHorizontal,
  Plus,
} from "lucide-react";
import s from "./BundleSelector.module.css";

const COVER_COLORS = ["#4c8dff", "#23b6a2", "#a187ed", "#dba35c"];

// ============================================================================
// # CIRCULAR PREVIEW POSITION AND COMPACT COVER ART
// Circular offsets keep the previous/next offers visible at either catalog end.
// Colors and file symbols are decoration, never pricing or recommendation data.
// ============================================================================
/** Return the nearest signed position around a circular, nonempty catalog. */
function slideOffset(index, activeIndex, count) {
  const offset = (index - activeIndex + count) % count;
  return offset > count / 2 ? offset - count : offset;
}

/** Draw a small resource composition using real product IDs and file types. */
function BundleCover({ products }) {
  return (
    <span className={s.coverArt} aria-hidden="true">
      <span className={s.orbit} />
      <span className={s.coverStamp}>
        <Layers3 size={28} strokeWidth={1.1} />
      </span>
      <span className={s.resourceTokens}>
        {products.slice(0, 4).map((product, index) => (
          <span
            key={product.productId}
            className={s.token}
            style={{ "--token-index": index }}
          >
            <FileText size={17} strokeWidth={1.3} />
            <b>{product.productId}</b>
          </span>
        ))}
      </span>
    </span>
  );
}

// ============================================================================
// # BROWSING STATE AND INPUT LIFECYCLE
// Store the browsing ID, not its index: catalog reorder does not accidentally
// change the visible offer. A removed ID falls back to the first available one.
// Drag state is component-local and creates no global listeners or timers.
// ============================================================================
/** Browse one offer at a time while preserving an independently selected basket. */
export default function BundleSelector({
  bundles,
  value,
  onChange,
  owned,
  currency,
  price,
  disabled,
}) {
  const [browsingId, setBrowsingId] = useState(
    () => value || bundles[0]?.bundleId || "",
  );
  const [dragX, setDragX] = useState(0);
  const gesture = useRef(null);
  const suppressClick = useRef(false);
  const count = bundles.length;
  const activeIndex = Math.max(
    0,
    bundles.findIndex((offer) => offer.bundleId === browsingId),
  );
  const active = bundles[activeIndex];
  const selected = active && value === active.bundleId;
  const selectedOffer = bundles.find((offer) => offer.bundleId === value);
  const suffix = currency === "INR" ? "INR" : "USD";
  const products = active?.products || [];

  /** Move the preview only, wrapping at the ends; never call the basket callback. */
  function browse(step) {
    if (disabled || count < 2) return;
    setBrowsingId(bundles[(activeIndex + step + count) % count].bundleId);
  }

  /** Support direct keyboard browsing without hijacking the rest of checkout. */
  function handleKeyDown(event) {
    if (disabled || !count) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      browse(event.key === "ArrowLeft" ? -1 : 1);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setBrowsingId(bundles[event.key === "Home" ? 0 : count - 1].bundleId);
    }
  }

  /** Record a primary gesture; vertical touch scrolling must stay browser-owned. */
  function startGesture(event) {
    if (
      disabled ||
      count < 2 ||
      event.isPrimary === false ||
      (event.pointerType === "mouse" && event.button !== 0)
    )
      return;
    suppressClick.current = false;
    gesture.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      dx: 0,
      horizontal: false,
    };
  }

  /**
   * Capture only after horizontal intent is clear, preserving ordinary card taps.
   * The 10px direction threshold avoids turning page scroll or hand tremor into
   * navigation; the live visual shift is capped at 36px regardless of drag length.
   */
  function moveGesture(event) {
    const current = gesture.current;
    if (!current || current.id !== event.pointerId || disabled) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (!current.horizontal) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        gesture.current = null;
        return;
      }
      if (Math.abs(dx) < 10 || Math.abs(dx) <= Math.abs(dy)) return;
      current.horizontal = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    current.dx = dx;
    setDragX(Math.max(-36, Math.min(36, dx * 0.22)));
  }

  /** Advance at most one slide for a deliberate 40px swipe; short drags snap back. */
  function finishGesture(event) {
    const current = gesture.current;
    if (!current || current.id !== event.pointerId) return;
    suppressClick.current = current.horizontal;
    gesture.current = null;
    setDragX(0);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    if (current.horizontal && Math.abs(current.dx) >= 40)
      browse(current.dx < 0 ? 1 : -1);
  }

  /** Browser scroll cancellation releases decorative drag state without navigation. */
  function cancelGesture() {
    gesture.current = null;
    setDragX(0);
  }

  /** Tapping a side preview centers it; a post-swipe synthetic click is ignored. */
  function previewOffer(event, id) {
    if (disabled || (event.detail !== 0 && suppressClick.current)) return;
    setBrowsingId(id);
  }

  return (
    <fieldset className={s.picker} disabled={disabled}>
      <legend className={s.srOnly}>Choose one optional resource bundle</legend>
      <div className={s.heading}>
        <span className={s.kicker}>
          <span /> THE BUNDLE STUDIO
        </span>
        {count > 0 && (
          <span className={s.counter}>
            {String(activeIndex + 1).padStart(2, "0")}
            <span> / {String(count).padStart(2, "0")}</span>
          </span>
        )}
      </div>
      {active && (
        <>
          <div className={s.viewport}>
            <div
              className={s.stage}
              data-dragging={dragX !== 0}
              role="region"
              aria-roledescription="carousel"
              aria-label="Preview resource bundles"
              tabIndex={disabled ? -1 : 0}
              style={{ "--drag-shift": `${dragX}px` }}
              onKeyDown={handleKeyDown}
              onPointerDown={startGesture}
              onPointerMove={moveGesture}
              onPointerUp={finishGesture}
              onPointerCancel={cancelGesture}
              onLostPointerCapture={cancelGesture}
            >
              <div className={s.floor} aria-hidden="true" />
              {bundles.map((offer, index) => {
                const offset = slideOffset(index, activeIndex, count);
                const distance = Math.abs(offset);
                const centered = offset === 0;
                const inBasket = value === offer.bundleId;
                return (
                  <button
                    key={offer.bundleId}
                    type="button"
                    className={s.card}
                    data-active={centered}
                    data-hidden={distance > 2}
                    data-selected={inBasket}
                    tabIndex={-1}
                    aria-hidden={!centered}
                    aria-label={`Preview ${offer.name}`}
                    style={{
                      "--offset": offset,
                      "--rotation": `${offset === 0 ? 0 : offset > 0 ? -32 : 32}deg`,
                      "--depth": `${-distance * 105}px`,
                      "--scale": centered ? 1 : distance === 1 ? 0.88 : 0.76,
                      "--cover-accent":
                        COVER_COLORS[index % COVER_COLORS.length],
                      zIndex: 10 - distance,
                    }}
                    onClick={(event) => previewOffer(event, offer.bundleId)}
                  >
                    <span className={s.cardTop}>
                      <span>{offer.badge || "DIGITAL RESOURCES"}</span>
                      {inBasket ? (
                        <Check size={14} />
                      ) : (
                        <span className={s.edition}>
                          {String(index + 1).padStart(2, "0")}
                        </span>
                      )}
                    </span>
                    <BundleCover products={offer.products || []} />
                    <span className={s.cardTitle}>{offer.name}</span>
                    <span className={s.cardBottom}>
                      <span>{offer.products?.length || 0} resources</span>
                      <strong>{price(offer[`effectivePrice${suffix}`])}</strong>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className={s.navigation}>
            <button
              type="button"
              className={s.arrow}
              disabled={disabled || count < 2}
              onClick={() => browse(-1)}
              aria-label="Preview previous bundle"
            >
              <ArrowLeft size={16} />
            </button>
            <div className={s.dots} aria-label="Choose a bundle to preview">
              {bundles.map((offer, index) => (
                <button
                  key={offer.bundleId}
                  type="button"
                  className={s.dot}
                  data-active={index === activeIndex}
                  aria-current={index === activeIndex ? "true" : undefined}
                  aria-label={`Preview bundle ${index + 1}: ${offer.name}`}
                  onClick={() => setBrowsingId(offer.bundleId)}
                >
                  <span />
                </button>
              ))}
            </div>
            <button
              type="button"
              className={s.arrow}
              disabled={disabled || count < 2}
              onClick={() => browse(1)}
              aria-label="Preview next bundle"
            >
              <ArrowRight size={16} />
            </button>
          </div>
          <p className={s.gestureHint}>
            <MoveHorizontal size={13} aria-hidden="true" /> Swipe, drag or use
            the arrows to explore
          </p>
          <div className={s.detail}>
            <div className={s.detailCopy}>
              <span className={s.detailLabel}>CURRENTLY PREVIEWING</span>
              <h3>{active.name}</h3>
              <p>
                {active.description ||
                  "Explore the digital resources included with this bundle."}
              </p>
            </div>
            <div className={s.purchase}>
              <div className={s.price}>
                <strong>{price(active[`effectivePrice${suffix}`])}</strong>
                {active[`savings${suffix}`] > 0 && (
                  <span>
                    <del>{price(active[`regularTotal${suffix}`])}</del>
                    <b>Save {price(active[`savings${suffix}`])}</b>
                  </span>
                )}
              </div>
              <button
                type="button"
                className={s.addButton}
                data-selected={selected}
                disabled={disabled || selected}
                onClick={() => onChange(active.bundleId)}
              >
                {selected ? <Check size={14} /> : <Plus size={14} />}
                {selected
                  ? "Added to checkout"
                  : value
                    ? "Switch to this bundle"
                    : "Add this bundle"}
              </button>
            </div>
          </div>
          <details className={s.contents} key={active.bundleId}>
            <summary>
              <span>
                What is inside <b>{products.length}</b>
              </span>
              <ChevronDown size={14} aria-hidden="true" />
            </summary>
            <ul>
              {products.map((product) => (
                <li key={product.productId}>
                  <FileText size={13} aria-hidden="true" />
                  <span>{product.name}</span>
                  {owned.has(product.productId) && <b>Already owned</b>}
                </li>
              ))}
            </ul>
          </details>
          <span className={s.srOnly} role="status" aria-live="polite">
            Previewing {active.name}, {activeIndex + 1} of {count}.{" "}
            {selected
              ? "This bundle is in your checkout."
              : "Browsing does not add this bundle to checkout."}
          </span>
        </>
      )}
      <div className={s.selection}>
        <div>
          <span className={s.selectionLabel}>IN YOUR CHECKOUT</span>
          <span className={s.selectionName}>
            {value
              ? selectedOffer?.name || "Selected bundle"
              : "Your plan, without extras"}
          </span>
        </div>
        <button
          type="button"
          className={s.planOnly}
          aria-pressed={!value}
          onClick={() => onChange("")}
        >
          {!value && <Check size={13} />}
          {value ? "Remove extras" : "Plan only"}
        </button>
      </div>
      <p className={s.footnote}>
        One optional bundle. One-time payment. No add-on renewal.
      </p>
    </fieldset>
  );
}
