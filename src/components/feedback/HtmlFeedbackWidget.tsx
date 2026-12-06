"use client";

import React, { useEffect, useState } from "react";

const SHOW_AFTER_SECONDS = 60;
const SNOOZE_DAYS_AFTER_SUBMIT = 90;
const SNOOZE_DAYS_AFTER_CLOSE = 14;
const FEEDBACK_ENDPOINT = "/api/feedback";
const SNOOZE_STORAGE_KEY = "visroslot_feedback_snooze_until";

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
  const [comment, setComment] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const getSnooze = () => {
    try {
      return Number(localStorage.getItem(SNOOZE_STORAGE_KEY)) || 0;
    } catch {
      return 0;
    }
  };

  const setSnooze = (days: number) => {
    try {
      localStorage.setItem(SNOOZE_STORAGE_KEY, String(Date.now() + days * 86400000));
    } catch {
      // ignore storage errors
    }
  };

  const openPopup = (force?: boolean) => {
    if (!force && Date.now() < getSnooze()) return;
    setSubmitted(false);
    setErrorMsg("");
    setVisible(true);
  };

  const closePopup = (days: number) => {
    setVisible(false);
    if (days > 0) setSnooze(days);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.visroslotFeedback = { open: openPopup };
    const timer = window.setTimeout(() => {
      openPopup(false);
    }, SHOW_AFTER_SECONDS * 1000);
    return () => {
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async () => {
    if (rating < 1 || sending) return;
    setSending(true);
    setErrorMsg("");

    try {
      const payload = {
        rating,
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
      setSnooze(SNOOZE_DAYS_AFTER_SUBMIT);
      window.setTimeout(() => {
        setVisible(false);
      }, 2500);
    } catch {
      setErrorMsg("Could not send. Try again");
      setSending(false);
    }
  };

  if (!visible) return null;

  return (
    <>
      <style>{`
        #vs-fb-backdrop { position: fixed; right: 20px; bottom: 72px; z-index: 99999; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
        @media (min-width: 1024px) { #vs-fb-backdrop { bottom: 20px; } }
        #vs-fb-card { width: min(360px, calc(100vw - 32px)); background: #fff; color: #1b1f2a; border: 1px solid #e1e4ee; border-radius: 14px; box-shadow: 0 12px 32px rgba(20,24,40,.18); padding: 18px; position: relative; }
        #vs-fb-card h2 { margin: 0 28px 4px 0; font-size: 17px; line-height: 1.3; font-weight: 700; color: #1b1f2a; }
        #vs-fb-card p { margin: 0 0 12px; font-size: 13px; color: #5b6275; }
        #vs-fb-close { position: absolute; top: 10px; right: 12px; border: 0; background: none; font-size: 22px; line-height: 1; cursor: pointer; color: #5b6275; }
        #vs-fb-stars { display: flex; gap: 6px; margin-bottom: 12px; }
        #vs-fb-stars button { flex: 1; padding: 8px 0; font-size: 18px; border-radius: 8px; border: 1px solid #d3d7e6; background: #fff; cursor: pointer; color: #9aa1b5; }
        #vs-fb-stars button.on { background: #fff4d6; border-color: #f0b429; color: #b7791f; }
        #vs-fb-card textarea { width: 100%; box-sizing: border-box; min-height: 72px; border: 1px solid #d3d7e6; border-radius: 8px; padding: 8px; font: inherit; font-size: 14px; resize: vertical; color: #1b1f2a; background: #fff; }
        #vs-fb-send { margin-top: 10px; width: 100%; padding: 10px; border: 0; border-radius: 8px; background: #046A38; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer; }
        #vs-fb-send:disabled { background: #b8c9bf; cursor: not-allowed; }
        #vs-fb-note { margin-top: 8px; font-size: 11px; color: #7a8196; }
        #vs-fb-note a { color: #046A38; }
        #vs-fb-thanks { font-size: 14px; color: #1b1f2a; padding-right: 18px; }
      `}</style>
      <div id="vs-fb-backdrop" role="dialog" aria-labelledby="vs-fb-title" aria-modal="false">
        <div id="vs-fb-card">
          <button
            id="vs-fb-close"
            type="button"
            aria-label="Close feedback"
            onClick={() => closePopup(SNOOZE_DAYS_AFTER_CLOSE)}
          >
            &times;
          </button>

          {!submitted ? (
            <div id="vs-fb-form">
              <h2 id="vs-fb-title">How is VISROSLOT doing?</h2>
              <p>Tell us how booking and scheduling is going for your business.</p>
              <div id="vs-fb-stars" role="radiogroup" aria-label="Rating out of 5">
                {[1, 2, 3, 4, 5].map((val) => (
                  <button
                    key={val}
                    type="button"
                    data-v={val}
                    aria-label={`${val} ${val === 1 ? "star" : "stars"}`}
                    className={val <= rating ? "on" : undefined}
                    onClick={() => setRating(val)}
                  >
                    &#9733;
                  </button>
                ))}
              </div>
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
                {errorMsg || (sending ? "Sending..." : "Send feedback")}
              </button>
              <div id="vs-fb-note">
                Optional. Please do not include customer phone numbers or other personal details. See
                our{" "}
                <a href="/privacy-policy" target="_blank" rel="noopener noreferrer">
                  Privacy Policy
                </a>
                .
              </div>
            </div>
          ) : (
            <div id="vs-fb-thanks">Thank you. Your feedback helps us improve VISROSLOT.</div>
          )}
        </div>
      </div>
    </>
  );
}
