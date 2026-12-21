import { useEffect, useRef, useState, type RefObject } from "react";
import type { OpenSheetMusicDisplay, PointF2D } from "opensheetmusicdisplay";
import { PlaybackEngine, type EngineState, type PlaybackStep } from "../core/PlaybackEngine";
import { SynthInstrument, type Instrument, type SynthOptions } from "../core/SoundPlayer";

interface PlayMusicProps {
  osmd: OpenSheetMusicDisplay | null;
  source: string | Blob | null;
  containerRef: RefObject<HTMLDivElement | null>;
}

const BPM_STEP = 1;
const MIN_BPM = 20;
const MAX_BPM = 300;

const synthOptions = {
  partials: [1.0, 0.45, 0.25, 0.15, 0.08],
  cutoff: 1200,
  attack: 0.05,
  release: 0.05,
  waveform: "sine" as OscillatorType,
  vibratoEnabled: true,
  vibratoSpeed: 4.8,
  vibratoDepth: 0.002,
  vibratoDelay: 0.25,
};

const initializedWorklets = new WeakMap<AudioContext, Promise<void>>();

class ManualSynthInstrument implements Instrument {
  constructor(private readonly optionsSource: SynthOptions | (() => SynthOptions)) {}

  initialize(audioContext: AudioContext): Promise<void> {
    const existing = initializedWorklets.get(audioContext);
    if (existing) {
      return existing;
    }

    const loading = audioContext.audioWorklet.addModule("/synth-processor.js");
    initializedWorklets.set(audioContext, loading);
    return loading;
  }

  play(audioContext: AudioContext, frequency: number, startTime: number, duration: number) {
    const options = typeof this.optionsSource === "function"
      ? this.optionsSource()
      : this.optionsSource;
    const node = new AudioWorkletNode(audioContext, "manual-synth", {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [1],
    });
    let stopped = false;

    const stop = () => {
      if (stopped) return;
      stopped = true;
      node.port.postMessage({ type: "stop" });
      node.disconnect();
      node.port.close();
    };

    node.port.onmessage = (event) => {
      if (event.data?.type !== "finished" || stopped) return;
      stopped = true;
      node.disconnect();
      node.port.close();
    };
    node.connect(audioContext.destination);
    node.port.postMessage({
      type: "note",
      note: {
        frequency,
        startTime,
        duration,
        ...options,
      },
    });

    return { stop };
  }
}

type InstrumentImplementation = "webAudio" | "audioWorklet";

const parsePartials = (value: string): number[] | null => {
  const partials = value.split(",").map((part) => Number(part.trim()));
  if (partials.length === 0 || partials.some((part) => !Number.isFinite(part) || part < 0)) {
    return null;
  }
  return partials.length > 0 && partials.some((part) => part > 0) ? partials : null;
};

