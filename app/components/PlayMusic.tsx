import { useEffect, useRef, useState, type RefObject } from "react";
import type { OpenSheetMusicDisplay, PointF2D } from "opensheetmusicdisplay";

interface PlayMusicProps {
  osmd: OpenSheetMusicDisplay | null;
  source: string | Blob | null;
  containerRef: RefObject<HTMLDivElement | null>;
}

interface PlaybackStep {
  start: number;
  length: number;
  frequencies: number[];
}

type PlaybackStatus = "stopped" | "playing" | "paused";

export function PlayMusic({ osmd, source, containerRef }: PlayMusicProps) {
  const audioContextRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const oscillatorsRef = useRef<OscillatorNode[]>([]);
  const stepsRef = useRef<PlaybackStep[]>([]);
  const indexRef = useRef(0);
  const wholeNoteSecondsRef = useRef(2);
  const stepStartedAtRef = useRef(0);
  const stepMsRef = useRef(0);
  const remainingMsRef = useRef<number | null>(null);
  const [status, setStatus] = useState<PlaybackStatus>("stopped");
  const statusRef = useRef<PlaybackStatus>("stopped");
  statusRef.current = status;
  const userScrollingRef = useRef(false);
  const mouseHeldRef = useRef(false);
  const idleTimerRef = useRef<number | null>(null);

  const clearSound = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    oscillatorsRef.current.forEach((oscillator) => oscillator.stop());
    oscillatorsRef.current = [];
  };

  const pausePlayback = () => {
    clearSound();
    const elapsedMs = performance.now() - stepStartedAtRef.current;
    remainingMsRef.current = Math.max(0, stepMsRef.current - elapsedMs);
    setStatus("paused");
  };

  const resetPlayback = () => {
    clearSound();
    indexRef.current = 0;
    remainingMsRef.current = null;
    osmd?.cursor?.reset();
    osmd?.cursor?.hide();
    containerRef.current?.scrollTo({ top: 0 });
    setStatus("stopped");
  };

  useEffect(() => {
    return () => {
      resetPlayback();
      stepsRef.current = [];
    };
  }, [source]);

  const playTone = (audioContext: AudioContext, frequency: number, seconds: number) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const now = audioContext.currentTime;

    oscillator.type = "triangle";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);

    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + seconds);
    oscillatorsRef.current.push(oscillator);
  };

  const playStep = (audioContext: AudioContext, cursor: OpenSheetMusicDisplay["cursor"]) => {
    const steps = stepsRef.current;
    const index = indexRef.current;
    if (index >= steps.length) {
      resetPlayback();
      return;
    }

    if (!userScrollingRef.current) followCursor(cursor);
    const step = steps[index];
    const nextStart = steps[index + 1]?.start ?? step.start + step.length;
    const fullMs = (nextStart - step.start) * wholeNoteSecondsRef.current * 1000;
    const durationMs = remainingMsRef.current ?? fullMs;
    remainingMsRef.current = null;

    stepMsRef.current = durationMs;
    stepStartedAtRef.current = performance.now();
    step.frequencies.forEach((frequency) => playTone(audioContext, frequency, durationMs / 1000));

    timerRef.current = window.setTimeout(() => {
      indexRef.current += 1;
      cursor.next();
      playStep(audioContext, cursor);
    }, durationMs);
  };

  const prepareSteps = (osmd: OpenSheetMusicDisplay) => {
    if (osmd.cursors.length === 0) {
      osmd.enableOrDisableCursors(true);
    }
    if (stepsRef.current.length > 0) return;

    const bpm = osmd.Sheet.HasBPMInfo ? osmd.Sheet.getExpressionsStartTempoInBPM() : 120;
    wholeNoteSecondsRef.current = (4 * 60) / bpm;

    // Read every step first, so each one lasts until the next step starts
    const cursor = osmd.cursor;
    const steps: PlaybackStep[] = [];
    cursor.reset();
    while (!cursor.Iterator.EndReached) {
      const notes = cursor.NotesUnderCursor();
      steps.push({
        start: cursor.Iterator.currentTimeStamp.RealValue,
        length: Math.max(0, ...notes.map((note) => note.Length.RealValue)),
        frequencies: notes.filter((note) => !note.isRest()).map((note) => note.Pitch.Frequency),
      });
      cursor.next();
    }
    cursor.reset();
    stepsRef.current = steps;
  };

  const followCursor = (cursor: OpenSheetMusicDisplay["cursor"], instant = false) => {
    const container = containerRef.current;
    const cursorElement = cursor.cursorElement;
    if (!container || !cursorElement) return;

    const frame = container.getBoundingClientRect();
    const target = cursorElement.getBoundingClientRect();
    if (target.height === 0) return;

    const offset = target.top + target.height / 2 - (frame.top + frame.height / 2);
    container.scrollTo({
      top: container.scrollTop + offset,
      behavior: instant ? "auto" : "smooth",
    });
  };

  const moveCursorTo = (osmd: OpenSheetMusicDisplay, index: number) => {
    const cursor = osmd.cursor;
    cursor.reset();
    for (let i = 0; i < index; i++) {
      cursor.next();
    }
    indexRef.current = index;
    remainingMsRef.current = null;
    cursor.show();
    followCursor(cursor);
  };

  const getAudioContext = async () => {
    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContext();
    }
    const audioContext = audioContextRef.current;
    if (audioContext.state === "suspended") {
      await audioContext.resume();
    }
    return audioContext;
  };

  const togglePlayback = async () => {
    if (status === "playing") {
      pausePlayback();
      return;
    }

    if (!osmd) return;

    const audioContext = await getAudioContext();
    prepareSteps(osmd);
    osmd.cursor.show();
    setStatus("playing");
    playStep(audioContext, osmd.cursor);
  };

  const seekToClickedNote = (event: MouseEvent) => {
    const svg = containerRef.current?.querySelector("svg");
    const ctm = svg?.getScreenCTM();
    if (!osmd || !svg || !ctm) return;

    // OSMD positions are in units, where 1 unit = 10 px at zoom 1
    const clicked = svg.createSVGPoint();
    clicked.x = event.clientX;
    clicked.y = event.clientY;
    const local = clicked.matrixTransform(ctm.inverse());
    const position = { x: local.x / (10 * osmd.Zoom), y: local.y / (10 * osmd.Zoom) } as PointF2D;

    const voiceEntry = osmd.GraphicSheet.GetNearestVoiceEntry(position);
    if (!voiceEntry) return;

    prepareSteps(osmd);
    const timestamp = voiceEntry.parentStaffEntry.getAbsoluteTimestamp().RealValue;
    let index = 0;
    stepsRef.current.forEach((step, i) => {
      if (step.start <= timestamp + 1e-6) index = i;
    });

    clearSound();
    moveCursorTo(osmd, index);
    if (status === "playing" && audioContextRef.current) {
      playStep(audioContextRef.current, osmd.cursor);
    }
  };

  const seekRef = useRef(seekToClickedNote);
  seekRef.current = seekToClickedNote;

  const recenterRef = useRef(() => {});
  recenterRef.current = () => {
    if (statusRef.current === "playing" && osmd) {
      followCursor(osmd.cursor, true);
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const onClick = (event: MouseEvent) => seekRef.current(event);
    const clearIdleTimer = () => {
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    };
    const scheduleRecenter = () => {
      clearIdleTimer();
      idleTimerRef.current = window.setTimeout(() => {
        userScrollingRef.current = false;
        idleTimerRef.current = null;
        recenterRef.current();
      }, 1500);
    };
    const onWheelOrTouch = () => {
      userScrollingRef.current = true;
      scheduleRecenter();
    };
    const onMouseDown = () => {
      mouseHeldRef.current = true;
    };
    const onMouseUp = () => {
      mouseHeldRef.current = false;
      if (userScrollingRef.current) scheduleRecenter();
    };
    const onScroll = () => {
      if (!mouseHeldRef.current) return;
      userScrollingRef.current = true;
      clearIdleTimer();
    };

    container.addEventListener("click", onClick);
    container.addEventListener("wheel", onWheelOrTouch);
    container.addEventListener("touchmove", onWheelOrTouch);
    container.addEventListener("scroll", onScroll);
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      container.removeEventListener("click", onClick);
      container.removeEventListener("wheel", onWheelOrTouch);
      container.removeEventListener("touchmove", onWheelOrTouch);
      container.removeEventListener("scroll", onScroll);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [containerRef]);

  const buttonClass =
    "inline-flex items-center justify-center bg-blue-600 text-white hover:bg-blue-500 hover:-rotate-1 hover:-translate-y-1 hover:shadow-[0_6px_0_#1d4ed8] active:translate-y-1 active:shadow-[0_1px_0_#1d4ed8] disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:rotate-0 rounded-xl cursor-pointer transition duration-200 shadow-[0_4px_0_#1d4ed8]";

  return (
    <div className="bg-blue-50 rounded-xl shadow-md border border-blue-100 p-4 mb-6 flex items-center gap-3">
      <button
        type="button"
        aria-label={status === "playing" ? "Pause" : "Play"}
        disabled={!osmd}
        onClick={togglePlayback}
        className={`${buttonClass} w-14 h-12`}
      >
        {status === "playing" ? (
          <svg viewBox="0 0 24 24" className="w-10 h-10" fill="currentColor" aria-hidden="true">
            <rect x="6" y="4" width="4" height="16" />
            <rect x="14" y="4" width="4" height="16" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="w-10 h-10" fill="currentColor" aria-hidden="true">
            <polygon points="6,4 20,12 6,20" />
          </svg>
        )}
      </button>
      <button
        type="button"
        aria-label="Reset"
        disabled={status === "stopped"}
        onClick={resetPlayback}
        className={`${buttonClass} w-10 h-9`}
      >
        <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor" aria-hidden="true">
          <rect x="5" y="5" width="14" height="14" rx="2" />
        </svg>
      </button>
    </div>
  );
}
