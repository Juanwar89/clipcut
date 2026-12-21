import glob
import json
import os
import re
import shutil
import subprocess
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "assets"
INDEX_HTML = ROOT / "index.html"
CLI_CPP = ROOT / "cli" / "clipcut.cpp"


def find_clangxx() -> str | None:
    on_path = shutil.which("clang++")
    if on_path:
        return on_path
    local_app = os.environ.get("LOCALAPPDATA", "")
    if local_app:
        pattern = str(
            Path(local_app)
            / "Microsoft"
            / "WinGet"
            / "Packages"
            / "MartinStorsjo.LLVM-MinGW.UCRT*"
            / "*"
            / "bin"
            / "clang++.exe"
        )
        matches = glob.glob(pattern)
        if matches:
            return matches[0]
    return None


def scan_js_delimiters(source: str) -> list[str]:
    """Validate balanced ()[]{} outside comments, strings, template literals, and regex literals."""
    stack: list[tuple[str, int]] = []
    pairs = {"(": ")", "[": "]", "{": "}"}
    closing = {")": "(", "]": "[", "}": "{"}
    n = len(source)
    i = 0
    line = 1
    in_line_comment = False
    in_block_comment = False
    in_string: str | None = None
    template_expr_depth = 0
    template_stack: list[int] = []
    regex_allowed = True

    while i < n:
        ch = source[i]
        nxt = source[i + 1] if i + 1 < n else ""

        if ch == "\n":
            line += 1
            in_line_comment = False
            i += 1
            continue

        if in_line_comment:
            i += 1
            continue

        if in_block_comment:
            if ch == "*" and nxt == "/":
                in_block_comment = False
                i += 2
                continue
            i += 1
            continue

        if in_string is not None:
            if ch == "\\":
                i += 2
                continue
            if in_string == "`" and ch == "$" and nxt == "{":
                template_stack.append(len(stack))
                stack.append(("{", line))
                in_string = None
                template_expr_depth += 1
                regex_allowed = True
                i += 2
                continue
            if ch == in_string:
                in_string = None
                regex_allowed = False
            i += 1
            continue

        if ch == "/" and nxt == "/":
            in_line_comment = True
            i += 2
            continue
        if ch == "/" and nxt == "*":
            in_block_comment = True
            i += 2
            continue
        if ch in ("'", '"', "`"):
            in_string = ch
            i += 1
            continue

        if ch == "/" and regex_allowed:
            j = i + 1
            in_class = False
            closed_regex = False
            while j < n:
                rc = source[j]
                if rc == "\n":
                    break
                if rc == "\\":
                    j += 2
                    continue
                if rc == "[":
                    in_class = True
                elif rc == "]":
                    in_class = False
                elif rc == "/" and not in_class:
                    closed_regex = True
                    break
                j += 1
            if closed_regex:
                i = j + 1
                while i < n and source[i].isalpha():
                    i += 1
                regex_allowed = False
                continue

        if ch in pairs:
            stack.append((ch, line))
            regex_allowed = True
        elif ch in closing:
            if not stack or stack[-1][0] != closing[ch]:
                return [f"Unmatched '{ch}' at line {line}"]
            stack.pop()
            if ch == "}" and template_expr_depth > 0 and template_stack and len(stack) == template_stack[-1]:
                template_stack.pop()
                template_expr_depth -= 1
                in_string = "`"
            regex_allowed = (ch == "}")
        elif not ch.isspace():
            regex_allowed = ch in (",", ";", ":", "=", "!", "?", "&", "|", "+", "-", "*", "%", "<", ">", "~", "^")

        i += 1

    errors: list[str] = []
    if in_string is not None:
        errors.append(f"Unterminated string literal ({in_string})")
    if in_block_comment:
        errors.append("Unterminated block comment")
    for opener, open_line in stack:
        errors.append(f"Unclosed '{opener}' from line {open_line}")
    return errors


