import { describe, expect, it, vi } from "vitest";
import { PublishClient, PublishClientError } from "@/lib/publishing/client";
import { renderToFit, sendToDesk } from "@/lib/publishing/send";
import type { Project } from "@/lib/document/schema";

const blobOf = (n: number, type = "image/png") => new Blob([new Uint8Array(n)], { type });

describe("renderToFit", () => {
  it("keeps PNG when it fits", async () => {
    const render = vi.fn(async () => blobOf(100));
    expect((await renderToFit(render, 0, 1000)).ext).toBe("png");
    expect(render).toHaveBeenCalledTimes(1);
  });
  it("falls back to JPEG with falling quality", async () => {
    const render = vi.fn(async (_i: number, f: "png" | "jpeg", q: number) => blobOf(f === "png" ? 5000 : q > 0.85 ? 2000 : 500, f === "png" ? "image/png" : "image/jpeg"));
    const out = await renderToFit(render, 0, 1000);
    expect(out.ext).toBe("jpg");
    expect(out.blob.size).toBe(500);
  });
  it("gives up with a clear message when nothing fits", async () => {
    await expect(renderToFit(async () => blobOf(5000), 2, 1000)).rejects.toThrow(/Page 3 is too large/);
  });
});

describe("sendToDesk", () => {
  const project = { id: "abcdefgh-1", name: "Poster" } as Project;
  const channels = [{ id: "ig1", name: "IG", platform: "instagram" }];
  it("uploads each page one at a time, then posts once", async () => {
    const order: string[] = [];
    const client = {
      upload: vi.fn(async (_b: Blob, name: string) => (order.push(`upload ${name}`), { id: name, path: `https://u/${name}` })),
      createPosts: vi.fn(async (input) => (order.push("post"), [{ channelId: "ig1", postId: "p1" }, input && undefined].filter(Boolean) as never)),
    } as unknown as PublishClient;
    const posts = await sendToDesk({ project, pageIndexes: [0, 2], channels, caption: "Hi", mode: "draft" }, { client, render: async () => blobOf(10) });
    expect(order).toEqual(["upload abcdefgh-page-1.png", "upload abcdefgh-page-3.png", "post"]);
    expect(posts).toHaveLength(1);
    expect((client.createPosts as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toMatchObject({ mode: "draft", channels: [{ id: "ig1", platform: "instagram" }], caption: "Hi", images: [{ id: "abcdefgh-page-1.png" }, { id: "abcdefgh-page-3.png" }] });
  });
  it("posts nothing when an upload fails", async () => {
    const client = { upload: vi.fn().mockRejectedValue(new PublishClientError("upstream", "boom")), createPosts: vi.fn() } as unknown as PublishClient;
    await expect(sendToDesk({ project, pageIndexes: [0], channels, caption: "", mode: "draft" }, { client, render: async () => blobOf(10) })).rejects.toThrow("boom");
    expect(client.createPosts).not.toHaveBeenCalled();
  });
});

describe("PublishClient", () => {
  it("maps server errors and offline to friendly errors", async () => {
    const err = new PublishClient((async () => Response.json({ error: "Enter the team passcode.", code: "auth" }, { status: 401 })) as typeof fetch);
    await expect(err.channels()).rejects.toMatchObject({ code: "auth", message: "Enter the team passcode." });
    const off = new PublishClient((async () => { throw new TypeError("fail"); }) as typeof fetch);
    await expect(off.session()).rejects.toMatchObject({ code: "offline" });
  });
  it("only talks to same-origin /api/publish", async () => {
    const urls: string[] = [];
    const c = new PublishClient((async (u: string) => (urls.push(u), Response.json({ channels: [] }))) as unknown as typeof fetch);
    await c.channels();
    expect(urls).toEqual(["/api/publish/channels"]);
  });
});
