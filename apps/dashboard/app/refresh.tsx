"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-renders the server components every few seconds, so new chain events show up without a reload. */
export function Refresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return <span className="muted small">refreshes every {seconds} s</span>;
}
