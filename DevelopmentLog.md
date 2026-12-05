# MeetMusic Development Log

## Design

### 1. Product background and motivation
As a violin learner, I have experienced some difficulties, one of them being unable to determine whether I'm in tune and whether I played a piece of music right. Every lesson my teacher spends lots of time correcting my intonation, especially on the scales. And when I play at home, I always make some mistakes like missing a sharp or flat and playing the rhythm wrong.

This is why I created MeetMusic, to help musicians practice and save valuable class time to focus more on musical expression and interpretation.

I've tried a couple websites that did similar things, they all have advantages, but I didn't find one exactly what I wanted. Also they have an overwhelming amount of settings and typically need to sign up or pay money for advanced features. So I decided to create a website that best suits me and I believe will suits other young players like me. It's simple, easy to navigate, free and doesn't require to sign up.

### 2. Prototype


## Code

### Division of Responsibilities
- **Core Algorithms & Engine (`app/core/`):** Independently designed and implemented from scratch.
- **UI & Score Rendering(`app/components/`):** Built with AI assistance.

### Step 1. Basics
- Used React Router for framework, React for UI, Vite for building, and Tailwind CSS for styling.
- **User interface (`app/routes/home.tsx`):** created logo, name, brief description.
- **Loading score (`app/components/SheetDisplay.tsx`):** Defualt to twinkle twinkle little star sheet. After the user click the "open sheet" button, it used OpenSheetMusicDisplay to load a score and display it. If it's not a MusicXML file or there's an error, pop up an alert.