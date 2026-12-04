import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { demoToken, link, world } from "../lib/data";
import { Refresh } from "./refresh";
import "./globals.css";

export const metadata: Metadata = {
  title: "Recourse: receipts-grounded reputation for AI agents",
  description: "Pay-on-delivery escrow for agent-to-agent payments, and a reputation score built only from settled jobs.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header>
          <strong>Recourse</strong>
          <nav>
            <Link href="/">Agents</Link>
            <Link href="/sybil">Sybil attack</Link>
            <Link href="/feed">Live jobs</Link>
            <Link href="/pnl">Diligence P&amp;L</Link>
            <Link href="/how">How the score works</Link>
          </nav>
          <span className="muted">
            Hedera testnet, escrow{" "}
            <a href={link.contract(world.escrow)} target="_blank" rel="noreferrer">
              {world.escrow.slice(0, 10)}
            </a>
            , {demoToken ? <span className="badge warn">demo token: TestUSD, not money</span> : world.tokenSymbol}
          </span>
          <Refresh seconds={15} />
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
