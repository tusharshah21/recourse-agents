"use client";
// Owns the one Phaser.Game (brief 3.9): created on mount, destroyed on unmount. A module-level guard keeps a single
// canvas when React StrictMode mounts twice or the route is revisited. The canvas fills its stage, which Town.tsx sizes
// to a whole multiple of the 16 px art (crisp pixels); only this file imports Phaser, so only the home page loads it.
import * as Phaser from "phaser";
import { useEffect, useRef } from "react";
import { devicePx, PLACES_ON } from "../../lib/town";
import { EventBus } from "./EventBus";
import { PlacesScene } from "./game/PlacesScene";
import { HEIGHT, TownScene, WIDTH } from "./game/TownScene";

let current: Phaser.Game | null = null;

export default function PhaserTown() {
  const parent = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!parent.current) return;
    current?.destroy(true);
    // PLACES_ON: the canvas fills the viewport in device pixels (shown at 1/dpr, so a 125% screen does not stretch
    // it) and PlacesScene zooms its camera by whole device pixels per art pixel.
    const dpr = PLACES_ON ? window.devicePixelRatio || 1 : 1;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: parent.current,
      width: PLACES_ON ? devicePx(window.innerWidth, dpr) : WIDTH,
      height: PLACES_ON ? devicePx(window.innerHeight, dpr) : HEIGHT,
      pixelArt: true,
      ...(PLACES_ON ? { roundPixels: true } : {}),
      backgroundColor: "#4f8a3a",
      scale: PLACES_ON ? { mode: Phaser.Scale.NONE, zoom: 1 / dpr } : { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.NO_CENTER },
      scene: [PLACES_ON ? PlacesScene : TownScene],
    });
    current = game;
    Object.assign(window, { game }); // for the headless smoke check
    // A resize (or a browser zoom, which changes dpr) resizes the canvas; the scene hears RESIZE and refits.
    const fit = () => {
      const d = window.devicePixelRatio || 1;
      game.scale.setZoom(1 / d);
      game.scale.resize(devicePx(window.innerWidth, d), devicePx(window.innerHeight, d));
    };
    if (PLACES_ON) window.addEventListener("resize", fit);
    // The tour freezes the scene where it is (tweens and timers stop) and lets it go on afterwards.
    const offPause = EventBus.on("pause", (p) => (p ? game.scene.pause("town") : game.scene.resume("town")));
    return () => {
      offPause();
      window.removeEventListener("resize", fit);
      game.destroy(true);
      if (current === game) current = null;
    };
  }, []);
  return <div ref={parent} className={PLACES_ON ? "town-canvas full" : "town-canvas"} />;
}
