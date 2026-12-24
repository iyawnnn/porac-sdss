"use client";

import { useEffect, useTransition } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

// Admin page-level boundary, parity with the six app/(citizen)/**/error.tsx
// files. Deliberately not a wrapper around CitizenErrorState: that component
// hard-codes a citizen-facing secondary link, is scoped under a citizen
// feature folder. This only catches page-level throws within app/admin/**; a
// throw from app/admin/layout.tsx itself is caught by the root app/error.tsx
// instead, since error.js doesn't wrap the layout.js above it in the same
// segment.
//
// Secondary action is /admin/login rather than the previous /admin
// (dashboard): if the API is genuinely unreachable, /admin would just call
// getAdminSessionFromApi() again in the admin layout and throw right back
// into this same boundary — /admin/login is a different destination, and
// gives an admin whose session got into a bad state a clean way to
// re-authenticate.
//
// error.message is intentionally never shown here. In development Next
// forwards the original Error's message; in production it forwards only
// `digest` — no message field at all (verified against a production build:
// the RSC payload for a Server Component throw serializes as
// `{"digest":"..."}` with no `message` key). Since api-client.ts's
// distinguishable "network error reaching" text is exactly the kind of
// Server Component error message production strips, a message-derived
// "unreachable vs. errored" distinction would only ever appear in dev and
// silently vanish in prod — worse than not having it. One honest,
// environment-independent message instead.
export default function AdminError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  const [isPending, startTransition] = useTransition();

  // error.digest is the one thing production still hands us reliably — log
  // it so a report of "the page broke" can be matched to the corresponding
  // server-side stack trace (search server logs for this digest).
  useEffect(() => {
    console.error("[AdminError]", error.digest ? `digest=${error.digest}` : "(no digest)", error);
  }, [error]);

  return (
    <section
      aria-labelledby="admin-error-title"
      className="mx-auto flex min-h-[60vh] w-full max-w-md flex-col items-center justify-center gap-4 px-4 py-10 text-center"
    >
      <AlertTriangle aria-hidden="true" className="size-5 text-destructive" />
      <div role="alert">
        <h1 className="text-xl font-semibold tracking-tight" id="admin-error-title">Couldn&apos;t load this page</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Something went wrong reaching the server. Please try again in a moment.
        </p>
        {error.digest && <p className="mt-2 font-mono text-xs text-muted-foreground">Reference: {error.digest}</p>}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button className="max-md:h-10" disabled={isPending} onClick={() => startTransition(() => unstable_retry())}>
          {isPending ? "Retrying…" : "Try Again"}
        </Button>
        <Button asChild className="max-md:h-10" variant="outline">
          <Link href="/admin/login">Staff Sign In</Link>
        </Button>
      </div>
    </section>
  );
}
