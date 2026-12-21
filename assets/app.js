(function () {
  'use strict';

  const AudioEngine = globalThis.ClipCutAudio;
  const CaptionsEngine = globalThis.ClipCutCaptions;
  const WhisperEngine = globalThis.ClipCutWhisper;
  const ExporterEngine = globalThis.ClipCutExporter;

  const I18N = {
    es: {
      switchLanguage: 'Cambiar a inglés',
      badgeLocal: '100% Local • Sin Marca de Agua',
      tryDemo: 'Probar Demo',
      openVideo: 'Abrir Video',
      supportProject: 'Apoyar',
      heroTitle: 'Edita Reels, Shorts y TikToks sin suscripciones ni nube',
      heroSubtitle: 'Arrastra un MP4/MOV/WebM aquí. Corta silencios automáticamente, encuadra en 9:16 y quema subtítulos karaoke directo en tu navegador.',
      chooseVideoBtn: 'Elegir Video o Audio',
      generateDemoBtn: 'Generar Clip Demo (5s)',
      privacyNote: 'Tus archivos nunca salen de tu equipo. Todo corre en Web Audio + Canvas + WebGPU/WASM.',
      playBtn: 'Reproducir',
      pauseBtn: 'Pausar',
      previewJumpCuts: 'Saltar silencios en vista previa',
      waveformTitle: 'Onda de audio (rojo = silencios eliminados)',
      metricOrig: 'Original',
      metricCut: 'Final',
      metricSaved: 'Ahorrado',
      metricSegs: 'Cortes',
      tabCuts: '1. Silencios y 9:16',
      tabCaptions: '2. Subtítulos',
      tabExport: '3. Exportar + CLI',
      silenceSectionTitle: 'Detector Automático de Silencios',
      thresholdLabel: 'Umbral de silencio (dB)',
      minSilenceLabel: 'Silencio mínimo a cortar',
      paddingLabel: 'Margen antes/después',
      framingSectionTitle: 'Encuadre Vertical / Social',
      aspectCrop: '9:16 Recorte',
      aspectBlur: '9:16 Fondo Blur',
      aspectSquare: '1:1 Cuadrado',
      aspectOriginal: 'Original',
      cropFocusLabel: 'Posición horizontal del recorte',
      segmentsListTitle: 'Segmentos conservados',
      captionPresetTitle: 'Estilo Karaoke',
      presetOff: 'Desactivado',
      wordsPerLineLabel: 'Palabras por bloque',
      captionPosLabel: 'Posición vertical',
      captionSizeLabel: 'Tamaño de texto',
      uppercaseLabel: 'Forzar MAYÚSCULAS',
      captionSourceTitle: 'Generar o Importar Subtítulos',
      langAuto: 'Idioma: Auto',
      autoCaptionBtn: 'IA Local (Whisper)',
      whisperHint: '100% en tu navegador (WebGPU/WASM). Primera vez descarga modelo ~45MB.',
      importSrtBtn: 'Importar .SRT / .VTT',
      exportSrtBtn: 'Descargar .SRT',
      scriptSyncLabel: 'O pega tu guion (sincronización 100% offline sin descargas):',
      syncScriptBtn: 'Sincronizar texto a segmentos',
      exportWebTitle: 'Exportar desde el Navegador',
      resolutionLabel: 'Resolución de salida',
      exportVideoBtn: 'Exportar Video (Gratis, Sin Marca)',
      cancelBtn: 'Cancelar',
      downloadReadyBtn: 'Descargar Video Listo',
      cliCardTitle: 'Modo Pro Offline: CLI C++20 + FFmpeg',
      cliCardDesc: '¿Videos 4K o de 1 hora? Copia este comando exacto con tus ajustes actuales para correrlo en tu PC con ClipCut CLI nativo:',
      copyCliBtn: 'Copiar comando C++ CLI',
      copiedCliBtn: 'Copiado',
      scriptPlaceholder: 'Pega aquí lo que dijiste en el clip...',
      generatingDemo: 'Generando clip demo... ',
      noAudioWarning: 'Este archivo no tiene pista de audio decodificable; manteniendo duración completa.',
      noSegmentsEmpty: 'Con ese umbral todo quedó en silencio. Baja el umbral dB para conservar voz.',
      whisperRunning: 'Procesando IA local: ',
      whisperReady: 'Subtítulos listos ({n} palabras) vía {dev}.',
      whisperFail: 'No se pudo correr Whisper local: ',
      captionsCount: '{n} palabras sincronizadas en la línea de tiempo cortada.',
      noCaptionsYet: 'Aún no hay subtítulos cargados.',
      codecDetected: 'Formato nativo detectado en este navegador: ',
      exportProgress: 'Exportando {pct}% (en tiempo real para máxima compatibilidad)...',
      exportDone: 'Listo: {size} MB ({w}x{h} • {ext}). Sin marca de agua.',
      exportCancelled: 'Exportación cancelada.',
      segPrefix: 'Clip #',
      footerSummary: 'Editor de video 100% local sin marca de agua: corte automático de silencios (jump-cut), encuadre 9:16 y subtítulos karaoke en tu navegador + CLI nativo C++20.',
      footerRepo: 'Código abierto en GitHub'
    },
    en: {
      switchLanguage: 'Switch to Brazilian Portuguese',
      badgeLocal: '100% Local • Zero Watermark',
      tryDemo: 'Try Demo',
      openVideo: 'Open Video',
      supportProject: 'Support',
      heroTitle: 'Edit Reels, Shorts & TikToks with zero subscriptions or cloud',
      heroSubtitle: 'Drop an MP4/MOV/WebM here. Auto-cut dead silence, reframe to 9:16, and burn karaoke captions directly in your browser.',
      chooseVideoBtn: 'Choose Video or Audio',
      generateDemoBtn: 'Generate Demo Clip (5s)',
      privacyNote: 'Your files never leave your machine. Runs locally on Web Audio + Canvas + WebGPU/WASM.',
      playBtn: 'Play',
      pauseBtn: 'Pause',
      previewJumpCuts: 'Skip silences during preview',
      waveformTitle: 'Audio waveform (red = auto-removed silences)',
      metricOrig: 'Original',
      metricCut: 'Cut',
      metricSaved: 'Saved',
      metricSegs: 'Cuts',
      tabCuts: '1. Cuts & 9:16',
      tabCaptions: '2. Captions',
      tabExport: '3. Export + CLI',
      silenceSectionTitle: 'Auto Silence Detector',
      thresholdLabel: 'Silence threshold (dB)',
      minSilenceLabel: 'Minimum silence gap',
      paddingLabel: 'Keep padding',
      framingSectionTitle: 'Vertical / Social Framing',
      aspectCrop: '9:16 Crop',
      aspectBlur: '9:16 Blur Fill',
      aspectSquare: '1:1 Square',
      aspectOriginal: 'Original',
      cropFocusLabel: 'Horizontal crop focus',
      segmentsListTitle: 'Kept segments',
      captionPresetTitle: 'Karaoke Style',
      presetOff: 'Off',
      wordsPerLineLabel: 'Words per block',
      captionPosLabel: 'Vertical position',
      captionSizeLabel: 'Font scale',
      uppercaseLabel: 'Force UPPERCASE',
      captionSourceTitle: 'Generate or Import Captions',
      langAuto: 'Language: Auto',
      autoCaptionBtn: 'Local AI (Whisper)',
      whisperHint: '100% in-browser (WebGPU/WASM). First run caches ~45MB model locally.',
      importSrtBtn: 'Import .SRT / .VTT',
      exportSrtBtn: 'Download .SRT',
      scriptSyncLabel: 'Or paste your script (100% offline instant sync):',
      syncScriptBtn: 'Sync text to segments',
      exportWebTitle: 'Export from Browser',
      resolutionLabel: 'Output resolution',
      exportVideoBtn: 'Export Video (Free, No Watermark)',
      cancelBtn: 'Cancel',
      downloadReadyBtn: 'Download Ready Video',
      cliCardTitle: 'Offline Pro Mode: C++20 CLI + FFmpeg',
      cliCardDesc: 'Got 4K or 1-hour recordings? Copy this exact command matching your sliders to render natively at top speed:',
      copyCliBtn: 'Copy C++ CLI command',
      copiedCliBtn: 'Copied',
      scriptPlaceholder: 'Paste your spoken script here...',
      generatingDemo: 'Generating demo clip... ',
      noAudioWarning: 'Could not decode an audio track; keeping full clip duration.',
      noSegmentsEmpty: 'Everything fell below threshold. Lower threshold dB to keep speech.',
      whisperRunning: 'Running local AI: ',
      whisperReady: 'Captions ready ({n} words) via {dev}.',
      whisperFail: 'Local Whisper failed: ',
      captionsCount: '{n} words synced to the cut timeline.',
      noCaptionsYet: 'No captions loaded yet.',
      codecDetected: 'Detected native browser container: ',
      exportProgress: 'Exporting {pct}% (real-time browser capture)...',
      exportDone: 'Done: {size} MB ({w}x{h} • {ext}). Zero watermark.',
      exportCancelled: 'Export cancelled.',
      segPrefix: 'Clip #',
      footerSummary: '100% local zero-watermark video editor: automatic jump-cut silence removal, 9:16 reframing, and karaoke captions in-browser + native C++20 CLI.',
      footerRepo: 'Open Source on GitHub'
    },
    pt: {
      badgeLocal: '100% local • Sem marca d’água',
      tryDemo: 'Testar demo',
      openVideo: 'Abrir vídeo',
      supportProject: 'Apoiar',
      heroTitle: 'Edite Reels, Shorts e TikToks sem assinatura e sem enviar arquivos para a nuvem',
      heroSubtitle: 'Arraste um arquivo MP4, MOV ou WebM para cá. Corte pausas, ajuste o vídeo para 9:16 e grave legendas em estilo karaokê direto no navegador.',
      chooseVideoBtn: 'Escolher vídeo ou áudio',
      generateDemoBtn: 'Gerar vídeo de teste (5 s)',
      privacyNote: 'Seus arquivos ficam no seu dispositivo. O editor usa Web Audio, Canvas e WebGPU ou WASM.',
      playBtn: 'Reproduzir',
      pauseBtn: 'Pausar',
      previewJumpCuts: 'Pular pausas na prévia',
      waveformTitle: 'Forma de onda do áudio (em vermelho, pausas removidas)',
      metricOrig: 'Original',
      metricCut: 'Após o corte',
      metricSaved: 'Tempo poupado',
      metricSegs: 'Cortes',
      tabCuts: '1. Cortes e 9:16',
      tabCaptions: '2. Legendas',
      tabExport: '3. Exportar',
      silenceSectionTitle: 'Detecção automática de silêncio',
      thresholdLabel: 'Limite de silêncio (dB)',
      minSilenceLabel: 'Duração mínima da pausa',
      paddingLabel: 'Margem antes e depois da fala',
      framingSectionTitle: 'Enquadramento',
      aspectCrop: 'Recorte 9:16',
      aspectBlur: '9:16 com fundo desfocado',
      aspectSquare: 'Quadrado 1:1',
      aspectOriginal: 'Original',
      cropFocusLabel: 'Posição horizontal do recorte',
      segmentsListTitle: 'Trechos mantidos',
      captionPresetTitle: 'Estilo de karaokê',
      presetOff: 'Desativado',
      wordsPerLineLabel: 'Palavras por bloco',
      captionPosLabel: 'Posição vertical',
      captionSizeLabel: 'Tamanho da fonte',
      uppercaseLabel: 'Usar MAIÚSCULAS',
      captionSourceTitle: 'Gerar ou importar legendas',
      langAuto: 'Idioma automático',
      autoCaptionBtn: 'IA local (Whisper)',
      whisperHint: 'O Whisper roda no navegador com WebGPU ou WASM. No primeiro uso, baixa e armazena um modelo de cerca de 45 MB.',
      importSrtBtn: 'Importar .SRT ou .VTT',
      exportSrtBtn: 'Baixar .SRT',
      scriptSyncLabel: 'Ou cole o roteiro para sincronizar o texto sem internet',
      syncScriptBtn: 'Sincronizar com os trechos',
      exportWebTitle: 'Exportar no navegador',
      resolutionLabel: 'Resolução de saída',
      exportVideoBtn: 'Exportar vídeo',
      cancelBtn: 'Cancelar',
      downloadReadyBtn: 'Baixar vídeo pronto',
      cliCardTitle: 'Modo offline com CLI em C++20 e FFmpeg',
      cliCardDesc: 'Vídeo em 4K ou gravação longa? Copie o comando com os ajustes atuais para exportar direto no computador.',
      copyCliBtn: 'Copiar comando da CLI',
      copiedCliBtn: 'Copiado',
      scriptPlaceholder: 'Cole aqui o texto da fala...',
      generatingDemo: 'Gerando vídeo de teste... ',
      noAudioWarning: 'Não foi possível ler o áudio. O vídeo será mantido na íntegra.',
      noSegmentsEmpty: 'Nenhum trecho atingiu o limite. Reduza o valor em dB para manter a fala.',
      whisperRunning: 'Executando a IA local: ',
      whisperReady: 'Legendas prontas ({n} palavras) com {dev}.',
      whisperFail: 'Falha no Whisper local: ',
      captionsCount: '{n} palavras sincronizadas com os trechos mantidos.',
      noCaptionsYet: 'Nenhuma legenda carregada.',
      codecDetected: 'Formato de vídeo detectado no navegador: ',
      exportProgress: 'Exportando {pct}% (captura em tempo real)...',
      exportDone: 'Vídeo pronto: {size} MB ({w}x{h} • {ext}). Sem marca d’água.',
      exportCancelled: 'Exportação cancelada.',
      segPrefix: 'Trecho nº ',
      footerSummary: 'Editor de vídeo local, sem marca d’água. Corte pausas, ajuste o enquadramento para 9:16 e adicione legendas de karaokê no navegador. Também disponível via CLI em C++20.',
      footerRepo: 'Código aberto no GitHub',
      switchLanguage: 'Mudar para espanhol'
    }
  };

  const nextLanguage = { es: 'en', en: 'pt', pt: 'es' };

  const state = {
    lang: 'es',
    fileName: '',
    objectUrl: '',
    audioBuffer: null,
    analysis: null,
    origWords: [],
    cutWords: [],
    captionLines: [],
    thresholdDb: -36,
    minSilenceSec: 0.35,
    paddingSec: 0.08,
    aspectMode: '9:16',
    cropOffsetX: 0.5,
    preset: 'hormozi',
    wordsPerLine: 3,
    yRatio: 0.76,
    fontScale: 1.0,
    uppercase: true,
    resolution: '1080',
    skipSilencesPreview: true,
    isPlaying: false,
    isExporting: false,
    exportCancelled: false,
    downloadUrl: '',
    rafId: 0,
    waveformDragging: false
  };

  const els = {
    btnLang: document.getElementById('btnLang'),
    btnDemoHeader: document.getElementById('btnDemoHeader'),
    btnLoadHeader: document.getElementById('btnLoadHeader'),
    btnPickVideo: document.getElementById('btnPickVideo'),
    btnGenerateDemo: document.getElementById('btnGenerateDemo'),
    demoStatusText: document.getElementById('demoStatusText'),
    videoFileInput: document.getElementById('videoFileInput'),
    srtFileInput: document.getElementById('srtFileInput'),
    dropzoneCard: document.getElementById('dropzoneCard'),
    playerSection: document.getElementById('playerSection'),
    hiddenVideo: document.getElementById('hiddenVideo'),
    previewCanvas: document.getElementById('previewCanvas'),
    waveformCanvas: document.getElementById('waveformCanvas'),
    btnPlayPause: document.getElementById('btnPlayPause'),
    chkSkipSilences: document.getElementById('chkSkipSilences'),
    timeReadout: document.getElementById('timeReadout'),
    fileNameLabel: document.getElementById('fileNameLabel'),
    metricOrigVal: document.getElementById('metricOrigVal'),
    metricCutVal: document.getElementById('metricCutVal'),
    metricSavedVal: document.getElementById('metricSavedVal'),
    metricSegsVal: document.getElementById('metricSegsVal'),
    rngThreshold: document.getElementById('rngThreshold'),
    valThreshold: document.getElementById('valThreshold'),
    rngMinSilence: document.getElementById('rngMinSilence'),
    valMinSilence: document.getElementById('valMinSilence'),
    rngPadding: document.getElementById('rngPadding'),
    valPadding: document.getElementById('valPadding'),
    aspectModeGroup: document.getElementById('aspectModeGroup'),
    rngCropX: document.getElementById('rngCropX'),
    valCropX: document.getElementById('valCropX'),
    segmentsList: document.getElementById('segmentsList'),
    captionPresetGroup: document.getElementById('captionPresetGroup'),
    rngWordsPerLine: document.getElementById('rngWordsPerLine'),
    valWordsPerLine: document.getElementById('valWordsPerLine'),
    rngCaptionY: document.getElementById('rngCaptionY'),
    valCaptionY: document.getElementById('valCaptionY'),
    rngCaptionScale: document.getElementById('rngCaptionScale'),
    valCaptionScale: document.getElementById('valCaptionScale'),
    chkUppercase: document.getElementById('chkUppercase'),
    selWhisperLang: document.getElementById('selWhisperLang'),
    btnWhisper: document.getElementById('btnWhisper'),
    whisperStatus: document.getElementById('whisperStatus'),
    btnImportSrt: document.getElementById('btnImportSrt'),
    btnExportSrt: document.getElementById('btnExportSrt'),
    txtScriptSync: document.getElementById('txtScriptSync'),
    btnSyncScript: document.getElementById('btnSyncScript'),
    captionStatsText: document.getElementById('captionStatsText'),
    selResolution: document.getElementById('selResolution'),
    codecBadge: document.getElementById('codecBadge'),
    btnExportVideo: document.getElementById('btnExportVideo'),
    btnCancelExport: document.getElementById('btnCancelExport'),
    exportProgressWrap: document.getElementById('exportProgressWrap'),
    exportProgressFill: document.getElementById('exportProgressFill'),
    exportProgressLabel: document.getElementById('exportProgressLabel'),
    downloadReadyBox: document.getElementById('downloadReadyBox'),
    downloadVideoLink: document.getElementById('downloadVideoLink'),
    downloadMetaText: document.getElementById('downloadMetaText'),
    cliCommandPreview: document.getElementById('cliCommandPreview'),
    btnCopyCli: document.getElementById('btnCopyCli')
  };

  function tr(key, vars) {
    const dict = I18N[state.lang] || I18N.es;
    let msg = dict[key] || I18N.es[key] || key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        msg = msg.replace('{' + k + '}', String(vars[k]));
      });
    }
    return msg;
  }

  function applyI18n() {
    document.documentElement.lang = state.lang === 'pt' ? 'pt-BR' : state.lang;
    els.btnLang.textContent = nextLanguage[state.lang].toUpperCase();
    els.btnLang.setAttribute('aria-label', tr('switchLanguage'));
    const nodes = document.querySelectorAll('[data-i18n]');
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const key = node.getAttribute('data-i18n');
      if (key) {
        node.textContent = tr(key);
      }
    }
    els.txtScriptSync.placeholder = tr('scriptPlaceholder');
    els.btnPlayPause.textContent = state.isPlaying ? tr('pauseBtn') : tr('playBtn');
    const codec = ExporterEngine.pickBestMimeType();
    els.codecBadge.textContent = tr('codecDetected') + codec.ext.toUpperCase() + ' (' + codec.mimeType + ')';
    updateCaptionStats();
    updateCliCommandPreview();
    renderSegmentsList();
  }

  function switchTab(tabName) {
    const buttons = document.querySelectorAll('.tab-btn');
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      const active = btn.getAttribute('data-tab') === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }
    document.getElementById('panelCuts').classList.toggle('active', tabName === 'cuts');
    document.getElementById('panelCaptions').classList.toggle('active', tabName === 'captions');
    document.getElementById('panelExport').classList.toggle('active', tabName === 'export');
  }

  function updateCliCommandPreview() {
    const inputName = state.fileName || 'input.mp4';
    const aspectArg = state.aspectMode === '9:16-blur'
      ? '9:16-blur'
      : (state.aspectMode === 'original' ? 'original' : '9:16');
    const styleArg = state.preset === 'minimal' ? 'clean' : state.preset;
    const cmd = [
      'clipcut.exe',
      '--input "' + inputName + '"',
      '--output "clipcut_out.mp4"',
      '--threshold-db ' + state.thresholdDb,
      '--min-silence ' + state.minSilenceSec.toFixed(2),
      '--padding ' + state.paddingSec.toFixed(2),
      '--aspect ' + aspectArg,
      '--style ' + styleArg
    ].join(' ');
    els.cliCommandPreview.textContent = cmd;
  }

  function updateCaptionStats() {
    if (state.cutWords.length > 0) {
      els.captionStatsText.textContent = tr('captionsCount', { n: state.cutWords.length });
    } else {
      els.captionStatsText.textContent = tr('noCaptionsYet');
    }
  }

  function rebuildCutCaptions() {
    if (!state.analysis) {
      state.cutWords = [];
      state.captionLines = [];
      updateCaptionStats();
      return;
    }
    const keepSegments = state.analysis.keepSegments || [];
    if (state.origWords.length > 0) {
      state.cutWords = CaptionsEngine.remapWordsToCutTimeline(state.origWords, keepSegments);
    } else {
      state.cutWords = [];
    }
    state.captionLines = CaptionsEngine.groupWordsIntoLines(state.cutWords, state.wordsPerLine);
    updateCaptionStats();
  }

  function renderSegmentsList() {
    const container = els.segmentsList;
    const children = [];
    const segs = state.analysis ? state.analysis.keepSegments : [];
    if (segs.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'muted-note';
      empty.textContent = state.analysis ? tr('noSegmentsEmpty') : '';
      children.push(empty);
      container.replaceChildren.apply(container, children);
      return;
    }

    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'segment-item';

      const leftSpan = document.createElement('span');
      leftSpan.textContent = tr('segPrefix') + String(i + 1);

      const rightSpan = document.createElement('span');
      rightSpan.textContent = AudioEngine.formatTime(seg.origStart) + ' -> ' + AudioEngine.formatTime(seg.origEnd);

      btn.appendChild(leftSpan);
      btn.appendChild(rightSpan);
      btn.addEventListener('click', function () {
        els.hiddenVideo.currentTime = seg.origStart;
        renderFrameAtCurrentTime();
      });
      children.push(btn);
    }
    container.replaceChildren.apply(container, children);
  }

  function runSilenceAnalysis() {
    if (!state.audioBuffer) {
      const dur = Number.isFinite(els.hiddenVideo.duration) ? els.hiddenVideo.duration : 0;
      state.analysis = {
        originalDuration: dur,
        cutDuration: dur,
        savedSec: 0,
        savedPercent: 0,
        thresholdDb: state.thresholdDb,
        keepSegments: dur > 0 ? [{ index: 0, origStart: 0, origEnd: dur, cutStart: 0, cutEnd: dur, duration: dur }] : [],
        silences: [],
        peaks: new Float32Array(0),
        dbBins: new Float32Array(0)
      };
    } else {
      state.analysis = AudioEngine.analyzeSilences(state.audioBuffer, {
        thresholdDb: state.thresholdDb,
        minSilenceSec: state.minSilenceSec,
        paddingSec: state.paddingSec
      });
    }

    els.metricOrigVal.textContent = AudioEngine.formatTime(state.analysis.originalDuration);
    els.metricCutVal.textContent = AudioEngine.formatTime(state.analysis.cutDuration);
    els.metricSavedVal.textContent = state.analysis.savedSec.toFixed(1) + 's (-' + state.analysis.savedPercent + '%)';
    els.metricSegsVal.textContent = String(state.analysis.keepSegments.length);

    rebuildCutCaptions();
    renderSegmentsList();
    renderFrameAtCurrentTime();
  }

  function syncPreviewCanvasSize() {
    const dims = ExporterEngine.getOutputDimensions(
      state.aspectMode,
      '720',
      els.hiddenVideo.videoWidth || 1280,
      els.hiddenVideo.videoHeight || 720
    );
    const scale = Math.min(1, 720 / Math.max(dims.width, dims.height));
    const targetW = Math.max(240, Math.round(dims.width * scale));
    const targetH = Math.max(240, Math.round(dims.height * scale));
    if (els.previewCanvas.width !== targetW || els.previewCanvas.height !== targetH) {
      els.previewCanvas.width = targetW;
      els.previewCanvas.height = targetH;
    }
  }

  function enforceJumpCutPlayback(origTime) {
    if (!state.skipSilencesPreview || !state.analysis || state.analysis.keepSegments.length === 0) {
      return origTime;
    }
    const segs = state.analysis.keepSegments;
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (origTime < seg.origStart - 0.02) {
        els.hiddenVideo.currentTime = seg.origStart;
        return seg.origStart;
      }
      if (origTime <= seg.origEnd + 0.01) {
        return origTime;
      }
    }
    if (state.isPlaying) {
      els.hiddenVideo.pause();
      els.hiddenVideo.currentTime = segs[0].origStart;
      state.isPlaying = false;
      els.btnPlayPause.textContent = tr('playBtn');
    }
    return origTime;
  }

  function renderFrameAtCurrentTime() {
    if (!state.analysis) {
      return;
    }
    syncPreviewCanvasSize();
    const origTime = els.hiddenVideo.currentTime || 0;
    const cutTime = AudioEngine.mapOriginalToCutTime(origTime, state.analysis.keepSegments);
    const ctx = els.previewCanvas.getContext('2d');
    const w = els.previewCanvas.width;
    const h = els.previewCanvas.height;

    ExporterEngine.drawFramedVideo(ctx, els.hiddenVideo, w, h, state.aspectMode, state.cropOffsetX);
    CaptionsEngine.renderCaptionOnCanvas(ctx, w, h, state.captionLines, cutTime, {
      preset: state.preset,
      yRatio: state.yRatio,
      fontScale: state.fontScale,
      uppercase: state.uppercase
    });

    AudioEngine.drawWaveform(els.waveformCanvas, state.analysis, origTime, state.thresholdDb);
    els.timeReadout.textContent = AudioEngine.formatTime(cutTime) + ' / ' + AudioEngine.formatTime(state.analysis.cutDuration);
  }

  function playbackLoop() {
    if (!state.isPlaying) {
      state.rafId = 0;
      return;
    }
    const cur = els.hiddenVideo.currentTime || 0;
    enforceJumpCutPlayback(cur);
    renderFrameAtCurrentTime();
    if (!els.hiddenVideo.paused && !els.hiddenVideo.ended) {
      state.rafId = globalThis.requestAnimationFrame(playbackLoop);
    } else {
      state.isPlaying = false;
      els.btnPlayPause.textContent = tr('playBtn');
      renderFrameAtCurrentTime();
      state.rafId = 0;
    }
  }

  async function decodeMediaAudio(blobOrFile) {
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const arrayBuf = await blobOrFile.arrayBuffer();
      return await ctx.decodeAudioData(arrayBuf.slice(0));
    } finally {
      await ctx.close().catch(function () {});
    }
  }

  async function loadMediaBlob(blob, fileName, presetWords) {
    if (state.isPlaying) {
      els.hiddenVideo.pause();
      state.isPlaying = false;
    }
    if (state.objectUrl) {
      URL.revokeObjectURL(state.objectUrl);
      state.objectUrl = '';
    }
    if (state.downloadUrl) {
      URL.revokeObjectURL(state.downloadUrl);
      state.downloadUrl = '';
      els.downloadReadyBox.classList.add('hidden');
    }

    state.fileName = fileName || 'clip.mp4';
    state.objectUrl = URL.createObjectURL(blob);
    state.origWords = Array.isArray(presetWords) ? presetWords.slice() : [];
    els.fileNameLabel.textContent = state.fileName;

    await new Promise(function (resolve, reject) {
      function onMeta() {
        cleanup();
        resolve();
      }
      function onErr() {
        cleanup();
        reject(new Error('Unsupported media container in browser.'));
      }
      function cleanup() {
        els.hiddenVideo.removeEventListener('loadeddata', onMeta);
        els.hiddenVideo.removeEventListener('error', onErr);
      }
      els.hiddenVideo.addEventListener('loadeddata', onMeta, { once: true });
      els.hiddenVideo.addEventListener('error', onErr, { once: true });
      els.hiddenVideo.src = state.objectUrl;
      els.hiddenVideo.load();
    });

    try {
      state.audioBuffer = await decodeMediaAudio(blob);
    } catch (_decodeErr) {
      state.audioBuffer = null;
      els.whisperStatus.textContent = tr('noAudioWarning');
    }

    els.dropzoneCard.classList.add('hidden');
    els.playerSection.classList.remove('hidden');
    els.hiddenVideo.currentTime = 0.01;
    runSilenceAnalysis();
  }

  async function handleGenerateDemo() {
    els.btnGenerateDemo.disabled = true;
    els.btnDemoHeader.disabled = true;
    try {
      const demo = await ExporterEngine.generateDemoClip(state.lang, function (pct) {
        els.demoStatusText.textContent = tr('generatingDemo') + Math.round(pct * 100) + '%';
      });
      await loadMediaBlob(demo.blob, demo.fileName, demo.demoWords);
      els.demoStatusText.textContent = tr('privacyNote');
    } catch (err) {
      els.demoStatusText.textContent = err && err.message ? err.message : 'Demo generation error.';
    } finally {
      els.btnGenerateDemo.disabled = false;
      els.btnDemoHeader.disabled = false;
    }
  }

  async function handleRunWhisper() {
    if (!state.audioBuffer) {
      els.whisperStatus.textContent = tr('noAudioWarning');
      return;
    }
    els.btnWhisper.disabled = true;
    try {
      const result = await WhisperEngine.transcribe(state.audioBuffer, {
        language: els.selWhisperLang.value,
        onStatus: function (st) {
          const pct = Number.isFinite(st.progress) ? ' ' + Math.round(st.progress * 100) + '%' : '';
          els.whisperStatus.textContent = tr('whisperRunning') + st.stage + pct;
        }
      });
      state.origWords = result.words;
      rebuildCutCaptions();
      renderFrameAtCurrentTime();
      els.whisperStatus.textContent = tr('whisperReady', {
        n: result.words.length,
        dev: String(result.device || 'wasm').toUpperCase()
      });
    } catch (err) {
      els.whisperStatus.textContent = tr('whisperFail') + (err && err.message ? err.message : String(err));
    } finally {
      els.btnWhisper.disabled = false;
    }
  }

  async function handleExportVideo() {
    if (!state.analysis || state.analysis.keepSegments.length === 0) {
      return;
    }
    if (state.isPlaying) {
      els.hiddenVideo.pause();
      state.isPlaying = false;
      els.btnPlayPause.textContent = tr('playBtn');
    }

    state.isExporting = true;
    state.exportCancelled = false;
    els.btnExportVideo.disabled = true;
    els.btnCancelExport.classList.remove('hidden');
    els.exportProgressWrap.classList.remove('hidden');
    els.downloadReadyBox.classList.add('hidden');
    els.exportProgressFill.style.width = '0%';
    els.exportProgressLabel.textContent = tr('exportProgress', { pct: 0 });

    try {
      const output = await ExporterEngine.exportCutVideo({
        videoEl: els.hiddenVideo,
        audioBuffer: state.audioBuffer,
        keepSegments: state.analysis.keepSegments,
        cutWords: state.cutWords,
        aspectMode: state.aspectMode,
        resolution: state.resolution,
        cropOffsetX: state.cropOffsetX,
        wordsPerLine: state.wordsPerLine,
        captionStyle: {
          preset: state.preset,
          yRatio: state.yRatio,
          fontScale: state.fontScale,
          uppercase: state.uppercase
        },
        isCancelled: function () { return state.exportCancelled; },
        onProgress: function (pct) {
          const whole = Math.round(pct * 100);
          els.exportProgressFill.style.width = whole + '%';
          els.exportProgressLabel.textContent = tr('exportProgress', { pct: whole });
        }
      });

      if (state.downloadUrl) {
        URL.revokeObjectURL(state.downloadUrl);
      }
      state.downloadUrl = URL.createObjectURL(output.blob);
      const baseName = (state.fileName || 'clipcut').replace(/\.[^.]+$/, '');
      els.downloadVideoLink.href = state.downloadUrl;
      els.downloadVideoLink.download = baseName + '_clipcut.' + output.ext;
      els.downloadMetaText.textContent = tr('exportDone', {
        size: (output.blob.size / (1024 * 1024)).toFixed(2),
        w: output.width,
        h: output.height,
        ext: output.ext.toUpperCase()
      });
      els.downloadReadyBox.classList.remove('hidden');
    } catch (err) {
      els.exportProgressLabel.textContent = state.exportCancelled
        ? tr('exportCancelled')
        : (err && err.message ? err.message : 'Export error.');
    } finally {
      state.isExporting = false;
      els.btnExportVideo.disabled = false;
      els.btnCancelExport.classList.add('hidden');
      renderFrameAtCurrentTime();
    }
  }

  function scrubWaveformFromEvent(ev) {
    if (!state.analysis || state.analysis.originalDuration <= 0) {
      return;
    }
    const rect = els.waveformCanvas.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    const ratio = Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width));
    els.hiddenVideo.currentTime = ratio * state.analysis.originalDuration;
    renderFrameAtCurrentTime();
  }

  function bindEvents() {
    els.btnLang.addEventListener('click', function () {
      state.lang = nextLanguage[state.lang];
      applyI18n();
    });

    const openPicker = function () { els.videoFileInput.click(); };
    els.btnLoadHeader.addEventListener('click', openPicker);
    els.btnPickVideo.addEventListener('click', openPicker);
    els.btnDemoHeader.addEventListener('click', handleGenerateDemo);
    els.btnGenerateDemo.addEventListener('click', handleGenerateDemo);

    els.videoFileInput.addEventListener('change', function () {
      const file = els.videoFileInput.files && els.videoFileInput.files[0];
      if (file) {
        loadMediaBlob(file, file.name, null).catch(function (err) {
          els.demoStatusText.textContent = err && err.message ? err.message : 'Load error';
        });
      }
      els.videoFileInput.value = '';
    });

    els.dropzoneCard.addEventListener('dragover', function (ev) {
      ev.preventDefault();
      els.dropzoneCard.classList.add('drag-over');
    });
    els.dropzoneCard.addEventListener('dragleave', function () {
      els.dropzoneCard.classList.remove('drag-over');
    });
    els.dropzoneCard.addEventListener('drop', function (ev) {
      ev.preventDefault();
      els.dropzoneCard.classList.remove('drag-over');
      const file = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      if (file) {
        loadMediaBlob(file, file.name, null).catch(function (err) {
          els.demoStatusText.textContent = err && err.message ? err.message : 'Drop error';
        });
      }
    });

    const tabBtns = document.querySelectorAll('.tab-btn');
    for (let i = 0; i < tabBtns.length; i++) {
      tabBtns[i].addEventListener('click', function () {
        switchTab(this.getAttribute('data-tab'));
      });
    }

    els.btnPlayPause.addEventListener('click', function () {
      if (!state.analysis) {
        return;
      }
      if (state.isPlaying) {
        els.hiddenVideo.pause();
        state.isPlaying = false;
        els.btnPlayPause.textContent = tr('playBtn');
        renderFrameAtCurrentTime();
      } else {
        const cur = enforceJumpCutPlayback(els.hiddenVideo.currentTime || 0);
        els.hiddenVideo.currentTime = cur;
        els.hiddenVideo.play().then(function () {
          state.isPlaying = true;
          els.btnPlayPause.textContent = tr('pauseBtn');
          playbackLoop();
        }).catch(function () {});
      }
    });

    els.chkSkipSilences.addEventListener('change', function () {
      state.skipSilencesPreview = Boolean(els.chkSkipSilences.checked);
    });

    els.waveformCanvas.addEventListener('mousedown', function (ev) {
      state.waveformDragging = true;
      scrubWaveformFromEvent(ev);
    });
    globalThis.addEventListener('mousemove', function (ev) {
      if (state.waveformDragging) {
        scrubWaveformFromEvent(ev);
      }
    });
    globalThis.addEventListener('mouseup', function () {
      state.waveformDragging = false;
    });

    els.rngThreshold.addEventListener('input', function () {
      state.thresholdDb = Number(els.rngThreshold.value);
      els.valThreshold.textContent = state.thresholdDb + ' dB';
      runSilenceAnalysis();
      updateCliCommandPreview();
    });

    els.rngMinSilence.addEventListener('input', function () {
      state.minSilenceSec = Number(els.rngMinSilence.value);
      els.valMinSilence.textContent = state.minSilenceSec.toFixed(2) + ' s';
      runSilenceAnalysis();
      updateCliCommandPreview();
    });

    els.rngPadding.addEventListener('input', function () {
      state.paddingSec = Number(els.rngPadding.value);
      els.valPadding.textContent = state.paddingSec.toFixed(2) + ' s';
      runSilenceAnalysis();
      updateCliCommandPreview();
    });

    const aspectBtns = els.aspectModeGroup.querySelectorAll('.chip-btn');
    for (let i = 0; i < aspectBtns.length; i++) {
      aspectBtns[i].addEventListener('click', function () {
        for (let j = 0; j < aspectBtns.length; j++) {
          aspectBtns[j].classList.remove('active');
        }
        this.classList.add('active');
        state.aspectMode = this.getAttribute('data-aspect');
        renderFrameAtCurrentTime();
        updateCliCommandPreview();
      });
    }

    els.rngCropX.addEventListener('input', function () {
      const pct = Number(els.rngCropX.value);
      state.cropOffsetX = pct / 100;
      els.valCropX.textContent = pct + '%';
      renderFrameAtCurrentTime();
    });

    const presetBtns = els.captionPresetGroup.querySelectorAll('.chip-btn');
    for (let i = 0; i < presetBtns.length; i++) {
      presetBtns[i].addEventListener('click', function () {
        for (let j = 0; j < presetBtns.length; j++) {
          presetBtns[j].classList.remove('active');
        }
        this.classList.add('active');
        state.preset = this.getAttribute('data-preset');
        renderFrameAtCurrentTime();
        updateCliCommandPreview();
      });
    }

    els.rngWordsPerLine.addEventListener('input', function () {
      state.wordsPerLine = Number(els.rngWordsPerLine.value);
      els.valWordsPerLine.textContent = String(state.wordsPerLine);
      state.captionLines = CaptionsEngine.groupWordsIntoLines(state.cutWords, state.wordsPerLine);
      renderFrameAtCurrentTime();
    });

    els.rngCaptionY.addEventListener('input', function () {
      const val = Number(els.rngCaptionY.value);
      state.yRatio = val / 100;
      els.valCaptionY.textContent = val + '%';
      renderFrameAtCurrentTime();
    });

    els.rngCaptionScale.addEventListener('input', function () {
      state.fontScale = Number(els.rngCaptionScale.value);
      els.valCaptionScale.textContent = state.fontScale.toFixed(2) + 'x';
      renderFrameAtCurrentTime();
    });

    els.chkUppercase.addEventListener('change', function () {
      state.uppercase = Boolean(els.chkUppercase.checked);
      renderFrameAtCurrentTime();
    });

    els.btnWhisper.addEventListener('click', handleRunWhisper);

    els.btnImportSrt.addEventListener('click', function () {
      els.srtFileInput.click();
    });
    els.srtFileInput.addEventListener('change', function () {
      const file = els.srtFileInput.files && els.srtFileInput.files[0];
      if (file) {
        file.text().then(function (txt) {
          state.origWords = CaptionsEngine.parseSrtOrVtt(txt);
          rebuildCutCaptions();
          renderFrameAtCurrentTime();
        });
      }
      els.srtFileInput.value = '';
    });

    els.btnExportSrt.addEventListener('click', function () {
      const srt = CaptionsEngine.exportSrt(state.cutWords, state.wordsPerLine);
      if (!srt) {
        return;
      }
      const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = (state.fileName || 'clipcut').replace(/\.[^.]+$/, '') + '.srt';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });

    els.btnSyncScript.addEventListener('click', function () {
      const raw = els.txtScriptSync.value;
      if (!state.analysis || !raw.trim()) {
        return;
      }
      const synced = CaptionsEngine.syncScriptToSegments(raw, state.analysis.keepSegments);
      state.origWords = synced;
      state.cutWords = synced;
      state.captionLines = CaptionsEngine.groupWordsIntoLines(synced, state.wordsPerLine);
      updateCaptionStats();
      renderFrameAtCurrentTime();
    });

    els.selResolution.addEventListener('change', function () {
      state.resolution = els.selResolution.value;
    });

    els.btnExportVideo.addEventListener('click', handleExportVideo);
    els.btnCancelExport.addEventListener('click', function () {
      state.exportCancelled = true;
    });

    els.btnCopyCli.addEventListener('click', function () {
      const cmd = els.cliCommandPreview.textContent || '';
      if (navigator.clipboard && cmd) {
        navigator.clipboard.writeText(cmd).then(function () {
          els.btnCopyCli.textContent = tr('copiedCliBtn');
          setTimeout(function () {
            els.btnCopyCli.textContent = tr('copyCliBtn');
          }, 1400);
        }).catch(function () {});
      }
    });

    globalThis.addEventListener('resize', function () {
      if (state.analysis) {
        renderFrameAtCurrentTime();
      }
    });
  }

  bindEvents();
  applyI18n();
})();
