import type { SynthOptions } from "../core/SoundPlayer";

export type InstrumentImplementation = "webAudio" | "audioWorklet";

interface CustomSynthPanelProps {
  implementation: InstrumentImplementation;
  options: SynthOptions;
  partialsInput: string;
  partialsError: boolean;
  onClose: () => void;
  onReset: () => void;
  onImplementationChange: (implementation: InstrumentImplementation) => void;
  onOptionChange: <K extends keyof SynthOptions>(key: K, value: SynthOptions[K]) => void;
  onPartialsChange: (value: string) => void;
}

export function CustomSynthPanel({
  implementation,
  options,
  partialsInput,
  partialsError,
  onClose,
  onReset,
  onImplementationChange,
  onOptionChange,
  onPartialsChange,
}: CustomSynthPanelProps) {
  return (
    <aside className="fixed right-6 top-24 z-30 max-h-[calc(100vh-7rem)] w-80 overflow-y-auto rounded-2xl border border-blue-200 bg-blue-50 p-5 shadow-xl">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-bold text-blue-950">Custom Synth</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onReset}
            className="rounded-lg bg-white px-3 py-1.5 font-semibold text-blue-700 hover:bg-blue-100"
          >
            Reset
          </button>
          <button
            type="button"
            aria-label="Close custom synth controls"
            onClick={onClose}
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
          onClick={() => onImplementationChange("webAudio")}
          className={`flex-1 rounded-lg px-3 py-2 font-semibold transition ${
            implementation === "webAudio"
              ? "bg-blue-600 text-white"
              : "bg-white text-blue-700 hover:bg-blue-100"
          }`}
        >
          Classic
        </button>
        <button
          type="button"
          aria-pressed={implementation === "audioWorklet"}
          onClick={() => onImplementationChange("audioWorklet")}
          className={`flex-1 rounded-lg px-3 py-2 font-semibold transition ${
            implementation === "audioWorklet"
              ? "bg-blue-600 text-white"
              : "bg-white text-blue-700 hover:bg-blue-100"
          }`}
        >
          Handmade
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
            onChange={(event) => onOptionChange("cutoff", Number(event.target.value))}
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
            onChange={(event) => onOptionChange("attack", Number(event.target.value))}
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
            onChange={(event) => onOptionChange("release", Number(event.target.value))}
            className="w-full accent-blue-600"
          />
        </label>

        <label className="flex items-center gap-2 font-semibold">
          <input
            type="checkbox"
            checked={options.vibratoEnabled}
            onChange={(event) => onOptionChange("vibratoEnabled", event.target.checked)}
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
                onChange={(event) => onOptionChange("vibratoSpeed", Number(event.target.value))}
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
                onChange={(event) => onOptionChange("vibratoDepth", Number(event.target.value))}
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
                onChange={(event) => onOptionChange("vibratoDelay", Number(event.target.value))}
                className="w-full accent-blue-600"
              />
            </label>
          </div>
        )}

        <label className="block font-semibold">
          <span className="mb-1 block">Wave</span>
          <select
            value={options.waveform}
            onChange={(event) => onOptionChange("waveform", event.target.value as OscillatorType)}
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
            onChange={(event) => onPartialsChange(event.target.value)}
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
  );
}
