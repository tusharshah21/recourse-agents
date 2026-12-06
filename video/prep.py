"""Prepare the developer's takes for the video, and finish the rendered file. Needs ffmpeg and ffprobe on PATH.

  python prep.py takes     input/S1.mp4 .. S9.mp4 (+ optional S1.wav .. S9.wav from a separate mic)
                           -> public/takes/S1.mp4 .. and src/takes.json (each section's length = its take)
  python prep.py finish    out/recourse.mp4 -> out/recourse-final.mp4 (voice at -14 LUFS, 48 kHz), then checks it

A take is trimmed to its speech plus 0.3 s each side; a clap at the start (a short loud burst before the first
words) is cut. With a .wav, the clap lines the mic up with the camera audio and the .wav becomes the sound.
"""
import array, json, math, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
RATE = 16000  # analysis sample rate
WIN = 0.02  # analysis window, seconds
PAD = 0.3


def run(*args, capture=False):
    r = subprocess.run(list(args), capture_output=True, text=not capture, check=False)
    if r.returncode:
        sys.exit(f"failed: {' '.join(args)}\n{r.stderr if not capture else r.stderr.decode(errors='replace')}")
    return r.stdout


def pcm(path, start=0.0, seconds=None):
    """Mono 16 kHz samples of a file's audio."""
    lim = ["-t", str(seconds)] if seconds else []
    raw = run("ffmpeg", "-v", "error", "-ss", str(start), *lim, "-i", path, "-vn", "-ac", "1", "-ar", str(RATE), "-f", "s16le", "-", capture=True)
    a = array.array("h")
    a.frombytes(raw[: len(raw) // 2 * 2])
    return a


def envelope(s):
    n = int(RATE * WIN)
    out = []
    for i in range(0, len(s) - n, n):
        w = s[i : i + n]
        rms = math.sqrt(sum(v * v for v in w) / n) or 1
        out.append(20 * math.log10(rms / 32768))
    return out


def clap_time(path):
    """The loudest instant in the first 6 s: the clap."""
    s = pcm(path, 0, 6)
    i = max(range(len(s)), key=lambda k: abs(s[k]))
    return i / RATE


def speech(env):
    """(start, end) seconds of the speech: windows above the noise floor + 15 dB, gaps under 0.35 s bridged, a clap dropped."""
    floor = sorted(env)[len(env) // 10]
    thr = max(floor + 15, -50)
    regs = []
    for i, db in enumerate(env):
        if db <= thr:
            continue
        if regs and i - regs[-1][1] <= 0.35 / WIN:
            regs[-1][1] = i
        else:
            regs.append([i, i])
    regs = [(a * WIN, (b + 1) * WIN) for a, b in regs]
    while len(regs) > 1 and regs[0][1] - regs[0][0] < 0.3 and regs[0][0] < 4 and regs[1][0] - regs[0][1] > 0.4:
        regs.pop(0)  # the clap
    if not regs:
        sys.exit("no speech found")
    return regs[0][0], regs[-1][1]


def takes():
    os.makedirs(os.path.join(HERE, "public", "takes"), exist_ok=True)
    out = {}
    for n in range(1, 10):
        sid = f"S{n}"
        mp4, wav = os.path.join(HERE, "input", f"{sid}.mp4"), os.path.join(HERE, "input", f"{sid}.wav")
        if not os.path.exists(mp4):
            print(f"{sid}: no input/{sid}.mp4, the script's estimate stays")
            continue
        offset = 0.0
        audio = mp4
        if os.path.exists(wav):
            offset = clap_time(wav) - clap_time(mp4)  # wav time = camera time + offset
            audio = wav
        base = max(0.0, offset)  # analyse the audio from camera time base - offset
        a, b = (t + base - offset for t in speech(envelope(pcm(audio, base))))
        start, end = max(0.0, a - PAD), b + PAD
        dur = end - start
        dst = os.path.join(HERE, "public", "takes", f"{sid}.mp4")
        args = ["ffmpeg", "-v", "error", "-y", "-ss", f"{start:.3f}", "-t", f"{dur:.3f}", "-i", mp4]
        if audio is wav:
            args += ["-ss", f"{max(0.0, start + offset):.3f}", "-t", f"{dur:.3f}", "-i", wav, "-map", "0:v:0", "-map", "1:a:0"]
        else:
            args += ["-map", "0:v:0", "-map", "0:a:0"]
        args += ["-vf", "fps=30,scale=-2:1080", "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p",
                 "-af", "loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000", "-ar", "48000", "-ac", "2", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", dst]
        run(*args)
        frames = int(run("ffprobe", "-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", dst).strip().strip(","))
        out[sid] = {"seconds": round(frames / 30, 3)}
        print(f"{sid}: speech {a:.2f} to {b:.2f} s of the {'mic' if audio is wav else 'camera'} audio{f' (clap offset {offset:+.3f} s)' if audio is wav else ''}; take {out[sid]['seconds']} s")
    json.dump(out, open(os.path.join(HERE, "src", "takes.json"), "w"), indent=1)
    total = sum(v["seconds"] for v in out.values())
    print(f"src/takes.json: {len(out)} takes, {total:.1f} s of takes")


def finish():
    src, dst = os.path.join(HERE, "out", "recourse.mp4"), os.path.join(HERE, "out", "recourse-final.mp4")
    stats = subprocess.run(["ffmpeg", "-hide_banner", "-i", src, "-af", "loudnorm=I=-14:TP=-1:LRA=11:print_format=json", "-f", "null", "-"], capture_output=True, text=True).stderr
    m = json.loads(stats[stats.rindex("{") : stats.rindex("}") + 1])
    af =f"loudnorm=I=-14:TP=-1:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true,aresample=48000"
    run("ffmpeg", "-v", "error", "-y", "-i", src, "-c:v", "copy", "-af", af, "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", dst)
    info = json.loads(run("ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate", "-of", "json", dst))
    check = subprocess.run(["ffmpeg", "-hide_banner", "-i", dst, "-af", "loudnorm=print_format=json", "-f", "null", "-"], capture_output=True, text=True).stderr
    lufs = json.loads(check[check.rindex("{") : check.rindex("}") + 1])["input_i"]
    dur = float(info["format"]["duration"])
    v = next(s for s in info["streams"] if s["codec_type"] == "video")
    a = next((s for s in info["streams"] if s["codec_type"] == "audio"), None)
    print(f"{dst}\n  length {int(dur // 60)}:{dur % 60:05.2f} ({'OK' if 120 <= dur <= 240 else 'OUTSIDE 2:00 to 4:00'})")
    print(f"  video {v['codec_name']} {v['width']}x{v['height']} at {v['r_frame_rate']} fps")
    print(f"  audio {a['codec_name'] if a else 'none'} {a['sample_rate'] if a else ''} Hz, {lufs} LUFS")


{"takes": takes, "finish": finish}[sys.argv[1] if len(sys.argv) > 1 else "takes"]()
