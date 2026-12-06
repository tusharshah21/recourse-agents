# Demo video

A Remotion project that cuts the submission video from the developer's face-cam takes and real screen captures of the dashboard. It is not part of the pnpm workspace, CI or the deployed app. The script is [docs/VIDEO_SCRIPT.md](../docs/VIDEO_SCRIPT.md); its sections and lines are in `src/script.ts`.

Media stays out of git: `public/capture/` (the screen captures, with their timings in `src/capture.json`), `input/` (the take as recorded, one continuous file `recourse.mp4`, and its transcript), `public/takes/` (the take after `prep.py`) and `out/`.

```sh
npm install
python prep.py transcribe   # input/recourse.mp4 -> input/words.json (faster-whisper, word timestamps)
python prep.py take         # -> public/takes/take.mp4 (long pauses shortened, levels) and src/takes.json
npx remotion studio         # preview
npx remotion render Recourse out/recourse.mp4 --codec=h264 --crf=18
python prep.py finish       # out/recourse-final.mp4 at -14 LUFS, 48 kHz, and a length/format check
```

Each section lasts as long as the developer speaks it: the section starts are the first spoken words of each section in the take (`STARTS` in `prep.py`), and the captions are the transcribed words, with clear mis-hearings of names corrected (`FIXES`). The screen footage is never sped up: it is cut when the take is shorter and holds still frames at key moments when the take is longer. On WSL, Chrome needs `libnss3` and `libnspr4`.
