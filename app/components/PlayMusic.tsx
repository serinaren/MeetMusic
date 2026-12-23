import { useEffect, useRef, useState, type RefObject } from "react";
import type { OpenSheetMusicDisplay, PointF2D } from "opensheetmusicdisplay";
import { PlaybackEngine, type EngineState, type PlaybackStep } from "../core/PlaybackEngine";
import { SynthInstrument, type Instrument, type SynthOptions } from "../core/SoundPlayer";
import { SampleInstrument } from "./SampleInstrument";
import { PlaybackControls } from "./PlaybackControls";
import { CustomSynthPanel, type InstrumentImplementation } from "./CustomSynthPanel";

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
  const [bpmInput, setBpmInput] = useState("120");
  const bpmRef = useRef<number | null>(null);
  const [tempoRatioInput, setTempoRatioInput] = useState("1.00");
  const tempoRatioRef = useRef(1);
  const bpmEditingRef = useRef(false);
  const [sheetZoom, setSheetZoom] = useState(100);
  const [instrumentMenu, setInstrumentMenu] = useState("");
  const [selectedInstrumentLabel, setSelectedInstrumentLabel] = useState("Piano");
  const [implementation, setImplementation] = useState<InstrumentImplementation>("webAudio");
  const implementationRef = useRef<InstrumentImplementation>("webAudio");
  const sampleInstrumentRef = useRef<string | null>("acoustic_grand_piano");
  const [options, setOptions] = useState<SynthOptions>(synthOptions);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [partialsInput, setPartialsInput] = useState(synthOptions.partials.join(", "));
  const [partialsError, setPartialsError] = useState(false);
  const userScrollingRef = useRef(false);
  const mouseHeldRef = useRef(false);
  const idleTimerRef = useRef<number | null>(null);
  const currentStepRef = useRef(0);

  const createInstrument = (type: InstrumentImplementation): Instrument => {
    if (sampleInstrumentRef.current) {
      return new SampleInstrument(sampleInstrumentRef.current);
    }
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
      tempoRatioRef.current = 1;
      setTempoRatioInput("1.00");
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

    let tempo = osmd.Sheet.HasBPMInfo ? osmd.Sheet.getExpressionsStartTempoInBPM() : 120;
    const tempoExpressions = osmd.Sheet.TimestampSortedTempoExpressionsList
      .map((expression) => ({
        timestamp: expression.AbsolutePlaybackTimestamp.RealValue,
        bpm: expression.PlaybackTempoInBpm
          || expression.InstantaneousTempo?.TempoInQuarterNotesPerMinute,
      }))
      .filter((event) => event.bpm > 0)
      .sort((a, b) => a.timestamp - b.timestamp);
    let tempoIndex = 0;
    for (const step of steps) {
      const previousTempo = tempo;
      while (
        tempoIndex < tempoExpressions.length
        && tempoExpressions[tempoIndex].timestamp <= step.start + 1e-6
      ) {
        tempo = tempoExpressions[tempoIndex].bpm;
        tempoIndex++;
      }
      step.bpm = tempo;
      step.bpmChange = tempo !== previousTempo;
    }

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
    currentStepRef.current = index;
    if (target.bpm) {
      const nextBpm = target.bpm * tempoRatioRef.current;
      const clampedBpm = Math.min(MAX_BPM, Math.max(MIN_BPM, nextBpm));
      bpmRef.current = clampedBpm;
      setBpm(clampedBpm);
      if (!bpmEditingRef.current) {
        setBpmInput(String(Math.round(clampedBpm * 100) / 100));
      }
    }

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
      const startingBpm = (stepsRef.current[0]?.bpm ?? sheetBpm) * tempoRatioRef.current;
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
      setBpmInput(String(startingBpm));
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
    tempoRatioRef.current = engine.currentTempoRatio;
    setTempoRatioInput(engine.currentTempoRatio.toFixed(2));
    bpmRef.current = next;
    setBpm(next);
    setBpmInput(String(next));
  };

  const commitBpm = () => {
    const entered = Number(bpmInput);
    if (!Number.isFinite(entered) || !osmd) {
      setBpmInput(String(bpm));
      return;
    }

    const next = Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(entered)));
    const engine = getEngine(osmd);
    engine.setBpm(next);
    tempoRatioRef.current = engine.currentTempoRatio;
    setTempoRatioInput(engine.currentTempoRatio.toFixed(2));
    bpmRef.current = next;
    setBpm(next);
    setBpmInput(String(next));
  };

  const commitTempoRatio = () => {
    const entered = Number(tempoRatioInput);
    if (!Number.isFinite(entered) || entered <= 0 || !osmd) {
      setTempoRatioInput(tempoRatioRef.current.toFixed(2));
      return;
    }

    const ratio = Math.round(entered * 100) / 100;
    const engine = getEngine(osmd);
    engine.setTempoRatio(ratio);
    tempoRatioRef.current = engine.currentTempoRatio;
    setTempoRatioInput(engine.currentTempoRatio.toFixed(2));
    const nextBpm = engine.currentBpm;
    bpmRef.current = nextBpm;
    setBpm(nextBpm);
    setBpmInput(String(Math.round(nextBpm * 100) / 100));
  };

  const changeSheetZoom = (nextZoom: number) => {
    if (!osmd) return;
    osmd.Zoom = nextZoom / 100;
    osmd.render();
    setSheetZoom(nextZoom);
    showStep(osmd, currentStepRef.current);
  };

  const changeInstrument = (type: string) => {
    if (type !== "custom") return;
    sampleInstrumentRef.current = null;
    engineRef.current?.setInstrument(createInstrument(implementation));
    if (status === "playing") {
      setStatus("paused");
    }
    setSelectedInstrumentLabel("Custom Synth");
    setInstrumentMenu(type);
  };

  const chooseSampleInstrument = (name: string, label: string) => {
    sampleInstrumentRef.current = name;
    engineRef.current?.setInstrument(new SampleInstrument(name));
    if (status === "playing") {
      setStatus("paused");
    }
    setSelectedInstrumentLabel(label);
    setInstrumentMenu("");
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

    // The SVG CTM already contains the current zoom, so only convert SVG pixels to OSMD units.
    const clicked = svg.createSVGPoint();
    clicked.x = event.clientX;
    clicked.y = event.clientY;
    const local = clicked.matrixTransform(ctm.inverse());
    const position = { x: local.x / 10, y: local.y / 10 } as PointF2D;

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

  return (
    <>
      <PlaybackControls
        osmdReady={Boolean(osmd)}
        status={status}
        bpm={bpm}
        bpmInput={bpmInput}
        tempoRatioInput={tempoRatioInput}
        selectedInstrumentLabel={selectedInstrumentLabel}
        sheetZoom={sheetZoom}
        onTogglePlayback={togglePlayback}
        onReset={() => engineRef.current?.reset()}
        onChangeBpm={changeBpm}
        onBpmFocus={() => {
          bpmEditingRef.current = true;
        }}
        onBpmChange={setBpmInput}
        onBpmCommit={() => {
          bpmEditingRef.current = false;
          commitBpm();
        }}
        onBpmEscape={() => setBpmInput(String(bpm))}
        onRatioChange={setTempoRatioInput}
        onRatioCommit={commitTempoRatio}
        onRatioEscape={() => setTempoRatioInput(tempoRatioRef.current.toFixed(2))}
        onChooseInstrument={chooseSampleInstrument}
        onOpenCustomSynth={() => changeInstrument("custom")}
        onSheetZoomChange={changeSheetZoom}
      />
      {instrumentMenu === "custom" && (
        <CustomSynthPanel
          implementation={implementation}
          options={options}
          partialsInput={partialsInput}
          partialsError={partialsError}
          onClose={() => setInstrumentMenu("")}
          onReset={resetSynthOptions}
          onImplementationChange={changeImplementation}
          onOptionChange={changeOption}
          onPartialsChange={changePartials}
        />
      )}
    </>
  );
}
