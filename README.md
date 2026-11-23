# ClipCut Local

**100% free, zero-watermark, offline-first short-form video editor (Web Studio + C++20 CLI).**  
Built for creators cutting Reels, Shorts, and TikToks without paywalls, cloud uploads, or subscription lock-in.

- **Live Web Studio (GitHub Pages ready):** Runs directly in Chromium/Chrome using Web Audio API, Canvas 2D, `MediaRecorder`, and optional local Whisper AI (`WebGPU` / `WASM`).
- **Native C++20 + FFmpeg CLI:** Ultra-fast offline pipeline for 4K / long-form recordings (`cli/clipcut.cpp`).
- **Bilingual UI:** Full Spanish / English switch (`ES` / `EN`).

---

## Features / Funcionalidades

1. **Auto Jump-Cut (Silence Removal / Corte de Silencios)**
   - Configurable dB threshold (`-60 dB` to `-12 dB`), minimum silence duration, and speech padding.
   - Interactive HiDPI audio waveform showing kept speech vs auto-cut dead air.
   - Gapless 8ms audio crossfade on every splice so cuts never click or pop.
   - Live jump-cut preview directly in the browser before exporting.

2. **Social Reframing (Encuadre Vertical)**
   - `9:16` Smart Cover Crop (`1080x1920` or `720x1280`) with horizontal focus slider.
   - `9:16-blur` Blurred backdrop + centered sharp foreground.
   - `1:1` Square & `Original` aspect modes.

3. **Animated Karaoke Captions (Subtítulos Karaoke)**
   - 4 built-in presets: `Hormozi`, `Neon`, `Clean`, `Minimal` (plus `Off`).
   - Three zero-server caption sources:
     - **Local Whisper AI** via Transformers.js (`WebGPU` or single-thread `WASM`, cached locally after first ~45MB load).
     - **Import `.SRT` / `.VTT`** (plus `.SRT` export synced to the cut timeline).
     - **Offline Script Sync** (paste your spoken text for instant word timing with zero downloads).

4. **Instant Demo Mode (Probar Demo)**
   - Click **"Probar Demo" / "Generate Demo Clip"** to synthesize a sample talking-head timeline in seconds and test jump cuts, 9:16 framing, and karaoke captions right away.

---

## Quick Start (Web Studio)

Open locally with any static HTTP server:

```bash
python -m http.server 8090 --directory clipcut
```

Or deploy the repository folder directly to **GitHub Pages** (`Settings -> Pages -> main / (root)` -> `https://juanwar89.github.io/clipcut/`). Zero Node.js or build step required.

---

## Native C++20 CLI Companion (`cli/clipcut.cpp`)

Requires a C++20 compiler (`clang++` / `g++`) and `ffmpeg` / `ffprobe` on `PATH`.

### Compile (Windows / Linux / macOS)

```bash
clang++ -std=c++20 -O2 -Wall -Wextra cli/clipcut.cpp -o cli/clipcut
```

### Self-test

```bash
./cli/clipcut --self-test
```

### Usage Example

```bash
./cli/clipcut \
  --input "raw_talk.mp4" \
  --output "reel_ready.mp4" \
  --threshold-db -36 \
  --min-silence 0.35 \
  --padding 0.08 \
  --aspect 9:16 \
  --srt "captions.srt" \
  --style hormozi
```

---

## Run Automated Tests

```bash
python -m unittest discover -s tests -v
```

---

## License & Support

- MIT License ([LICENSE](LICENSE))
- Built by [Juanwar89](https://github.com/Juanwar89) — if ClipCut saves you editing hours or paid tools, you can support the project on [Ko-fi](https://ko-fi.com/juanwar89).
