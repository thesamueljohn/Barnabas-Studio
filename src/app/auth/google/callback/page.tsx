import { Suspense } from "react";
import { GoogleCallback } from "@/components/sync/google-callback";

export default function GoogleCallbackPage() {
  return (
    <Suspense fallback={null}>
      <GoogleCallback />
    </Suspense>
  );
}
