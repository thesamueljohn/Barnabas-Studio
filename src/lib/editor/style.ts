import type { DesignElement } from "@/lib/document/schema";

/** Visual style of one element, without position, size, content or identity. */
export type ElementStyle = { type: DesignElement["type"] } & Record<string, unknown>;

const KEYS: Record<DesignElement["type"], readonly string[]> = {
  text: ["fontFamily", "fontSize", "fontWeight", "italic", "underline", "align", "lineHeight", "letterSpacing", "color", "shadow", "opacity"],
  shape: ["fill", "stroke", "strokeWidth", "cornerRadius", "opacity"],
  line: ["stroke", "strokeWidth", "arrowHead", "opacity"],
  image: ["fit", "zoom", "cornerRadius", "brightness", "contrast", "blur", "grayscale", "opacity"],
};

export function extractStyle(el: DesignElement): ElementStyle {
  const style: ElementStyle = { type: el.type };
  for (const k of KEYS[el.type]) {
    const v = (el as Record<string, unknown>)[k];
    if (v !== undefined) style[k] = structuredClone(v);
  }
  return style;
}

/**
 * Patch that applies `style` to `el`, or null if the types differ. Properties the source didn't have
 * (an unset shadow, say) are cleared on the target so the result really matches.
 */
export function stylePatch(el: DesignElement, style: ElementStyle): Partial<DesignElement> | null {
  if (el.type !== style.type) return null;
  const patch: Record<string, unknown> = {};
  for (const k of KEYS[el.type]) patch[k] = k in style ? structuredClone(style[k]) : undefined;
  return patch as Partial<DesignElement>;
}
