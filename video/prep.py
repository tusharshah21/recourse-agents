"""Prepare the developer's take for the video, and finish the render. Needs ffmpeg and ffprobe on PATH.

  python prep.py transcribe   input/recourse.mp4 -> input/words.json (faster-whisper base.en, CPU, word timestamps)
  python prep.py take         -> public/takes/take.mp4 (pauses over 1.2 s cut to 0.6 s, levels corrected) and
                                 src/takes.json (section starts found from the script, captions from the spoken words)
  python prep.py finish       out/recourse.mp4 -> out/recourse-final.mp4 (voice at -14 LUFS, 48 kHz), then checks it

Nothing is sped up: the take is only cut in silences, at least 0.3 s away from any word.
"""
import json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "input", "recourse.mp4")
WORDS = os.path.join(HERE, "input", "words.json")
LONG, KEEP = 1.2, 0.3  # pauses longer than LONG keep KEEP on each side
SECTIONS = ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9"]


def run(*args):
    r = subprocess.run(list(args), capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"failed: {' '.join(args)}\n{r.stderr}")
    return r.stdout + r.stderr


def transcribe():
    from faster_whisper import WhisperModel

    model = WhisperModel("base.en", device="cpu", compute_type="int8", cpu_threads=2)
    segs, _ = model.transcribe(SRC, language="en", word_timestamps=True, vad_filter=False, beam_size=5)
    words = [[round(w.start, 3), round(w.end, 3), w.word.strip()] for s in segs for w in s.words]
    json.dump(words, open(WORDS, "w"), indent=0)
    print(f"{len(words)} words; " + " ".join(w for _, _, w in words))


norm = lambda w: re.sub(r"[^a-z0-9]", "", w.lower())


# Where each section starts in this take: its first spoken words, ad-lib lead-ins included (checked against the transcript).
STARTS = ["hi everyone", "ai agents are", "so im presenting", "two buyers hire", "now lets take", "so we might", "we might be thinking any", "so you might", "so records charts"]

# Clear mis-hearings of names and terms in the transcript; every other caption word is as transcribed.
FIXES = [("tishar", "Tushar"), ("the course agent", "Recourse Agents"), ("if ive", "If you've"), ("they profile", "their profile"), ("vouchers", "vouches"),
         ("usdt", "USDC"), ("header or testnet", "Hedera testnet"), ("screw", "escrow"), ("decisions", "Diligence"), ("diligence", "Diligence"),
         ("shadi", "Shady"), ("shadis", "Shady's"), ("a new 12 verified", "a neutral verifier"), ("scores it", "score set"), ("are score", "our score"),
         ("hash scam", "HashScan"), ("it booked", "its books"), ("idra", "Hedera"), ("a dns", "an ENS"), ("take a seller", "check a seller"),
         ("records gets", "Recourse gets"), ("x4 or 2", "x402"), ("name on es ens mother", "named on ENS"),
         ("so records charts packs and credits scores", "So, Recourse: chargebacks and credit scores"), ("recourse", "Recourse")]


def find_starts(words):
    toks = [norm(w) for _, _, w in words]
    starts, pos = [], 0
    for sid, phrase in zip(SECTIONS, STARTS):
        p = phrase.split()
        i = next((i for i in range(pos, len(toks)) if toks[i : i + len(p)] == p), None)
        if i is None:
            sys.exit(f"{sid}: '{phrase}' not found in the transcript")
        starts.append(i)
        pos = i + 1
    return starts


def fix(words):
    """Apply FIXES; a replaced span keeps its first start, last end and trailing punctuation."""
    toks = [norm(w) for _, _, w in words]
    out, i = [], 0
    while i < len(words):
        hit = next(((p.split(), r) for p, r in FIXES if toks[i : i + len(p.split())] == p.split()), None)
        if hit:
            n = len(hit[0])
            punct = re.search(r"[.,?!:]*$", words[i + n - 1][2]).group(0)
            out.append([words[i][0], words[i + n - 1][1], hit[1] + punct])
            i += n
        else:
            out.append(words[i])
            i += 1
    return out


