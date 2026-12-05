"use client";
// The "Under the hood" menu: a native <details> dropdown that closes again once a page is picked.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const PAGES = [
  ["/agents", "Agents"],
  ["/sybil", "Sybil attack"],
  ["/feed", "Live jobs"],
  ["/pnl", "Diligence P&L"],
  ["/how", "How the score works"],
] as const;

export function Menu() {
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [path]);
  return (
    <details className="menu" ref={ref}>
      <summary>Under the hood</summary>
      <nav>
        {PAGES.map(([href, label]) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
    </details>
  );
}
