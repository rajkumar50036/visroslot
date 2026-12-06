"use client";

import React, { useEffect, useState } from "react";

const SHOW_AFTER_SECONDS = 60;
const THIRTY_DAYS_MS = 30 * 86400 * 1000;
const FIFTEEN_DAYS_MS = 15 * 86400 * 1000;
const MAX_SHOWS_PER_MONTH = 2;
const FEEDBACK_ENDPOINT = "/api/feedback";
const SCHEDULE_STORAGE_KEY = "visroslot_feedback_schedule_v2";

const STAR_SENTIMENTS: Record<number, { emoji: string; label: string; tone: string }> = {
  1: { emoji: "😞", label: "Needs Immediate Fix", tone: "#b91c1c" },
  2: { emoji: "😕", label: "Could Be Better", tone: "#c2410c" },
  3: { emoji: "🙂", label: "Pretty Good", tone: "#a16207" },
  4: { emoji: "😊", label: "Great Experience!", tone: "#046A38" },
  5: { emoji: "🤩", label: "Loving VISROSLOT!", tone: "#046A38" },
};

interface FeedbackScheduleState {
  shownHistory: number[];
  lastShownAt: number;
  lastClosedAt: number;
  lastSubmittedAt: number;
}

function readSchedule(): FeedbackScheduleState {
  try {
    const raw = localStorage.getItem(SCHEDULE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        shownHistory: Array.isArray(parsed?.shownHistory)
          ? parsed.shownHistory.filter((n: unknown) => typeof n === "number" && Number.isFinite(n))
          : [],
        lastShownAt: Number(parsed?.lastShownAt) || 0,
        lastClosedAt: Number(parsed?.lastClosedAt) || 0,
        lastSubmittedAt: Number(parsed?.lastSubmittedAt) || 0,
      };
    }
  } catch {
    // ignore
  }
  return { shownHistory: [], lastShownAt: 0, lastClosedAt: 0, lastSubmittedAt: 0 };
}

