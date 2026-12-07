import { useEffect, useRef, useState, type RefObject } from "react";
import type { OpenSheetMusicDisplay, PointF2D } from "opensheetmusicdisplay";
import { PlaybackEngine, type EngineState, type PlaybackStep } from "../core/PlaybackEngine";

interface PlayMusicProps {
  osmd: OpenSheetMusicDisplay | null;
  source: string | Blob | null;
  containerRef: RefObject<HTMLDivElement | null>;
}

const BPM_STEP = 1;
const MIN_BPM = 20;
const MAX_BPM = 300;

const playTone = (audioContext: AudioContext, frequency: number, startTime: number, duration: number): OscillatorNode => {
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();

  oscillator.type = "triangle";
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.3, startTime);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start(startTime);
  oscillator.stop(startTime + duration);
  return oscillator;
};

export function PlayMusic({ osmd, source, containerRef }: PlayMusicProps) {
  const engineRef = useRef<PlaybackEngine | null>(null);
  const stepsRef = useRef<PlaybackStep[]>([]);
  const [status, setStatus] = useState<EngineState>("stopped");
  const statusRef = useRef<EngineState>("stopped");
  statusRef.current = status;
  const [bpm, setBpm] = useState(120);
  const userScrollingRef = useRef(false);
  const mouseHeldRef = useRef(false);
  const idleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      engineRef.current?.reset();
      engineRef.current = null;
      stepsRef.current = [];
    };
  }, [source]);

  const readSteps = (osmd: OpenSheetMusicDisplay) => {
    if (osmd.cursors.length === 0) {
      osmd.enableOrDisableCursors(true);
    }

    // Read every step first, so each one lasts until the next step starts
    const cursor = osmd.cursor;
    const steps: PlaybackStep[] = [];
    cursor.reset();
    while (!cursor.Iterator.EndReached) {
      const notes = cursor.NotesUnderCursor();
      // A rest in another staff (e.g. a whole-measure rest) must not stretch the notes that actually sound
      const sounding = notes.filter((note) => !note.isRest());
      const lengths = (sounding.length > 0 ? sounding : notes).map((note) => note.Length.RealValue);
      steps.push({
        start: cursor.Iterator.currentTimeStamp.RealValue,
        length: Math.max(0, ...lengths),
        frequencies: sounding.map((note) => note.Pitch.Frequency),
      });
      cursor.next();
    }
    cursor.reset();
    return steps;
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

  const showStep = (osmd: OpenSheetMusicDisplay, index: number) => {
    const cursor = osmd.cursor;
    const target = stepsRef.current[index];
    if (!target) return;

    // Compare with the cursor's real position, so a drifted position can't leave it on the wrong note
    if (cursor.Iterator.currentTimeStamp.RealValue > target.start + 1e-6) {
      cursor.reset();
    }
    while (!cursor.Iterator.EndReached && cursor.Iterator.currentTimeStamp.RealValue < target.start - 1e-6) {
      cursor.next();
    }
    cursor.show();
    if (!userScrollingRef.current) followCursor(cursor);
  };

  const getEngine = (osmd: OpenSheetMusicDisplay) => {
    if (!engineRef.current) {
      const sheetBpm = osmd.Sheet.HasBPMInfo ? osmd.Sheet.getExpressionsStartTempoInBPM() : 120;
      stepsRef.current = readSteps(osmd);
      engineRef.current = new PlaybackEngine(
        stepsRef.current,
        sheetBpm,
        (index) => showStep(osmd, index),
        playTone,
        () => {
          osmd.cursor.reset();
          osmd.cursor.hide();
          containerRef.current?.scrollTo({ top: 0 });
          setStatus("stopped");
        },
      );
      setBpm(sheetBpm);
    }
    return engineRef.current;
  };

  const togglePlayback = async () => {
    if (!osmd) return;

    const engine = getEngine(osmd);
    if (status === "playing") {
      engine.pause();
      setStatus("paused");
    } else if (status === "paused") {
      engine.resume();
      setStatus("playing");
    } else {
      setStatus("playing");
      await engine.start();
    }
  };

  const changeBpm = (delta: number) => {
    if (!osmd) return;

    const engine = getEngine(osmd);
    const next = Math.min(MAX_BPM, Math.max(MIN_BPM, engine.currentBpm + delta));
    engine.setBpm(next);
    setBpm(next);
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

    const engine = getEngine(osmd);
    const timestamp = voiceEntry.parentStaffEntry.getAbsoluteTimestamp().RealValue;
    let index = 0;
    stepsRef.current.forEach((step, i) => {
      if (step.start <= timestamp + 1e-6) index = i;
    });
    engine.seek(index);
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
        onClick={() => engineRef.current?.reset()}
        className={`${buttonClass} w-10 h-9`}
      >
        <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor" aria-hidden="true">
          <rect x="5" y="5" width="14" height="14" rx="2" />
        </svg>
      </button>
      <div className="flex items-center gap-2 ml-auto">
        <button
          type="button"
          aria-label="Slower"
          disabled={!osmd || bpm <= MIN_BPM}
          onClick={() => changeBpm(-BPM_STEP)}
          className={`${buttonClass} w-9 h-9 text-lg font-bold`}
        >
          -
        </button>
        <span className="w-20 text-center font-semibold text-blue-700">{bpm} BPM</span>
        <button
          type="button"
          aria-label="Faster"
          disabled={!osmd || bpm >= MAX_BPM}
          onClick={() => changeBpm(BPM_STEP)}
          className={`${buttonClass} w-9 h-9 text-lg font-bold`}
        >
          +
        </button>
      </div>
    </div>
  );
}
