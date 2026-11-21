"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Bold, Eraser, Highlighter, Italic, Underline } from "lucide-react";
import { resolveFontFamily } from "@/lib/fonts/registry";
import type { TextElement } from "@/lib/document/schema";
import { domToRuns, ensureSentinel, getSelectionOffsets, runsToDom, setSelectionOffsets } from "@/lib/text/dom";
import { applyStyle, isPlain, runsOf, valueOver, type BaseStyle, type RunPatch, type TextRun } from "@/lib/text/runs";
import { baseStyleOf } from "@/lib/text/canvasLayout";

export interface TextCommit {
  text: string;
  /** Undefined when the text has no partial styling (so the element renders as plain text). */
  runs?: TextRun[];
}

const HIGHLIGHT_DEFAULT = "#fde047";

/** CSS for one run, matching how the canvas draws it (zoom scales sizes only; weights, colours are as-is). */
function runCss(run: TextRun, base: BaseStyle): string {
  const css: string[] = [];
  css.push(`font-weight:${run.fontWeight ?? base.fontWeight}`);
  css.push(`font-style:${(run.italic ?? base.italic) ? "italic" : "normal"}`);
  css.push(`text-decoration:${(run.underline ?? base.underline) ? "underline" : "none"}`);
  css.push(`color:${run.color ?? base.color}`);
  if (run.highlight) css.push(`background-color:${run.highlight}`);
  return css.join(";");
}

/**
 * In-place rich text editing: a contenteditable laid over the canvas with the element's typography, plus a small
 * formatting bar. Select a word and use the bar (or Ctrl/Cmd+B, I, U) to emphasise just that word; with no
 * selection a button applies to the whole text. Commits on Escape, Ctrl/Cmd+Enter, or clicking elsewhere.
 */
