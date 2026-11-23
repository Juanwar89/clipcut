#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

namespace fs = std::filesystem;

namespace clipcut {

struct Segment {
  double origStart = 0.0;
  double origEnd = 0.0;
  double cutStart = 0.0;
  double cutEnd = 0.0;

  double duration() const { return std::max(0.0, origEnd - origStart); }
};

struct WordToken {
  std::string text;
  double origStart = 0.0;
  double origEnd = 0.0;
  double cutStart = 0.0;
  double cutEnd = 0.0;
};

struct AnalysisResult {
  double originalDuration = 0.0;
  double cutDuration = 0.0;
  std::vector<Segment> keepSegments;
  std::vector<std::pair<double, double>> silences;
};

struct Options {
  std::string inputPath;
  std::string outputPath;
  std::string srtPath;
  double thresholdDb = -36.0;
  double minSilenceSec = 0.35;
  double paddingSec = 0.08;
  std::string style = "hormozi";
  std::string aspect = "9:16";
  int wordsPerLine = 3;
  bool dryRun = false;
  bool selfTest = false;
  bool showHelp = false;
};

class TempDirGuard {
 public:
  explicit TempDirGuard(fs::path dir) : dir_(std::move(dir)) {
    fs::create_directories(dir_);
  }
  ~TempDirGuard() {
    std::error_code ec;
    fs::remove_all(dir_, ec);
  }
  TempDirGuard(const TempDirGuard&) = delete;
  TempDirGuard& operator=(const TempDirGuard&) = delete;

  const fs::path& path() const { return dir_; }