export function PlayMusic({ osmd, source, containerRef }: PlayMusicProps) {
  const engineRef = useRef<PlaybackEngine | null>(null);
  const stepsRef = useRef<PlaybackStep[]>([]);
  const [status, setStatus] = useState<EngineState>("stopped");
  const statusRef = useRef<EngineState>("stopped");
  statusRef.current = status;
  const [bpm, setBpm] = useState(120);
  const bpmRef = useRef<number | null>(null);
  const [instrumentMenu, setInstrumentMenu] = useState("");
  const [implementation, setImplementation] = useState<InstrumentImplementation>("webAudio");
  const implementationRef = useRef<InstrumentImplementation>("webAudio");
  const [options, setOptions] = useState<SynthOptions>(synthOptions);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [partialsInput, setPartialsInput] = useState(synthOptions.partials.join(", "));
  const [partialsError, setPartialsError] = useState(false);
  const userScrollingRef = useRef(false);
  const mouseHeldRef = useRef(false);
  const idleTimerRef = useRef<number | null>(null);

  const createInstrument = (type: InstrumentImplementation): Instrument => {
    return type === "webAudio"
      ? new SynthInstrument(() => optionsRef.current)
      : new ManualSynthInstrument(() => optionsRef.current);
  };

  useEffect(() => {
    return () => {
      engineRef.current?.reset();
      engineRef.current = null;
      stepsRef.current = [];
      bpmRef.current = null;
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
    // Only scroll when the cursor drifts away from the middle. Otherwise every note starts a small smooth scroll and the sheet jitters
    if (!instant && Math.abs(offset) < frame.height * 0.25) return;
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
      const startingBpm = bpmRef.current ?? sheetBpm;
      stepsRef.current = readSteps(osmd);
      engineRef.current = new PlaybackEngine(
        stepsRef.current,
        startingBpm,
        (index) => showStep(osmd, index),
        createInstrument(implementationRef.current),
        () => {
          osmd.cursor.reset();
          osmd.cursor.hide();
          containerRef.current?.scrollTo({ top: 0 });
          setStatus("stopped");
        },
      );
      bpmRef.current = startingBpm;
      setBpm(startingBpm);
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
      setStatus("playing");
      await engine.resume();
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
    bpmRef.current = next;
    setBpm(next);
  };

  const changeInstrument = (type: string) => {
    if (type !== "custom") return;
    setInstrumentMenu(type);
  };

  const changeImplementation = (next: InstrumentImplementation) => {
    implementationRef.current = next;
    engineRef.current?.setInstrument(createInstrument(next));
    if (status === "playing") {
      setStatus("paused");
    }
    setImplementation(next);
  };

  const changeOption = <K extends keyof SynthOptions,>(key: K, value: SynthOptions[K]) => {
    setOptions((current) => {
      const next = { ...current, [key]: value };
      optionsRef.current = next;
      return next;
    });
  };

  const resetSynthOptions = () => {
    optionsRef.current = synthOptions;
    setOptions(synthOptions);
    setPartialsInput(synthOptions.partials.join(", "));
    setPartialsError(false);
  };

  const changePartials = (value: string) => {
    setPartialsInput(value);
    const partials = parsePartials(value);
    setPartialsError(!partials);
    if (partials) {
      changeOption("partials", partials);
    }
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
    <>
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
      <select
        aria-label="Instrument"
        value={instrumentMenu}
        disabled={!osmd}
        onChange={(event) => changeInstrument(event.target.value)}
        className="h-10 rounded-xl border border-blue-200 bg-white px-3 font-semibold text-blue-700 outline-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
      >
        <option value="" disabled>Instrument</option>
        <option value="custom">Custom Synth</option>
      </select>
      </div>
      {instrumentMenu === "custom" && (
        <aside className="fixed right-6 top-24 z-30 w-80 max-h-[calc(100vh-7rem)] overflow-y-auto rounded-2xl border border-blue-200 bg-blue-50 p-5 shadow-xl">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-bold text-blue-950">Custom Synth</h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetSynthOptions}
                className="rounded-lg bg-white px-3 py-1.5 font-semibold text-blue-700 hover:bg-blue-100"
              >
                Reset
              </button>
              <button
                type="button"
                aria-label="Close custom synth controls"
                onClick={() => setInstrumentMenu("")}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-xl font-bold text-blue-700 hover:bg-blue-100"
              >
                ×
              </button>
            </div>
          </div>
          <div className="mb-5 flex gap-2">
            <button
              type="button"
              aria-pressed={implementation === "webAudio"}
              onClick={() => changeImplementation("webAudio")}
              className={`flex-1 rounded-lg px-3 py-2 font-semibold transition ${
                implementation === "webAudio"
                  ? "bg-blue-600 text-white"
                  : "bg-white text-blue-700 hover:bg-blue-100"
              }`}
            >
              Web Audio
            </button>
            <button
              type="button"
              aria-pressed={implementation === "audioWorklet"}
              onClick={() => changeImplementation("audioWorklet")}
              className={`flex-1 rounded-lg px-3 py-2 font-semibold transition ${
                implementation === "audioWorklet"
                  ? "bg-blue-600 text-white"
                  : "bg-white text-blue-700 hover:bg-blue-100"
              }`}
            >
              AudioWorklet
            </button>
          </div>

          <div className="space-y-5 text-sm text-blue-950">
            <label className="block">
              <span className="mb-1 flex justify-between font-semibold">
                <span>Cutoff</span>
                <span>{options.cutoff} Hz</span>
              </span>
              <input
                type="range"
                min="100"
                max="8000"
                step="50"
                value={options.cutoff}
                onChange={(event) => changeOption("cutoff", Number(event.target.value))}
                className="w-full accent-blue-600"
              />
            </label>

            <label className="block">
              <span className="mb-1 flex justify-between font-semibold">
                <span>Attack</span>
                <span>{options.attack.toFixed(2)} s</span>
              </span>
              <input
                type="range"
                min="0.001"
                max="2"
                step="0.01"
                value={options.attack}
                onChange={(event) => changeOption("attack", Number(event.target.value))}
                className="w-full accent-blue-600"
              />
            </label>

            <label className="block">
              <span className="mb-1 flex justify-between font-semibold">
                <span>Release</span>
                <span>{options.release.toFixed(2)} s</span>
              </span>
              <input
                type="range"
                min="0.001"
                max="3"
                step="0.01"
                value={options.release}
                onChange={(event) => changeOption("release", Number(event.target.value))}
                className="w-full accent-blue-600"
              />
            </label>

            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={options.vibratoEnabled}
                onChange={(event) => changeOption("vibratoEnabled", event.target.checked)}
                className="accent-blue-600"
              />
              Vibrato
            </label>

            {options.vibratoEnabled && (
              <div className="space-y-5 border-l-2 border-blue-200 pl-4">
                <label className="block">
                  <span className="mb-1 flex justify-between font-semibold">
                    <span>Speed</span>
                    <span>{options.vibratoSpeed.toFixed(1)} Hz</span>
                  </span>
                  <input
                    type="range"
                    min="0.5"
                    max="15"
                    step="0.1"
                    value={options.vibratoSpeed}
                    onChange={(event) => changeOption("vibratoSpeed", Number(event.target.value))}
                    className="w-full accent-blue-600"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 flex justify-between font-semibold">
                    <span>Depth</span>
                    <span>{(options.vibratoDepth * 100).toFixed(1)}%</span>
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="0.03"
                    step="0.001"
                    value={options.vibratoDepth}
                    onChange={(event) => changeOption("vibratoDepth", Number(event.target.value))}
                    className="w-full accent-blue-600"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 flex justify-between font-semibold">
                    <span>Start delay</span>
                    <span>{options.vibratoDelay.toFixed(2)} s</span>
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="1.5"
                    step="0.05"
                    value={options.vibratoDelay}
                    onChange={(event) => changeOption("vibratoDelay", Number(event.target.value))}
                    className="w-full accent-blue-600"
                  />
                </label>
              </div>
            )}

            <label className="block font-semibold">
              <span className="mb-1 block">Wave</span>
              <select
                value={options.waveform}
                onChange={(event) => changeOption("waveform", event.target.value as OscillatorType)}
                className="w-full rounded-lg border border-blue-200 bg-white px-3 py-2 font-normal outline-none"
              >
                <option value="sine">Sine</option>
                <option value="triangle">Triangle</option>
                <option value="square">Square</option>
                <option value="sawtooth">Sawtooth</option>
              </select>
            </label>

            <label className="block font-semibold">
              <span className="mb-1 block">Partials</span>
              <input
                type="text"
                value={partialsInput}
                onChange={(event) => changePartials(event.target.value)}
                className={`w-full rounded-lg border bg-white px-3 py-2 font-normal outline-none ${
                  partialsError ? "border-red-500" : "border-blue-200"
                }`}
                aria-invalid={partialsError}
                placeholder="1, 0.45, 0.25"
              />
              {partialsError && (
                <span className="mt-1 block text-xs font-normal text-red-600">
                  Enter comma-separated positive or zero numbers.
                </span>
              )}
            </label>
          </div>
        </aside>
      )}
    </>
  );
}
