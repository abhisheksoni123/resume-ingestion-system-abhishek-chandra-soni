"use client";

type WaveformBarsProps = {
  active: boolean;
  /** ElevenLabs-style bar count */
  barCount?: number;
  className?: string;
};

/**
 * Horizontal bars inspired by ElevenLabs-style voice visualizers: used here while
 * the model streams a reply (no microphone capture in this prototype).
 */
export function WaveformBars({ active, barCount = 12, className = "" }: WaveformBarsProps) {
  return (
    <div
      className={`flex h-8 items-end justify-center gap-0.5 ${className}`}
      role="status"
      aria-live="polite"
      aria-label={active ? "Assistant is responding" : "Idle"}
    >
      {Array.from({ length: barCount }).map((_, i) => (
        <span
          key={i}
          className={`bar-wave block w-1 origin-bottom rounded-full bg-gradient-to-t from-violet-500/80 to-cyan-400/90 ${
            active ? "h-7 opacity-100" : "h-1 opacity-40"
          }`}
          style={
            active
              ? {
                  animationDelay: `${i * 0.05}s`,
                }
              : undefined
          }
        />
      ))}
    </div>
  );
}
