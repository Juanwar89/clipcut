(function (globalScope) {
  'use strict';

  function parseTimestampToken(raw) {
    if (!raw) {
      return NaN;
    }
    const clean = raw.trim().replace(',', '.');
    const parts = clean.split(':');
    if (parts.length < 2 || parts.length > 3) {
      return NaN;
    }
    let hours = 0;
    let mins = 0;
    let secs = 0;
    if (parts.length === 3) {
      hours = Number(parts[0]);
      mins = Number(parts[1]);
      secs = Number(parts[2]);
    } else {
      mins = Number(parts[0]);
      secs = Number(parts[1]);
    }
    if (!Number.isFinite(hours) || !Number.isFinite(mins) || !Number.isFinite(secs)) {
      return NaN;
    }
    return hours * 3600 + mins * 60 + secs;
  }

  function stripMarkupTags(text) {
    return String(text || '')
      .replace(/\{\\[^}]*\}/g, '')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function distributeCueWords(text, startSec, endSec) {
    const clean = stripMarkupTags(text);
    if (!clean) {
      return [];
    }
    const tokens = clean.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      return [];
    }
    const safeEnd = Math.max(startSec + 0.08, endSec);
    const totalDur = safeEnd - startSec;
    const weights = tokens.map(function (tok) {
      return Math.max(1, tok.replace(/[^\p{L}\p{N}]/gu, '').length);
    });
    const totalWeight = weights.reduce(function (acc, val) {
      return acc + val;
    }, 0);

    const words = [];
    let cursor = startSec;
    for (let i = 0; i < tokens.length; i++) {
      const share = (weights[i] / totalWeight) * totalDur;
      const wStart = cursor;
      const wEnd = i === tokens.length - 1 ? safeEnd : Math.min(safeEnd, cursor + share);
      words.push({
        word: tokens[i],
        origStart: wStart,
        origEnd: Math.max(wStart + 0.04, wEnd)
      });
      cursor = wEnd;
    }
    return words;
  }

  function parseSrtOrVtt(rawText) {
    if (!rawText || typeof rawText !== 'string') {
      return [];
    }
    const normalized = rawText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const blocks = normalized.split(/\n{2,}/);
    const allWords = [];

    for (let i = 0; i < blocks.length; i++) {
      const lines = blocks[i].split('\n').map(function (line) {
        return line.trim();
      }).filter(Boolean);

      if (lines.length === 0) {
        continue;
      }
      const head = lines[0].toUpperCase();
      if (head.startsWith('WEBVTT') || head.startsWith('NOTE') || head.startsWith('STYLE') || head.startsWith('REGION')) {
        continue;
      }

      let timeLineIdx = -1;
      for (let j = 0; j < Math.min(2, lines.length); j++) {
        if (lines[j].indexOf('-->') !== -1) {
          timeLineIdx = j;
          break;
        }
      }
      if (timeLineIdx === -1) {
        continue;
      }

      const timeLine = lines[timeLineIdx];
      const arrowIdx = timeLine.indexOf('-->');
      const leftToken = timeLine.slice(0, arrowIdx).trim().split(/\s+/)[0];
      const rightToken = timeLine.slice(arrowIdx + 3).trim().split(/\s+/)[0];
      const startSec = parseTimestampToken(leftToken);
      const endSec = parseTimestampToken(rightToken);
      if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) {
        continue;
      }

      const cueText = lines.slice(timeLineIdx + 1).join(' ');
      const words = distributeCueWords(cueText, startSec, endSec);
      for (let k = 0; k < words.length; k++) {
        allWords.push(words[k]);
      }
    }

    return allWords;
  }

  function syncScriptToSegments(scriptText, keepSegments) {
    if (!scriptText || !Array.isArray(keepSegments) || keepSegments.length === 0) {
      return [];
    }
    const tokens = String(scriptText).trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      return [];
    }

    const totalCutDur = keepSegments[keepSegments.length - 1].cutEnd;
    if (!Number.isFinite(totalCutDur) || totalCutDur <= 0) {
      return [];
    }

    const weights = tokens.map(function (tok) {
      const base = Math.max(1, tok.replace(/[^\p{L}\p{N}]/gu, '').length);
      const punctPause = /[.!?]$/.test(tok) ? 1.8 : (/[,;:]$/.test(tok) ? 0.9 : 0);
      return base + punctPause;
    });
    const totalWeight = weights.reduce(function (acc, val) {
      return acc + val;
    }, 0);

    const mapCutToOrig = globalScope.ClipCutAudio && globalScope.ClipCutAudio.mapCutToOriginalTime
      ? globalScope.ClipCutAudio.mapCutToOriginalTime
      : function (t) { return t; };

    const result = [];
    let cutCursor = 0;
    for (let i = 0; i < tokens.length; i++) {
      const span = (weights[i] / totalWeight) * totalCutDur;
      const cutStart = cutCursor;
      const cutEnd = i === tokens.length - 1 ? totalCutDur : Math.min(totalCutDur, cutCursor + span);
      const origStart = mapCutToOrig(cutStart, keepSegments);
      const origEnd = Math.max(origStart + 0.04, mapCutToOrig(cutEnd, keepSegments));
      result.push({
        word: tokens[i],
        origStart: origStart,
        origEnd: origEnd,
        cutStart: cutStart,
        cutEnd: Math.max(cutStart + 0.05, cutEnd)
      });
      cutCursor = cutEnd;
    }
    return result;
  }

  function findOverlapSegment(wStart, wEnd, keepSegments) {
    let bestSeg = null;
    let bestOverlap = 0;
    const mid = (wStart + wEnd) / 2;

    for (let i = 0; i < keepSegments.length; i++) {
      const seg = keepSegments[i];
      const ov = Math.min(wEnd, seg.origEnd) - Math.max(wStart, seg.origStart);
      if (ov > bestOverlap) {
        bestOverlap = ov;
        bestSeg = seg;
      }
      if (bestOverlap <= 0 && mid >= seg.origStart - 0.16 && mid <= seg.origEnd + 0.16) {
        bestSeg = seg;
      }
    }
    return { seg: bestSeg, overlap: bestOverlap };
  }

  function remapWordsToCutTimeline(origWords, keepSegments) {
    if (!Array.isArray(origWords) || origWords.length === 0) {
      return [];
    }
    if (!Array.isArray(keepSegments) || keepSegments.length === 0) {
      return [];
    }

    const totalCutDur = keepSegments[keepSegments.length - 1].cutEnd;
    const remapped = [];

    for (let i = 0; i < origWords.length; i++) {
      const item = origWords[i];
      const text = String(item.word || item.text || '').trim();
      if (!text) {
        continue;
      }
      const wStart = Number.isFinite(item.origStart) ? item.origStart : item.start;
      const wEnd = Number.isFinite(item.origEnd) ? item.origEnd : Math.max(wStart + 0.12, item.end || wStart + 0.12);
      if (!Number.isFinite(wStart) || !Number.isFinite(wEnd)) {
        continue;
      }

      const match = findOverlapSegment(wStart, wEnd, keepSegments);
      if (!match.seg) {
        continue;
      }
      const seg = match.seg;
      const clampedStart = Math.max(seg.origStart, Math.min(seg.origEnd, wStart));
      const clampedEnd = Math.max(clampedStart + 0.04, Math.min(seg.origEnd, wEnd));
      const cutStart = Math.max(0, Math.min(totalCutDur, seg.cutStart + (clampedStart - seg.origStart)));
      const cutEnd = Math.max(cutStart + 0.06, Math.min(totalCutDur, seg.cutStart + (clampedEnd - seg.origStart)));

      remapped.push({
        word: text,
        origStart: wStart,
        origEnd: wEnd,
        cutStart: cutStart,
        cutEnd: cutEnd
      });
    }

    return remapped;
  }

  function groupWordsIntoLines(cutWords, wordsPerLine) {
    if (!Array.isArray(cutWords) || cutWords.length === 0) {
      return [];
    }
    const maxWords = Math.max(1, Math.min(8, Number.isFinite(wordsPerLine) ? wordsPerLine : 3));
    const lines = [];
    let bucket = [];

    function flushBucket(nextWordStart) {
      if (bucket.length === 0) {
        return;
      }
      const lastWord = bucket[bucket.length - 1];
      let endTime = lastWord.cutEnd;
      if (Number.isFinite(nextWordStart) && nextWordStart > endTime) {
        endTime = Math.min(nextWordStart, endTime + 0.14);
      } else if (!Number.isFinite(nextWordStart)) {
        endTime += 0.12;
      }
      lines.push({
        start: bucket[0].cutStart,
        end: Math.max(bucket[0].cutStart + 0.12, endTime),
        words: bucket.slice(),
        text: bucket.map(function (w) { return w.word; }).join(' ')
      });
      bucket = [];
    }

    for (let i = 0; i < cutWords.length; i++) {
      const current = cutWords[i];
      if (bucket.length > 0) {
        const prev = bucket[bucket.length - 1];
        const gap = current.cutStart - prev.cutEnd;
        const endsSentence = /[.!?]$/.test(prev.word);
        if (bucket.length >= maxWords || gap > 0.45 || endsSentence) {
          flushBucket(current.cutStart);
        }
      }
      bucket.push(current);
    }
    flushBucket(NaN);

    return lines;
  }

  function formatSrtTime(seconds) {
    const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    const totalMs = Math.round(safe * 1000);
    const ms = totalMs % 1000;
    const totalSec = Math.floor(totalMs / 1000);
    const secs = totalSec % 60;
    const totalMin = Math.floor(totalSec / 60);
    const mins = totalMin % 60;
    const hours = Math.floor(totalMin / 60);
    return (
      String(hours).padStart(2, '0') + ':' +
      String(mins).padStart(2, '0') + ':' +
      String(secs).padStart(2, '0') + ',' +
      String(ms).padStart(3, '0')
    );
  }

  function exportSrt(cutWords, wordsPerLine) {
    const lines = groupWordsIntoLines(cutWords, wordsPerLine || 3);
    if (lines.length === 0) {
      return '';
    }
    const chunks = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      chunks.push(
        String(i + 1) + '\n' +
        formatSrtTime(line.start) + ' --> ' + formatSrtTime(line.end) + '\n' +
        line.text
      );
    }
    return chunks.join('\n\n') + '\n';
  }

  function drawRoundedRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  function wrapWordsToRows(ctx, words, uppercase, maxRowWidth, spaceWidth) {
    const rows = [];
    let currentRow = [];
    let rowWidth = 0;

    for (let i = 0; i < words.length; i++) {
      const item = words[i];
      const label = uppercase ? item.word.toUpperCase() : item.word;
      const measured = ctx.measureText(label).width;
      const gap = currentRow.length > 0 ? spaceWidth : 0;
      if (currentRow.length > 0 && rowWidth + gap + measured > maxRowWidth && rows.length < 1) {
        rows.push({ items: currentRow, width: rowWidth });
        currentRow = [{ item: item, label: label, width: measured }];
        rowWidth = measured;
      } else {
        currentRow.push({ item: item, label: label, width: measured });
        rowWidth += gap + measured;
      }
    }
    if (currentRow.length > 0) {
      rows.push({ items: currentRow, width: rowWidth });
    }
    return rows;
  }

  function renderCaptionOnCanvas(ctx, w, h, lines, cutTime, styleOpts) {
    if (!ctx || !Array.isArray(lines) || lines.length === 0) {
      return;
    }
    const opts = styleOpts || {};
    const preset = opts.preset || 'hormozi';
    if (preset === 'off') {
      return;
    }

    let activeLine = null;
    for (let i = 0; i < lines.length; i++) {
      if (cutTime >= lines[i].start && cutTime <= lines[i].end) {
        activeLine = lines[i];
        break;
      }
    }
    if (!activeLine || !activeLine.words || activeLine.words.length === 0) {
      return;
    }

    const baseScale = Number.isFinite(opts.fontScale) ? opts.fontScale : 1;
    const yRatio = Number.isFinite(opts.yRatio) ? opts.yRatio : 0.76;
    const minDim = Math.min(w, h);
    const fontSize = Math.round(Math.max(22, minDim * 0.068 * baseScale));
    const uppercase = typeof opts.uppercase === 'boolean'
      ? opts.uppercase
      : (preset === 'hormozi' || preset === 'neon');

    const popElapsed = Math.max(0, cutTime - activeLine.start);
    const popScale = popElapsed < 0.08 ? 0.92 + (popElapsed / 0.08) * 0.08 : 1;

    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    const fontFamily = '"Montserrat", "Inter", "Segoe UI", system-ui, -apple-system, sans-serif';
    const fontWeight = preset === 'hormozi' ? '900' : (preset === 'minimal' ? '700' : '800');
    ctx.font = fontWeight + ' ' + fontSize + 'px ' + fontFamily;

    const spaceWidth = ctx.measureText(' ').width * 1.1;
    const maxRowWidth = w * 0.86;
    const rows = wrapWordsToRows(ctx, activeLine.words, uppercase, maxRowWidth, spaceWidth);
    const lineHeight = fontSize * 1.26;
    const totalBlockHeight = rows.length * lineHeight;
    const anchorCenterY = h * yRatio;
    const topY = anchorCenterY - totalBlockHeight / 2 + lineHeight / 2;

    if (preset === 'clean') {
      const maxWidth = rows.reduce(function (m, r) { return Math.max(m, r.width); }, 0);
      const padX = fontSize * 0.55;
      const padY = fontSize * 0.34;
      const boxW = Math.min(w * 0.94, maxWidth + padX * 2);
      const boxH = totalBlockHeight + padY * 2;
      ctx.fillStyle = 'rgba(11, 15, 25, 0.84)';
      drawRoundedRect(ctx, w / 2 - boxW / 2, anchorCenterY - boxH / 2, boxW, boxH, fontSize * 0.35);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = Math.max(1.5, fontSize * 0.04);
      ctx.stroke();
    }

    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      const rowY = topY + r * lineHeight;
      let cursorX = w / 2 - row.width / 2;

      for (let k = 0; k < row.items.length; k++) {
        const entry = row.items[k];
        const word = entry.item;
        const isActive = cutTime >= word.cutStart && cutTime <= word.cutEnd;
        const wordCenterX = cursorX + entry.width / 2;

        ctx.save();
        ctx.translate(wordCenterX, rowY);
        const wordScale = popScale * (isActive && preset === 'hormozi' ? 1.1 : (isActive && preset === 'neon' ? 1.06 : 1));
        ctx.scale(wordScale, wordScale);
        ctx.translate(-entry.width / 2, 0);

        if (preset === 'hormozi') {
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(5, fontSize * 0.22);
          ctx.strokeStyle = '#07090f';
          ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
          ctx.shadowBlur = fontSize * 0.16;
          ctx.shadowOffsetY = fontSize * 0.08;
          ctx.strokeText(entry.label, 0, 0);
          ctx.shadowColor = 'transparent';
          ctx.fillStyle = isActive ? '#ffe600' : '#ffffff';
          ctx.fillText(entry.label, 0, 0);
        } else if (preset === 'neon') {
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(3, fontSize * 0.14);
          ctx.strokeStyle = '#050814';
          ctx.strokeText(entry.label, 0, 0);
          ctx.shadowColor = isActive ? '#00f5d4' : '#38bdf8';
          ctx.shadowBlur = isActive ? fontSize * 0.48 : fontSize * 0.18;
          ctx.fillStyle = isActive ? '#00f5d4' : '#f8fafc';
          ctx.fillText(entry.label, 0, 0);
        } else if (preset === 'clean') {
          ctx.fillStyle = isActive ? '#38bdf8' : '#f8fafc';
          ctx.fillText(entry.label, 0, 0);
        } else {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
          ctx.shadowBlur = fontSize * 0.18;
          ctx.shadowOffsetY = fontSize * 0.05;
          ctx.lineWidth = Math.max(2, fontSize * 0.08);
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
          ctx.strokeText(entry.label, 0, 0);
          ctx.fillStyle = isActive ? '#fbbf24' : '#f1f5f9';
          ctx.fillText(entry.label, 0, 0);
        }

        ctx.restore();
        cursorX += entry.width + spaceWidth;
      }
    }

    ctx.restore();
  }

  globalScope.ClipCutCaptions = {
    parseSrtOrVtt: parseSrtOrVtt,
    syncScriptToSegments: syncScriptToSegments,
    remapWordsToCutTimeline: remapWordsToCutTimeline,
    groupWordsIntoLines: groupWordsIntoLines,
    exportSrt: exportSrt,
    renderCaptionOnCanvas: renderCaptionOnCanvas
  };
})(globalThis);
