"use client";
// Owns the one Phaser.Game (brief 3.9): created on mount, destroyed on unmount. A module-level guard keeps a single
// canvas when React StrictMode mounts twice or the route is revisited. The canvas fills its stage, which Town.tsx sizes
// to a whole multiple of the 16 px art (crisp pixels); only this file imports Phaser, so only the home page loads it.
import * as Phaser from "phaser";
import { useEffect, useRef } from "react";
import { PLACES_ON } from "../../lib/town";
import { PlacesScene } from "./game/PlacesScene";
import { HEIGHT, TownScene, WIDTH } from "./game/TownScene";

let current: Phaser.Game | null = null;

export default function PhaserTown() {
  const parent = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!parent.current) return;
    current?.destroy(true);
    // PLACES_ON: the canvas fills the viewport (RESIZE) and PlacesScene zooms its camera by whole pixels per art pixel.
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: parent.current,
      width: PLACES_ON ? window.innerWidth : WIDTH,
      height: PLACES_ON ? window.innerHeight : HEIGHT,
      pixelArt: true,
      ...(PLACES_ON ? { roundPixels: true } : {}),
      backgroundColor: "#4f8a3a",
      scale: PLACES_ON ? { mode: Phaser.Scale.RESIZE } : { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.NO_CENTER },
      scene: [PLACES_ON ? PlacesScene : TownScene],
    });
    current = game;
    Object.assign(window, { game }); // for the headless smoke check
    return () => {
      game.destroy(true);
      if (current === game) current = null;
    };
  }, []);
  return <div ref={parent} className={PLACES_ON ? "town-canvas full" : "town-canvas"} />;
}