 private:
  fs::path dir_;
};

std::string trimCopy(const std::string& s) {
  size_t first = 0;
  while (first < s.size() && std::isspace(static_cast<unsigned char>(s[first]))) {
    ++first;
  }
  size_t last = s.size();
  while (last > first && std::isspace(static_cast<unsigned char>(s[last - 1]))) {
    --last;
  }
  return s.substr(first, last - first);
}

std::string toUpperAscii(std::string s) {
  for (char& ch : s) {
    ch = static_cast<char>(std::toupper(static_cast<unsigned char>(ch)));
  }
  return s;
}

std::string stripHtmlAndAssTags(const std::string& input) {
  std::string out;
  out.reserve(input.size());
  bool inAngle = false;
  bool inBrace = false;
  for (size_t i = 0; i < input.size(); ++i) {
    char c = input[i];
    if (c == '<') {
      inAngle = true;
      continue;
    }
    if (c == '>' && inAngle) {
      inAngle = false;
      continue;
    }
    if (c == '{' && i + 1 < input.size() && input[i + 1] == '\\') {
      inBrace = true;
      continue;
    }
    if (c == '}' && inBrace) {
      inBrace = false;
      continue;
    }
    if (!inAngle && !inBrace) {
      out.push_back(c);
    }
  }
  return trimCopy(out);
}

std::string escapeFfmpegFilterPath(const fs::path& p) {
  std::string raw = p.generic_string();
  std::string escaped;
  escaped.reserve(raw.size() + 8);
  for (char c : raw) {
    if (c == ':') {
      escaped += "\\:";
    } else if (c == '\'') {
      escaped += "\\'";
    } else {
      escaped.push_back(c);
    }
  }
  return escaped;
}

std::string quoteShellArg(const std::string& arg) {
  std::string out = "\"";
  for (char c : arg) {
    if (c == '"') {
      out += "\\\"";
    } else {
      out.push_back(c);
    }
  }
  out.push_back('"');
  return out;
}

AnalysisResult analyzePcm16Mono(const std::vector<int16_t>& samples,
                                int sampleRate,
                                double thresholdDb,
                                double minSilenceSec,
                                double paddingSec) {
  AnalysisResult res;
  if (samples.empty() || sampleRate <= 0) {
    return res;
  }

  const double totalDur = static_cast<double>(samples.size()) / static_cast<double>(sampleRate);
  res.originalDuration = totalDur;

  const size_t samplesPerWin = std::max<size_t>(1, static_cast<size_t>(std::llround(sampleRate * 0.020)));
  const size_t numWins = (samples.size() + samplesPerWin - 1) / samplesPerWin;
  std::vector<uint8_t> winSilent(numWins, 0);

  for (size_t w = 0; w < numWins; ++w) {
    const size_t s = w * samplesPerWin;
    const size_t e = std::min(samples.size(), s + samplesPerWin);
    double sumSq = 0.0;
    for (size_t i = s; i < e; ++i) {
      const double norm = static_cast<double>(samples[i]) / 32768.0;
      sumSq += norm * norm;
    }
    const double rms = std::sqrt(sumSq / static_cast<double>(e - s));
    const double db = (rms > 1e-8) ? std::max(-80.0, 20.0 * std::log10(rms)) : -80.0;
    if (db < thresholdDb) {
      winSilent[w] = 1;
    }
  }

  std::vector<std::pair<double, double>> longSilences;
  size_t runStart = numWins + 1;
  for (size_t w = 0; w <= numWins; ++w) {
    const bool isSil = (w < numWins && winSilent[w] == 1);
    if (isSil && runStart > numWins) {
      runStart = w;
    } else if (!isSil && runStart <= numWins) {
      const double sTime = static_cast<double>(runStart * samplesPerWin) / sampleRate;
      const double eTime = std::min(totalDur, static_cast<double>(w * samplesPerWin) / sampleRate);
      if (eTime - sTime >= std::max(0.05, minSilenceSec)) {
        longSilences.emplace_back(sTime, eTime);
      }
      runStart = numWins + 1;
    }
  }

  std::vector<std::pair<double, double>> rawKeeps;
  double cursor = 0.0;
  for (const auto& sil : longSilences) {
    if (sil.first > cursor) {
      rawKeeps.emplace_back(cursor, sil.first);
    }
    cursor = sil.second;
  }
  if (cursor < totalDur) {
    rawKeeps.emplace_back(cursor, totalDur);
  }

  const double safePad = std::max(0.0, paddingSec);
  std::vector<Segment> merged;
  for (const auto& seg : rawKeeps) {
    const double s = std::max(0.0, seg.first - safePad);
    const double e = std::min(totalDur, seg.second + safePad);
    if (e - s < 0.03) {
      continue;
    }
    if (merged.empty()) {
      merged.push_back(Segment{s, e, 0.0, 0.0});
    } else if (s <= merged.back().origEnd + 0.005) {
      merged.back().origEnd = std::max(merged.back().origEnd, e);
    } else {
      merged.push_back(Segment{s, e, 0.0, 0.0});
    }
  }

  double cutCursor = 0.0;
  for (auto& seg : merged) {
    seg.cutStart = cutCursor;
    seg.cutEnd = cutCursor + seg.duration();
    cutCursor = seg.cutEnd;
  }
  res.keepSegments = std::move(merged);
  res.cutDuration = cutCursor;

  double silCursor = 0.0;
  for (const auto& seg : res.keepSegments) {
    if (seg.origStart > silCursor + 0.001) {
      res.silences.emplace_back(silCursor, seg.origStart);
    }
    silCursor = seg.origEnd;
  }
  if (silCursor < totalDur - 0.001) {
    res.silences.emplace_back(silCursor, totalDur);
  }

  return res;
}

double parseTimestampSec(const std::string& rawToken) {
  std::string token = trimCopy(rawToken);
  for (char& c : token) {
    if (c == ',') c = '.';
  }
  std::vector<std::string> parts;
  std::stringstream ss(token);
  std::string item;
  while (std::getline(ss, item, ':')) {
    parts.push_back(item);
  }
  if (parts.size() < 2 || parts.size() > 3) {
    return -1.0;
  }
  try {
    double hours = 0.0;
    double mins = 0.0;
    double secs = 0.0;
    if (parts.size() == 3) {
      hours = std::stod(parts[0]);
      mins = std::stod(parts[1]);
      secs = std::stod(parts[2]);
    } else {
      mins = std::stod(parts[0]);
      secs = std::stod(parts[1]);
    }
    return hours * 3600.0 + mins * 60.0 + secs;
  } catch (...) {
    return -1.0;
  }
}

std::vector<WordToken> parseSrtOrVttContent(const std::string& raw) {
  std::vector<WordToken> words;
  std::string clean = raw;
  if (clean.size() >= 3 &&
      static_cast<unsigned char>(clean[0]) == 0xEF &&
      static_cast<unsigned char>(clean[1]) == 0xBB &&
      static_cast<unsigned char>(clean[2]) == 0xBF) {
    clean = clean.substr(3);
  }

  std::istringstream stream(clean);
  std::string line;
  std::vector<std::string> block;

  auto flushBlock = [&]() {
    if (block.empty()) return;
    const std::string head = toUpperAscii(block[0]);
    if (head.rfind("WEBVTT", 0) == 0 || head.rfind("NOTE", 0) == 0 || head.rfind("STYLE", 0) == 0) {
      block.clear();
      return;
    }

    int arrowLine = -1;
    for (size_t i = 0; i < std::min<size_t>(2, block.size()); ++i) {
      if (block[i].find("-->") != std::string::npos) {
        arrowLine = static_cast<int>(i);
        break;
      }
    }
    if (arrowLine == -1) {
      block.clear();
      return;
    }

    const std::string& tsLine = block[static_cast<size_t>(arrowLine)];
    const size_t pos = tsLine.find("-->");
    std::istringstream leftSs(tsLine.substr(0, pos));
    std::istringstream rightSs(tsLine.substr(pos + 3));
    std::string leftTok;
    std::string rightTok;
    leftSs >> leftTok;
    rightSs >> rightTok;
    const double startSec = parseTimestampSec(leftTok);
    const double endSec = parseTimestampSec(rightTok);
    if (startSec < 0.0 || endSec <= startSec) {
      block.clear();
      return;
    }

    std::string cueText;
    for (size_t i = static_cast<size_t>(arrowLine + 1); i < block.size(); ++i) {
      if (!cueText.empty()) cueText.push_back(' ');
      cueText += block[i];
    }
    const std::string stripped = stripHtmlAndAssTags(cueText);
    std::istringstream wordSs(stripped);
    std::vector<std::string> tokens;
    std::string tok;
    while (wordSs >> tok) {
      tokens.push_back(tok);
    }

    if (!tokens.empty()) {
      double totalWeight = 0.0;
      std::vector<double> weights;
      weights.reserve(tokens.size());
      for (const auto& t : tokens) {
        double w = static_cast<double>(std::max<size_t>(1, t.size()));
        weights.push_back(w);
        totalWeight += w;
      }
      const double safeEnd = std::max(startSec + 0.08, endSec);
      const double span = safeEnd - startSec;
      double cursor = startSec;
      for (size_t k = 0; k < tokens.size(); ++k) {
        const double share = (weights[k] / totalWeight) * span;
        const double wStart = cursor;
        const double wEnd = (k + 1 == tokens.size()) ? safeEnd : std::min(safeEnd, cursor + share);
        words.push_back(WordToken{tokens[k], wStart, std::max(wStart + 0.04, wEnd), wStart, std::max(wStart + 0.04, wEnd)});
        cursor = wEnd;
      }
    }

    block.clear();
  };

  while (std::getline(stream, line)) {
    if (!line.empty() && line.back() == '\r') {
      line.pop_back();
    }
    const std::string trimmed = trimCopy(line);
    if (trimmed.empty()) {
      flushBlock();
    } else {
      block.push_back(trimmed);
    }
  }
  flushBlock();
  return words;
}

std::vector<WordToken> remapWordsToCutTimeline(const std::vector<WordToken>& origWords,
                                               const std::vector<Segment>& keepSegments) {
  std::vector<WordToken> remapped;
  if (origWords.empty() || keepSegments.empty()) {
    return remapped;
  }

  const double totalCutDur = keepSegments.back().cutEnd;
  for (const auto& item : origWords) {
    const Segment* bestSeg = nullptr;
    double bestOv = 0.0;
    const double mid = (item.origStart + item.origEnd) * 0.5;
    for (const auto& seg : keepSegments) {
      const double ov = std::min(item.origEnd, seg.origEnd) - std::max(item.origStart, seg.origStart);
      if (ov > bestOv) {
        bestOv = ov;
        bestSeg = &seg;
      }
      if (bestOv <= 0.0 && mid >= seg.origStart - 0.16 && mid <= seg.origEnd + 0.16) {
        bestSeg = &seg;
      }
    }
    if (!bestSeg) {
      continue;
    }

    const double clampedStart = std::max(bestSeg->origStart, std::min(bestSeg->origEnd, item.origStart));
    const double clampedEnd = std::max(clampedStart + 0.04, std::min(bestSeg->origEnd, item.origEnd));
    const double cutStart = std::max(0.0, std::min(totalCutDur, bestSeg->cutStart + (clampedStart - bestSeg->origStart)));
    const double cutEnd = std::max(cutStart + 0.06, std::min(totalCutDur, bestSeg->cutStart + (clampedEnd - bestSeg->origStart)));

    WordToken out = item;
    out.cutStart = cutStart;
    out.cutEnd = cutEnd;
    remapped.push_back(std::move(out));
  }
  return remapped;
}

std::string formatAssTime(double seconds) {
  const double safe = std::max(0.0, seconds);
  const long long totalCs = std::llround(safe * 100.0);
  const long long cs = totalCs % 100;
  const long long totalSec = totalCs / 100;
  const long long secs = totalSec % 60;
  const long long totalMin = totalSec / 60;
  const long long mins = totalMin % 60;
  const long long hours = totalMin / 60;
  std::ostringstream oss;
  oss << hours << ':'
      << std::setw(2) << std::setfill('0') << mins << ':'
      << std::setw(2) << std::setfill('0') << secs << '.'
      << std::setw(2) << std::setfill('0') << cs;
  return oss.str();
}

std::string buildAssSubtitles(const std::vector<WordToken>& cutWords,
                              const std::string& styleName,
                              const std::string& aspectMode,
                              int wordsPerLine) {
  int playW = 1080;
  int playH = 1920;
  if (aspectMode == "1:1") {
    playW = 1080;
    playH = 1080;
  } else if (aspectMode == "original") {
    playW = 1280;
    playH = 720;
  }

  const int minDim = std::min(playW, playH);
  const int fontSize = std::max(36, static_cast<int>(std::llround(minDim * 0.072)));
  const int marginV = static_cast<int>(std::llround(playH * 0.18));

  std::string primaryColour = "&H0000E6FF";
  std::string secondaryColour = "&H00FFFFFF";
  std::string backColour = "&HAA000000";
  int borderStyle = 1;
  int outline = 5;
  int shadow = 2;
  bool uppercase = true;

  if (styleName == "neon") {
    primaryColour = "&H00D4F500";
    secondaryColour = "&H00F8FAFC";
    outline = 4;
    shadow = 3;
  } else if (styleName == "clean") {
    primaryColour = "&H00F8BD38";
    secondaryColour = "&H00F8FAFC";
    backColour = "&HCC0B0F19";
    borderStyle = 3;
    outline = 12;
    shadow = 0;
    uppercase = false;
  } else if (styleName == "minimal") {
    primaryColour = "&H0024BFFB";
    secondaryColour = "&H00F1F5F9";
    outline = 3;
    shadow = 1;
    uppercase = false;
  }

  std::ostringstream ass;
  ass << "[Script Info]\n"
      << "ScriptType: v4.00+\n"
      << "PlayResX: " << playW << "\n"
      << "PlayResY: " << playH << "\n"
      << "WrapStyle: 2\n"
      << "ScaledBorderAndShadow: yes\n\n"
      << "[V4+ Styles]\n"
      << "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
      << "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
      << "Style: Default,Arial," << fontSize << "," << primaryColour << "," << secondaryColour
      << ",&H0007090F," << backColour << ",-1,0,0,0,100,100,0,0," << borderStyle << "," << outline << "," << shadow
      << ",2,48,48," << marginV << ",1\n\n"
      << "[Events]\n"
      << "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n";

  const int maxPerLine = std::clamp(wordsPerLine, 1, 8);
  std::vector<WordToken> bucket;

  auto flushLine = [&](double nextStart) {
    if (bucket.empty()) return;
    const double lineStart = bucket.front().cutStart;
    double lineEnd = bucket.back().cutEnd;
    if (nextStart > lineEnd) {
      lineEnd = std::min(nextStart, lineEnd + 0.12);
    } else if (nextStart < 0.0) {
      lineEnd += 0.12;
    }

    ass << "Dialogue: 0," << formatAssTime(lineStart) << "," << formatAssTime(std::max(lineStart + 0.12, lineEnd))
        << ",Default,,0,0,0,,";
    for (size_t i = 0; i < bucket.size(); ++i) {
      const auto& w = bucket[i];
      const long long durCs = std::max<long long>(4, std::llround((w.cutEnd - w.cutStart) * 100.0));
      std::string label = uppercase ? toUpperAscii(w.text) : w.text;
      if (i > 0) ass << " ";
      ass << "{\\k" << durCs << "}" << label;
    }
    ass << "\n";
    bucket.clear();
  };

  for (size_t i = 0; i < cutWords.size(); ++i) {
    const auto& cur = cutWords[i];
    if (!bucket.empty()) {
      const auto& prev = bucket.back();
      const double gap = cur.cutStart - prev.cutEnd;
      const char lastCh = prev.text.empty() ? '\0' : prev.text.back();
      const bool endsSentence = (lastCh == '.' || lastCh == '!' || lastCh == '?');
      if (static_cast<int>(bucket.size()) >= maxPerLine || gap > 0.45 || endsSentence) {
        flushLine(cur.cutStart);
      }
    }
    bucket.push_back(cur);
  }
  flushLine(-1.0);

  return ass.str();
}

std::string buildFilterComplexScript(const std::vector<Segment>& keepSegments,
                                     const std::string& aspectMode,
                                     bool hasAudio,
                                     const fs::path* assPathOrNull) {
  std::ostringstream fc;
  fc << std::fixed << std::setprecision(4);

  for (size_t i = 0; i < keepSegments.size(); ++i) {
    const auto& seg = keepSegments[i];
    fc << "[0:v]trim=start=" << seg.origStart << ":end=" << seg.origEnd
       << ",setpts=PTS-STARTPTS[v" << i << "];";
    if (hasAudio) {
      const double dur = seg.duration();
      const double fade = std::min(0.006, dur * 0.25);
      const double fadeOutStart = std::max(0.0, dur - fade);
      fc << "[0:a]atrim=start=" << seg.origStart << ":end=" << seg.origEnd
         << ",asetpts=PTS-STARTPTS,afade=t=in:d=" << fade
         << ",afade=t=out:st=" << fadeOutStart << ":d=" << fade
         << "[a" << i << "];";
    }
  }

  for (size_t i = 0; i < keepSegments.size(); ++i) {
    fc << "[v" << i << "]";
    if (hasAudio) {
      fc << "[a" << i << "]";
    }
  }
  fc << "concat=n=" << keepSegments.size() << ":v=1:a=" << (hasAudio ? 1 : 0) << "[vc]";
  if (hasAudio) {
    fc << "[ac]";
  }
  fc << ";";

  if (aspectMode == "9:16-blur") {
    fc << "[vc]split[bg][fg];"
       << "[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:2,eq=brightness=-0.12[bgblur];"
       << "[fg]scale=1080:1920:force_original_aspect_ratio=decrease[fgfit];"
       << "[bgblur][fgfit]overlay=(W-w)/2:(H-h)/2,setsar=1[vframed]";
  } else if (aspectMode == "1:1") {
    fc << "[vc]scale=1080:1080:force_original_aspect_ratio=increase,crop=1080:1080,setsar=1[vframed]";
  } else if (aspectMode == "original") {
    fc << "[vc]scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1[vframed]";
  } else {
    fc << "[vc]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1[vframed]";
  }

  if (assPathOrNull != nullptr && !assPathOrNull->empty()) {
    fc << ";[vframed]ass='" << escapeFfmpegFilterPath(*assPathOrNull) << "'[vout]";
  } else {
    fc << ";[vframed]null[vout]";
  }

  return fc.str();
}

void printUsage() {
  std::cout << "ClipCut Local CLI (C++20 + FFmpeg)\n"
            << "Usage:\n"
            << "  clipcut --input <video.mp4> [--output <out.mp4>] [options]\n\n"
            << "Options:\n"
            << "  --input, -i <path>         Input video file\n"
            << "  --output, -o <path>        Output MP4 path (default: <stem>_clipcut.mp4)\n"
            << "  --threshold-db <float>     Silence threshold in dB (default: -36)\n"
            << "  --min-silence <float>      Minimum silence gap in seconds (default: 0.35)\n"
            << "  --padding <float>          Padding around kept speech in seconds (default: 0.08)\n"
            << "  --srt <path>               Optional .srt/.vtt subtitle file to burn\n"
            << "  --style <preset>           hormozi | neon | clean | minimal | off (default: hormozi)\n"
            << "  --aspect <mode>            9:16 | 9:16-blur | 1:1 | original (default: 9:16)\n"
            << "  --words-per-line <int>     Max words per subtitle chunk (default: 3)\n"
            << "  --dry-run                  Analyze & print FFmpeg command without rendering\n"
            << "  --self-test                Run built-in unit checks and exit\n"
            << "  --help, -h                 Show help\n";
}

bool parseArgs(int argc, char* argv[], Options& opts) {
  for (int i = 1; i < argc; ++i) {
    const std::string arg = argv[i];
    auto needVal = [&](const std::string& flag) -> std::string {
      if (i + 1 >= argc) {
        throw std::runtime_error("Missing value for " + flag);
      }
      return argv[++i];
    };

    if (arg == "--help" || arg == "-h") {
      opts.showHelp = true;
    } else if (arg == "--self-test") {
      opts.selfTest = true;
    } else if (arg == "--dry-run") {
      opts.dryRun = true;
    } else if (arg == "--input" || arg == "-i") {
      opts.inputPath = needVal(arg);
    } else if (arg == "--output" || arg == "-o") {
      opts.outputPath = needVal(arg);
    } else if (arg == "--srt") {
      opts.srtPath = needVal(arg);
    } else if (arg == "--threshold-db") {
      opts.thresholdDb = std::stod(needVal(arg));
    } else if (arg == "--min-silence") {
      opts.minSilenceSec = std::stod(needVal(arg));
    } else if (arg == "--padding") {
      opts.paddingSec = std::stod(needVal(arg));
    } else if (arg == "--style") {
      opts.style = needVal(arg);
    } else if (arg == "--aspect") {
      opts.aspect = needVal(arg);
    } else if (arg == "--words-per-line") {
      opts.wordsPerLine = std::stoi(needVal(arg));
    } else {
      throw std::runtime_error("Unknown argument: " + arg);
    }
  }
  return true;
}

int runSelfTest() {
  const int sr = 16000;
  const int totalSamples = sr * 3;
  std::vector<int16_t> pcm(static_cast<size_t>(totalSamples), 0);

  for (int i = static_cast<int>(0.2 * sr); i < static_cast<int>(0.9 * sr); ++i) {
    pcm[static_cast<size_t>(i)] = static_cast<int16_t>(12000.0 * std::sin(2.0 * 3.14159265 * 220.0 * i / sr));
  }
  for (int i = static_cast<int>(1.9 * sr); i < static_cast<int>(2.7 * sr); ++i) {
    pcm[static_cast<size_t>(i)] = static_cast<int16_t>(12000.0 * std::sin(2.0 * 3.14159265 * 220.0 * i / sr));
  }

  const auto analysis = analyzePcm16Mono(pcm, sr, -35.0, 0.35, 0.05);
  if (analysis.keepSegments.size() != 2) {
    std::cerr << "[self-test] expected 2 keepSegments, got " << analysis.keepSegments.size() << "\n";
    return 1;
  }
  if (analysis.cutDuration >= 2.2 || analysis.cutDuration <= 1.2) {
    std::cerr << "[self-test] unexpected cutDuration: " << analysis.cutDuration << "\n";
    return 1;
  }

  const std::string sampleSrt =
      "1\n00:00:00,250 --> 00:00:00,850\nHola ClipCut\n\n"
      "2\n00:00:01,950 --> 00:00:02,650\nCero silencio\n";
  const auto words = parseSrtOrVttContent(sampleSrt);
  if (words.size() != 4) {
    std::cerr << "[self-test] expected 4 parsed words, got " << words.size() << "\n";
    return 1;
  }

  const auto cutWords = remapWordsToCutTimeline(words, analysis.keepSegments);
  if (cutWords.size() != 4) {
    std::cerr << "[self-test] expected 4 remapped words, got " << cutWords.size() << "\n";
    return 1;
  }
  if (cutWords[2].cutStart >= 1.5) {
    std::cerr << "[self-test] remapped second phrase did not compact silence gap: " << cutWords[2].cutStart << "\n";
    return 1;
  }

  const std::string ass = buildAssSubtitles(cutWords, "hormozi", "9:16", 3);
  if (ass.find("{\\k") == std::string::npos || ass.find("PlayResX: 1080") == std::string::npos) {
    std::cerr << "[self-test] ASS output missing expected karaoke tags or PlayResX\n";
    return 1;
  }

  const std::string escaped = escapeFfmpegFilterPath(fs::path("C:\\tmp\\sub's\\test.ass"));
  if (escaped.find("\\:") == std::string::npos || escaped.find("\\'") == std::string::npos) {
    std::cerr << "[self-test] escapeFfmpegFilterPath failed: " << escaped << "\n";
    return 1;
  }

  std::cout << "ClipCut CLI self-test passed (segments=" << analysis.keepSegments.size()
            << ", words=" << cutWords.size() << ", cutDuration=" << std::fixed << std::setprecision(2)
            << analysis.cutDuration << "s).\n";
  return 0;
}

std::string readWholeFile(const fs::path& p) {
  std::ifstream in(p, std::ios::binary);
  if (!in) {
    throw std::runtime_error("Cannot open file: " + p.string());
  }
  std::ostringstream ss;
  ss << in.rdbuf();
  return ss.str();
}

void writeWholeFile(const fs::path& p, const std::string& content) {
  std::ofstream out(p, std::ios::binary | std::ios::trunc);
  if (!out) {
    throw std::runtime_error("Cannot write file: " + p.string());
  }
  out.write(content.data(), static_cast<std::streamsize>(content.size()));
}

}  // namespace clipcut