function writeSchedule(state: FeedbackScheduleState) {
  try {
    localStorage.setItem(SCHEDULE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function canAutoShowFeedback(nowMs = Date.now()): boolean {
  const sched = readSchedule();
  const recentShows = sched.shownHistory.filter((ts) => nowMs - ts < THIRTY_DAYS_MS);
  if (recentShows.length >= MAX_SHOWS_PER_MONTH) return false;
  const lastTouch = Math.max(sched.lastShownAt, sched.lastClosedAt, sched.lastSubmittedAt, 0);
  if (lastTouch > 0 && nowMs - lastTouch < FIFTEEN_DAYS_MS) return false;
  return true;
}

function recordFeedbackShow(nowMs = Date.now()) {
  const sched = readSchedule();
  const recentShows = sched.shownHistory.filter((ts) => nowMs - ts < THIRTY_DAYS_MS);
  recentShows.push(nowMs);
  writeSchedule({
    ...sched,
    shownHistory: recentShows,
    lastShownAt: nowMs,
  });
}

declare global {
  interface Window {
    visroslotFeedback?: {
      open: (force?: boolean) => void;
    };
  }
}

export function HtmlFeedbackWidget() {
  const [visible, setVisible] = useState(false);
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const openPopup = (force?: boolean) => {
    if (!force && !canAutoShowFeedback()) return;
    if (!force) {
      recordFeedbackShow();
    }
    setSubmitted(false);
    setErrorMsg("");
    setVisible(true);
  };

  const closePopup = (markClosed: boolean) => {
    setVisible(false);
    if (markClosed) {
      const nowMs = Date.now();
      const sched = readSchedule();
      writeSchedule({
        ...sched,
        lastClosedAt: nowMs,
      });
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.visroslotFeedback = { open: openPopup };
    if (!canAutoShowFeedback()) return;

    const timer = window.setTimeout(() => {
      openPopup(false);
    }, SHOW_AFTER_SECONDS * 1000);
    return () => {
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeStar = hoverRating || rating;
  const activeSentiment = activeStar > 0 ? STAR_SENTIMENTS[activeStar] : null;

  const handleSubmit = async () => {
    if (rating < 1 || sending) return;
    setSending(true);
    setErrorMsg("");

    try {
      const sentiment = STAR_SENTIMENTS[rating]?.label || "";
      const payload = {
        rating,
        sentiment,
        comment: comment.trim(),
        page: typeof window !== "undefined" ? window.location.pathname : "/app/overview",
        time: new Date().toISOString(),
      };
      const res = await fetch(FEEDBACK_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error("Could not send feedback.");
      }
      setSubmitted(true);
      const nowMs = Date.now();
      const sched = readSchedule();
      writeSchedule({
        ...sched,
        lastSubmittedAt: nowMs,
      });
      window.setTimeout(() => {
        setVisible(false);
      }, 2600);
    } catch {
      setErrorMsg("Could not send. Try again");
      setSending(false);
    }
  };

  if (!visible) return null;

  return (
    <>
      <style>{`
        #vs-fb-backdrop { position: fixed; right: 20px; bottom: 76px; z-index: 99999; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
        @media (min-width: 1024px) { #vs-fb-backdrop { bottom: 24px; } }
        #vs-fb-card {
          width: min(376px, calc(100vw - 32px));
          background: linear-gradient(180deg, #ffffff 0%, #faf9f5 100%);
          color: #161b18;
          border: 1px solid #d9dfd9;
          border-radius: 18px;
          box-shadow: 0 20px 44px rgba(16, 37, 29, 0.22), 0 2px 8px rgba(196, 154, 70, 0.14);
          padding: 20px;
          position: relative;
          overflow: hidden;
        }
        #vs-fb-topbar {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 4px;
          background: linear-gradient(90deg, #046A38 0%, #C49A46 100%);
        }
        #vs-fb-badge {
          display: inline-block;
          margin-bottom: 6px;
          padding: 3px 9px;
          border-radius: 999px;
          background: rgba(196, 154, 70, 0.14);
          border: 1px solid rgba(196, 154, 70, 0.35);
          color: #8f6b20;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
        #vs-fb-card h2 { margin: 0 28px 4px 0; font-size: 17px; line-height: 1.3; font-weight: 800; color: #10251D; }
        #vs-fb-card p { margin: 0 0 12px; font-size: 12.5px; color: #546159; line-height: 1.45; }
        #vs-fb-close { position: absolute; top: 12px; right: 12px; border: 0; background: #f2f4f2; width: 28px; height: 28px; border-radius: 999px; font-size: 18px; line-height: 1; cursor: pointer; color: #546159; display: flex; align-items: center; justify-content: center; }
        #vs-fb-close:hover { background: #e5eae6; color: #10251D; }
        #vs-fb-stars { display: flex; gap: 6px; margin-bottom: 10px; }
        #vs-fb-stars button {
          flex: 1;
          padding: 9px 0;
          font-size: 20px;
          border-radius: 10px;
          border: 1px solid #dce2dd;
          background: #ffffff;
          cursor: pointer;
          color: #b8c1ba;
          transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
        }
        #vs-fb-stars button:hover { transform: translateY(-1px); border-color: #C49A46; }
        #vs-fb-stars button.on { background: linear-gradient(180deg, #fff8e6 0%, #ffefc2 100%); border-color: #C49A46; color: #b7791f; box-shadow: 0 2px 6px rgba(196, 154, 70, 0.22); }
        #vs-fb-sentiment {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          min-height: 36px;
          margin-bottom: 10px;
          padding: 6px 10px;
          border-radius: 10px;
          background: #f4f7f4;
          border: 1px solid #e3eae4;
          font-size: 12.5px;
          font-weight: 700;
        }
        #vs-fb-emoji { font-size: 20px; line-height: 1; }
        #vs-fb-card textarea { width: 100%; box-sizing: border-box; min-height: 70px; border: 1px solid #d5ddd7; border-radius: 10px; padding: 9px 10px; font: inherit; font-size: 13px; resize: vertical; color: #161b18; background: #fff; }
        #vs-fb-card textarea:focus { outline: none; border-color: #046A38; }
        #vs-fb-send {
          margin-top: 10px;
          width: 100%;
          padding: 11px;
          border: 0;
          border-radius: 10px;
          background: linear-gradient(135deg, #046A38 0%, #034e2a 100%);
          color: #fff;
          font-size: 13.5px;
          font-weight: 700;
          cursor: pointer;
          box-shadow: 0 4px 12px rgba(4, 106, 56, 0.22);
        }
        #vs-fb-send:disabled { background: #c5d1c8; box-shadow: none; cursor: not-allowed; }
        #vs-fb-note { margin-top: 8px; font-size: 11px; color: #6c7770; line-height: 1.4; }
        #vs-fb-note a { color: #046A38; font-weight: 600; }
        #vs-fb-thanks { text-align: center; padding: 14px 6px; }
        #vs-fb-thanks .thanks-emoji { font-size: 32px; display: block; margin-bottom: 8px; }
        #vs-fb-thanks .thanks-title { font-size: 15px; font-weight: 800; color: #10251D; margin-bottom: 4px; }
        #vs-fb-thanks .thanks-sub { font-size: 12.5px; color: #546159; }
      `}</style>
      <div id="vs-fb-backdrop" role="dialog" aria-labelledby="vs-fb-title" aria-modal="false">
        <div id="vs-fb-card">
          <div id="vs-fb-topbar" />
          <button
            id="vs-fb-close"
            type="button"
            aria-label="Close feedback"
            onClick={() => closePopup(true)}
          >
            &times;
          </button>

          {!submitted ? (
            <div id="vs-fb-form">
              <span id="vs-fb-badge">VISROSLOT Partner Pulse</span>
              <h2 id="vs-fb-title">How is VISROSLOT doing?</h2>
              <p>Tell us how booking and scheduling is going for your business.</p>
              <div id="vs-fb-stars" role="radiogroup" aria-label="Rating out of 5">
                {[1, 2, 3, 4, 5].map((val) => (
                  <button
                    key={val}
                    type="button"
                    data-v={val}
                    aria-label={`${val} ${val === 1 ? "star" : "stars"}`}
                    className={val <= activeStar ? "on" : undefined}
                    onMouseEnter={() => setHoverRating(val)}
                    onMouseLeave={() => setHoverRating(0)}
                    onClick={() => setRating(val)}
                  >
                    &#9733;
                  </button>
                ))}
              </div>
              {activeSentiment ? (
                <div id="vs-fb-sentiment" style={{ color: activeSentiment.tone }}>
                  <span id="vs-fb-emoji" aria-hidden="true">
                    {activeSentiment.emoji}
                  </span>
                  <span>
                    {activeStar}/5 — {activeSentiment.label}
                  </span>
                </div>
              ) : (
                <div id="vs-fb-sentiment" style={{ color: "#6c7770", fontWeight: 500 }}>
                  <span id="vs-fb-emoji" aria-hidden="true">
                    ✨
                  </span>
                  <span>Tap a star to rate your experience</span>
                </div>
              )}
              <label htmlFor="vs-fb-text" style={{ display: "none" }}>
                Your feedback
              </label>
              <textarea
                id="vs-fb-text"
                maxLength={500}
                placeholder="What is working well, and what should we improve? (optional)"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
              <button
                id="vs-fb-send"
                type="button"
                disabled={rating < 1 || sending}
                onClick={handleSubmit}
              >
                {errorMsg || (sending ? "Sending feedback..." : "Send feedback")}
              </button>
              <div id="vs-fb-note">
                Shown at most twice a month (15-day gap). Please do not include customer phone
                numbers or personal details. See our{" "}
                <a href="/privacy-policy" target="_blank" rel="noopener noreferrer">
                  Privacy Policy
                </a>
                .
              </div>
            </div>
          ) : (
            <div id="vs-fb-thanks">
              <span className="thanks-emoji" aria-hidden="true">
                {STAR_SENTIMENTS[rating]?.emoji || "🤩"}
              </span>
              <div className="thanks-title">Thank you for rating {rating}/5!</div>
              <div className="thanks-sub">
                Your feedback has been sent directly to the VISROSLOT team.
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
