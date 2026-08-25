"use client";

import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import type { IScannerControls } from "@zxing/browser";

type QrScannerProps = {
  onClose: () => void;
  onDetected: (value: string) => void;
};

export default function QrScanner({ onClose, onDetected }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const reader = new BrowserMultiFormatReader();
    let stopped = false;

    const start = async () => {
      if (!videoRef.current) return;

      try {
        controlsRef.current = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current,
          (result) => {
            if (stopped || !result) return;
            stopped = true;
            controlsRef.current?.stop();
            onDetected(result.getText());
          },
        );
      } catch {
        if (!stopped) {
          setError("Kamera nije dostupna. Dozvolite pristup kameri i pokušajte ponovo.");
        }
      }
    };

    void start();

    return () => {
      stopped = true;
      controlsRef.current?.stop();
    };
  }, [onDetected]);

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-md rounded-[2rem] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[var(--text-soft)]">Pristup stolu</p>
            <h2 className="mt-1 text-2xl font-semibold text-[var(--text)]">Skenirajte QR kod</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--line)] px-3 py-2 text-xl text-[var(--text)]"
            aria-label="Zatvori skener"
          >
            ×
          </button>
        </div>

        <div className="overflow-hidden rounded-[1.5rem] bg-black">
          <video ref={videoRef} className="aspect-square w-full object-cover" muted playsInline />
        </div>

        {error ? (
          <p className="mt-4 text-center text-sm font-medium text-red-500">{error}</p>
        ) : (
          <p className="mt-4 text-center text-sm font-medium text-[var(--text-soft)]">
            Usmerite kameru ka QR kodu stola.
          </p>
        )}
      </div>
    </div>
  );
}
