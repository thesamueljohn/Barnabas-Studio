// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { sanitizeSvg, svgIntrinsicSize, SvgSanitizeError } from "@/lib/assets/sanitizeSvg";
import { sniffFontFormat, sniffImageType } from "@/lib/assets/sniff";

const bytes = (...n: number[]) => new Uint8Array(n);
const text = (s: string) => new TextEncoder().encode(s);

describe("sniffImageType", () => {
  it("recognises PNG, JPEG, WebP and SVG by content", () => {
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe("image/png");
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffImageType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
    expect(sniffImageType(text('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe("image/svg+xml");
    expect(sniffImageType(text("  <svg/>"))).toBe("image/svg+xml");
  });

  it("rejects GIF, HTML and garbage regardless of extension", () => {
    expect(sniffImageType(text("GIF89a......"))).toBeNull();
    expect(sniffImageType(text("<html><svg></svg></html>"))).toBeNull();
    expect(sniffImageType(bytes(1, 2, 3))).toBeNull();
  });
});

describe("sniffFontFormat", () => {
  it("recognises font containers", () => {
    expect(sniffFontFormat(bytes(0, 1, 0, 0))).toBe("ttf");
    expect(sniffFontFormat(text("OTTO"))).toBe("otf");
    expect(sniffFontFormat(text("wOFF"))).toBe("woff");
    expect(sniffFontFormat(text("wOF2"))).toBe("woff2");
    expect(sniffFontFormat(text("%PDF"))).toBeNull();
  });
});

describe("sanitizeSvg", () => {
  const wrap = (inner: string, attrs = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50" ${attrs}>${inner}</svg>`;

  it("removes scripts, event handlers, foreignObject and javascript: links", () => {
    const out = sanitizeSvg(
      wrap(
        `<script>alert(1)</script><foreignObject><div/></foreignObject>
         <rect width="10" height="10" onclick="evil()" onload="x()"/>
         <a href="javascript:alert(1)"><circle r="5"/></a>`,
      ),
    );
    expect(out).not.toMatch(/script|foreignObject|onclick|onload|javascript:/i);
    expect(out).toContain("<rect");
    expect(out).toContain("<circle");
  });

  it("drops external references but keeps local fragments and data images", () => {
    const out = sanitizeSvg(
      wrap(`<use href="#a"/><image href="https://evil.example/x.png"/><image href="data:image/png;base64,AAAA"/>`),
    );
    expect(out).toContain('href="#a"');
    expect(out).not.toContain("evil.example");
    expect(out).toContain("data:image/png;base64,AAAA");
  });

  it("neutralises external url() and @import in styles", () => {
    const out = sanitizeSvg(wrap(`<style>@import url(https://evil.example/a.css); .a{fill:url(https://evil.example/x)}</style><rect style="fill:url(#g);background:url(http://evil.example)"/>`));
    expect(out).not.toContain("evil.example");
    expect(out).toContain("url(#g)");
  });

  it("rejects non-SVG and malformed input", () => {
    expect(() => sanitizeSvg("<html></html>")).toThrow(SvgSanitizeError);
    expect(() => sanitizeSvg("<svg><unclosed></svg>")).toThrow(SvgSanitizeError);
  });

  it("reads intrinsic size from width/height or viewBox", () => {
    expect(svgIntrinsicSize(wrap("", 'width="200" height="100"').replace('viewBox="0 0 100 50"', ""))).toEqual({ width: 200, height: 100 });
    expect(svgIntrinsicSize(wrap(""))).toEqual({ width: 100, height: 50 });
    expect(svgIntrinsicSize("<svg xmlns='http://www.w3.org/2000/svg'/>")).toBeNull();
  });
});
