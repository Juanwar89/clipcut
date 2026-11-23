(function (globalScope) {
  'use strict';

  const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.3.3';
  const DEFAULT_MODEL = 'onnx-community/whisper-tiny';

  let loadedModule = null;
  let cachedPipe = null;
  let cachedDevice = null;
  let cachedModel = null;

  async function isWebGpuSupported() {
    if (!globalScope.navigator || !globalScope.navigator.gpu) {
      return false;
    }
    try {
      const adapter = await globalScope.navigator.gpu.requestAdapter();
      return Boolean(adapter);
    } catch (_err) {
      return false;
    }
  }

  async function getPipeline(modelId, device, onStatus) {
    if (!loadedModule) {
      if (onStatus) {
        onStatus({ stage: 'loading-runtime', progress: 0.05 });
      }
      loadedModule = await import(TRANSFORMERS_CDN);
      const env = loadedModule.env;
      if (env) {
        env.allowLocalModels = false;
        if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
          env.backends.onnx.wasm.numThreads = 1;
        }
      }
    }

    if (cachedPipe && cachedModel === modelId && cachedDevice === device) {
      return cachedPipe;
    }

    const dtype = device === 'webgpu' ? 'fp32' : 'q8';
    cachedPipe = await loadedModule.pipeline('automatic-speech-recognition', modelId, {
      device: device,
      dtype: dtype,
      progress_callback: function (ev) {
        if (!onStatus || !ev) {
          return;
        }
        if (ev.status === 'progress' && Number.isFinite(ev.progress)) {
          onStatus({
            stage: 'downloading-model',
            progress: Math.max(0.05, Math.min(0.85, (ev.progress / 100) * 0.8)),
            file: ev.file || ''
          });
        }
      }
    });
    cachedModel = modelId;
    cachedDevice = device;
    return cachedPipe;
  }

  function extractWordsFromResult(result, audioDuration) {
    const words = [];
    if (!result) {
      return words;
    }
    const chunks = Array.isArray(result.chunks) ? result.chunks : [];
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const text = String(chunk && chunk.text ? chunk.text : '').trim();
      if (!text) {
        continue;
      }
      const ts = Array.isArray(chunk.timestamp) ? chunk.timestamp : [0, null];
      const start = Number.isFinite(ts[0]) ? Math.max(0, ts[0]) : 0;
      let end = Number.isFinite(ts[1]) ? ts[1] : NaN;
      if (!Number.isFinite(end) || end <= start) {
        if (i + 1 < chunks.length && Array.isArray(chunks[i + 1].timestamp) && Number.isFinite(chunks[i + 1].timestamp[0])) {
          end = Math.max(start + 0.12, chunks[i + 1].timestamp[0]);
        } else {
          end = Math.min(audioDuration || start + 0.35, start + 0.35);
        }
      }

      const subTokens = text.split(/\s+/).filter(Boolean);
      if (subTokens.length === 1) {
        words.push({
          word: subTokens[0],
          origStart: start,
          origEnd: Math.max(start + 0.06, end)
        });
      } else {
        const span = Math.max(0.08, end - start) / subTokens.length;
        for (let k = 0; k < subTokens.length; k++) {
          const wStart = start + k * span;
          words.push({
            word: subTokens[k],
            origStart: wStart,
            origEnd: wStart + span
          });
        }
      }
    }

    if (words.length === 0 && typeof result.text === 'string' && result.text.trim()) {
      const tokens = result.text.trim().split(/\s+/).filter(Boolean);
      const total = Math.max(0.5, audioDuration || tokens.length * 0.35);
      const step = total / tokens.length;
      for (let i = 0; i < tokens.length; i++) {
        words.push({
          word: tokens[i],
          origStart: i * step,
          origEnd: (i + 1) * step
        });
      }
    }

    return words;
  }

  async function transcribe(audioBuffer, options) {
    if (!audioBuffer || audioBuffer.length === 0) {
      throw new Error('No audio buffer to transcribe.');
    }
    if (!globalScope.ClipCutAudio || typeof globalScope.ClipCutAudio.resampleTo16kMono !== 'function') {
      throw new Error('ClipCutAudio is required before ClipCutWhisper.');
    }

    const opts = options || {};
    const onStatus = typeof opts.onStatus === 'function' ? opts.onStatus : null;
    const modelId = opts.modelId || DEFAULT_MODEL;
    const language = opts.language && opts.language !== 'auto' ? opts.language : null;

    if (onStatus) {
      onStatus({ stage: 'resampling', progress: 0.02 });
    }
    const mono16k = await globalScope.ClipCutAudio.resampleTo16kMono(audioBuffer);
    const hasWebGpu = await isWebGpuSupported();
    const preferredDevice = opts.device || (hasWebGpu ? 'webgpu' : 'wasm');

    const pipelineOpts = {
      return_timestamps: 'word',
      chunk_length_s: 30,
      stride_length_s: 5
    };
    if (language) {
      pipelineOpts.language = language;
      pipelineOpts.task = 'transcribe';
    }

    let result;
    let usedDevice = preferredDevice;
    try {
      const transcriber = await getPipeline(modelId, preferredDevice, onStatus);
      if (onStatus) {
        onStatus({ stage: 'transcribing', progress: 0.88, device: preferredDevice });
      }
      result = await transcriber(mono16k, pipelineOpts);
    } catch (err) {
      if (preferredDevice !== 'wasm') {
        cachedPipe = null;
        cachedDevice = null;
        usedDevice = 'wasm';
        if (onStatus) {
          onStatus({ stage: 'fallback-wasm', progress: 0.2, error: err && err.message ? err.message : '' });
        }
        const fallbackPipe = await getPipeline(modelId, 'wasm', onStatus);
        if (onStatus) {
          onStatus({ stage: 'transcribing', progress: 0.88, device: 'wasm' });
        }
        result = await fallbackPipe(mono16k, pipelineOpts);
      } else {
        throw err;
      }
    }

    const words = extractWordsFromResult(result, audioBuffer.duration);
    if (onStatus) {
      onStatus({ stage: 'done', progress: 1, device: usedDevice, wordCount: words.length });
    }
    return {
      words: words,
      text: result && result.text ? String(result.text).trim() : words.map(function (w) { return w.word; }).join(' '),
      device: usedDevice,
      modelId: modelId
    };
  }

  function clearCache() {
    cachedPipe = null;
    cachedDevice = null;
    cachedModel = null;
  }

  globalScope.ClipCutWhisper = {
    isWebGpuSupported: isWebGpuSupported,
    transcribe: transcribe,
    clearCache: clearCache
  };
})(globalThis);
