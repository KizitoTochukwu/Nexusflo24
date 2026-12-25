import { useState, useEffect } from "react";

interface Segment {
  text: string;
  className?: string | undefined;
  isBreak?: boolean | undefined;
}

interface TypewriterTextProps {
  segments: Segment[];
  speed?: number | undefined;
  className?: string | undefined;
}

/**
 * Types the text out letter by letter. The whole text is always in the page
 * (letters not yet typed are invisible), so the heading keeps its final size
 * and nothing below it moves while it types.
 */
const TypewriterText = ({ segments, speed = 45, className }: TypewriterTextProps) => {
  const totalChars = segments.reduce((sum, s) => sum + (s.isBreak ? 0 : s.text.length), 0);
  const [count, setCount] = useState(0);
  const done = count >= totalChars;

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setCount(totalChars);
    }
  }, [totalChars]);

  useEffect(() => {
    if (done) return;
    const id = setInterval(() => setCount((c) => c + 1), speed);
    return () => clearInterval(id);
  }, [done, speed]);

  const fullText = segments.map((s) => (s.isBreak ? " " : s.text)).join("");
  let rendered = 0;
  let cursorPlaced = false;
  const lastTextIndex = segments.reduce((last, s, i) => (s.isBreak ? last : i), -1);

  const cursor = (
    <span key="cursor" className="relative" aria-hidden="true">
      {/* word joiner: gives the cursor a real place in the line without allowing a line break */}
      {"\u2060"}
      <span
        className={`absolute left-0.5 top-[0.2em] h-[0.85em] w-[3px] bg-accent ${done ? "animate-cursor-blink" : ""}`}
      />
    </span>
  );

  return (
    <span className={className} aria-label={fullText}>
      {segments.map((seg, i) => {
        if (seg.isBreak) return <br key={i} />;
        const start = rendered;
        rendered += seg.text.length;
        const visible = Math.max(0, Math.min(seg.text.length, count - start));
        const typed = seg.text.slice(0, visible);
        const pending = seg.text.slice(visible);
        // The cursor sits where the next letter appears, and after the last letter once typing ends.
        const showCursorHere = !cursorPlaced && (pending.length > 0 || i === lastTextIndex);
        if (showCursorHere) cursorPlaced = true;
        return (
          <span key={i} className={seg.className} aria-hidden="true">
            {typed}
            {showCursorHere && cursor}
            {pending && <span className="typewriter-pending">{pending}</span>}
          </span>
        );
      })}
    </span>
  );
};

export default TypewriterText;
