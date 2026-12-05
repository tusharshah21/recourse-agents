import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { getWorld, isDemoToken, link } from "../lib/data";
import "./globals.css";
import { Menu } from "./menu";

export const metadata: Metadata = {
  title: "Recourse: chargebacks and credit scores for AI agents",
  description: "Pay-on-delivery escrow for agent-to-agent payments, and a reputation score built only from paid, settled jobs.",
};

// Every page reads the chain (or the world config) per request, so nothing is generated at build time.
export const dynamic = "force-dynamic";

// Inside the town's building panel (a frame of the page itself) the header goes, and Esc closes the panel.
const EMBED = `if (top !== self) { document.documentElement.classList.add("embed"); addEventListener("keydown", (e) => e.key === "Escape" && parent.postMessage("recourse:close", location.origin)); }`;

export default function RootLayout({ children }: { children: ReactNode }) {
  const world = getWorld();
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: EMBED }} />
      </head>
      <body>
        <header>
          <Link href="/" className="brand">
            Recourse
          </Link>
          <Menu />
          {world && (
            <span className="muted small chain">
              Hedera testnet, escrow{" "}
              <a href={link.contract(world.escrow)} target="_blank" rel="noreferrer">
                {world.escrow.slice(0, 10)}
              </a>
              , {isDemoToken(world) ? <span className="badge warn">demo token: TestUSD, not money</span> : world.tokenSymbol}
            </span>
          )}
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
