import type { EngineState } from "../core/PlaybackEngine";
import { SAMPLE_INSTRUMENTS } from "./SampleInstrument";

interface PlaybackControlsProps {
  osmdReady: boolean;
  status: EngineState;
  bpm: number;
  bpmInput: string;
  tempoRatioInput: string;
  selectedInstrumentLabel: string;
  sheetZoom: number;
  onTogglePlayback: () => void;
  onReset: () => void;
  onChangeBpm: (delta: number) => void;
  onBpmFocus: () => void;
  onBpmChange: (value: string) => void;
  onBpmCommit: () => void;
  onBpmEscape: () => void;
  onRatioChange: (value: string) => void;
  onRatioCommit: () => void;
  onRatioEscape: () => void;
  onChooseInstrument: (name: string, label: string) => void;
  onOpenCustomSynth: () => void;
  onSheetZoomChange: (zoom: number) => void;
}

const MIN_BPM = 20;
const MAX_BPM = 300;
const BPM_STEP = 1;

const buttonClass =
  "inline-flex items-center justify-center bg-blue-600 text-white hover:bg-blue-500 hover:-rotate-1 hover:-translate-y-1 hover:shadow-[0_6px_0_#1d4ed8] active:translate-y-1 active:shadow-[0_1px_0_#1d4ed8] disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:rotate-0 rounded-xl cursor-pointer transition duration-200 shadow-[0_4px_0_#1d4ed8]";

export function PlaybackControls({
  osmdReady,
  status,
  bpm,
  bpmInput,
  tempoRatioInput,
  selectedInstrumentLabel,
  sheetZoom,
  onTogglePlayback,
  onReset,
  onChangeBpm,
  onBpmFocus,
  onBpmChange,
  onBpmCommit,
  onBpmEscape,
  onRatioChange,
  onRatioCommit,
  onRatioEscape,
  onChooseInstrument,
  onOpenCustomSynth,
  onSheetZoomChange,
}: PlaybackControlsProps) {
  return (
    <div className="mb-6 flex items-center gap-3 rounded-xl border border-blue-100 bg-blue-50 p-4 shadow-md">
      <button
        type="button"
        aria-label={status === "playing" ? "Pause" : "Play"}
        disabled={!osmdReady}
        onClick={onTogglePlayback}
        className={`${buttonClass} h-12 w-14`}
      >
        {status === "playing" ? (
          <svg viewBox="0 0 24 24" className="h-10 w-10" fill="currentColor" aria-hidden="true">
            <rect x="6" y="4" width="4" height="16" />
            <rect x="14" y="4" width="4" height="16" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-10 w-10" fill="currentColor" aria-hidden="true">
            <polygon points="6,4 20,12 6,20" />
          </svg>
        )}
      </button>
      <button
        type="button"
        aria-label="Reset"
        disabled={status === "stopped"}
        onClick={onReset}
        className={`${buttonClass} h-9 w-10`}
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden="true">
          <rect x="5" y="5" width="14" height="14" rx="2" />
        </svg>
      </button>

      <div className="ml-auto flex items-center gap-2">
        <button
          type="button"
          aria-label="Slower"
          disabled={!osmdReady || bpm <= MIN_BPM}
          onClick={() => onChangeBpm(-BPM_STEP)}
          className={`${buttonClass} h-9 w-9 text-lg font-bold`}
        >
          -
        </button>
        <label className="flex items-center gap-1.5 font-semibold text-blue-700">
          <input
            type="number"
            aria-label="Tempo in BPM"
            min={MIN_BPM}
            max={MAX_BPM}
            value={bpmInput}
            onFocus={onBpmFocus}
            onChange={(event) => onBpmChange(event.target.value)}
            onBlur={onBpmCommit}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") {
                onBpmEscape();
                event.currentTarget.blur();
              }
            }}
            className="w-11 rounded-lg border border-blue-300 bg-white px-1 py-1 text-center outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-200 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <button
            type="button"
            aria-label="Faster"
            disabled={!osmdReady || bpm >= MAX_BPM}
            onClick={() => onChangeBpm(BPM_STEP)}
            className={`${buttonClass} h-9 w-9 text-lg font-bold`}
          >
            +
          </button>
          <span>BPM</span>
          <input
            type="number"
            aria-label="Tempo ratio"
            min="0.1"
            max="4"
            step="0.05"
            value={tempoRatioInput}
            onChange={(event) => onRatioChange(event.target.value)}
            onBlur={onRatioCommit}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") {
                onRatioEscape();
                event.currentTarget.blur();
              }
            }}
            className="ml-2 w-14 rounded-lg border border-blue-300 bg-white px-1 py-1 text-center outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-200 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <span className="-ml-1">X</span>
        </label>
      </div>

      <details className={`group relative ${!osmdReady ? "pointer-events-none opacity-50" : ""}`}>
        <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-xl border border-blue-200 bg-white px-3 font-semibold text-blue-700 outline-none [&::-webkit-details-marker]:hidden">
          {selectedInstrumentLabel}
          <span className="text-xs transition group-open:rotate-180">▼</span>
        </summary>
        <div className="absolute right-0 top-12 z-40 w-48 overflow-hidden rounded-xl border border-blue-200 bg-white shadow-lg">
          {SAMPLE_INSTRUMENTS.map((sample) => (
            <button
              key={sample.name}
              type="button"
              onClick={(event) => {
                onChooseInstrument(sample.name, sample.label);
                event.currentTarget.closest("details")?.removeAttribute("open");
              }}
              className="w-full border-b border-blue-50 px-3 py-2 text-left font-semibold text-blue-800 hover:bg-blue-50"
            >
              {sample.label}
            </button>
          ))}
          <button
            type="button"
            onClick={(event) => {
              onOpenCustomSynth();
              event.currentTarget.closest("details")?.removeAttribute("open");
            }}
            className="w-full px-3 py-2 text-left hover:bg-blue-50"
          >
            <span className="block font-semibold text-blue-800">Custom Synth</span>
            <span className="block text-xs text-blue-500">Create your own tone!</span>
          </button>
        </div>
      </details>

      <select
        aria-label="Sheet zoom"
        value={sheetZoom}
        disabled={!osmdReady}
        onChange={(event) => onSheetZoomChange(Number(event.target.value))}
        className="h-10 cursor-pointer rounded-xl border border-blue-200 bg-white px-3 font-semibold text-blue-700 outline-none disabled:cursor-not-allowed disabled:opacity-50"
      >
        <option value={50}>50%</option>
        <option value={75}>75%</option>
        <option value={100}>100%</option>
        <option value={125}>125%</option>
        <option value={150}>150%</option>
      </select>
    </div>
  );
}
