---
name: meetmusic-project
description: Project context for MeetMusic, a React Router web app that displays MusicXML sheet music (OpenSheetMusicDisplay), plays it with a Web Audio lookahead scheduler, and is being built into a violin practice tool. Use when working in this repo on sheet display, playback (PlaybackEngine), sounds (SoundPlayer / SynthInstrument), UI/styling, git setup, or when the user asks how the project works or what was decided before.
---

# MeetMusic project context

Summarized from the project's historic Claude Code sessions (2026-11-26 to 2026-12-14) and the current code. Re-check code before relying on any specific line number or detail.

## Who the user is and how they want to work

- A violin learner who is also studying CS + music. Goal: a free, simple, no-signup web tool that tells a player whether their notes are in tune and in rhythm.
- **Replies must be in Chinese (中文).** Code, identifiers, file paths, and command output stay as-is. Code comments are in English.
- **The user writes the core themselves.** For the core logic (the playback math, the scheduler, `playTone`/synth internals, the engine state machine), explain step by step and let them write it. Do not write those bodies unless they ask. When they say "don't change X", do not touch X, not even in a "small fix".
- The user prefers explanations line by line, in plain Chinese, with a clear answer to "which runs first / what calls what".
- Keep the repo clean: delete template leftovers and unused code when asked, and keep only project files.
- **Verify before claiming.** Several times the user caught a reply that said "fixed" when no edit had been made, or that claimed a layout/sound result nobody checked. Always confirm the edit actually landed (re-read the file), run `npm run typecheck` (and `npm run build` for bigger changes), and say plainly that browser/audio behavior was not verified if the browser was not shared.
- Never overwrite the user's uncommitted work. Before reverting, back up their version outside the repo (the earlier session used `$HOME/meetmusic-backup/`). `git checkout HEAD` on a file the user has edited destroys their changes.

## Stack

- React Router 8 framework mode (`react-router.config.ts`, `app/routes.ts`, `app/root.tsx`), React 19, Vite 8, Tailwind CSS 4.
- `opensheetmusicdisplay` 3.x (OSMD) for rendering MusicXML and its cursor.
- Browser Web Audio API (`AudioContext`, `OscillatorNode`, `GainNode`, `BiquadFilterNode`).
- Scripts: `npm run dev` (port 5173, sometimes 5175 if busy), `npm run typecheck` (`react-router typegen && tsc`), `npm run build`.
- The `.gitignore` covers `node_modules`, `/.react-router/`, and `/build/`.

## File map (current state)

| File | Role |
|------|------|
| `app/routes.ts` | Only route: `index("routes/home.tsx")`. |
| `app/root.tsx` | HTML shell, font (Nunito), favicon (`app/assets/images/favicon.png`), error boundary. |
| `app/app.css` | Global styles. |
| `app/routes/home.tsx` | Page frame: blue header (logo + "MeetMusic" on the left, "Open Sheet" button on the right), hidden file input (`accept=".xml,.musicxml,.mxl"`), `handleFileUpload` stores the chosen `File` in state, renders `<SheetDisplay file={file} />`. The page is a fixed one-screen layout; only the sheet box scrolls. |
| `app/components/SheetDisplay.tsx` | Owns the OSMD instance. Loads `/twinkle.musicxml` (from `public/`) on first mount, or the user's chosen file when `file` changes (`source = file ?? defaultSheet`). Renders the score and `<PlayMusic osmd source containerRef />` above it. |
| `app/components/PlayMusic.tsx` | Play box UI: play/pause button, reset button, BPM ±10 (range 20–300). Builds the step list from OSMD (`readSteps`), builds the engine lazily (`getEngine`), moves the OSMD cursor, handles click-to-seek, auto-centering, and user-scroll detection. |
| `app/core/PlaybackEngine.ts` | The user's scheduler class. Owns the `AudioContext`, the lookahead scheduler, state (`stopped` / `playing` / `paused`), `start`/`resume`/`pause`/`reset`/`seek`/`setBpm`, `silence()`, and the `onStep` / `onStop` callbacks. Created with an `Instrument`. |
| `app/core/SoundPlayer.ts` | `ToneHandle` (anything with `stop()`), `Instrument` interface (`play(audioContext, frequency, startTime, duration) => ToneHandle`), `SynthInstrument` (additive partials, low-pass filter, attack/release envelope, vibrato via a shared LFO), and `SampleInstrument` (sample-based, still a stub). |
| `public/twinkle.musicxml` | Default sheet. |
| `public/synth-processor.js` | Already modified in the working tree at the start of the sessions; its purpose is not described in the history. Don't assume it is part of the app without asking. |

Deleted during the sessions (do not recreate without asking): `app/components/StaffDisplay.tsx` (VexFlow staff), `app/utils/musicxml.ts` (its parser was unnecessary once OSMD loaded files), `app/welcome/`, `app/routes/upload.tsx`, `app/twinkle.musicxml` (duplicate), `app/core/playback.ts` (a TODO stub the user asked to revert). VexFlow was uninstalled; `opensheetmusicdisplay` replaced it.

## Playback design (how it works)