def take():
    words = json.load(open(WORDS))
    out = run("ffmpeg", "-hide_banner", "-i", SRC, "-vn", "-af", f"silencedetect=noise=-40dB:d={LONG}", "-f", "null", "-")
    sil = [(float(a), float(b)) for a, b in re.findall(r"silence_start: ([\d.]+)[\s\S]*?silence_end: ([\d.]+)", out)]
    head, tail = max(0.0, words[0][0] - 0.35), words[-1][1] + 0.4
    cuts = [(a + KEEP, b - KEEP) for a, b in sil if head < a and b < tail]  # acoustic silence (-40 dB); whisper word times run into pauses
    keep, t = [], head
    for a, b in cuts:
        keep.append((t, a))
        t = b
    keep.append((t, tail))

    def edited(x):  # original time -> time in the cut take
        e = 0.0
        for a, b in keep:
            if x <= b:
                return e + max(0.0, x - a)
            e += b - a
        return e

    v = "".join(f"[0:v]trim={a:.3f}:{b:.3f},setpts=PTS-STARTPTS[v{i}];[0:a]atrim={a:.3f}:{b:.3f},asetpts=PTS-STARTPTS[a{i}];" for i, (a, b) in enumerate(keep))
    v += "".join(f"[v{i}][a{i}]" for i in range(len(keep))) + f"concat=n={len(keep)}:v=1:a=1[v][a];[v]eq=gamma=1.15:contrast=1.05:brightness=0.02:saturation=1.06,fps=30[vo]"
    os.makedirs(os.path.join(HERE, "public", "takes"), exist_ok=True)
    dst = os.path.join(HERE, "public", "takes", "take.mp4")
    run("ffmpeg", "-v", "error", "-y", "-i", SRC, "-filter_complex", v, "-map", "[vo]", "-map", "[a]", "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-pix_fmt", "yuv420p",
        "-g", "30", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", dst)
    total = float(json.loads(run("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", dst))["format"]["duration"])

    st = find_starts(words)
    ew = fix([[round(edited(s), 3), round(edited(e), 3), w] for s, e, w in words])
    fst = [len(fix(words[:i])) for i in st]  # section starts in the fixed word list
    bounds = [0.0] + [round(max(ew[i - 1][1], ew[i][0] - 0.25), 3) for i in fst[1:]] + [round(total, 3)]
    sections = {sid: [bounds[k], bounds[k + 1]] for k, sid in enumerate(SECTIONS)}

    cues, cur = [], []
    for k, w in enumerate(ew):  # captions: break at a sentence end, a pause, ~44 characters or a section start
        cur.append(w)
        nxt = ew[k + 1] if k + 1 < len(ew) else None
        text = " ".join(x[2] for x in cur)
        if not nxt or re.search(r"[.?!]$", w[2]) or nxt[0] - w[1] > 0.45 or len(text) > 44 or (k + 1) in fst:
            end = w[1] + (min(0.6, nxt[0] - w[1]) if nxt else 0.6)
            cues.append({"text": text, "start": cur[0][0], "end": round(end, 3)})
            cur = []
    json.dump({"seconds": round(total, 3), "sections": sections, "cues": cues, "words": ew}, open(os.path.join(HERE, "src", "takes.json"), "w"), indent=0)

    print(f"take {total:.2f} s (from {head:.2f} to {tail:.2f} of the recording; {len(cuts)} pauses shortened, {sum(b - a for a, b in cuts):.2f} s of silence removed)")
    print("section  start    end      length  (edited take)   | recording   | first words")
    for k, sid in enumerate(SECTIONS):
        a, b = sections[sid]
        i = st[k]
        print(f"{sid:7}  {a:7.2f}  {b:7.2f}  {b - a:6.2f}                  | {words[i][0]:7.2f}     | {' '.join(x[2] for x in words[i : i + 6])}")


def finish():
    src, dst = os.path.join(HERE, "out", "recourse.mp4"), os.path.join(HERE, "out", "recourse-final.mp4")
    stats = run("ffmpeg", "-hide_banner", "-i", src, "-af", "loudnorm=I=-14:TP=-1:LRA=11:print_format=json", "-f", "null", "-")
    m = json.loads(stats[stats.rindex("{") : stats.rindex("}") + 1])
    af = f"loudnorm=I=-14:TP=-1:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true,aresample=48000"
    run("ffmpeg", "-v", "error", "-y", "-i", src, "-c:v", "copy", "-af", af, "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", dst)
    info = json.loads(run("ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate", "-of", "json", dst))
    check = run("ffmpeg", "-hide_banner", "-i", dst, "-af", "loudnorm=print_format=json", "-f", "null", "-")
    lufs = json.loads(check[check.rindex("{") : check.rindex("}") + 1])["input_i"]
    dur = float(info["format"]["duration"])
    v = next(s for s in info["streams"] if s["codec_type"] == "video")
    a = next((s for s in info["streams"] if s["codec_type"] == "audio"), None)
    print(f"{dst}\n  length {int(dur // 60)}:{dur % 60:05.2f} ({'OK' if 120 <= dur <= 240 else 'OUTSIDE 2:00 to 4:00'})")
    print(f"  video {v['codec_name']} {v['width']}x{v['height']} at {v['r_frame_rate']} fps")
    print(f"  audio {a['codec_name'] if a else 'none'} {a['sample_rate'] if a else ''} Hz, {lufs} LUFS")


{"transcribe": transcribe, "take": take, "finish": finish}[sys.argv[1]]()
