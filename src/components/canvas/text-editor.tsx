"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { resolveFontFamily } from "@/lib/fonts/registry";
import type { TextElement } from "@/lib/document/schema";

/**
 * In-place text editing: an HTML textarea laid over the canvas, matching the element's font,
 * size, rotation and zoom. Commits on blur, Escape or Ctrl/Cmd+Enter.
 */
export function TextEditor({ el, zoom, pad, onCommit }: { el: TextElement; zoom: number; pad: number; onCommit: (text: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(el.text);
  const done = useRef(false);

  useLayoutEffect(() => {
    const ta = ref.current;
    if (!ta) return;
    ta.focus();
    ta.select();
  }, []);

  useLayoutEffect(() => {
    const ta = ref.current;
    if (!ta) return;
    ta.style.height = "0px";
    ta.style.height = `${ta.scrollHeight}px`;
  }, [value, zoom]);

  function commit() {
    if (done.current) return;
    done.current = true;
    onCommit(value);
  }

  return (
    <textarea
      ref={ref}
      aria-label="Edit text"
      value={value}
      spellCheck={false}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
          e.preventDefault();
          commit();
        }
      }}
      style={{
        position: "absolute",
        left: pad + el.x * zoom,
        top: pad + el.y * zoom,
        width: el.width * zoom,
        transform: `rotate(${el.rotation}deg)`,
        transformOrigin: "0 0",
        font: `${el.italic ? "italic " : ""}${el.fontWeight} ${el.fontSize * zoom}px/${el.lineHeight} ${resolveFontFamily(el.fontFamily)}`,
        letterSpacing: el.letterSpacing * zoom,
        textAlign: el.align,
        textDecoration: el.underline ? "underline" : "none",
        color: el.color,
        opacity: el.opacity,
        background: "transparent",
        border: 0,
        outline: "1.5px dashed #2f6f5e",
        outlineOffset: 2,
        padding: 0,
        margin: 0,
        resize: "none",
        overflow: "hidden",
        whiteSpace: "pre-wrap",
        overflowWrap: "break-word",
        zIndex: 10,
      }}
    />
  );
}
