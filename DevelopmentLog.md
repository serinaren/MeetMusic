# MeetMusic Development Log

## Design

### 1. Background and motivation
As a violin learner, I have experienced some difficulties, one of them being unable to determine whether I'm in tune and whether I played a piece of music right. Every lesson my teacher spends lots of time correcting my intonation, especially on the scales. And when I play at home, I always make some mistakes like missing a sharp or flat and playing the rhythm wrong.

This is why I created MeetMusic, to help musicians practice and save valuable class time to focus more on musical expression and interpretation.

I've tried a couple websites that did similar things, they all have advantages, but I didn't find one exactly what I wanted. Also they have an overwhelming amount of settings and typically need to sign up or pay money for advanced features. So I decided to create a website that best suits me and I believe will suits other young players like me. It's simple, easy to navigate, free and doesn't require to sign up.

### 2. Prototype


## Code

### Division of Responsibilities
- **Core Algorithms & Engine (`app/core/``public/synth-processor.js`):** Independently designed and implemented from scratch.
- **UI & Score Rendering(`app/components/`):** Built with AI assistance.

### Step 1. Basics
- **Structure:** Used React Router for framework, React for UI, Vite for building, and Tailwind CSS for styling.
- **User interface (`app/routes/home.tsx`):** created logo, name, brief description.
- **Loading score (`app/components/SheetDisplay.tsx`):** Defualt to twinkle twinkle little star sheet. After the user click the "open sheet" button, it used OpenSheetMusicDisplay to load a score and display it. If it's not a MusicXML file or there's an error, pop up an alert.

### Step 2. Play the Music
- **Trigger audio playback (`app/core/PlaybackEngine.ts`):** Takes an array of parsed sheet music notes (steps) and converts note lengths (1 = whole note) into seconds based on the BPM (wholeNoteSeconds = 4 * 60 / bpm). Then it tells `playTone` to play a note at an exact time, and keeps the visual sheet music cursor to move along. Also supporting Start, Pause, Resume, Stop, jump to the clicked note and tempo changes.

    I used the "Two-Clock" Lookahead Scheduler: One clock is a JavaScript timer that wakes up frequently to check upcoming notes. The other is the Web Audio API hardware clock (audioContext.currentTime), an accurate, unshakeable stopwatch running on a dedicated audio thread. Every 25ms the scheduler looks 0.1 seconds into the future and pre-schedules any notes inside that onto the sound card's hardware queue.

- **Play sound:** There's three ways this website can generate sounds: Wed audio, AudioWorklet, and sample instruments.

    `app/core/SoundPlayer.ts`: uses Web Audio API (classic) where the browser gives pre-built audio modules. I connected them: Oscillator -> Filter -> Gain -> Destination and set parameters. To make the sound more realistic, i added cutoff, attack, release, vibrato, layers of harmonics, etc.

    `public/synth-processor.js`: This is the AudioWorklet (handmade) and runs my own process() function on an audio thread. It computes each individual sample value directly using math, writes those numbers into outputs[0][0], and sends them to the speakers. This gives me full control over how the sound is synthesized from scratch. It adds Math.sin harmonics, applies the RC filter smoothing with alpha, and multiplies by the envelope.

    `app/components/SampleInstrument.ts`: uses the soundfont-player sound library to play out real instrumental sounds.

- **IU controls (`app/components/PlaybackControls.tsx`):** Display buttons, BPM and ratio, instrument dropdown, sheet zoom dropdown, sends user actions back to `PlayMusic`.

- **Custom synth control panel (`app/components/CustomSynthPanel.tsx`):** creates a place where users can create their own sounds by change the parameters and what type of sound generater to use.

- **Main connecter (`app/components/PlayMusic.tsx`):** 
    1. Created a `PlaybackEngine`, reads the music sheet to create an array of parsed notes and send it to `PlaybackEngine`.
    2. Cursor: the row with the cursor should be in the middle, but should allow the user to scroll the sheet. After the user stops scrolling for 1.5 seconds, return to the cursor. 
    3. Buttons: `⏹` resets to the begining. `▶ / ⏸` if stopped then play, if playing then pause, if paused then resume.
    4. Tempo: If there's a bpm on the music sheet then use it, otherwise default to 120. Change bpm by 1 when `-` or `+` get pressed, or enter by clicking the number. Bpm range is 20-300. Tempo ratio is used to find the new tempo according to the user's need when tempo changes in the middle of the music.
    5. Creates the selected sound engine: `Web Audio`, `AudioWorklet`, `sample instrument`.
    6. Passes all UI state and actions to `PlaybackControls`.
    7. Opens the `Custom Synth panel` when selected.