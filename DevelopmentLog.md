# MeetMusic Development Log

## Design

### 1. Background and motivation
As a violin learner, I have experienced some difficulties, one of them being unable to determine whether I'm in tune and whether I played a piece of music right. Every lesson my teacher spends lots of time correcting my intonation, especially on the scales. And when I play at home, I always make some mistakes like missing a sharp or flat and playing the rhythm wrong.

This is why I created MeetMusic, to help musicians practice and save valuable class time to focus more on musical expression and interpretation.

I've tried a couple websites that did similar things, they all have advantages, but I didn't find one exactly what I wanted. Also they have an overwhelming amount of settings and typically need to sign up or pay money for advanced features. So I decided to create a website that best suits me and I believe will suits other young players like me. It's simple, easy to navigate, free and doesn't require to sign up.

### 2. Prototype


## Code

### Division of Responsibilities
- **Core Algorithms & Engine (`app/core/`):** Independently designed and implemented from scratch.
- **UI & Score Rendering(`app/components/`):** Built with AI assistance.

### Step 1. Basics
- **Structure:** Used React Router for framework, React for UI, Vite for building, and Tailwind CSS for styling.
- **User interface (`app/routes/home.tsx`):** created logo, name, brief description.
- **Loading score (`app/components/SheetDisplay.tsx`):** Defualt to twinkle twinkle little star sheet. After the user click the "open sheet" button, it used OpenSheetMusicDisplay to load a score and display it. If it's not a MusicXML file or there's an error, pop up an alert.

### Step 2. Play the Music
- **Trigger audio playback (`app/core/PlaybackEngine.ts`):** Takes an array of parsed sheet music notes (steps) and converts note lengths (1 = whole note) into seconds based on the BPM (wholeNoteSeconds = 4 * 60 / bpm). Then it tells `playTone` to play a note at an exact time, and keeps the visual sheet music cursor to move along. Also supporting Start, Pause, Resume, Stop, jump to the clicked note and tempo changes.

    I used the "Two-Clock" Lookahead Scheduler: One clock is a JavaScript timer that wakes up frequently to check upcoming notes. The other is the Web Audio API hardware clock (audioContext.currentTime), an accurate, unshakeable stopwatch running on a dedicated audio thread. Every 25ms the scheduler looks 0.1 seconds into the future and pre-schedules any notes inside that onto the sound card's hardware queue.
- **Others (`app/components/PlayMusic.tsx`):** 
    1. Created a `PlaybackEngine`, reads the music sheet to create an array of parsed notes and send it to `PlaybackEngine`.
    2. Cursor: the row with the cursor should be in the middle, but should allow the user to scroll the sheet. After the user stops scrolling for 1.5 seconds, return to the cursor. 
    3. Buttons: `⏹` resets to the begining. `▶ / ⏸` if stopped then play, if playing then pause, if paused then resume.
    4. Tempo: If there's a bpm on the music sheet then use it, otherwise default to 120. Change bpm by 1 when `-` or `+` get pressed. Bpm range is 20-300.
    5. Manage `synth-processor`.