class TestClipCutIntegrityAndPipeline(unittest.TestCase):
    def test_html_has_strict_csp_and_no_inline_code(self) -> None:
        html = INDEX_HTML.read_text(encoding="utf-8")
        csp_match = re.search(
            r'<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"',
            html,
            re.IGNORECASE,
        )
        self.assertIsNotNone(csp_match, "Missing Content-Security-Policy meta tag")
        csp = csp_match.group(1)
        self.assertIn("default-src 'self'", csp)
        self.assertNotIn("'unsafe-inline'", csp)
        self.assertNotIn("localhost", html.lower())

        script_tags = re.findall(r"<script\b([^>]*)>(.*?)</script>", html, re.IGNORECASE | re.DOTALL)
        src_count = 0
        ld_json_count = 0
        for attrs, body in script_tags:
            src_match = re.search(r'src=["\']([^"\']+)["\']', attrs)
            if src_match is not None:
                src_val = src_match.group(1)
                if src_val == "https://gc.zgo.at/count.js":
                    continue
                src_count += 1
                script_path = (ROOT / src_val).resolve()
                self.assertTrue(script_path.is_file(), f"Missing referenced script: {script_path}")
            else:
                self.assertRegex(attrs, r'type=["\']application/ld\+json["\']', f"Forbidden inline script: <script {attrs}>")
                ld_data = json.loads(body.strip())
                self.assertEqual(ld_data.get("@type"), "SoftwareApplication")
                ld_json_count += 1

        self.assertGreaterEqual(src_count, 5)
        self.assertEqual(ld_json_count, 1)

        inline_handlers = re.findall(r"\bon[a-z]+\s*=", html, re.IGNORECASE)
        self.assertEqual(inline_handlers, [], f"Forbidden inline event handlers: {inline_handlers}")
        inline_styles = re.findall(r"\sstyle\s*=", html, re.IGNORECASE)
        self.assertEqual(inline_styles, [], f"Forbidden inline style attributes: {inline_styles}")

    def test_js_security_hygiene_and_balanced_delimiters(self) -> None:
        js_files = sorted(ASSETS_DIR.glob("*.js"))
        self.assertGreaterEqual(len(js_files), 5)
        forbidden = [
            "innerHTML",
            "outerHTML",
            "insertAdjacentHTML",
            "document.write(",
            "eval(",
            "new Function(",
            "localhost",
            "127.0.0.1",
        ]
        for js_path in js_files:
            content = js_path.read_text(encoding="utf-8")
            for token in forbidden:
                self.assertNotIn(token, content, f"Forbidden token '{token}' in {js_path.name}")
            delim_errors = scan_js_delimiters(content)
            self.assertEqual(delim_errors, [], f"Delimiter errors in {js_path.name}: {delim_errors}")

    def test_i18n_keys_match_html(self) -> None:
        html = INDEX_HTML.read_text(encoding="utf-8")
        app_js = (ASSETS_DIR / "app.js").read_text(encoding="utf-8")
        dictionary = app_js.split("const I18N = {", 1)[1].split("\n  };", 1)[0]
        blocks = re.findall(r"^    (\w+): \{\n(.*?)^    \},?$", dictionary, re.MULTILINE | re.DOTALL)
        self.assertCountEqual([lang for lang, _ in blocks], ["es", "en", "pt"])

        catalogs = {}
        for lang, block in blocks:
            entries = re.findall(r"^\s*(\w+):\s*'(.+)',?$", block, re.MULTILINE)
            self.assertEqual(len(entries), len(block.strip().splitlines()), f"Unreadable {lang} entry")
            catalogs[lang] = dict(entries)
            self.assertEqual(len(entries), len(catalogs[lang]), f"Duplicate {lang} key")

        html_keys = set(re.findall(r'data-i18n=["\'](\w+)["\']', html))
        self.assertTrue(html_keys)
        for lang, messages in catalogs.items():
            self.assertEqual(set(messages), set(catalogs["es"]), lang)
            self.assertEqual(html_keys - set(messages), set(), lang)
            for key, value in messages.items():
                self.assertTrue(value.strip(), f"Empty {lang}.{key}")
                self.assertCountEqual(
                    re.findall(r"\{\w+\}", value),
                    re.findall(r"\{\w+\}", catalogs["es"][key]),
                    f"Placeholder mismatch in {lang}.{key}",
                )

    def test_cpp_cli_compiles_cleanly_and_passes_self_test(self) -> None:
        compiler = find_clangxx()
        self.assertIsNotNone(compiler, "clang++ compiler not found on PATH or LLVM-MinGW WinGet folder")

        with tempfile.TemporaryDirectory() as tmp:
            exe_name = "clipcut_test.exe" if os.name == "nt" else "clipcut_test"
            exe_path = Path(tmp) / exe_name
            compile_res = subprocess.run(
                [compiler, "-std=c++20", "-O2", "-Wall", "-Wextra", "-Werror", str(CLI_CPP), "-o", str(exe_path)],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(
                compile_res.returncode,
                0,
                f"clang++ compile failed:\nSTDOUT:\n{compile_res.stdout}\nSTDERR:\n{compile_res.stderr}",
            )

            self_test_res = subprocess.run([str(exe_path), "--self-test"], capture_output=True, text=True, check=False)
            self.assertEqual(self_test_res.returncode, 0, self_test_res.stderr)
            self.assertIn("passed", self_test_res.stdout.lower())

    def test_cpp_cli_end_to_end_ffmpeg_jumpcut_crop_and_subtitles(self) -> None:
        compiler = find_clangxx()
        ffmpeg = shutil.which("ffmpeg")
        ffprobe = shutil.which("ffprobe")
        self.assertIsNotNone(compiler, "clang++ required")
        self.assertIsNotNone(ffmpeg, "ffmpeg required")
        self.assertIsNotNone(ffprobe, "ffprobe required")

        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            exe_path = tmp_dir / ("clipcut_e2e.exe" if os.name == "nt" else "clipcut_e2e")
            subprocess.run(
                [compiler, "-std=c++20", "-O2", "-Wall", "-Wextra", str(CLI_CPP), "-o", str(exe_path)],
                check=True,
                capture_output=True,
                text=True,
            )

            in_mp4 = tmp_dir / "sample_16x9.mp4"
            out_mp4 = tmp_dir / "out_9x16.mp4"
            srt_path = tmp_dir / "subs.srt"

            subprocess.run(
                [
                    ffmpeg,
                    "-y",
                    "-v",
                    "error",
                    "-f",
                    "lavfi",
                    "-i",
                    "color=c=#1e293b:s=1280x720:d=4.0:r=30",
                    "-f",
                    "lavfi",
                    "-i",
                    "aevalsrc=if(between(t\\,0.2\\,1.1)+between(t\\,2.5\\,3.5)\\,0.35*sin(2*PI*440*t)\\,0):d=4.0:s=16000",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "ultrafast",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:a",
                    "aac",
                    "-shortest",
                    str(in_mp4),
                ],
                check=True,
                capture_output=True,
                text=True,
            )

            srt_path.write_text(
                "1\n00:00:00,220 --> 00:00:01,050\nFirst spoken line\n\n"
                "2\n00:00:02,520 --> 00:00:03,450\nSecond spoken line\n",
                encoding="utf-8",
            )

            dry_res = subprocess.run(
                [
                    str(exe_path),
                    "--input",
                    str(in_mp4),
                    "--output",
                    str(out_mp4),
                    "--aspect",
                    "9:16-blur",
                    "--dry-run",
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            self.assertIn("boxblur", dry_res.stdout)

            cli_res = subprocess.run(
                [
                    str(exe_path),
                    "--input",
                    str(in_mp4),
                    "--output",
                    str(out_mp4),
                    "--threshold-db",
                    "-34",
                    "--min-silence",
                    "0.35",
                    "--padding",
                    "0.06",
                    "--srt",
                    str(srt_path),
                    "--style",
                    "hormozi",
                    "--aspect",
                    "9:16",
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(cli_res.returncode, 0, f"CLI stderr:\n{cli_res.stderr}\nSTDOUT:\n{cli_res.stdout}")
            self.assertTrue(out_mp4.is_file(), "Output MP4 was not created")

            probe_res = subprocess.run(
                [
                    ffprobe,
                    "-v",
                    "error",
                    "-show_entries",
                    "stream=codec_type,width,height",
                    "-show_entries",
                    "format=duration",
                    "-of",
                    "json",
                    str(out_mp4),
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            meta = json.loads(probe_res.stdout)
            video_streams = [s for s in meta.get("streams", []) if s.get("codec_type") == "video"]
            audio_streams = [s for s in meta.get("streams", []) if s.get("codec_type") == "audio"]
            self.assertEqual(len(video_streams), 1)
            self.assertEqual(len(audio_streams), 1)
            self.assertEqual(video_streams[0]["width"], 1080)
            self.assertEqual(video_streams[0]["height"], 1920)

            duration = float(meta["format"]["duration"])
            self.assertGreater(duration, 1.5)
            self.assertLess(duration, 2.7)

    def test_seo_assets_and_google_verification(self) -> None:
        html = INDEX_HTML.read_text(encoding="utf-8")
        self.assertIn(
            '<meta name="google-site-verification" content="79R-HK0JteV3Uq7Zjup6ZbTaFUmhCIuaeZkP0Yfn9No">',
            html,
        )
        self.assertRegex(html, r'<meta\s+name="description"\s+content="[^"]{40,}"')
        self.assertIn('<link rel="canonical" href="https://juanwar89.github.io/clipcut/">', html)
        self.assertIn('<meta property="og:image" content="https://juanwar89.github.io/clipcut/assets/og-card.png">', html)
        self.assertTrue((ASSETS_DIR / "favicon.svg").is_file())
        self.assertTrue((ASSETS_DIR / "og-card.png").is_file())

        robots = (ROOT / "robots.txt").read_text(encoding="utf-8")
        self.assertIn("Sitemap: https://juanwar89.github.io/clipcut/sitemap.xml", robots)

        sitemap_xml = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
        tree = ET.fromstring(sitemap_xml)
        locs = [elem.text for elem in tree.iter() if elem.tag.endswith("loc")]
        self.assertIn("https://juanwar89.github.io/clipcut/", locs)


if __name__ == "__main__":
    unittest.main()
