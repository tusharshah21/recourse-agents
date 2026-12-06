# Demo video

A Remotion project that cuts the submission video from the developer's face-cam takes and real screen captures of the dashboard. It is not part of the pnpm workspace, CI or the deployed app. The script is [docs/VIDEO_SCRIPT.md](../docs/VIDEO_SCRIPT.md); its sections and lines are in `src/script.ts`.

Media stays out of git: `public/capture/` (the screen captures, with their timings in `src/capture.json`), `input/` (the takes as recorded), `public/takes/` (the takes after `prep.py`) and `out/`.

```sh
npm install
python prep.py takes        # input/S1.mp4 .. S9.mp4 (+ optional .wav) -> public/takes/ and src/takes.json
npx remotion studio         # preview
npx remotion render Recourse out/recourse.mp4 --codec=h264 --crf=18
python prep.py finish       # out/recourse-final.mp4 at -14 LUFS, 48 kHz, and a length/format check
```

Each section lasts as long as its take (the script's estimate until the take exists). The screen footage is never sped up: it is cut when the take is shorter and holds still frames at key moments when the take is longer. On WSL, Chrome needs `libnss3` and `libnspr4`.
