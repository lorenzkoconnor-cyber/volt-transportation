"use client";

import { useRef, useState } from "react";
import { Play } from "lucide-react";

/**
 * The 57-second "how to get to your Volt van" video (portrait, with sound).
 * Only the cover picture loads until someone taps play, so it costs riders on
 * airport data nothing. If the video is ever replaced, give the new files a new
 * name so phones don't keep playing the old copy.
 */
const SRC = "/videos/atl-pickup-how-to";

export default function AtlPickupVideo({ className = "" }: { className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  return (
    <div className={`relative mx-auto w-full aspect-[9/16] rounded-2xl overflow-hidden bg-black border border-white/10 ${className}`}>
      <video
        ref={video}
        className="absolute inset-0 w-full h-full"
        poster={`${SRC}.jpg`}
        preload="none"
        playsInline
        controls={started}
        onPlay={() => setStarted(true)}
        aria-label="Video: how to get from the Atlanta airport to your Volt van"
      >
        <source src={`${SRC}.mp4`} type="video/mp4" />
        <track kind="captions" src={`${SRC}.vtt`} srcLang="en" label="English" />
      </video>
      {!started && (
        <button
          type="button"
          onClick={() => { setStarted(true); video.current?.play().catch(() => { /* the video's own controls are showing now */ }); }}
          className="group absolute inset-0 flex flex-col items-center justify-start pt-[34%] gap-3 cursor-pointer"
          aria-label="Play the video: how to get to your Volt van"
        >
          <span className="w-16 h-16 rounded-full bg-[#FCC300] group-hover:bg-[#FFD54A] text-[#0A0A0A] flex items-center justify-center shadow-lg transition-colors">
            <Play className="w-7 h-7 ml-1" fill="currentColor" aria-hidden />
          </span>
          <span className="rounded-full bg-black/75 px-3 py-1 text-white text-sm font-semibold">Watch how · 1 min</span>
        </button>
      )}
    </div>
  );
}