export function TextEditor({ el, zoom, pad, onCommit }: { el: TextElement; zoom: number; pad: number; onCommit: (c: TextCommit) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  const selection = useRef<[number, number]>([0, 0]);
  const base = useMemo(() => baseStyleOf(el), [el]);
  const [state, setState] = useState<{ runs: TextRun[]; sel: [number, number] }>(() => ({ runs: [...(runsOf(el) ?? (el.text ? [{ text: el.text }] : []))], sel: [0, el.text.length] }));

  const css = useCallback((run: TextRun) => runCss(run, base), [base]);

  // Initial content, focus and "select all" like the plain editor did.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    runsToDom(root, state.runs, css);
    root.focus();
    setSelectionOffsets(root, 0, el.text.length);
    selection.current = [0, el.text.length];
    // Only on mount: the DOM is the source of truth while editing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const read = useCallback(() => {
    const root = ref.current!;
    const { text, runs } = domToRuns(root);
    return { text, runs };
  }, []);

  const refreshState = useCallback(() => {
    const root = ref.current;
    if (!root) return;
    const sel = getSelectionOffsets(root);
    if (sel) selection.current = sel;
    setState({ runs: read().runs, sel: selection.current });
  }, [read]);

  useEffect(() => {
    const onSel = () => {
      const root = ref.current;
      if (root && document.activeElement === root) refreshState();
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  }, [refreshState]);

  const commit = useCallback(() => {
    if (done.current || !ref.current) return;
    done.current = true;
    const { text, runs } = read();
    onCommit({ text, runs: runs.length > 0 && !isPlain(runs) ? runs : undefined });
  }, [onCommit, read]);

  // Clicking anywhere outside the editor and its bar finishes editing (focus may be inside the colour picker).
  useEffect(() => {
    const away = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !barRef.current?.contains(t)) commit();
    };
    window.addEventListener("mousedown", away, true);
    return () => window.removeEventListener("mousedown", away, true);
  }, [commit]);

  /** Apply a style to the selection, or to everything when nothing is selected. */
  function apply(patch: RunPatch) {
    const root = ref.current!;
    const { runs, text } = read();
    const [a, b] = selection.current[0] === selection.current[1] ? [0, text.length] : selection.current;
    const next = applyStyle(runs, a, b, patch);
    runsToDom(root, next, css);
    root.focus();
    setSelectionOffsets(root, selection.current[0], selection.current[1]);
    refreshState();
  }

  const [s0, s1] = state.sel;
  const whole = s0 === s1;
  const over = <K extends "fontWeight" | "italic" | "underline" | "color">(key: K) => valueOver(state.runs, whole ? 0 : s0, whole ? state.runs.reduce((n, r) => n + r.text.length, 0) : s1, base, key);
  const bold = (over("fontWeight") as number | "mixed" | undefined) !== "mixed" && ((over("fontWeight") as number | undefined) ?? 400) >= 600;
  const italic = over("italic") === true;
  const underline = over("underline") === true;
  const colorValue = over("color");
  const swatch = typeof colorValue === "string" && colorValue !== "mixed" ? colorValue : base.color;

  const toggleBold = () => apply({ fontWeight: bold ? (base.fontWeight >= 600 ? 400 : null) : 700 });
  const toggleItalic = () => apply({ italic: italic ? (base.italic ? false : null) : true });
  const toggleUnderline = () => apply({ underline: underline ? (base.underline ? false : null) : true });

  function insertAtSelection(text: string) {
    const root = ref.current!;
    const sel = document.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const frag = document.createDocumentFragment();
    const lines = text.replace(/\r\n?/g, "\n").split("\n");
    let last: Node | null = null;
    lines.forEach((line, i) => {
      if (i > 0) frag.appendChild((last = document.createElement("br")));
      if (line) frag.appendChild((last = document.createTextNode(line)));
    });
    range.insertNode(frag);
    if (last) {
      range.setStartAfter(last);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    ensureSentinel(root);
    refreshState();
  }

  const barTop = Math.max(4, pad + el.y * zoom - 46);

  return (
    <>
      <div
        ref={barRef}
        role="toolbar"
        aria-label="Text formatting"
        data-testid="text-format-bar"
        onMouseDown={(e) => {
          // Keep the text selection: only the colour inputs need to take focus.
          if ((e.target as HTMLElement).tagName !== "INPUT") e.preventDefault();
        }}
        style={{ position: "absolute", left: Math.max(4, pad + el.x * zoom), top: barTop, zIndex: 20 }}
        className="flex items-center gap-0.5 rounded-lg border bg-card p-1 shadow-md"
      >
        <FormatButton label="Bold" shortcut="Ctrl+B" pressed={bold} onClick={toggleBold}>
          <Bold />
        </FormatButton>
        <FormatButton label="Italic" shortcut="Ctrl+I" pressed={italic} onClick={toggleItalic}>
          <Italic />
        </FormatButton>
        <FormatButton label="Underline" shortcut="Ctrl+U" pressed={underline} onClick={toggleUnderline}>
          <Underline />
        </FormatButton>
        <span className="mx-1 h-5 w-px bg-border" />
        <label className="flex size-8 cursor-pointer items-center justify-center rounded-md hover:bg-muted" title="Text colour">
                    <span className="size-5 rounded-full border border-black/20" style={{ backgroundColor: swatch }} aria-hidden />
          <input type="color" aria-label="Selected text colour" value={/^#[0-9a-f]{6}$/i.test(swatch) ? swatch : "#000000"} onChange={(e) => apply({ color: e.target.value })} className="sr-only" />
        </label>
        <label className="flex size-8 cursor-pointer items-center justify-center rounded-md hover:bg-muted" title="Highlight colour">
                    <Highlighter className="size-4" />
          <input type="color" aria-label="Selected text highlight" defaultValue={HIGHLIGHT_DEFAULT} onChange={(e) => apply({ highlight: e.target.value })} className="sr-only" />
        </label>
        <FormatButton label="Remove highlight" onClick={() => apply({ highlight: null })}>
          <span className="text-[10px] leading-none font-semibold">H×</span>
        </FormatButton>
        <FormatButton label="Clear formatting" onClick={() => apply({ fontWeight: null, italic: null, underline: null, color: null, highlight: null })}>
          <Eraser />
        </FormatButton>
      </div>
      <div
        ref={ref}
        role="textbox"
        aria-multiline="true"
        aria-label="Edit text"
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        onInput={() => {
          ensureSentinel(ref.current!);
          refreshState();
        }}
        onPaste={(e) => {
          e.preventDefault();
          insertAtSelection(e.clipboardData.getData("text/plain"));
        }}
        onDrop={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          e.stopPropagation();
          const mod = e.ctrlKey || e.metaKey;
          if (e.key === "Escape" || (e.key === "Enter" && mod)) {
            e.preventDefault();
            commit();
          } else if (e.key === "Enter") {
            e.preventDefault();
            insertAtSelection("\n");
          } else if (mod && !e.shiftKey && !e.altKey && ["b", "i", "u"].includes(e.key.toLowerCase())) {
            e.preventDefault();
            ({ b: toggleBold, i: toggleItalic, u: toggleUnderline })[e.key.toLowerCase() as "b" | "i" | "u"]();
          }
        }}
        onBlur={(e) => {
          if (barRef.current?.contains(e.relatedTarget as Node | null)) return;
          // Focus moving into the colour picker keeps editing; real focus loss ends it.
          if (e.relatedTarget === null && document.activeElement !== document.body && barRef.current?.contains(document.activeElement)) return;
          commit();
        }}
        style={{
          position: "absolute",
          left: pad + el.x * zoom,
          top: pad + el.y * zoom,
          width: el.width * zoom,
          minHeight: el.fontSize * el.lineHeight * zoom,
          transform: `rotate(${el.rotation}deg)`,
          transformOrigin: "0 0",
          font: `${el.italic ? "italic " : ""}${el.fontWeight} ${el.fontSize * zoom}px/${el.lineHeight} ${resolveFontFamily(el.fontFamily)}`,
          letterSpacing: el.letterSpacing * zoom,
          textAlign: el.align,
          textDecoration: el.underline ? "underline" : "none",
          color: el.color,
          opacity: el.opacity,
          background: "transparent",
          outline: "1.5px dashed #2f6f5e",
          outlineOffset: 2,
          padding: 0,
          margin: 0,
          whiteSpace: "pre-wrap",
          overflowWrap: "break-word",
          zIndex: 10,
        }}
      />
    </>
  );
}

function FormatButton({ label, shortcut, pressed, onClick, children }: { label: string; shortcut?: string; pressed?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={shortcut ? `${label} (${shortcut})` : label}
      onClick={onClick}
      className={`flex size-8 items-center justify-center rounded-md outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-4 ${pressed ? "bg-accent text-accent-foreground" : ""}`}
    >
      {children}
    </button>
  );
}
