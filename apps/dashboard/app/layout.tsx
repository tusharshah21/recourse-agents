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

export default function RootLayout({ children }: { children: ReactNode }) {
  const world = getWorld();
  return (
    <html lang="en">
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
