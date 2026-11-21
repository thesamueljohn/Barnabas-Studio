import Konva from "konva";
import type { Box } from "@/lib/canvas/geometry";
import type { Guide, SpacingMarker } from "@/lib/canvas/snapping";

const GUIDE_COLOR = "#ff2d87";
const LABEL_BG = "#171717";

/**
 * Imperative Konva overlay for snap guides, spacing markers, the position/size readout and the
 * marquee. It is driven directly from pointer events so dragging never goes through React state.
 */
export class GuideOverlay {
  private group = new Konva.Group({ listening: false, name: "guides" });
  private lines: Konva.Line[] = [];
  private texts: Konva.Text[] = [];
  private label = new Konva.Label({ listening: false, visible: false });
  private labelText = new Konva.Text({ fontSize: 11, fontFamily: "Inter, system-ui, sans-serif", fill: "#fff", padding: 5 });
  private marquee = new Konva.Rect({ visible: false, fill: "rgba(47,111,94,0.12)", stroke: "#2f6f5e", strokeWidth: 1, strokeScaleEnabled: false, listening: false });

  private hover = new Konva.Rect({ visible: false, stroke: "#2f6f5e", strokeWidth: 1.5, strokeScaleEnabled: false, opacity: 0.6, listening: false, name: "hover-outline" });

  constructor(private layer: Konva.Layer) {
    this.label.add(new Konva.Tag({ fill: LABEL_BG, cornerRadius: 4 }));
    this.label.add(this.labelText);
    this.group.add(this.label);
    layer.add(this.group);
    layer.add(this.marquee);
    layer.add(this.hover);
    this.publish([]); // the attribute exists from the start, so tests can find the container before any guide is drawn
  }

  destroy() {
    this.group.destroy();
    this.marquee.destroy();
    this.hover.destroy();
  }

  private line(i: number): Konva.Line {
    let l = this.lines[i];
    if (!l) {
      l = new Konva.Line({ stroke: GUIDE_COLOR, strokeWidth: 1, strokeScaleEnabled: false, listening: false });
      this.lines[i] = l;
      this.group.add(l);
    }
    return l;
  }

  private text(i: number): Konva.Text {
    let t = this.texts[i];
    if (!t) {
      t = new Konva.Text({ fontSize: 11, fontFamily: "Inter, system-ui, sans-serif", fill: GUIDE_COLOR, listening: false });
      this.texts[i] = t;
      this.group.add(t);
    }
    return t;
  }

  /** `zoom` keeps labels a constant on-screen size. */
  show(
    result: { guides: readonly Guide[]; spacing: readonly SpacingMarker[] },
    readout: { text: string; box: Box } | null,
    zoom: number,
  ) {
    let li = 0;
    let ti = 0;
    for (const g of result.guides) {
      this.line(li++)
        .points(g.orientation === "v" ? [g.position, g.from, g.position, g.to] : [g.from, g.position, g.to, g.position])
        .visible(true);
    }
    const cap = 5 / zoom;
    for (const m of result.spacing) {
      const h = m.orientation === "h";
      this.line(li++).points(h ? [m.from, m.at, m.to, m.at] : [m.at, m.from, m.at, m.to]).visible(true);
      for (const end of [m.from, m.to]) {
        this.line(li++)
          .points(h ? [end, m.at - cap, end, m.at + cap] : [m.at - cap, end, m.at + cap, end])
          .visible(true);
      }
      const t = this.text(ti++);
      t.text(String(Math.round(m.to - m.from))).scale({ x: 1 / zoom, y: 1 / zoom }).visible(true);
      t.position(h ? { x: (m.from + m.to) / 2 - t.width() / zoom / 2, y: m.at - 16 / zoom } : { x: m.at + 6 / zoom, y: (m.from + m.to) / 2 - 6 / zoom });
    }
    // Mirror visible guides into the DOM ("v:540,h:675") so end-to-end tests can observe the canvas-drawn guides.
    this.publish([...result.guides.map((g) => `${g.orientation}:${Math.round(g.position)}`), ...(result.spacing.length ? ["spacing"] : [])]);
    for (; li < this.lines.length; li++) this.lines[li]!.visible(false);
    for (; ti < this.texts.length; ti++) this.texts[ti]!.visible(false);

    if (readout) {
      this.labelText.text(readout.text);
      this.label.scale({ x: 1 / zoom, y: 1 / zoom });
      this.label.position({
        x: readout.box.x + readout.box.width / 2 - this.label.width() / zoom / 2,
        y: readout.box.y + readout.box.height + 10 / zoom,
      });
      this.label.visible(true);
    } else this.label.visible(false);
    this.layer.batchDraw();
  }

  private publish(items: string[]) {
    const el = this.layer.getStage()?.container();
    if (el) el.dataset.guides = items.join(",");
  }

  clear() {
    this.publish([]);
    for (const l of this.lines) l.visible(false);
    for (const t of this.texts) t.visible(false);
    this.label.visible(false);
    this.layer.batchDraw();
  }

  /** Light outline on the element under the pointer (in its own rotated frame). `dashed` marks locked elements. */
  showHover(el: { id: string; x: number; y: number; width: number; height: number; rotation: number }, dashed: boolean) {
    this.hover.setAttrs({ x: el.x, y: el.y, width: el.width, height: el.height, rotation: el.rotation, dash: dashed ? [6, 4] : [], visible: true });
    const c = this.layer.getStage()?.container();
    if (c) c.dataset.hover = el.id;
    this.layer.batchDraw();
  }

  hideHover() {
    const c = this.layer.getStage()?.container();
    if (c && c.dataset.hover) delete c.dataset.hover;
    if (this.hover.visible()) {
      this.hover.visible(false);
      this.layer.batchDraw();
    }
  }

  showMarquee(box: Box) {
    this.marquee.setAttrs({ ...box, visible: true });
    this.layer.batchDraw();
  }

  hideMarquee() {
    if (this.marquee.visible()) {
      this.marquee.visible(false);
      this.layer.batchDraw();
    }
  }
}
