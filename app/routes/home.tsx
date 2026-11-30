import { useState } from "react";
import type { Route } from "./+types/home";
import { SheetDisplay } from "../components/SheetDisplay";
import logo from "../assets/images/logo.png";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "MeetMusic" },
    {
      name: "description",
      content: "Music practice platform",
    },
  ];
}

export default function Home() {
  const [file, setFile] = useState<File | null>(null);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    setFile(event.target.files?.[0] ?? null);
  };

  return (
    <main className="h-screen flex flex-col overflow-hidden bg-gradient-to-b from-blue-50 to-white">
      {/* Header with Logo and Open Sheet Button */}
      <div className="bg-blue-600 text-white py-3 px-4 shadow-md">
        <div className="flex items-center justify-between">
          {/* Logo and Title */}
          <div className="flex items-center gap-4">
            <img
              src={logo}
              alt="MeetMusic"
              className="w-12 h-12 rounded-full"
            />
            <div>
              <h1 className="text-3xl font-bold">MeetMusic</h1>
              <p className="text-blue-100 text-sm">Music Practice Platform</p>
            </div>
          </div>

          {/* Open Sheet Button - Top Right */}
          <input
            type="file"
            id="sheet-input"
            onChange={handleFileUpload}
            accept=".xml,.musicxml,.mxl"
            className="hidden"
          />
          <label
            htmlFor="sheet-input"
            className="inline-flex items-center gap-2 bg-white text-blue-600 hover:bg-blue-100 hover:-rotate-1 hover:-translate-y-1 hover:shadow-[0_6px_0_#3b82f6] active:translate-y-1 active:shadow-[0_1px_0_#93c5fd] px-6 py-3 rounded-xl cursor-pointer transition duration-200 font-semibold shadow-[0_4px_0_#93c5fd]"
          >
            <span>📂</span>
            Open Sheet
          </label>
        </div>
      </div>

      <div className="max-w-6xl w-full mx-auto p-8 flex-1 min-h-0 flex flex-col">
        <SheetDisplay file={file} />
      </div>
    </main>
  );
}
