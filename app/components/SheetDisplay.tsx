import { useEffect, useRef, useState } from "react";
import type { OpenSheetMusicDisplay } from "opensheetmusicdisplay";
import { PlayMusic } from "./PlayMusic";

interface SheetDisplayProps {
  file: File | null;
}

export function SheetDisplay({ file }: SheetDisplayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const osmdPromiseRef = useRef<Promise<OpenSheetMusicDisplay> | null>(null);
  const [osmd, setOsmd] = useState<OpenSheetMusicDisplay | null>(null);
  const [defaultSheet, setDefaultSheet] = useState<string | null>(null);

  const source = file ?? defaultSheet;

  // Load the default Twinkle Twinkle Little Star sheet
  useEffect(() => {
    fetch("/twinkle.musicxml")
      .then((response) => response.text())
      .then(setDefaultSheet)
      .catch((error) => console.error("Failed to load default sheet:", error));
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!source || !container) return;

    const showSheet = async () => {
      if (!osmdPromiseRef.current) {
        osmdPromiseRef.current = import("opensheetmusicdisplay").then(
          ({ OpenSheetMusicDisplay }) => {
            const instance = new OpenSheetMusicDisplay(container, {
              autoResize: true,
              drawTitle: true,
              cursorsOptions: [{ type: 0, color: "#3b82f6", alpha: 0.4, follow: false }],
            });
            setOsmd(instance);
            return instance;
          },
        );
      }

      const instance = await osmdPromiseRef.current;
      await instance.load(source);
      instance.render();
    };

    showSheet().catch(() => {
      alert("Could not open this file. Please choose a MusicXML file.");
    });
  }, [source]);

  return (
    <>
      <PlayMusic osmd={osmd} source={source} containerRef={containerRef} />
      <div
        ref={containerRef}
        className="bg-white rounded-xl shadow-md border border-blue-100 p-6 flex-1 min-h-0 overflow-y-auto"
      />
    </>
  );
}
