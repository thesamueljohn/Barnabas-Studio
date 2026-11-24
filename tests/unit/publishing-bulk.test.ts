import { describe, expect, it, vi } from "vitest";
import { PublishClientError, type PublishClient } from "@/lib/publishing/client";
import { buildCaption, maxVariations, planBulk, requestBudget, sendBulk, type BulkSendItem } from "@/lib/publishing/bulk";

const png = () => new Blob([new Uint8Array(10)], { type: "image/png" });
const ch = [{ id: "ig1", platform: "instagram" }];
const items: BulkSendItem[] = [1, 2, 3].map((row) => ({ row, label: "", caption: `c${row}` }));

describe("bulk planning", () => {
  it("counts Postiz requests and how many variations fit an hour", () => {
    expect(requestBudget(5, 1)).toBe(10);
    expect(requestBudget(4, 3)).toBe(16);
    expect(maxVariations(1)).toBe(14);
    expect(maxVariations(3)).toBe(7);
    expect(maxVariations(1, 100)).toBe(49); // a self-hosted fork with a higher limit
  });
  it("joins the row caption and shared text", () => {
    expect(buildCaption("  Hello ", " #tbc ")).toBe("Hello\n\n#tbc");
    expect(buildCaption("", "#tbc")).toBe("#tbc");
    expect(buildCaption("x".repeat(6000), "").length).toBe(5000);
  });
  it("spaces scheduled posts evenly and leaves drafts without a time", () => {
    const rows = [1, 2, 3].map((row) => ({ row, label: "", caption: "c" }));
    const start = Date.UTC(2030, 0, 1, 9);
    const s = planBulk({ rows, suffix: "", mode: "schedule", startAt: start, everyMinutes: 90 });
    expect(s.map((i) => i.scheduledAt)).toEqual(["2030-01-01T09:00:00.000Z", "2030-01-01T10:30:00.000Z", "2030-01-01T12:00:00.000Z"]);
    expect(planBulk({ rows, suffix: "", mode: "draft" }).every((i) => i.scheduledAt === undefined)).toBe(true);
  });
});

describe("sendBulk", () => {
  const mk = (createPosts: PublishClient["createPosts"]) => ({ upload: vi.fn(async (_b: Blob, name: string) => ({ id: name, path: `https://u/${name}` })), createPosts }) as unknown as PublishClient;
  const base = { render: async () => png(), pagesEach: 2, channels: ch, mode: "draft" as const };

  it("makes one post per variation with one upload per page", async () => {
    const client = mk(vi.fn(async () => [{ channelId: "ig1", postId: "p" }]));
    const { outcomes, stopped } = await sendBulk(items, { ...base, client });
    expect(stopped).toBeNull();
    expect(outcomes.every((o) => o.ok)).toBe(true);
    expect(client.upload).toHaveBeenCalledTimes(6);
    expect(client.createPosts).toHaveBeenCalledTimes(3);
  });
  it("records a failed variation and carries on", async () => {
    let n = 0;
    const client = mk(vi.fn(async () => (++n === 2 ? Promise.reject(new PublishClientError("invalid", "bad")) : [{ channelId: "ig1", postId: "p" }])));
    const { outcomes } = await sendBulk(items, { ...base, client });
    expect(outcomes.map((o) => o.ok)).toEqual([true, false, true]);
    expect(outcomes[1]!.error).toBe("bad");
  });
  it("stops at the rate limit instead of failing everything after it", async () => {
    const client = mk(vi.fn().mockResolvedValueOnce([{ channelId: "ig1", postId: "p" }]).mockRejectedValueOnce(new PublishClientError("rate-limit", "slow down")));
    const { outcomes, stopped } = await sendBulk(items, { ...base, client });
    expect(stopped).toBe("rate-limit");
    expect(outcomes).toHaveLength(2);
    expect(client.createPosts).toHaveBeenCalledTimes(2);
  });
  it("stops when cancelled, before sending the next variation", async () => {
    const ctl = new AbortController();
    const client = mk(vi.fn(async () => (ctl.abort(), [{ channelId: "ig1", postId: "p" }])));
    const { outcomes, stopped } = await sendBulk(items, { ...base, client, signal: ctl.signal });
    expect(stopped).toBe("cancelled");
    expect(outcomes).toHaveLength(1);
  });
});
