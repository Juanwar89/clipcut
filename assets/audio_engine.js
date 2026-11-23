(function (globalScope) {
  'use strict';

  const DEFAULT_WINDOW_MS = 20;
  const MIN_DB = -80;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function formatTime(seconds) {
    const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
    const mins = Math.floor(safe / 60);
    const secs = safe - mins * 60;
    const secWhole = Math.floor(secs);
    const tenths = Math.floor((secs - secWhole) * 10);
    const mm = String(mins).padStart(2, '0');
    const ss = String(secWhole).padStart(2, '0');
    return mm + ':' + ss + '.' + String(tenths);
  }

  function computeChannelChannels(audioBuffer) {
    const channels = [];
    for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
      channels.push(audioBuffer.getChannelData(c));
    }
    return channels;
  }

  function computeWindowRmsDb(channels, startSample, endSample) {
    const count = endSample - startSample;
    if (count <= 0 || channels.length === 0) {
      return { rms: 0, peak: 0, db: MIN_DB };
    }
    let sumSq = 0;
    let peak = 0;
    const numCh = channels.length;
    for (let i = startSample; i < endSample; i++) {
      let mono = 0;
      for (let c = 0; c < numCh; c++) {
        mono += channels[c][i];
      }
      mono /= numCh;
      const absVal = Math.abs(mono);
      if (absVal > peak) {
        peak = absVal;
      }
      sumSq += mono * mono;
    }
    const rms = Math.sqrt(sumSq / count);
    const db = rms > 1e-8 ? Math.max(MIN_DB, 20 * Math.log10(rms)) : MIN_DB;
    return { rms, peak, db };
  }

  function downsampleWaveform(channels, totalSamples, binsCount) {
    const targetBins = Math.max(120, Math.min(1200, binsCount || 720));
    const peaks = new Float32Array(targetBins);
    const dbBins = new Float32Array(targetBins);
    if (totalSamples <= 0 || channels.length === 0) {
      dbBins.fill(MIN_DB);
      return { peaks, dbBins };
    }
    const step = totalSamples / targetBins;
    for (let b = 0; b < targetBins; b++) {
      const s = Math.floor(b * step);
      const e = Math.min(totalSamples, Math.max(s + 1, Math.floor((b + 1) * step)));
      const { peak, db } = computeWindowRmsDb(channels, s, e);
      peaks[b] = clamp(peak, 0, 1);
      dbBins[b] = db;
    }
    return { peaks, dbBins };
  }

  function analyzeSilences(audioBuffer, opts) {
    if (!audioBuffer || audioBuffer.length === 0 || audioBuffer.sampleRate <= 0) {
      return {
        originalDuration: 0,
        cutDuration: 0,
        savedSec: 0,
        savedPercent: 0,
        thresholdDb: -36,
        keepSegments: [],
        silences: [],
        peaks: new Float32Array(0),
        dbBins: new Float32Array(0)
      };
    }

    const options = opts || {};
    const thresholdDb = Number.isFinite(options.thresholdDb) ? options.thresholdDb : -36;
    const minSilenceSec = Math.max(0.05, Number.isFinite(options.minSilenceSec) ? options.minSilenceSec : 0.35);
    const paddingSec = Math.max(0, Number.isFinite(options.paddingSec) ? options.paddingSec : 0.08);
    const windowMs = Math.max(5, Number.isFinite(options.windowMs) ? options.windowMs : DEFAULT_WINDOW_MS);

    const sampleRate = audioBuffer.sampleRate;
    const totalSamples = audioBuffer.length;
    const originalDuration = totalSamples / sampleRate;
    const channels = computeChannelChannels(audioBuffer);
    const samplesPerWin = Math.max(1, Math.round((sampleRate * windowMs) / 1000));
    const numWins = Math.ceil(totalSamples / samplesPerWin);

    const winSilent = new Uint8Array(numWins);
    for (let w = 0; w < numWins; w++) {
      const startSample = w * samplesPerWin;
      const endSample = Math.min(totalSamples, startSample + samplesPerWin);
      const { db } = computeWindowRmsDb(channels, startSample, endSample);
      if (db < thresholdDb) {
        winSilent[w] = 1;
      }
    }

    const longSilences = [];
    let runStartWin = -1;
    for (let w = 0; w <= numWins; w++) {
      const isSilent = w < numWins && winSilent[w] === 1;
      if (isSilent && runStartWin === -1) {
        runStartWin = w;
      } else if (!isSilent && runStartWin !== -1) {
        const sTime = (runStartWin * samplesPerWin) / sampleRate;
        const eTime = Math.min(originalDuration, (w * samplesPerWin) / sampleRate);
        if (eTime - sTime >= minSilenceSec) {
          longSilences.push({ start: sTime, end: eTime });
        }
        runStartWin = -1;
      }
    }

    const rawKeeps = [];
    let cursor = 0;
    for (let i = 0; i < longSilences.length; i++) {
      const sil = longSilences[i];
      if (sil.start > cursor) {
        rawKeeps.push({ start: cursor, end: sil.start });
      }
      cursor = sil.end;
    }
    if (cursor < originalDuration) {
      rawKeeps.push({ start: cursor, end: originalDuration });
    }

    const padded = rawKeeps
      .map(function (seg) {
        return {
          start: Math.max(0, seg.start - paddingSec),
          end: Math.min(originalDuration, seg.end + paddingSec)
        };
      })
      .filter(function (seg) {
        return seg.end - seg.start >= 0.03;
      });

    const merged = [];
    for (let i = 0; i < padded.length; i++) {
      const seg = padded[i];
      if (merged.length === 0) {
        merged.push({ origStart: seg.start, origEnd: seg.end });
      } else {
        const prev = merged[merged.length - 1];
        if (seg.start <= prev.origEnd + 0.005) {
          prev.origEnd = Math.max(prev.origEnd, seg.end);
        } else {
          merged.push({ origStart: seg.start, origEnd: seg.end });
        }
      }
    }

    let cutCursor = 0;
    const keepSegments = merged.map(function (seg, idx) {
      const duration = Math.max(0, seg.origEnd - seg.origStart);
      const item = {
        index: idx,
        origStart: seg.origStart,
        origEnd: seg.origEnd,
        cutStart: cutCursor,
        cutEnd: cutCursor + duration,
        duration: duration
      };
      cutCursor += duration;
      return item;
    });

    const finalSilences = [];
    let silCursor = 0;
    for (let i = 0; i < keepSegments.length; i++) {
      const seg = keepSegments[i];
      if (seg.origStart > silCursor + 0.001) {
        finalSilences.push({ start: silCursor, end: seg.origStart });
      }
      silCursor = seg.origEnd;
    }
    if (silCursor < originalDuration - 0.001) {
      finalSilences.push({ start: silCursor, end: originalDuration });
    }

    const cutDuration = cutCursor;
    const savedSec = Math.max(0, originalDuration - cutDuration);
    const savedPercent = originalDuration > 0 ? Math.round((savedSec / originalDuration) * 100) : 0;
    const wave = downsampleWaveform(channels, totalSamples, 720);

    return {
      originalDuration: originalDuration,
      cutDuration: cutDuration,
      savedSec: savedSec,
      savedPercent: savedPercent,
      thresholdDb: thresholdDb,
      keepSegments: keepSegments,
      silences: finalSilences,
      peaks: wave.peaks,
      dbBins: wave.dbBins
    };
  }

  function buildSplicedAudioBuffer(audioCtx, srcBuffer, keepSegments, fadeSec) {
    if (!audioCtx || !srcBuffer || !Array.isArray(keepSegments) || keepSegments.length === 0) {
      return null;
    }
    const sampleRate = srcBuffer.sampleRate;
    const numChannels = srcBuffer.numberOfChannels;
    const crossfade = Number.isFinite(fadeSec) ? Math.max(0, fadeSec) : 0.008;

    const slices = [];
    let totalFrames = 0;
    for (let i = 0; i < keepSegments.length; i++) {
      const seg = keepSegments[i];
      const startSample = clamp(Math.round(seg.origStart * sampleRate), 0, srcBuffer.length);
      const endSample = clamp(Math.round(seg.origEnd * sampleRate), startSample, srcBuffer.length);
      const len = endSample - startSample;
      if (len > 0) {
        slices.push({ startSample: startSample, len: len });
        totalFrames += len;
      }
    }

    if (totalFrames === 0) {
      return null;
    }

    const outBuffer = audioCtx.createBuffer(numChannels, totalFrames, sampleRate);
    const maxFadeSamples = Math.round(crossfade * sampleRate);

    for (let ch = 0; ch < numChannels; ch++) {
      const src = srcBuffer.getChannelData(ch);
      const dst = outBuffer.getChannelData(ch);
      let writeOffset = 0;

      for (let i = 0; i < slices.length; i++) {
        const sl = slices[i];
        const fadeLen = Math.min(maxFadeSamples, Math.floor(sl.len / 4));
        for (let k = 0; k < sl.len; k++) {
          let gain = 1;
          if (fadeLen > 0) {
            if (k < fadeLen) {
              gain = k / fadeLen;
            } else if (k >= sl.len - fadeLen) {
              gain = (sl.len - 1 - k) / fadeLen;
            }
          }
          dst[writeOffset + k] = src[sl.startSample + k] * gain;
        }
        writeOffset += sl.len;
      }
    }

    return outBuffer;
  }

  function linearResampleMono(audioBuffer, targetRate) {
    const srcRate = audioBuffer.sampleRate;
    const srcLen = audioBuffer.length;
    const channels = computeChannelChannels(audioBuffer);
    const numCh = channels.length;
    const outLen = Math.max(1, Math.round((srcLen * targetRate) / srcRate));
    const out = new Float32Array(outLen);
    if (srcLen === 0 || numCh === 0) {
      return out;
    }
    const ratio = srcRate / targetRate;
    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const next = Math.min(srcLen - 1, idx + 1);
      const frac = pos - idx;
      let s0 = 0;
      let s1 = 0;
      for (let c = 0; c < numCh; c++) {
        s0 += channels[c][idx];
        s1 += channels[c][next];
      }
      out[i] = ((s0 + (s1 - s0) * frac) / numCh);
    }
    return out;
  }

  async function resampleTo16kMono(audioBuffer) {
    if (!audioBuffer || audioBuffer.length === 0) {
      return new Float32Array(0);
    }
    const targetRate = 16000;
    if (audioBuffer.sampleRate === targetRate && audioBuffer.numberOfChannels === 1) {
      return new Float32Array(audioBuffer.getChannelData(0));
    }
    const OfflineCtx = globalScope.OfflineAudioContext || globalScope.webkitOfflineAudioContext;
    if (OfflineCtx) {
      try {
        const frameCount = Math.max(1, Math.ceil(audioBuffer.duration * targetRate));
        const offline = new OfflineCtx(1, frameCount, targetRate);
        const source = offline.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(offline.destination);
        source.start(0);
        const rendered = await offline.startRendering();
        return new Float32Array(rendered.getChannelData(0));
      } catch (_err) {
        return linearResampleMono(audioBuffer, targetRate);
      }
    }
    return linearResampleMono(audioBuffer, targetRate);
  }

  function mapOriginalToCutTime(tOrig, keepSegments) {
    if (!Array.isArray(keepSegments) || keepSegments.length === 0) {
      return 0;
    }
    for (let i = 0; i < keepSegments.length; i++) {
      const seg = keepSegments[i];
      if (tOrig <= seg.origStart) {
        return seg.cutStart;
      }
      if (tOrig <= seg.origEnd) {
        return seg.cutStart + (tOrig - seg.origStart);
      }
    }
    return keepSegments[keepSegments.length - 1].cutEnd;
  }

  function mapCutToOriginalTime(tCut, keepSegments) {
    if (!Array.isArray(keepSegments) || keepSegments.length === 0) {
      return 0;
    }
    if (tCut <= 0) {
      return keepSegments[0].origStart;
    }
    for (let i = 0; i < keepSegments.length; i++) {
      const seg = keepSegments[i];
      if (tCut <= seg.cutEnd) {
        return seg.origStart + Math.max(0, tCut - seg.cutStart);
      }
    }
    return keepSegments[keepSegments.length - 1].origEnd;
  }

  function isTimeKept(tOrig, keepSegments) {
    if (!Array.isArray(keepSegments)) {
      return true;
    }
    for (let i = 0; i < keepSegments.length; i++) {
      const seg = keepSegments[i];
      if (tOrig >= seg.origStart && tOrig <= seg.origEnd) {
        return true;
      }
    }
    return false;
  }

  function drawWaveform(canvas, analysis, playheadOrigSec, thresholdDb) {
    if (!canvas) {
      return;
    }
    const dpr = Math.min(2, globalScope.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(300, Math.round(rect.width || canvas.clientWidth || 720));
    const cssH = Math.max(88, Math.round(rect.height || canvas.clientHeight || 128));
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }
    ctx.save();
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, cssW, cssH);

    if (!analysis || !analysis.peaks || analysis.peaks.length === 0 || analysis.originalDuration <= 0) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, cssH / 2);
      ctx.lineTo(cssW, cssH / 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const dur = analysis.originalDuration;
    const midY = cssH / 2;

    const silences = analysis.silences || [];
    for (let i = 0; i < silences.length; i++) {
      const sil = silences[i];
      const x1 = (sil.start / dur) * cssW;
      const x2 = (sil.end / dur) * cssW;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
      ctx.fillRect(x1, 0, Math.max(1, x2 - x1), cssH);
    }

    const thrDb = Number.isFinite(thresholdDb) ? thresholdDb : analysis.thresholdDb;
    const thrAmp = Math.pow(10, thrDb / 20);
    const visualScale = Math.pow(thrAmp, 0.55) * (cssH * 0.44);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY - visualScale);
    ctx.lineTo(cssW, midY - visualScale);
    ctx.moveTo(0, midY + visualScale);
    ctx.lineTo(cssW, midY + visualScale);
    ctx.stroke();
    ctx.setLineDash([]);

    const peaks = analysis.peaks;
    const n = peaks.length;
    const barStep = cssW / n;
    const barW = Math.max(1, barStep * 0.72);
    const keepSegments = analysis.keepSegments || [];

    for (let i = 0; i < n; i++) {
      const t = ((i + 0.5) / n) * dur;
      const kept = isTimeKept(t, keepSegments);
      const norm = Math.pow(clamp(peaks[i], 0, 1), 0.55);
      const barH = Math.max(2, norm * cssH * 0.86);
      const x = i * barStep;
      const y = midY - barH / 2;

      ctx.fillStyle = kept ? '#38bdf8' : 'rgba(148, 163, 184, 0.35)';
      ctx.fillRect(x, y, barW, barH);
    }

    if (Number.isFinite(playheadOrigSec) && playheadOrigSec >= 0) {
      const px = clamp((playheadOrigSec / dur) * cssW, 0, cssW);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, cssH);
      ctx.stroke();
    }

    ctx.restore();
  }

  globalScope.ClipCutAudio = {
    analyzeSilences: analyzeSilences,
    buildSplicedAudioBuffer: buildSplicedAudioBuffer,
    resampleTo16kMono: resampleTo16kMono,
    mapOriginalToCutTime: mapOriginalToCutTime,
    mapCutToOriginalTime: mapCutToOriginalTime,
    drawWaveform: drawWaveform,
    formatTime: formatTime
  };
})(globalThis);
