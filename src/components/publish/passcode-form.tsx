"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function PasscodeForm({ busy, error, onSubmit }: { busy: boolean; error: string | null; onSubmit: (passcode: string) => void }) {
  const [passcode, setPasscode] = useState("");
  return (
    <form
      className="grid gap-2"
      data-testid="publish-signin"
      onSubmit={(e) => {
        e.preventDefault();
        if (passcode) onSubmit(passcode);
      }}
    >
      <label htmlFor="publish-passcode" className="text-sm font-medium">
        Team passcode
      </label>
      <p className="text-xs text-muted-foreground">Ask whoever runs the Publishing Desk. It only unlocks this tool; it isn’t a social media password.</p>
      <div className="flex gap-2">
        <Input id="publish-passcode" type="password" autoComplete="current-password" value={passcode} onChange={(e) => setPasscode(e.target.value)} aria-invalid={error ? true : undefined} />
        <Button type="submit" disabled={busy || !passcode}>
          <Lock /> Unlock
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

export function NotConfigured() {
  return (
    <p role="status" data-testid="publish-not-configured" className="rounded-lg border p-3 text-sm text-muted-foreground">
      The Publishing Desk isn’t set up on this server yet. Whoever hosts Barnabas Studio needs to set <code className="rounded bg-muted px-1">POSTIZ_API_URL</code>, <code className="rounded bg-muted px-1">POSTIZ_API_KEY</code> and <code className="rounded bg-muted px-1">PUBLISH_TEAM_PASSCODE</code> (see the README). Your designs and exports work as normal without it.
    </p>
  );
}
