import { useCallback, useEffect, useRef, useState } from "react";
import { transcribeAudio } from "../../lib/api";

export const MAX_SECONDS = 120;
const MIN_MILLISECONDS = 500;
const FORMATS = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];

function microphoneError(error) {
  if (error.name === "NotAllowedError")
    return "Microphone access is blocked. Allow it in your browser settings and try again.";
  if (error.name === "NotFoundError") return "No microphone was found on this device.";
  return "The microphone could not be started. Check that no other app is using it.";
}

// # Records one clip, then returns its transcript through onText.
// # status: idle -> starting -> recording -> transcribing -> idle
export function useVoiceInput(onText) {
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [stream, setStream] = useState(null);
  const session = useRef(null);
  const onTextRef = useRef(onText);

  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);

  // # Discards everything in flight: microphone, timer, upload and late results.
  const release = useCallback(() => {
    const current = session.current;
    session.current = null;
    if (!current) return;
    clearInterval(current.timer);
    current.abort.abort();
    current.stream?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => release, [release]);

  const reset = useCallback(
    (message = "") => {
      release();
      setStream(null);
      setSeconds(0);
      setStatus("idle");
      setError(message);
    },
    [release],
  );

  const stop = useCallback(() => {
    const recorder = session.current?.recorder;
    if (recorder?.state === "recording") recorder.stop();
  }, []);

  const start = useCallback(async () => {
    if (session.current) return;
    const mimeType =
      typeof MediaRecorder !== "undefined" && FORMATS.find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType || !navigator.mediaDevices) {
      setError("Voice input is not supported in this browser. Please type instead.");
      return;
    }

    const current = { abort: new AbortController() };
    session.current = current;
    setError("");
    setStatus("starting");
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      // # Cancelled or closed while the permission prompt was open.
      if (session.current !== current) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      current.stream = media;

      const chunks = [];
      const recorder = new MediaRecorder(media, { mimeType, audioBitsPerSecond: 64000 });
      current.recorder = recorder;
      const startedAt = Date.now();
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onstop = async () => {
        if (session.current !== current) return;
        clearInterval(current.timer);
        media.getTracks().forEach((track) => track.stop());
        setStream(null);
        if (Date.now() - startedAt < MIN_MILLISECONDS) {
          reset("That was too short. Tap the mic, speak, then tap Done.");
          return;
        }
        setStatus("transcribing");
        try {
          const text = await transcribeAudio(new Blob(chunks, { type: mimeType }), current.abort.signal);
          if (session.current !== current) return;
          reset(text ? "" : "We couldn't hear any speech. Please try again.");
          if (text) onTextRef.current(text);
        } catch (failure) {
          if (session.current === current) reset(failure.message);
        }
      };
      recorder.start();
      current.timer = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        setSeconds(elapsed);
        if (elapsed >= MAX_SECONDS) stop();
      }, 250);
      setStream(media);
      setStatus("recording");
    } catch (failure) {
      if (session.current === current) reset(microphoneError(failure));
    }
  }, [reset, stop]);

  const cancel = useCallback(() => reset(), [reset]);

  return { status, error, seconds, stream, busy: status !== "idle", start, stop, cancel };
}