int main(int argc, char* argv[]) {
  using namespace clipcut;

  Options opts;
  try {
    parseArgs(argc, argv, opts);
  } catch (const std::exception& ex) {
    std::cerr << "Error: " << ex.what() << "\n";
    printUsage();
    return 1;
  }

  if (opts.showHelp) {
    printUsage();
    return 0;
  }

  if (opts.selfTest) {
    return runSelfTest();
  }

  if (opts.inputPath.empty()) {
    std::cerr << "Error: --input <video> is required.\n";
    printUsage();
    return 1;
  }

  const fs::path inPath = fs::absolute(fs::path(opts.inputPath));
  if (!fs::exists(inPath)) {
    std::cerr << "Error: Input file not found: " << inPath.string() << "\n";
    return 1;
  }

  fs::path outPath;
  if (opts.outputPath.empty()) {
    outPath = inPath.parent_path() / (inPath.stem().string() + "_clipcut.mp4");
  } else {
    outPath = fs::absolute(fs::path(opts.outputPath));
  }

  const auto stamp = std::to_string(std::rand()) + "_" + std::to_string(static_cast<long long>(inPath.filename().string().size()));
  TempDirGuard tmpGuard(fs::temp_directory_path() / ("clipcut_cli_" + stamp));
  const fs::path pcmPath = tmpGuard.path() / "audio_16k.s16";

  const std::string extractCmd =
      "ffmpeg -y -v error -i " + quoteShellArg(inPath.string()) +
      " -vn -ac 1 -ar 16000 -f s16le " + quoteShellArg(pcmPath.string());
  const int extractRc = std::system(extractCmd.c_str());

  std::vector<int16_t> samples;
  bool hasAudio = false;
  if (extractRc == 0 && fs::exists(pcmPath)) {
    const auto bytes = fs::file_size(pcmPath);
    if (bytes >= sizeof(int16_t)) {
      samples.resize(static_cast<size_t>(bytes / sizeof(int16_t)));
      std::ifstream pcmIn(pcmPath, std::ios::binary);
      pcmIn.read(reinterpret_cast<char*>(samples.data()), static_cast<std::streamsize>(samples.size() * sizeof(int16_t)));
      hasAudio = !samples.empty();
    }
  }

  AnalysisResult analysis;
  if (hasAudio) {
    analysis = analyzePcm16Mono(samples, 16000, opts.thresholdDb, opts.minSilenceSec, opts.paddingSec);
  }

  if (analysis.keepSegments.empty()) {
    std::cerr << "Warning: No segments exceeded threshold (" << opts.thresholdDb
              << " dB). Fallback requires at least 1 speech segment.\n";
    return 2;
  }

  std::cout << "ClipCut Analysis: original=" << std::fixed << std::setprecision(2) << analysis.originalDuration
            << "s -> cut=" << analysis.cutDuration << "s (segments=" << analysis.keepSegments.size() << ")\n";

  fs::path assPath;
  bool useSubtitles = false;
  if (!opts.srtPath.empty() && opts.style != "off") {
    const fs::path srtFile = fs::absolute(fs::path(opts.srtPath));
    const std::string rawSrt = readWholeFile(srtFile);
    const auto origWords = parseSrtOrVttContent(rawSrt);
    const auto cutWords = remapWordsToCutTimeline(origWords, analysis.keepSegments);
    if (!cutWords.empty()) {
      assPath = tmpGuard.path() / "captions.ass";
      writeWholeFile(assPath, buildAssSubtitles(cutWords, opts.style, opts.aspect, opts.wordsPerLine));
      useSubtitles = true;
    }
  }

  const fs::path fcPath = tmpGuard.path() / "filter_complex.txt";
  const std::string fcContent = buildFilterComplexScript(
      analysis.keepSegments,
      opts.aspect,
      hasAudio,
      useSubtitles ? &assPath : nullptr);

  std::ostringstream renderCmd;
  renderCmd << "ffmpeg -y -v error -i " << quoteShellArg(inPath.string());
  if (fcContent.size() > 6000) {
    writeWholeFile(fcPath, fcContent);
    renderCmd << " -/filter_complex " << quoteShellArg(fcPath.string());
  } else {
    renderCmd << " -filter_complex " << quoteShellArg(fcContent);
  }
  renderCmd << " -map " << quoteShellArg("[vout]");
  if (hasAudio) {
    renderCmd << " -map " << quoteShellArg("[ac]") << " -c:a aac -b:a 192k";
  }
  renderCmd << " -c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p -movflags +faststart "
            << quoteShellArg(outPath.string());

  if (opts.dryRun) {
    std::cout << "[dry-run] Command:\n" << renderCmd.str() << "\n";
    std::cout << "[dry-run] FilterGraph:\n" << fcContent << "\n";
    return 0;
  }

  const int renderRc = std::system(renderCmd.str().c_str());
  if (renderRc != 0) {
    std::cerr << "Error: FFmpeg render exited with code " << renderRc << "\n";
    return renderRc;
  }

  std::cout << "Exported cleanly (zero watermark): " << outPath.string() << "\n";
  return 0;
}
