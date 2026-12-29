import { useEffect, useRef } from "react";
import { Check, Mic, X } from "lucide-react";
import { MAX_SECONDS } from "./useVoiceInput";
import styles from "./support.module.css";

// # One entry per bar on screen. The CSS animates each bar's height with scaleY.
const BARS = Array.from({ length: 28 }, (_, index) => index);

const DRAW_EVERY_MS = 60; // # About 15 updates a second: smooth, but not jittery.
const GAIN = 5; // # Speech is quiet (roughly 0.05-0.2), so boost it to fill the bar.
const MIN_HEIGHT = 0.12; // # Silent bars stay visible as small dots.

// # Live volume history: the newest sound enters on the right and moves left.
// #
// #   microphone stream -> source node -> analyser node -> numbers -> bar heights
// #
// # This only draws. The recording itself is made separately in useVoiceInput.js.
function Waveform({ stream }) {
  const container = useRef(null);

  useEffect(() => {
    if (!stream) return;

    // # 1. Build the audio graph. The analyser is deliberately not connected to
    // # audio.destination (the speakers), or users would hear themselves echo.
    const audio = new AudioContext();
    const analyser = audio.createAnalyser();
    // # Each reading covers the latest 256 samples, about 5 ms of sound at 48 kHz.
    analyser.fftSize = 256;
    audio.createMediaStreamSource(stream).connect(analyser);

    // # Reused on every reading, so drawing does not keep allocating memory.
    const samples = new Uint8Array(analyser.fftSize);
    const levels = BARS.map(() => 0);
    let frame;
    let last = 0;

    const draw = (time) => {
      // # The browser calls this before each repaint; skip most calls to slow it down.
      frame = requestAnimationFrame(draw);
      if (time - last < DRAW_EVERY_MS) return;
      last = time;

      // # 2. Read the raw wave. Each sample is 0-255, where 128 means silence.
      analyser.getByteTimeDomainData(samples);

      // # 3. Turn the samples into one loudness value (RMS, root mean square).
      // # The wave swings above and below zero, so a plain average cancels out to
      // # about 0. Squaring makes every sample positive; the square root undoes it.
      const sumOfSquares = samples.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0);
      const loudness = Math.sqrt(sumOfSquares / samples.length);

      // # 4. Add the newest level and drop the oldest, which scrolls the bars left.
      levels.push(Math.min(1, loudness * GAIN));
      levels.shift();

      // # 5. Write heights straight to the DOM. React state here would re-render
      // # the component 15 times a second for no benefit.
      levels.forEach((level, index) => {
        const bar = container.current?.children[index];
        if (bar) bar.style.transform = `scaleY(${MIN_HEIGHT + level * (1 - MIN_HEIGHT)})`;
      });
    };
    frame = requestAnimationFrame(draw);

    // # Browsers limit open audio contexts, so always close this one.
    return () => {
      cancelAnimationFrame(frame);
      audio.close();
    };
  }, [stream]);

  return (
    // # Decorative: screen readers get the "Recording" status in VoiceBar instead.
    <div ref={container} className={styles.waveform} aria-hidden="true">
      {BARS.map((bar) => (
        <span key={bar} />
      ))}
    </div>
  );
}

// # Shown while idle. `voice` is the object returned by useVoiceInput.
export function MicButton({ voice, label }) {
  return (
    <button type="button" onClick={voice.start} className={styles.mic} aria-label={label} title={label}>
      <Mic className="w-4 h-4" />
      <span>Speak</span>
    </button>
  );
}

// # 75 -> "1:15"
const clock = (value) => `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;

// # Replaces MicButton while voice.busy: waiting for permission, recording, then
// # transcribing. Cancel works in all three; Done only appears while recording.
export function VoiceBar({ voice }) {
  const recording = voice.status === "recording";
  return (
    <div className={styles.voiceBar}>
      <button type="button" onClick={voice.cancel} className={styles.voiceCancel} aria-label="Cancel recording" title="Cancel">
        <X className="w-4 h-4" />
      </button>
      {recording ? (
        <>
          <span className={styles.recordDot} aria-hidden="true" />
          <span className="sr-only" role="status">Recording. Speak now.</span>
          <Waveform stream={voice.stream} />
          <span className={styles.timer} title={`Up to ${clock(MAX_SECONDS)}`}>{clock(voice.seconds)}</span>
          <button type="button" onClick={voice.stop} className={styles.voiceDone}>
            <Check className="w-4 h-4" />
            Done
          </button>
        </>
      ) : (
        <span className={styles.shimmerText} role="status">
          {voice.status === "starting" ? "Waiting for your microphone…" : "Turning your voice into text…"}
        </span>
      )}
    </div>
  );
}
