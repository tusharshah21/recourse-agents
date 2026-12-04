"use client";
// Owns the one Phaser.Game (brief 3.9): created on mount, destroyed on unmount. A module-level guard keeps a single
// canvas when React StrictMode mounts twice or the route is revisited.
import * as Phaser from "phaser";
import { useEffect, useRef } from "react";
import { HEIGHT, TownScene, WIDTH } from "./game/TownScene";

let current: Phaser.Game | null = null;

export default function PhaserTown() {
  const parent = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!parent.current) return;
    current?.destroy(true);
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: parent.current,
      width: WIDTH,
      height: HEIGHT,
      pixelArt: true,
      backgroundColor: "#4f8a3a",
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_HORIZONTALLY },
      scene: [TownScene],
    });
    current = game;
    Object.assign(window, { game }); // for the headless smoke check
    return () => {
      game.destroy(true);
      if (current === game) current = null;
    };
  }, []);
  return <div ref={parent} className="town-canvas" />;
}
