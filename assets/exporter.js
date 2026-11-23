(function (globalScope) {
  'use strict';

  function makeEven(n) {
    const rounded = Math.max(2, Math.round(n));
    return rounded % 2 === 0 ? rounded : rounded + 1;
  }

  function pickBestMimeType() {
    const Recorder = globalScope.MediaRecorder;
    const candidates = [
      'video/mp4;codecs=avc1.424028,mp4a.40.2',
      'video/mp4;codecs=avc1.4D401F,mp4a.40.2',
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm'
    ];
    if (!Recorder || typeof Recorder.isTypeSupported !== 'function') {
      return { mimeType: 'video/webm', ext: 'webm' };
    }
    for (let i = 0; i < candidates.length; i++) {
      if (Recorder.isTypeSupported(candidates[i])) {
        const mimeType = candidates[i];
        return {
          mimeType: mimeType,
          ext: mimeType.indexOf('mp4') !== -1 ? 'mp4' : 'webm'
        };
      }
    }
    return { mimeType: 'video/webm', ext: 'webm' };
  }

  function getOutputDimensions(aspectMode, resolution, srcW, srcH) {
    const is720 = String(resolution) === '720';
    if (aspectMode === '9:16' || aspectMode === '9:16-blur') {
      return is720 ? { width: 720, height: 1280 } : { width: 1080, height: 1920 };
    }
    if (aspectMode === '1:1') {
      return is720 ? { width: 720, height: 720 } : { width: 1080, height: 1080 };
    }
    const safeW = Number.isFinite(srcW) && srcW > 0 ? srcW : 1280;
    const safeH = Number.isFinite(srcH) && srcH > 0 ? srcH : 720;
    const maxEdge = is720 ? 1280 : 1920;
    const scale = Math.min(1, maxEdge / Math.max(safeW, safeH));
    return {
      width: makeEven(safeW * scale),
      height: makeEven(safeH * scale)
    };
  }

  function drawCoverFrame(ctx, sourceEl, srcW, srcH, outW, outH, focusX) {
    const srcRatio = srcW / srcH;
    const dstRatio = outW / outH;
    let sx = 0;
    let sy = 0;
    let sw = srcW;
    let sh = srcH;
    const offsetX = Number.isFinite(focusX) ? Math.min(1, Math.max(0, focusX)) : 0.5;

    if (srcRatio > dstRatio) {
      sw = srcH * dstRatio;
      sx = (srcW - sw) * offsetX;
    } else if (srcRatio < dstRatio) {
      sh = srcW / dstRatio;
      sy = (srcH - sh) * 0.35;
    }

    ctx.drawImage(sourceEl, sx, sy, sw, sh, 0, 0, outW, outH);
  }

  function drawContainFrame(ctx, sourceEl, srcW, srcH, outW, outH) {
    const scale = Math.min(outW / srcW, outH / srcH);
    const dw = srcW * scale;
    const dh = srcH * scale;
    const dx = (outW - dw) / 2;
    const dy = (outH - dh) / 2;
    ctx.drawImage(sourceEl, 0, 0, srcW, srcH, dx, dy, dw, dh);
  }

  function drawFramedVideo(ctx, videoEl, outW, outH, aspectMode, cropOffsetX) {
    ctx.fillStyle = '#05070c';
    ctx.fillRect(0, 0, outW, outH);

    if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) {
      return;
    }
    const srcW = videoEl.videoWidth;
    const srcH = videoEl.videoHeight;

    if (aspectMode === '9:16-blur') {
      ctx.save();
      ctx.filter = 'blur(26px) brightness(0.42)';
      const pad = 1.08;
      const bw = outW * pad;
      const bh = outH * pad;
      ctx.translate((outW - bw) / 2, (outH - bh) / 2);
      drawCoverFrame(ctx, videoEl, srcW, srcH, bw, bh, 0.5);
      ctx.restore();

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 24;
      drawContainFrame(ctx, videoEl, srcW, srcH, outW, outH);
      ctx.restore();
      return;
    }

    if (aspectMode === '9:16' || aspectMode === '1:1') {
      drawCoverFrame(ctx, videoEl, srcW, srcH, outW, outH, cropOffsetX);
      return;
    }

    drawContainFrame(ctx, videoEl, srcW, srcH, outW, outH);
  }

  async function seekVideoPrecise(videoEl, targetSec) {
    return new Promise(function (resolve) {
      let done = false;
      function finish() {
        if (done) {
          return;
        }
        done = true;
        videoEl.removeEventListener('seeked', finish);
        resolve();
      }
      videoEl.addEventListener('seeked', finish, { once: true });
      videoEl.currentTime = targetSec;
      setTimeout(finish, 90);
    });
  }

  async function exportCutVideo(params) {
    const opts = params || {};
    const videoEl = opts.videoEl;
    const audioBuffer = opts.audioBuffer;
    const keepSegments = opts.keepSegments || [];
    const cutWords = opts.cutWords || [];
    const aspectMode = opts.aspectMode || '9:16';
    const resolution = opts.resolution || '1080';
    const captionStyle = opts.captionStyle || { preset: 'hormozi' };
    const cropOffsetX = Number.isFinite(opts.cropOffsetX) ? opts.cropOffsetX : 0.5;
    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
    const isCancelled = typeof opts.isCancelled === 'function' ? opts.isCancelled : function () { return false; };

    if (!videoEl || keepSegments.length === 0) {
      throw new Error('Missing video or non-empty keepSegments to export.');
    }
    if (!globalScope.ClipCutAudio || !globalScope.ClipCutCaptions) {
      throw new Error('ClipCutAudio and ClipCutCaptions are required for export.');
    }

    const totalCutSec = keepSegments[keepSegments.length - 1].cutEnd;
    if (totalCutSec <= 0.05) {
      throw new Error('Cut timeline duration is too short.');
    }

    const dims = getOutputDimensions(aspectMode, resolution, videoEl.videoWidth, videoEl.videoHeight);
    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');

    const lines = globalScope.ClipCutCaptions.groupWordsIntoLines(cutWords, opts.wordsPerLine || 3);
    const format = pickBestMimeType();

    const AudioCtx = globalScope.AudioContext || globalScope.webkitAudioContext;
    const audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }

    const splicedAudio = audioBuffer
      ? globalScope.ClipCutAudio.buildSplicedAudioBuffer(audioCtx, audioBuffer, keepSegments, 0.008)
      : null;

    const prevMuted = videoEl.muted;
    const prevPaused = videoEl.paused;
    const prevTime = videoEl.currentTime;

    videoEl.pause();
    videoEl.muted = true;
    await seekVideoPrecise(videoEl, keepSegments[0].origStart);

    const stream = canvas.captureStream(30);
    let audioSource = null;
    if (splicedAudio) {
      const dest = audioCtx.createMediaStreamDestination();
      audioSource = audioCtx.createBufferSource();
      audioSource.buffer = splicedAudio;
      audioSource.connect(dest);
      const audioTracks = dest.stream.getAudioTracks();
      for (let i = 0; i < audioTracks.length; i++) {
        stream.addTrack(audioTracks[i]);
      }
    }

    const recorderOpts = {
      mimeType: format.mimeType,
      videoBitsPerSecond: resolution === '720' ? 4500000 : 8000000
    };
    let recorder;
    try {
      recorder = new globalScope.MediaRecorder(stream, recorderOpts);
    } catch (_err) {
      recorder = new globalScope.MediaRecorder(stream);
    }

    const chunks = [];
    recorder.ondataavailable = function (ev) {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    const stoppedPromise = new Promise(function (resolve, reject) {
      recorder.onstop = function () {
        resolve(new Blob(chunks, { type: recorder.mimeType || format.mimeType }));
      };
      recorder.onerror = function (err) {
        reject(err && err.error ? err.error : new Error('MediaRecorder export failed.'));
      };
    });

    try {
      recorder.start(250);
      const startAudioTime = audioCtx.currentTime;
      if (audioSource) {
        audioSource.start(startAudioTime);
      }
      try {
        await videoEl.play();
      } catch (_playErr) {
        /* fallback frame stepping via seeks */
      }

      let finished = false;
      await new Promise(function (resolve) {
        let seeking = false;
        function tick() {
          if (finished) {
            return;
          }
          if (isCancelled()) {
            finished = true;
            resolve();
            return;
          }

          const elapsedCut = Math.max(0, audioCtx.currentTime - startAudioTime);
          if (elapsedCut >= totalCutSec) {
            drawFramedVideo(ctx, videoEl, dims.width, dims.height, aspectMode, cropOffsetX);
            globalScope.ClipCutCaptions.renderCaptionOnCanvas(ctx, dims.width, dims.height, lines, totalCutSec, captionStyle);
            if (onProgress) {
              onProgress(1);
            }
            finished = true;
            resolve();
            return;
          }

          const targetOrig = globalScope.ClipCutAudio.mapCutToOriginalTime(elapsedCut, keepSegments);
          if (!seeking && Math.abs(videoEl.currentTime - targetOrig) > 0.16) {
            seeking = true;
            videoEl.currentTime = targetOrig;
            setTimeout(function () { seeking = false; }, 65);
          }

          drawFramedVideo(ctx, videoEl, dims.width, dims.height, aspectMode, cropOffsetX);
          globalScope.ClipCutCaptions.renderCaptionOnCanvas(ctx, dims.width, dims.height, lines, elapsedCut, captionStyle);

          if (onProgress) {
            onProgress(Math.min(0.99, elapsedCut / totalCutSec));
          }
          globalScope.requestAnimationFrame(tick);
        }
        globalScope.requestAnimationFrame(tick);
      });

      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      if (audioSource) {
        try {
          audioSource.stop();
        } catch (_stopErr) {
          /* already ended */
        }
      }

      const blob = await stoppedPromise;
      if (isCancelled()) {
        throw new Error('Export cancelled.');
      }

      return {
        blob: blob,
        mimeType: recorder.mimeType || format.mimeType,
        ext: (recorder.mimeType || format.mimeType).indexOf('mp4') !== -1 ? 'mp4' : 'webm',
        durationSec: totalCutSec,
        width: dims.width,
        height: dims.height
      };
    } finally {
      videoEl.pause();
      videoEl.muted = prevMuted;
      videoEl.currentTime = prevTime;
      if (!prevPaused) {
        videoEl.muted = prevMuted;
      }
      stream.getTracks().forEach(function (track) {
        track.stop();
      });
      if (audioCtx.state !== 'closed') {
        await audioCtx.close().catch(function () {});
      }
    }
  }

  function createDemoAudioBuffer(audioCtx, phrases, totalDuration) {
    const sampleRate = audioCtx.sampleRate;
    const totalSamples = Math.round(totalDuration * sampleRate);
    const buffer = audioCtx.createBuffer(1, totalSamples, sampleRate);
    const data = buffer.getChannelData(0);

    for (let p = 0; p < phrases.length; p++) {
      const ph = phrases[p];
      const words = ph.words;
      for (let w = 0; w < words.length; w++) {
        const word = words[w];
        const sIdx = Math.max(0, Math.round(word.origStart * sampleRate));
        const eIdx = Math.min(totalSamples, Math.round(word.origEnd * sampleRate));
        const len = Math.max(1, eIdx - sIdx);
        const f0 = 148 + ((w * 23 + p * 17) % 55);

        for (let i = sIdx; i < eIdx; i++) {
          const local = (i - sIdx) / len;
          const env = Math.sin(Math.PI * local);
          const t = i / sampleRate;
          const sig =
            0.34 * Math.sin(2 * Math.PI * f0 * t) +
            0.18 * Math.sin(2 * Math.PI * f0 * 2 * t) +
            0.09 * Math.sin(2 * Math.PI * 520 * t);
          data[i] = sig * env;
        }
      }
    }

    return buffer;
  }

  async function generateDemoClip(lang, onProgress) {
    const isEs = lang === 'es';
    const phrases = isEs
      ? [
          {
            start: 0.15,
            end: 1.25,
            words: [
              { word: 'Deja', origStart: 0.15, origEnd: 0.42 },
              { word: 'de', origStart: 0.42, origEnd: 0.60 },
              { word: 'pagar', origStart: 0.60, origEnd: 0.90 },
              { word: 'marcas', origStart: 0.90, origEnd: 1.25 }
            ]
          },
          {
            start: 2.15,
            end: 3.18,
            words: [
              { word: 'Corta', origStart: 2.15, origEnd: 2.45 },
              { word: 'silencios', origStart: 2.45, origEnd: 2.85 },
              { word: 'gratis', origStart: 2.85, origEnd: 3.18 }
            ]
          },
          {
            start: 4.05,
            end: 4.95,
            words: [
              { word: 'Cien', origStart: 4.05, origEnd: 4.30 },
              { word: 'por', origStart: 4.30, origEnd: 4.46 },
              { word: 'ciento', origStart: 4.46, origEnd: 4.68 },
              { word: 'local', origStart: 4.68, origEnd: 4.95 }
            ]
          }
        ]
      : [
          {
            start: 0.15,
            end: 1.25,
            words: [
              { word: 'Stop', origStart: 0.15, origEnd: 0.44 },
              { word: 'paying', origStart: 0.44, origEnd: 0.78 },
              { word: 'watermark', origStart: 0.78, origEnd: 1.04 },
              { word: 'fees', origStart: 1.04, origEnd: 1.25 }
            ]
          },
          {
            start: 2.15,
            end: 3.18,
            words: [
              { word: 'Cut', origStart: 2.15, origEnd: 2.42 },
              { word: 'dead', origStart: 2.42, origEnd: 2.75 },
              { word: 'silences', origStart: 2.75, origEnd: 3.18 }
            ]
          },
          {
            start: 4.05,
            end: 4.95,
            words: [
              { word: 'Zero', origStart: 4.05, origEnd: 4.34 },
              { word: 'cloud', origStart: 4.34, origEnd: 4.64 },
              { word: 'uploads', origStart: 4.64, origEnd: 4.95 }
            ]
          }
        ];

    const totalDuration = 5.15;
    const demoWords = [];
    for (let i = 0; i < phrases.length; i++) {
      for (let j = 0; j < phrases[i].words.length; j++) {
        demoWords.push(phrases[i].words[j]);
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');

    const AudioCtx = globalScope.AudioContext || globalScope.webkitAudioContext;
    const audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }

    const audioBuffer = createDemoAudioBuffer(audioCtx, phrases, totalDuration);
    const dest = audioCtx.createMediaStreamDestination();
    const srcNode = audioCtx.createBufferSource();
    srcNode.buffer = audioBuffer;
    srcNode.connect(dest);

    const format = pickBestMimeType();
    const stream = canvas.captureStream(30);
    dest.stream.getAudioTracks().forEach(function (track) {
      stream.addTrack(track);
    });

    const recorder = new globalScope.MediaRecorder(stream, {
      mimeType: format.mimeType,
      videoBitsPerSecond: 3200000
    });
    const chunks = [];
    recorder.ondataavailable = function (ev) {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    const stopped = new Promise(function (resolve) {
      recorder.onstop = function () {
        resolve(new Blob(chunks, { type: recorder.mimeType || format.mimeType }));
      };
    });

    function drawStudioFrame(tSec) {
      let speaking = false;
      for (let i = 0; i < phrases.length; i++) {
        if (tSec >= phrases[i].start && tSec <= phrases[i].end) {
          speaking = true;
          break;
        }
      }

      const grad = ctx.createLinearGradient(0, 0, 1280, 720);
      grad.addColorStop(0, '#09111f');
      grad.addColorStop(0.55, '#111d36');
      grad.addColorStop(1, '#0c1528');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1280, 720);

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = 2;
      for (let x = 80; x < 1280; x += 120) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 720);
        ctx.stroke();
      }

      const pulse = speaking ? 1 + 0.12 * Math.sin(tSec * 28) : 1;
      const cx = 640;
      const cy = 290;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(pulse, pulse);
      const ringGrad = ctx.createRadialGradient(0, 0, 20, 0, 0, 130);
      ringGrad.addColorStop(0, speaking ? 'rgba(56, 189, 248, 0.65)' : 'rgba(239, 68, 68, 0.28)');
      ringGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = ringGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 130, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = speaking ? '#38bdf8' : '#ef4444';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, 84, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = speaking ? '#e0f2fe' : '#fecaca';
      ctx.font = '800 32px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(speaking ? 'TALK' : 'SILENCE', 0, 0);
      ctx.restore();

      ctx.fillStyle = speaking ? '#38bdf8' : '#f87171';
      ctx.font = '700 22px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      const badge = speaking
        ? (isEs ? 'VOZ DETECTADA - SE CONSERVA' : 'SPEECH ACTIVE - KEPT')
        : (isEs ? 'SILENCIO MUERTO - SE CORTA' : 'DEAD SILENCE - AUTO CUT');
      ctx.fillText(badge, 640, 448);

      ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
      ctx.font = '600 18px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText('ClipCut Local Studio Demo  •  16:9 Source -> 9:16 + Captions  •  ' + tSec.toFixed(1) + 's', 640, 668);
    }

    try {
      recorder.start(250);
      const startT = audioCtx.currentTime;
      srcNode.start(startT);

      await new Promise(function (resolve) {
        function frameLoop() {
          const elapsed = audioCtx.currentTime - startT;
          drawStudioFrame(Math.min(totalDuration, elapsed));
          if (onProgress) {
            onProgress(Math.min(0.99, elapsed / totalDuration));
          }
          if (elapsed >= totalDuration) {
            resolve();
            return;
          }
          globalScope.requestAnimationFrame(frameLoop);
        }
        globalScope.requestAnimationFrame(frameLoop);
      });

      recorder.stop();
      const blob = await stopped;
      if (onProgress) {
        onProgress(1);
      }
      return {
        blob: blob,
        fileName: 'clipcut_demo.' + ((recorder.mimeType || format.mimeType).indexOf('mp4') !== -1 ? 'mp4' : 'webm'),
        demoWords: demoWords,
        durationSec: totalDuration
      };
    } finally {
      try {
        srcNode.stop();
      } catch (_err) {
        /* stopped */
      }
      stream.getTracks().forEach(function (track) {
        track.stop();
      });
      if (audioCtx.state !== 'closed') {
        await audioCtx.close().catch(function () {});
      }
    }
  }

  globalScope.ClipCutExporter = {
    pickBestMimeType: pickBestMimeType,
    getOutputDimensions: getOutputDimensions,
    drawFramedVideo: drawFramedVideo,
    exportCutVideo: exportCutVideo,
    generateDemoClip: generateDemoClip
  };
})(globalThis);