- Score → steps: `readSteps(osmd)` walks the OSMD cursor and produces `{ index, start, duration, frequency }` per step. Times are in whole-note units. Step duration is **the gap from this step's start to the next step's start**, not the note's own length (this fixed rests and other voices stretching the first beat of a measure). Only sounding notes count toward duration and pitch; a position with only rests falls back to the rest length so the end of the piece still gets a duration.
- Timing: `secondsPerWholeNote = 240 / bpm` (4 beats × 60 / bpm).
- Two-clock lookahead scheduler: `setInterval` every **25 ms** calls `scheduler()`. Inside it, while `nextNoteTime < audioContext.currentTime + 0.1`, it calls `instrument.play(ctx, freq, nextNoteTime, duration)`, pushes the handle to `scheduled`, and advances `nextNoteTime` by the step length. The audio clock is the source of truth. The JS timer only refills the queue.
- Clamping: if a scheduled time is already in the past (tab throttled or main thread blocked), the scheduler **skips** the missed notes but still notifies the cursor. It must not shift the whole timeline forward. Shifting caused notes after a stall to drift.
- The UI is notified through `onStep(stepIndex)` when a note is scheduled. It must pass the **step index** (`scheduled[announcedIndex].index`), not the position in the scheduled array. The position bug made the highlight jump back to the start after pause/resume or click-to-seek.
- `pause()`: silence queued handles, remember the position and remaining time. Resume continues from that position with the remaining duration of the current note. `reset()`: silence, set index to 0, call `onStep(0)`, then `onStop()`.
- `onStop` is needed because the engine can stop itself (the piece ended). The component must hide the cursor, call `cursor.reset()`, set status to stopped, and scroll back to the top. The engine only tells the UI it stopped.
- `seek(index)` clamps the index to the valid range, then moves the cursor. Clicking a note while playing continues from there; clicking while paused or stopped moves the highlight and the next play starts there.
- BPM changes call `setBpm`.
- The engine start calls `await audioContext.resume()`; the state is set to `"playing"` before the await to prevent double-start.

## Sound (SoundPlayer.ts)

- `SynthInstrument`: one oscillator per partial, each partial's gain from `partials[]`, mixed into a master gain, through a low-pass filter (`cutoff`), with an attack/release envelope. The envelope must handle notes shorter than `attack` (cut attack at `stopTime`). Per-note nodes disconnect in the oscillator's `onended`.
- Vibrato: one LFO created, started, and stopped once per note (not per partial, which caused `InvalidStateError`). Each partial has its own depth gain `frequency * (i + 1) * 0.006`. The LFO connects to all depth gains.
- The user changed the oscillator type back to `sine` on their own. Respect their choice.
- Status: built, typechecks, **not listened to**. Sound quality still needs the user to test with `npm run dev`.

## Scrolling and UI behavior the user asked for

- Playing: the highlighted note stays in the vertical middle row; the sheet scrolls smoothly as rows change.
- Scroll from the user: wheel, touch, or dragging the scrollbar pauses auto-centering. After the user stops for **1.5 s**, the sheet snaps back to the cursor. Only the wheel/touch/scrollbar-drag count, not clicks on notes or empty space. Snap-back happens only while playing.
- Click a note: highlight moves there with the same smooth scroll as a row change. No 1.5 s wait.
- `followCursor` ignores small offsets (within 25% of the container height from center) to prevent up-down jitter. Only a row change or real drift scrolls.
- Reset returns the sheet to the top and hides the cursor.
- Visuals: blue header, plain modern style. The user rejected a cartoon look ("too cartoon, make it more normal"). Play/pause button: blue background with white triangle/bars; reset is a smaller blue square. Buttons get a slight tilt/lift on hover and press down on click.

## Git and accounts

- The repo is on `master`. Remote `origin` is `https://serinaren@github.com/serinaren/MeetMusic.git` (branch `main`).
- Global git identity stays `passren` (Peng Ren). This project's local config uses `serinaren <serinaren14@gmail.com>`. Do not change global config or delete the saved `passren` credential.
- The first commits were authored as `Peng Ren <passren9099@hotmail.com>`. Rewriting history needs the user's explicit approval.
- Pushing: the user must authenticate `serinaren` with Git Credential Manager (the assistant could not do it). Check `git log origin/main` before assuming the push succeeded.
- Commit messages and PR bodies: follow the system attribution reminders in effect at the time.

## Pitfalls already hit (don't repeat)

- VexFlow: `require()` doesn't work in Vite (use `import`); note keys are `C/4`, not `C4/4`; "too many ticks" means measure duration is wrong; an incomplete voice needs padding with rests. Dropped for OSMD.
- OSMD 3 can load a `Blob` directly, including `.mxl` (zip) and plain MusicXML. Pass the `File`; no FileReader needed.
- OSMD's own auto-follow was turned off. The app manages scroll itself.
- `Array.prototype.find` needs a predicate (`find((s) => s.end > now)`), and `.clear()` doesn't exist on arrays (use `this.x = []`).
- Using `await` requires an `async` function signature.
- An old `setTimeout` loop drifted, and background tabs throttle timers. That is why the two-clock scheduler exists.
- Edits sometimes are described but not applied. Re-read the file after editing.

## Open items (as of 2026-12-14)

1. Verify the synth sound, the new vibrato, and envelope timing by ear in the browser.
2. Verify the scroll-jitter fix and the 1.5 s snap-back in the browser.
3. Verify the first-beat-too-long fix on `Winter` (first 6 bars have whole-measure bass rests and alternating eighth notes/rests).
4. Confirm the highlight doesn't jump after pause/resume and that reset works after the piece ends.
5. `SampleInstrument` is a stub; the user plans to write it.
6. Known accepted trade-off: notes that are missed during a long stall (background tab, main-thread block over 0.1 s) are dropped, not played late.

## How to help effectively

- Start with a short Chinese summary of what was found and changed. Then list the file paths and line numbers.
- If the user asks for an explanation, explain only; do not edit.
- If the user asks you to write something they said they want to write themselves, provide steps or hints and leave the core code to them.
- When the change needs the browser (layout, sound, scrolling), say it is unverified and ask the user to check `http://localhost:5173`. If the browser is shared, use it to verify first.
