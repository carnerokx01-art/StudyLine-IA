pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

const DEFAULT_FALLBACK_MODELS = [
  'gemini-3.1-flash-lite-preview',
  'gemini-3.1-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.1-pro-preview',
  'gemini-4-argon',
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite'
];

const MODULE_LABELS_ES = {
  summary: 'Resumen',
  formulas: 'Fórmulas',
  cards: 'Tarjetas',
  quiz: 'Cuestionario',
  oral: 'Examen Oral'
};

let currentModule = 'summary';
let currentGeneratedData = null;
let availableModels = [...DEFAULT_FALLBACK_MODELS];
let cachedModulesData = {};
let failedModulesState = {};
let inFlightModulePromises = {};
let uploadedFilesList = [];
let lastSuccessfulModel = null;
let assistantSaveBannerHook = null;

/* =========================================
   PAISAJES DE DÍA (CLARO) Y NOCHE/ATARDECER (OSCURO)
========================================= */
const DAY_LANDSCAPES = [
  'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=2560&q=95',
  'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=2560&q=95',
  'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=2560&q=95',
  'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=2560&q=95',
  'https://images.unsplash.com/photo-1433086966358-54859d0ed716?auto=format&fit=crop&w=2560&q=95',
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=2560&q=95'
];

const NIGHT_AND_SUNSET_LANDSCAPES = [
  'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=2560&q=95',
  'https://images.unsplash.com/photo-1495616880078-8662c0c45882?auto=format&fit=crop&w=2560&q=95',
  'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=2560&q=95',
  'https://images.unsplash.com/photo-1534088568595-a066f410bcda?auto=format&fit=crop&w=2560&q=95',
  'https://images.unsplash.com/photo-1472214103451-9374bd1c798e?auto=format&fit=crop&w=2560&q=95',
  'https://images.unsplash.com/photo-1504608524841-42fe6f032b4b?auto=format&fit=crop&w=2560&q=95'
];

const bgLayerA = document.getElementById('landscapeBgA');
const bgLayerB = document.getElementById('landscapeBgB');
let activeBgLayer = bgLayerA;
let lastPickedUrl = { day: null, night: null };

function pickDistinctLandscape(isLightTheme) {
  const pool = isLightTheme ? DAY_LANDSCAPES : NIGHT_AND_SUNSET_LANDSCAPES;
  const key = isLightTheme ? 'day' : 'night';
  const candidates = pool.filter(url => url !== lastPickedUrl[key]);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)] || pool[0];
  lastPickedUrl[key] = chosen;
  return chosen;
}

function showInitialLandscape(isLightTheme) {
  if (!bgLayerA) return;
  const initialUrl = pickDistinctLandscape(isLightTheme);
  if (bgLayerB) {
    bgLayerB.classList.remove('active');
    bgLayerB.style.opacity = '0';
  }
  bgLayerA.src = initialUrl;
  bgLayerA.classList.add('active');
  bgLayerA.style.opacity = '1';
  activeBgLayer = bgLayerA;
}

function transitionLandscapeBackground(isLightTheme) {
  if (!bgLayerA || !bgLayerB) return;
  const nextUrl = pickDistinctLandscape(isLightTheme);
  const incomingLayer = activeBgLayer === bgLayerA ? bgLayerB : bgLayerA;
  const outgoingLayer = activeBgLayer;

  const activateLayers = () => {
    incomingLayer.src = nextUrl;
    requestAnimationFrame(() => {
      incomingLayer.classList.add('active');
      incomingLayer.style.opacity = '1';
      outgoingLayer.classList.remove('active');
      outgoingLayer.style.opacity = '0';
      activeBgLayer = incomingLayer;
    });
  };

  const preloader = new Image();
  preloader.onload = activateLayers;
  preloader.onerror = activateLayers;
  preloader.src = nextUrl;
}

const themeToggleBtn = document.getElementById('themeToggleBtn');

function applyTheme(isDark, animateBg = true) {
  if (isDark) {
    document.documentElement.removeAttribute('data-theme');
    themeToggleBtn.textContent = '🌙';
  } else {
    document.documentElement.setAttribute('data-theme', 'light');
    themeToggleBtn.textContent = '☀️';
  }

  if (animateBg) {
    transitionLandscapeBackground(!isDark);
  } else {
    showInitialLandscape(!isDark);
  }
}

function initTheme() {
  const manualPref = localStorage.getItem('studyline_theme');
  const isDark = manualPref !== null ? (manualPref === 'dark') : true;
  applyTheme(isDark, false);
}

themeToggleBtn.addEventListener('click', () => {
  const isCurrentlyLight = document.documentElement.hasAttribute('data-theme');
  const newDarkState = isCurrentlyLight;
  applyTheme(newDarkState, true);
  localStorage.setItem('studyline_theme', newDarkState ? 'dark' : 'light');
});

initTheme();

const el = {
  apiKeyInput: document.getElementById('apiKeyInput'),
  saveKeyBtn: document.getElementById('saveKeyBtn'),
  modelSelect: document.getElementById('modelSelect'),
  keyStatus: document.getElementById('keyStatus'),
  subject: document.getElementById('subject'),
  goal: document.getElementById('goal'),
  depthSelect: document.getElementById('depthSelect'),
  text: document.getElementById('text'),
  files: document.getElementById('files'),
  imageFiles: document.getElementById('imageFiles'),
  filePreviewContainer: document.getElementById('filePreviewContainer'),
  activeFileViewer: document.getElementById('activeFileViewer'),
  viewerTitle: document.getElementById('viewerTitle'),
  viewerContentBox: document.getElementById('viewerContentBox'),
  closeViewerBtn: document.getElementById('closeViewerBtn'),
  genBtn: document.getElementById('genBtn'),
  saveTopicBtn: document.getElementById('saveTopicBtn'),
  status: document.getElementById('status'),
  resultCard: document.getElementById('resultCard'),
  resultTitle: document.getElementById('resultTitle'),
  view: document.getElementById('view'),
  navTabBtns: document.querySelectorAll('.nav-tab-btn'),
  savedTopicsContainer: document.getElementById('savedTopicsContainer'),
  savedCountBadge: document.getElementById('savedCountBadge'),
  topTopicSubtitle: document.getElementById('topTopicSubtitle'),
  studyBanner: document.getElementById('studyBanner'),
  bannerSubject: document.getElementById('bannerSubject'),
  bannerGoal: document.getElementById('bannerGoal')
};

let belowSaveNoticeEl = null;
let belowSaveNoticeTimer = null;

function showBelowSaveMessage(msg, isError = false) {
  if (!el.saveTopicBtn || !el.saveTopicBtn.parentElement) return;

  let wrapper = document.getElementById('saveBtnStackWrapper');
  if (!wrapper) {
    wrapper = document.createElement('div');
    wrapper.id = 'saveBtnStackWrapper';
    wrapper.style.cssText = [
      'display: inline-flex;',
      'flex-direction: column;',
      'align-items: center;',
      'vertical-align: middle;',
      'flex-shrink: 0;'
    ].join('');
    el.saveTopicBtn.parentNode.insertBefore(wrapper, el.saveTopicBtn);
    wrapper.appendChild(el.saveTopicBtn);
  }

  if (!belowSaveNoticeEl) {
    belowSaveNoticeEl = document.createElement('div');
    belowSaveNoticeEl.id = 'saveBelowStatus';
    belowSaveNoticeEl.style.cssText = [
      'margin-top: 6px;',
      'font-size: 0.78rem;',
      'font-weight: 600;',
      'text-align: center;',
      'line-height: 1.2;',
      'color: var(--success);',
      'transition: opacity 0.25s ease;',
      'display: none;'
    ].join('');
    wrapper.appendChild(belowSaveNoticeEl);
  }

  belowSaveNoticeEl.style.color = isError ? 'var(--danger)' : 'var(--success)';
  belowSaveNoticeEl.textContent = msg;
  belowSaveNoticeEl.style.display = 'block';
  requestAnimationFrame(() => {
    belowSaveNoticeEl.style.opacity = '1';
  });

  clearTimeout(belowSaveNoticeTimer);
  belowSaveNoticeTimer = setTimeout(() => {
    if (!belowSaveNoticeEl) return;
    belowSaveNoticeEl.style.opacity = '0';
    setTimeout(() => {
      if (belowSaveNoticeEl && belowSaveNoticeEl.style.opacity === '0') {
        belowSaveNoticeEl.style.display = 'none';
        belowSaveNoticeEl.textContent = '';
      }
    }, 260);
  }, 4000);
}

function escapeHtmlBasic(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/* Solo limpia espacios dobles en PDFs sin unir palabras reales */
function repairBrokenPdfWords(input = '') {
  return String(input)
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/* Evita que signos de dinero ($4.10 MXN ... $1 MXN) sean interpretados como ecuaciones KaTeX */
function stripFalseCurrencyMath(text = '') {
  return String(text).replace(/\$([^$\n]+?)\$/g, (fullMatch, inner) => {
    const trimmed = inner.trim();

    // Si comienza con cifra monetaria (ej: "4.10 MXN por cada " o "10,000 MXN invertidos, la comunidad...")
    const startsWithMoneyAmount = /^\d[\d.,]*\s*(?:MXN|USD|EUR|CAD|COP|ARS|CLP|PEN|pesos?|dólares?|euros?|mil|millones|por|en|de|a|al|y|o|con|sin|invertid[oa]s?|recibe|equivale)\b/i.test(trimmed);

    // Si contiene varias palabras en español en prosa y no tiene símbolos LaTeX reales (\frac, ^, _, =, \sqrt, etc.)
    const hasRealLatexSyntax = /\\|[=<>^_+\-*/{}]/.test(trimmed);
    const wordCount = (trimmed.match(/[a-záéíóúüñA-ZÁÉÍÓÚÜÑ]{3,}/g) || []).length;
    const looksLikeProse = !hasRealLatexSyntax && wordCount >= 2;

    if (startsWithMoneyAmount || looksLikeProse) {
      return `＄${inner}＄`;
    }

    return fullMatch;
  });
}

/* Mantiene intactas las palabras y fórmulas, corrigiendo solo puntuación pegada y falsas ecuaciones de dinero */
function normalizeReadableSpacedText(raw = '') {
  const mathTokens = [];
  let s = stripFalseCurrencyMath(
    String(raw)
      .replace(/\text\{/g, '\\text{')
      .replace(/\frac\{/g, '\\frac{')
  ).replace(/(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)/g, (m) => {
    const idx = mathTokens.length;
    mathTokens.push(m);
    return `@@MATH${idx}@@`;
  });

  s = s
    .replace(/([a-zA-ZáéíóúüñÁÉÍÓÚÜÑ0-9]),([a-zA-ZáéíóúüñÁÉÍÓÚÜÑ])/g, '$1, $2')
    .replace(/([a-zA-ZáéíóúüñÁÉÍÓÚÜÑ0-9]);([a-zA-ZáéíóúüñÁÉÍÓÚÜÑ])/g, '$1; $2')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  return s.replace(/@@MATH(\d+)@@/g, (_, idx) => mathTokens[Number(idx)] || '');
}

function setModuleFailedStatus(modKey, reason = 'No se pudo generar este módulo.') {
  failedModulesState[modKey] = reason;
  updateNavTabIndicators();
}

function clearModuleFailedStatus(modKey) {
  delete failedModulesState[modKey];
  updateNavTabIndicators();
}

function updateNavTabIndicators() {
  el.navTabBtns.forEach(btn => {
    const mod = btn.dataset.module;
    const baseLabel = btn.dataset.baseLabel || btn.textContent.replace(/\s*⚠️.*$/, '').trim();
    btn.dataset.baseLabel = baseLabel;
    if (failedModulesState[mod]) {
      btn.innerHTML = `${baseLabel} <span title="${escapeHtmlBasic(failedModulesState[mod])}" style="color: var(--warning); font-weight: 800;">⚠️</span>`;
    } else {
      btn.textContent = baseLabel;
    }
  });
}

function renderModuleFallbackNotice(modKey) {
  const reason = failedModulesState[modKey];
  if (!reason) return '';

  const modName = MODULE_LABELS_ES[modKey] || modKey;
  return `
    <div class="status-banner warning" style="display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 14px; flex-wrap: wrap;">
      <span>⚠️ <strong>${escapeHtmlBasic(modName)} no se pudo generar:</strong> ${escapeHtmlBasic(reason)}</span>
      <button type="button" id="retrySingleModuleBtn" class="render-btn-secondary" style="padding: 6px 12px; font-size: 0.78rem; cursor: pointer;">
        Reintentar ${escapeHtmlBasic(modName)}
      </button>
    </div>
  `;
}

function bindRetrySingleModuleButton(modKey) {
  const retryBtn = document.getElementById('retrySingleModuleBtn');
  if (!retryBtn) return;

  retryBtn.onclick = async () => {
    delete cachedModulesData[modKey];
    clearModuleFailedStatus(modKey);
    await processModuleRequest(modKey);
  };
}

function isSupportedGeminiModel(modelName = '') {
  const clean = String(modelName).replace(/^models\//, '').trim().toLowerCase();
  if (!clean || !clean.startsWith('gemini-')) return false;

  const excludedPatterns = [
    '-image',
    '-tts',
    '-audio',
    'native-audio',
    'embedding',
    'imagen',
    'veo',
    'customtools'
  ];
  return !excludedPatterns.some(pat => clean.includes(pat));
}

function isQuotaOrRateLimitError(err) {
  const msg = String(err?.message || '').toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('quota') ||
    msg.includes('rate') ||
    msg.includes('limit') ||
    msg.includes('resource_exhausted') ||
    msg.includes('exceeded')
  );
}

function sortPreferredModels(modelsList = []) {
  const filtered = modelsList
    .map(m => String(m).replace(/^models\//, '').trim())
    .filter(isSupportedGeminiModel);

  const priority = [
    'gemini-3.1-flash-lite-preview',
    'gemini-3.1-flash-lite',
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-4-argon',
    'gemini-4-hydrogen',
    'gemini-4-neon',
    'gemini-4-carbon'
  ];

  return [...new Set(filtered)].sort((a, b) => {
    const idxA = priority.findIndex(p => a === p || a.includes(p));
    const idxB = priority.findIndex(p => b === p || b.includes(p));
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });
}

function safeParseJsonWithMathEscapes(rawText = '') {
  let cleaned = String(rawText).trim();
  const match = cleaned.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
  if (match) cleaned = match[0];

  const protectedLatex = cleaned.replace(
    /(?<!\\)\\(frac|tfrac|dfrac|text|textbf|textit|times|tan|theta|to|tau|bar|beta|binom|bmod|rho|right|rightarrow|neq|nabla|nu)\b/g,
    '\\\\$1'
  );

  try {
    return JSON.parse(protectedLatex);
  } catch (_) {
    let fixed = '';
    let inString = false;
    let escaped = false;

    for (let i = 0; i < protectedLatex.length; i++) {
      const ch = protectedLatex[i];
      if (!inString) {
        if (ch === '"') inString = true;
        fixed += ch;
        continue;
      }

      if (escaped) {
        escaped = false;
        fixed += ch;
        continue;
      }

      if (ch === '\\') {
        const next = protectedLatex[i + 1] || '';
        const validEscapeNext = ['"', '\\', '/', 'b', 'f', 'n', 'r', 't', 'u'];
        if (next === 'u' && /^[0-9a-fA-F]{4}/.test(protectedLatex.slice(i + 2, i + 6))) {
          fixed += ch;
          escaped = true;
        } else if (validEscapeNext.includes(next) && next !== 'u') {
          fixed += ch;
          escaped = true;
        } else {
          fixed += '\\\\';
        }
      } else if (ch === '"') {
        inString = false;
        fixed += ch;
      } else if (ch === '\n') {
        fixed += '\\n';
      } else if (ch === '\r') {
        fixed += '\\r';
      } else if (ch === '\t') {
        fixed += '\\t';
      } else {
        fixed += ch;
      }
    }

    return JSON.parse(fixed);
  }
}

const savedKey = localStorage.getItem('studyline_gemini_key') || '';
if (savedKey) {
  el.apiKeyInput.value = savedKey;
  fetchAvailableModels(savedKey);
} else {
  updateKeyStatus('', false);
}

renderSavedTopics();

el.saveKeyBtn.addEventListener('click', () => {
  const key = el.apiKeyInput.value.trim();
  localStorage.setItem('studyline_gemini_key', key);
  if (key) {
    fetchAvailableModels(key);
  } else {
    updateKeyStatus('', false);
  }
});

el.modelSelect.addEventListener('change', () => {
  const selected = el.modelSelect.value.trim();
  if (isSupportedGeminiModel(selected)) {
    lastSuccessfulModel = selected;
  }
});

async function fetchAvailableModels(key) {
  el.keyStatus.textContent = 'Buscando modelos Gemini...';
  el.keyStatus.style.color = '#38bdf8';

  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}`);
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error?.message || `Error HTTP ${res.status}`);
    }

    const data = await res.json();
    const validModels = (data.models || [])
      .filter(m => {
        const name = m.name.replace('models/', '');
        return isSupportedGeminiModel(name) && m.supportedGenerationMethods?.includes('generateContent');
      })
      .map(m => m.name.replace('models/', ''));

    if (validModels.length === 0) throw new Error('No se encontraron modelos compatibles.');

    availableModels = sortPreferredModels([...validModels, ...DEFAULT_FALLBACK_MODELS]);

    el.modelSelect.innerHTML = availableModels.map(m => `<option value="${m}">${m}</option>`).join('');
    if (lastSuccessfulModel && availableModels.includes(lastSuccessfulModel)) {
      el.modelSelect.value = lastSuccessfulModel;
    } else {
      lastSuccessfulModel = availableModels[0];
      el.modelSelect.value = lastSuccessfulModel;
    }
    updateKeyStatus(key, true, `${availableModels.length} modelos listos`);
  } catch (err) {
    availableModels = [...DEFAULT_FALLBACK_MODELS];
    el.modelSelect.innerHTML = availableModels.map(m => `<option value="${m}">${m}</option>`).join('');
    lastSuccessfulModel = availableModels[0];
    el.modelSelect.value = lastSuccessfulModel;
    updateKeyStatus(key, false, `Clave guardada (${err.message})`);
  }
}

function updateKeyStatus(key, isValid, customMsg = '') {
  if (key && isValid) {
    el.keyStatus.textContent = `✦ Activa: ${customMsg}`;
    el.keyStatus.style.color = 'var(--success)';
  } else if (key) {
    el.keyStatus.textContent = `✦ Guardada: ${customMsg}`;
    el.keyStatus.style.color = 'var(--warning)';
  } else {
    el.keyStatus.textContent = `Introduce tu Gemini API Key para comenzar.`;
    el.keyStatus.style.color = 'var(--danger)';
    el.modelSelect.innerHTML = '<option value="">Sin clave configurada</option>';
  }
}

function showStatus(msg, type = 'info', showLoadingSpinner = true) {
  el.status.className = `status-banner ${type}`;
  el.status.style.display = 'flex';
  el.status.innerHTML = showLoadingSpinner && type === 'info'
    ? `<span class="spinner"></span><span>${msg}</span>`
    : `<span>${msg}</span>`;
}

function hideStatus() {
  el.status.style.display = 'none';
}

function renderTabSkeleton(moduleType) {
  const titles = {
    summary: 'Generando Guía de Estudio...',
    formulas: 'Generando Fórmulas...',
    cards: 'Generando Tarjetas...',
    quiz: 'Generando Cuestionario...',
    oral: 'Generando Examen Oral...'
  };
  el.resultTitle.textContent = titles[moduleType] || 'Generando módulo...';
  el.resultCard.hidden = false;
  el.view.className = 'animate-fade-in';
  el.view.innerHTML = `
    <div class="skeleton-wrapper">
      <div class="skeleton-box skeleton-summary"></div>
      <div class="skeleton-grid">
        <div class="skeleton-box skeleton-card"></div>
        <div class="skeleton-box skeleton-card"></div>
      </div>
    </div>
  `;
}

el.navTabBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    el.navTabBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentModule = btn.dataset.module;

    if (cachedModulesData[currentModule] !== undefined) {
      renderResult(currentModule, cachedModulesData[currentModule]);
    } else {
      processModuleRequest(currentModule);
    }
  });
});

el.genBtn.addEventListener('click', async () => {
  await generateAllModulesSequential();
});

function buildEmergencyFallbackData(modKey, subject, rawText) {
  const snippet = String(rawText || subject || 'Sin contenido extraído')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 450);

  if (modKey === 'summary') {
    return {
      generalSummary: `Se alcanzó el límite temporal de uso en los modelos. Base del tema "${subject}": ${snippet}`,
      concepts: [
        {
          title: subject || 'Tema principal',
          desc: snippet,
          example: 'Intenta reintentar este módulo en un momento o cambia de modelo.',
          relevance: 'Límite o error temporal detectado en la generación.'
        }
      ]
    };
  }
  if (modKey === 'formulas') return [];
  if (modKey === 'cards') {
    return [
      {
        front: `¿Qué cubre el tema "${subject}"?`,
        back: snippet
      }
    ];
  }
  if (modKey === 'quiz') {
    return [
      {
        id: 0,
        question: `¿Cuál es el enfoque principal del material sobre "${subject}"?`,
        options: [
          snippet.slice(0, 90) || 'Revisar los apuntes cargados',
          'No aplica en este material',
          'Solo definición general',
          'Sin relación con el tema'
        ],
        answer: snippet.slice(0, 90) || 'Revisar los apuntes cargados'
      }
    ];
  }
  return [
    {
      id: 0,
      question: `Explica con tus palabras la idea principal de "${subject}".`,
      keyPoints: [subject, 'Idea central del apunte']
    }
  ];
}

function buildFallbackCardsFromCache(subject) {
  const cards = [];
  const summaryData = cachedModulesData.summary;
  const formulasData = Array.isArray(cachedModulesData.formulas)
    ? cachedModulesData.formulas
    : (cachedModulesData.formulas?.formulas || []);

  if (summaryData && typeof summaryData === 'object') {
    if (Array.isArray(summaryData.concepts)) {
      summaryData.concepts.forEach(c => {
        if (c?.title && c?.desc) {
          cards.push({
            front: `¿Qué es y cómo funciona "${c.title}"?`,
            back: `${c.desc}${c.example ? ` Ejemplo: ${c.example}` : ''}`
          });
        }
      });
    }
    if (cards.length === 0 && summaryData.generalSummary) {
      cards.push({
        front: `Idea central de ${subject}`,
        back: summaryData.generalSummary
      });
    }
  }

  formulasData.forEach((f, idx) => {
    if (f?.formula) {
      cards.push({
        front: f.name || `Fórmula ${idx + 1} de ${subject}`,
        back: `${f.formula}${f.explanation ? ` — ${f.explanation}` : ''}`
      });
    }
  });

  if (cards.length === 0) {
    cards.push({
      front: `Concepto principal de ${subject}`,
      back: 'Revisa la pestaña Resumen para ver los puntos clave de este tema.'
    });
  }

  return cards;
}

function withTimeout(promise, ms, fallbackValue) {
  return new Promise((resolve) => {
    let settled = false;
    const t = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallbackValue);
      }
    }, ms);

    promise.then(
      (val) => {
        if (!settled) {
          settled = true;
          clearTimeout(t);
          resolve(val !== undefined && val !== null ? val : fallbackValue);
        }
      },
      () => {
        if (!settled) {
          settled = true;
          clearTimeout(t);
          resolve(fallbackValue);
        }
      }
    );
  });
}

async function fetchWithModelFallback(text, inlineAttachments, subject, goal, depth, modKey, apiKey, initialModel, updateBanner = false) {
  const selectOptions = el.modelSelect
    ? Array.from(el.modelSelect.options).map(o => o.value.trim())
    : [];
  const preferred = el.modelSelect.value.trim();

  const pool = [
    preferred,
    initialModel,
    lastSuccessfulModel,
    ...selectOptions,
    ...availableModels,
    ...DEFAULT_FALLBACK_MODELS
  ];

  const modelsToTry = [...new Set(pool.filter(isSupportedGeminiModel))];

  let lastErr = null;
  let hitQuotaError = false;
  const moduleTimeout = (modKey === 'cards' || modKey === 'oral') ? 11000 : 14000;

  for (const mTry of modelsToTry) {
    try {
      if (updateBanner) {
        showStatus(`Generando con ${mTry}...`, 'info', true);
      }
      const data = await fetchModuleFromGemini(text, inlineAttachments, subject, goal, depth, modKey, apiKey, mTry, moduleTimeout);
      if (data !== null && data !== undefined) {
        lastSuccessfulModel = mTry;
        clearModuleFailedStatus(modKey);
        if (el.modelSelect && Array.from(el.modelSelect.options).some(opt => opt.value === mTry)) {
          el.modelSelect.value = mTry;
        }
        return data;
      }
    } catch (err) {
      lastErr = err;
      if (isQuotaOrRateLimitError(err)) {
        hitQuotaError = true;
        if (lastSuccessfulModel === mTry) {
          lastSuccessfulModel = null;
        }
      }
      await sleep(120);
    }
  }

  if (hitQuotaError) {
    setModuleFailedStatus(modKey, 'Límite de cuota alcanzado en los modelos.');
    showStatus('Límite alcanzado en los modelos; mostrando respaldo local.', 'warning', false);
    return buildEmergencyFallbackData(modKey, subject, text);
  }

  setModuleFailedStatus(modKey, lastErr?.message || 'No se pudo generar con IA.');
  throw lastErr || new Error('No se pudo generar el contenido.');
}

function getCombinedStudyText() {
  const manualNotes = el.text.value.trim();
  const docTexts = uploadedFilesList
    .filter(f => f.type === 'doc' && f.extractedText)
    .map(f => `[Archivo: ${f.name}]\n${f.extractedText}`)
    .join('\n\n');

  return [manualNotes, docTexts].filter(Boolean).join('\n\n---\n\n');
}

function getInlineAttachmentsPayload() {
  const attachments = [];
  uploadedFilesList.forEach(f => {
    if (f.payload) {
      attachments.push(f.payload);
    }
  });
  return attachments;
}

function cleanStudyTextForPrompt(raw = '', maxChars = 10000) {
  return repairBrokenPdfWords(String(raw))
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxChars);
}

function inferAutoSubject(modulesMap = {}, filesList = []) {
  const manualSubject = el.subject.value.trim();
  if (manualSubject) return manualSubject;

  const summaryData = modulesMap.summary;
  if (summaryData && typeof summaryData === 'object') {
    if (Array.isArray(summaryData.concepts) && summaryData.concepts[0]?.title) {
      const firstConcept = String(summaryData.concepts[0].title).trim();
      if (firstConcept.length >= 3) return firstConcept.slice(0, 70);
    }
    if (typeof summaryData.generalSummary === 'string' && summaryData.generalSummary.trim()) {
      const cleaned = summaryData.generalSummary
        .replace(/^(el documento|este material|se presenta|aborda|explica)\s+/i, '')
        .split(/[.;:]/)[0]
        .trim();
      if (cleaned) return cleaned.slice(0, 75);
    }
  }

  const formulasData = Array.isArray(modulesMap.formulas)
    ? modulesMap.formulas
    : (modulesMap.formulas?.formulas || []);
  if (formulasData[0]?.name) {
    return String(formulasData[0].name).trim().slice(0, 75);
  }

  if (filesList[0]?.name) {
    return String(filesList[0].name).replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 75);
  }

  return 'Tema generado con IA';
}

function buildTextFromSummary(summaryData) {
  if (!summaryData || typeof summaryData !== 'object') return '';
  const parts = [];
  if (summaryData.generalSummary) parts.push(summaryData.generalSummary);
  if (Array.isArray(summaryData.concepts)) {
    summaryData.concepts.forEach(c => {
      parts.push(`${c.title || ''}: ${c.desc || ''} ${c.example ? `(${c.example})` : ''}`);
    });
  }
  return parts.join('\n');
}

async function generateAllModulesSequential() {
  const combinedText = getCombinedStudyText();
  const inlineAttachments = getInlineAttachmentsPayload();
  const apiKey = (localStorage.getItem('studyline_gemini_key') || el.apiKeyInput.value).trim();
  const rawPreferred = el.modelSelect.value.trim() || lastSuccessfulModel || DEFAULT_FALLBACK_MODELS[0];
  const preferredModel = isSupportedGeminiModel(rawPreferred) ? rawPreferred : DEFAULT_FALLBACK_MODELS[0];
  const rawSubjectInput = el.subject.value.trim();
  const initialSubject = rawSubjectInput || (uploadedFilesList[0]?.name
    ? String(uploadedFilesList[0].name).replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 75)
    : 'Generando título...');
  const goal = el.goal.value.trim() || 'Estudio general';
  const depth = el.depthSelect.value;

  if (!apiKey) return showStatus('Falta la Gemini API Key.', 'error', false);
  if (!combinedText && inlineAttachments.length === 0) {
    return showStatus('Escribe apuntes, sube un documento/diapositivas o añade imágenes.', 'error', false);
  }

  el.genBtn.disabled = true;
  cachedModulesData = {};
  failedModulesState = {};
  updateNavTabIndicators();
  inFlightModulePromises = {};
  currentGeneratedData = null;

  el.bannerSubject.textContent = initialSubject;
  el.bannerGoal.textContent = `Objetivo: ${goal}`;
  el.studyBanner.hidden = false;

  renderTabSkeleton(currentModule || 'summary');
  showStatus('Generando estudio...', 'info', true);

  const maxCharsByDepth = { rapido: 6000, medio: 10000, extenso: 16000 };
  const trimmedText = cleanStudyTextForPrompt(combinedText, maxCharsByDepth[depth] || 10000);
  const activeModel = preferredModel;
  const hasImageAttachments = inlineAttachments.some(a => a.inline_data?.mime_type?.startsWith('image/'));

  const runModule = (modKey, needsAttachments, customText = trimmedText, updateBanner = false) => {
    const attachmentsForMod = needsAttachments ? inlineAttachments : [];
    const p = fetchWithModelFallback(
      customText,
      attachmentsForMod,
      initialSubject,
      goal,
      depth,
      modKey,
      apiKey,
      activeModel,
      updateBanner
    ).then(data => {
      if (data !== null && data !== undefined) {
        cachedModulesData[modKey] = data;
      }
      return data;
    }).catch((err) => {
      setModuleFailedStatus(modKey, err?.message || 'Error o tiempo de espera agotado.');
      const fallback = buildEmergencyFallbackData(modKey, initialSubject, customText);
      cachedModulesData[modKey] = fallback;
      return fallback;
    }).finally(() => {
      delete inFlightModulePromises[modKey];
    });

    inFlightModulePromises[modKey] = p;
    return p;
  };

  const summaryPromise = runModule('summary', !trimmedText || hasImageAttachments, trimmedText, true);
  const formulasPromise = runModule('formulas', !trimmedText || hasImageAttachments, trimmedText, false);

  let backgroundPromises = [formulasPromise];

  if (trimmedText) {
    backgroundPromises.push(
      runModule('cards', false, trimmedText, false),
      runModule('quiz', false, trimmedText, false),
      runModule('oral', false, trimmedText, false)
    );
  }

  try {
    const summaryData = await summaryPromise;

    if (!trimmedText && summaryData) {
      const extractedFromSummary = buildTextFromSummary(summaryData);
      const fallbackText = extractedFromSummary || initialSubject;

      backgroundPromises.push(
        runModule('cards', false, fallbackText, false),
        runModule('quiz', false, fallbackText, false),
        runModule('oral', false, fallbackText, false)
      );
    }

    const finalSubject = inferAutoSubject(cachedModulesData, uploadedFilesList);
    if (!el.subject.value.trim()) {
      el.subject.value = finalSubject;
    }

    const activeData = cachedModulesData[currentModule] !== undefined
      ? cachedModulesData[currentModule]
      : cachedModulesData['summary'];

    currentGeneratedData = {
      subject: finalSubject,
      goal,
      moduleType: currentModule,
      depth,
      data: activeData
    };

    el.topTopicSubtitle.textContent = finalSubject;
    el.bannerSubject.textContent = finalSubject;
    el.saveTopicBtn.disabled = false;
    el.saveTopicBtn.style.opacity = '1';
    el.resultCard.hidden = false;

    if (activeData !== undefined) {
      renderResult(currentModule, activeData);
      hideStatus();
    } else {
      await processModuleRequest(currentModule);
    }

    el.genBtn.disabled = false;
    Promise.allSettled(backgroundPromises);
  } catch (err) {
    showStatus(`Error en la generación: ${err.message}`, 'error', false);
    el.genBtn.disabled = false;
  }
}

async function processModuleRequest(moduleType) {
  if (cachedModulesData[moduleType] !== undefined) {
    renderResult(moduleType, cachedModulesData[moduleType]);
    return;
  }

  const subject = inferAutoSubject(cachedModulesData, uploadedFilesList);
  const goal = el.goal.value.trim() || 'Estudio general';
  const depth = el.depthSelect.value;
  const combinedText = getCombinedStudyText();
  const inlineAttachments = getInlineAttachmentsPayload();
  const apiKey = (localStorage.getItem('studyline_gemini_key') || el.apiKeyInput.value).trim();
  const rawModel = el.modelSelect.value.trim() || lastSuccessfulModel || DEFAULT_FALLBACK_MODELS[0];
  const preferredModel = isSupportedGeminiModel(rawModel) ? rawModel : DEFAULT_FALLBACK_MODELS[0];

  const summaryDerivedText = !combinedText && cachedModulesData.summary
    ? buildTextFromSummary(cachedModulesData.summary)
    : '';
  const textToSend = combinedText || summaryDerivedText;
  const attachmentsToSend = textToSend ? [] : inlineAttachments;

  if (!apiKey || (!textToSend && attachmentsToSend.length === 0)) {
    return;
  }

  renderTabSkeleton(moduleType);
  showStatus(`Cargando ${moduleType.toUpperCase()}...`, 'info', true);

  const pendingPromise = inFlightModulePromises[moduleType] || fetchWithModelFallback(
    textToSend,
    attachmentsToSend,
    subject,
    goal,
    depth,
    moduleType,
    apiKey,
    preferredModel,
    false
  );

  const fallbackForType = moduleType === 'cards'
    ? buildFallbackCardsFromCache(subject)
    : buildEmergencyFallbackData(moduleType, subject, textToSend);
  const waitMs = moduleType === 'cards' ? 12000 : 15000;

  try {
    const data = await withTimeout(pendingPromise, waitMs, fallbackForType);
    if (data !== null && data !== undefined) {
      cachedModulesData[moduleType] = data;
      if (currentModule === moduleType) {
        renderResult(moduleType, data);
      }
    }
    hideStatus();
  } catch (err) {
    setModuleFailedStatus(moduleType, err?.message || 'Error o tiempo de espera agotado.');
    if (currentModule === moduleType) {
      cachedModulesData[moduleType] = fallbackForType;
      renderResult(moduleType, fallbackForType);
      hideStatus();
    }
  }
}

function renderFilePreviews() {
  if (uploadedFilesList.length === 0) {
    el.filePreviewContainer.innerHTML = '';
    el.activeFileViewer.hidden = true;
    return;
  }

  el.filePreviewContainer.innerHTML = uploadedFilesList.map((fileItem, idx) => {
    const thumbContent = fileItem.type === 'image'
      ? `<img src="${fileItem.dataUrl || fileItem.src}" class="preview-thumb" alt="Vista previa">`
      : `<div class="preview-thumb">📄</div>`;

    return `
      <div class="preview-chip" onclick="openFileViewer(${idx})">
        ${thumbContent}
        <div class="preview-info">
          <div class="preview-name" title="${fileItem.name}">${fileItem.name}</div>
          <div class="preview-type">Clic para ver</div>
        </div>
        <button class="preview-remove" onclick="event.stopPropagation(); removeUploadedFile(${idx})" title="Eliminar">✕</button>
      </div>
    `;
  }).join('');
}

window.openFileViewer = (index) => {
  const item = uploadedFilesList[index];
  if (!item) return;
  displayFileInViewer(item);
};

function displayFileInViewer(item) {
  el.viewerTitle.textContent = `Visualizando: ${item.name}`;

  if (item.type === 'image' || (item.dataUrl && item.dataUrl.startsWith('data:image'))) {
    el.viewerContentBox.innerHTML = `<img src="${item.dataUrl || item.src}" alt="${item.name}">`;
  } else if (item.dataUrl && item.dataUrl.startsWith('data:application/pdf')) {
    el.viewerContentBox.innerHTML = `<embed src="${item.dataUrl}" type="application/pdf" width="100%" height="380px" style="border-radius: 8px;">`;
  } else {
    el.viewerContentBox.innerHTML = `<div style="width:100%; text-align:left; font-family:monospace; font-size:0.8rem; background:var(--bg-main); padding:12px; border-radius:8px; white-space:pre-wrap; max-height:300px; overflow-y:auto; color:var(--text-main);"><strong>Contenido (${item.name}):</strong>\n\n${item.extractedText || 'Sin texto.'}</div>`;
  }

  el.activeFileViewer.hidden = false;
  el.activeFileViewer.scrollIntoView({ behavior: 'smooth' });
}

el.closeViewerBtn.addEventListener('click', () => {
  el.activeFileViewer.hidden = true;
});

window.removeUploadedFile = (index) => {
  uploadedFilesList.splice(index, 1);
  renderFilePreviews();
};

async function extractTextFromPptx(arrayBuffer) {
  if (typeof JSZip === 'undefined') {
    throw new Error('La librería JSZip no está cargada.');
  }

  const zip = await JSZip.loadAsync(arrayBuffer);
  const slideFiles = Object.keys(zip.files)
    .filter(name => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = parseInt(a.match(/\d+/)[0], 10);
      const numB = parseInt(b.match(/\d+/)[0], 10);
      return numA - numB;
    });

  let fullSlideText = '';
  for (let i = 0; i < slideFiles.length; i++) {
    const slideNum = i + 1;
    const xmlStr = await zip.files[slideFiles[i]].async('string');
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlStr, 'application/xml');

    const allElements = Array.from(xmlDoc.getElementsByTagName('*'));
    const textTokens = [];

    allElements.forEach(node => {
      const localName = node.localName;
      if (localName === 't' && node.textContent) {
        textTokens.push(node.textContent);
      } else if (localName === 'br' || localName === 'p') {
        if (textTokens.length > 0 && textTokens[textTokens.length - 1] !== '\n') {
          textTokens.push('\n');
        }
      }
    });

    const slideBody = textTokens
      .join(' ')
      .replace(/\s*\n\s*/g, '\n')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();

    const notesPath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
    let notesBody = '';
    if (zip.files[notesPath]) {
      const notesXmlStr = await zip.files[notesPath].async('string');
      const notesDoc = parser.parseFromString(notesXmlStr, 'application/xml');
      const notesNodes = Array.from(notesDoc.getElementsByTagNameNS('*', 't'));
      notesBody = notesNodes.map(n => n.textContent).filter(Boolean).join(' ').trim();
    }

    if (slideBody || notesBody) {
      fullSlideText += `--- Diapositiva ${slideNum} ---\n${slideBody}`;
      if (notesBody) {
        fullSlideText += `\n[Notas de diapositiva ${slideNum}: ${notesBody}]`;
      }
      fullSlideText += '\n\n';
    }
  }
  return fullSlideText.trim();
}

el.files.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files);

  for (const file of files) {
    try {
      let fileText = '';
      let inlinePayload = null;

      const base64DataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (ev) => resolve(ev.target.result);
        reader.readAsDataURL(file);
      });

      const base64Raw = base64DataUrl.split(',')[1];
      const lowerName = file.name.toLowerCase();

      if (file.type === 'application/pdf' || lowerName.endsWith('.pdf')) {
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const textContent = await page.getTextContent();
          const rawPageText = textContent.items.map(item => item.str).join(' ');
          fileText += `--- Página ${i} ---\n` + repairBrokenPdfWords(rawPageText) + '\n\n';
        }
        if (file.size <= 12 * 1024 * 1024) {
          inlinePayload = { inline_data: { mime_type: 'application/pdf', data: base64Raw } };
        }
      } else if (lowerName.endsWith('.docx')) {
        const arrayBuffer = await file.arrayBuffer();
        const result = await mammoth.extractRawText({ arrayBuffer: arrayBuffer });
        fileText = result.value;
      } else if (lowerName.endsWith('.pptx')) {
        const arrayBuffer = await file.arrayBuffer();
        fileText = await extractTextFromPptx(arrayBuffer);
      } else {
        fileText = await file.text();
      }

      uploadedFilesList.push({
        name: file.name,
        type: 'doc',
        dataUrl: base64DataUrl,
        extractedText: fileText,
        payload: inlinePayload
      });
    } catch (err) {
      alert(`No se pudo leer el archivo ${file.name}: ${err.message}`);
    }
  }

  renderFilePreviews();
  el.files.value = '';
});

el.imageFiles.addEventListener('change', (e) => {
  const files = Array.from(e.target.files);
  files.forEach(file => {
    const reader = new FileReader();
    reader.onload = (uploadEvent) => {
      const fullDataUrl = uploadEvent.target.result;
      const base64String = fullDataUrl.split(',')[1];
      uploadedFilesList.push({
        name: file.name,
        type: 'image',
        src: fullDataUrl,
        dataUrl: fullDataUrl,
        payload: { inline_data: { mime_type: file.type || 'image/jpeg', data: base64String } }
      });
      renderFilePreviews();
    };
    reader.readAsDataURL(file);
  });
  el.imageFiles.value = '';
});

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/* =========================================
   BLINDAJE Y RENDERIZADO DE FÓRMULAS (KATEX)
========================================= */
function normalizeMathString(str = '', forceBlock = false) {
  let clean = normalizeReadableSpacedText(str)
    .replace(/```(?:latex|math|tex)?\s*/gi, '')
    .replace(/```/g, '')
    .replace(/`+(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)`+/g, '$1')
    .replace(/\\\[([\s\S]*?)\\\]/g, '$$$$$1$$$$')
    .replace(/\\\(([\s\S]*?)\\\)/g, '$$$1$$')
    .trim();

  if (forceBlock && clean && !clean.includes('$')) {
    clean = `$$${clean}$$`;
  }
  return clean;
}

function formatMathTextHtml(str = '', forceBlock = false) {
  const escaped = escapeHtmlBasic(normalizeMathString(str, forceBlock));
  return escaped.replace(/＄/g, '<span>$</span>');
}

function sanitizeAndRenderMath(containerEl) {
  if (!containerEl) return;

  containerEl.querySelectorAll('pre, code').forEach((codeBlock) => {
    const raw = codeBlock.textContent.trim();
    const looksLikeLatex =
      /^(\$\$[\s\S]+\$\$|\$[^$\n]+\$|\\\[[\s\S]+\\\]|\\\([\s\S]+\\\))$/.test(raw) ||
      /\\(frac|sqrt|sum|int|lim|alpha|beta|theta|pi|cdot|times|leq|geq|neq|approx|vec|hat|bar|left|right)\b/.test(raw);

    if (looksLikeLatex) {
      const span = document.createElement('span');
      const cleaned = raw.replace(/^```(?:latex|math|tex)?\s*/i, '').replace(/```$/i, '').trim();
      span.textContent = cleaned.startsWith('$') ? cleaned : `$$${cleaned}$$`;
      codeBlock.replaceWith(span);
    }
  });

  const walker = document.createTreeWalker(containerEl, NodeFilter.SHOW_TEXT, null);
  const textNodes = [];
  let currentNode;
  while ((currentNode = walker.nextNode())) {
    const parentTag = currentNode.parentElement?.tagName;
    if (parentTag !== 'SCRIPT' && parentTag !== 'STYLE' && parentTag !== 'TEXTAREA') {
      textNodes.push(currentNode);
    }
  }

  textNodes.forEach((node) => {
    const val = node.nodeValue;
    if (val && (val.includes('`') || val.includes('\\[') || val.includes('\\(') || val.includes('$'))) {
      node.nodeValue = stripFalseCurrencyMath(val)
        .replace(/`+(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)`+/g, '$1')
        .replace(/\\\[([\s\S]*?)\\\]/g, '$$$$$1$$$$')
        .replace(/\\\(([\s\S]*?)\\\)/g, '$$$1$$');
    }
  });

  if (typeof renderMathInElement === 'function') {
    renderMathInElement(containerEl, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false }
      ],
      throwOnError: false,
      strict: false,
      ignoredTags: ['script', 'noscript', 'style', 'textarea']
    });
  }

  // Restaura cualquier símbolo de moneda protegido después de renderizar KaTeX
  const postWalker = document.createTreeWalker(containerEl, NodeFilter.SHOW_TEXT, null);
  let postNode;
  while ((postNode = postWalker.nextNode())) {
    if (postNode.nodeValue && postNode.nodeValue.includes('＄')) {
      postNode.nodeValue = postNode.nodeValue.replace(/＄/g, '$');
    }
  }
}

async function fetchModuleFromGemini(text, inlineAttachments, subject, goal, depth, moduleType, apiKey, model, timeoutMs = 14000) {
  const safeModel = isSupportedGeminiModel(model) ? model : DEFAULT_FALLBACK_MODELS[0];
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${safeModel}:generateContent?key=${apiKey}`;

  const depthLimits = {
    rapido: { summary: 4, formulas: 3, cards: 5, quiz: 5, oral: 3 },
    medio: { summary: 6, formulas: 5, cards: 6, quiz: 6, oral: 4 },
    extenso: { summary: 8, formulas: 7, cards: 10, quiz: 10, oral: 5 }
  };

  const limits = depthLimits[depth] || depthLimits.medio;
  const formulaInstruction =
    'REGLAS ESTRICTAS DE REDACCIÓN Y FÓRMULAS: Escribe en español natural con espacios normales entre todas las palabras y números. Usa $...$ o $$...$$ ÚNICAMENTE para ecuaciones matemáticas cortas (nunca encierres oraciones, ejemplos ni cantidades de dinero como "$100 MXN" entre signos $...$). En JSON válido, duplica siempre la barra invertida de LaTeX (por ejemplo: $$SROI = \\\\frac{Valor\\\\ Social\\\\ Total}{Inversión\\\\ Total}$$).';

  const prompts = {
    summary: `Crea una guía de estudio completa, bien desarrollada y clara sobre "${subject}" (Objetivo: ${goal}). ${formulaInstruction} Devuelve ÚNICAMENTE un objeto JSON válido: {"generalSummary": "Síntesis amplia de 3 a 4 oraciones que explique el panorama general del tema, cómo se conectan sus partes y cómo ayuda a cumplir el objetivo.", "concepts": [{"title": "Concepto", "desc": "Explicación clara de 2 oraciones con su funcionamiento dentro del tema.", "example": "Ejemplo práctico breve y claro en 1 oración.", "relevance": "Punto clave para examen o error frecuente en 1 oración."}]} con ${limits.summary} conceptos de extensión equilibrada entre sí. Sin texto extra.`,
    formulas: `Extrae hasta ${limits.formulas} fórmulas principales de "${subject}". ${formulaInstruction} Si NO hay fórmulas, devuelve []. Devuelve ÚNICAMENTE un array JSON: [{"name": "Nombre", "formula": "$$Expresión LaTeX$$", "explanation": "Explicación detallada y clara", "whenToUse": "Cuándo aplicarla y en qué condiciones", "variables": [{"symbol": "$x$", "meaning": "Qué es", "units": "Unidad"}], "exampleTip": "Ejemplo o consejo práctico"}]. Sin texto extra.`,
    cards: `Genera ${limits.cards} tarjetas de estudio claras y bien explicadas sobre "${subject}". ${formulaInstruction} Devuelve ÚNICAMENTE un array JSON: [{"front": "Pregunta o concepto", "back": "Respuesta clara, completa y fácil de repasar"}]. Sin texto extra.`,
    quiz: `Genera ${limits.quiz} preguntas de opción múltiple sobre "${subject}". ${formulaInstruction} Devuelve ÚNICAMENTE un array JSON: [{"id": 0, "question": "Pregunta", "options": ["A", "B", "C", "D"], "answer": "Opción exacta"}]. Sin texto extra.`,
    oral: `Genera ${limits.oral} preguntas abiertas para examen oral sobre "${subject}" que pidan explicar el porqué y los fundamentos. ${formulaInstruction} Devuelve ÚNICAMENTE un array JSON: [{"id": 0, "question": "Pregunta abierta", "keyPoints": ["Punto clave 1", "Punto clave 2", "Punto clave 3"]}]. Sin texto extra.`
  };

  const promptText = `${prompts[moduleType]}\n\nMaterial de estudio:\n${text}`;
  const contentParts = [{ text: promptText }];
  if (inlineAttachments && inlineAttachments.length > 0) {
    inlineAttachments.forEach(att => contentParts.push(att));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const maxTokensForModule =
    depth === 'extenso'
      ? 4096
      : (moduleType === 'summary' ? 2800 : 1792);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: contentParts }],
        generationConfig: {
          response_mime_type: "application/json",
          maxOutputTokens: maxTokensForModule,
          temperature: 0.25
        }
      })
    });

    clearTimeout(timer);
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error?.message || `Error HTTP ${res.status}`);
    }

    const resData = await res.json();
    const rawText = resData.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) throw new Error('Respuesta vacía del servidor.');

    return safeParseJsonWithMathEscapes(rawText);
  } catch (err) {
    clearTimeout(timer);
    if (err.name === 'AbortError') throw new Error(`Tiempo agotado (${Math.round(timeoutMs / 1000)}s)`);
    throw err;
  }
}

async function renderResult(type, data) {
  if (data === null || data === undefined) return;
  el.view.className = 'animate-fade-in';
  const fallbackNoticeHtml = renderModuleFallbackNotice(type);

  if (type === 'summary') {
    el.resultTitle.textContent = 'Guía de Estudio y Conceptos Clave';

    const generalSummaryText = formatMathTextHtml(data.generalSummary || 'Resumen general no disponible.');
    const conceptsList = data.concepts || (Array.isArray(data) ? data : []);

    let html = `
      ${fallbackNoticeHtml}
      <div class="love-banner">
        <span style="font-size: 1.2rem;">❤️</span>
        <div><strong>Para Ti:</strong> ¡Tú puedes con todo, mi amor! Cada minuto que dedicas a estudiar te acerca a tu meta. Eres brillante, confía en tu preparación. ✨</div>
      </div>

      <div class="general-summary-box">
        <h4>📖 Panorama General de la Guía</h4>
        <p>${generalSummaryText}</p>
      </div>

      <div class="summary-header-row">
        <div>
          <h3 style="font-size: 1.05rem; font-weight: 800;">Conceptos Clave Indispensables</h3>
          <p style="font-size: 0.8rem; color: var(--text-muted);">${conceptsList.length} temas esenciales para dominar</p>
        </div>
        <input type="text" id="conceptSearch" class="summary-search-input" placeholder="Buscar término...">
      </div>
      <div class="concepts-grid" id="conceptsGridContainer">
    `;

    conceptsList.forEach(item => {
      const rawTitle = item.title || 'Concepto';
      const rawDesc = typeof item.desc === 'string' ? item.desc : (typeof item === 'string' ? item : '');
      const rawExample = item.example || 'Aplica este concepto en un caso práctico del tema para reforzarlo.';
      const rawRelevance = item.relevance || 'Fundamental para el examen.';

      const title = formatMathTextHtml(rawTitle);
      const desc = formatMathTextHtml(rawDesc);
      const example = formatMathTextHtml(rawExample);
      const relevance = formatMathTextHtml(rawRelevance);

      html += `
        <div class="concept-card" data-search="${escapeHtmlBasic(rawTitle.toLowerCase())} ${escapeHtmlBasic(rawDesc.toLowerCase())} ${escapeHtmlBasic(rawExample.toLowerCase())}">
          <div class="concept-card-top">
            <div class="concept-card-header">
              <div class="concept-title">${title}</div>
              <span class="concept-badge-exam">Guía</span>
            </div>
            <div class="concept-body">${desc}</div>
            <div class="concept-example-box">
              <div><strong>Ejemplo:</strong> ${example}</div>
            </div>
          </div>
          <div class="concept-footer-relevance">
            <strong>Clave / Cuidado:</strong> ${relevance}
          </div>
        </div>
      `;
    });

    html += `
      </div>
      <div class="action-cta-banner">
        <div>
          <div style="font-weight: 700; font-size: 0.92rem;">¿Lista para poner a prueba tu conocimiento?</div>
          <div style="font-size: 0.78rem; color: var(--text-muted);">Evalúa tu comprensión con tarjetas o un cuestionario.</div>
        </div>
        <div style="display:flex; gap:8px;">
          <button id="goToCardsBtn" class="render-btn-secondary" style="padding: 8px 12px; font-size:0.8rem;">Tarjetas</button>
          <button id="goToQuizBtn" class="render-btn-primary" style="padding: 8px 12px; font-size:0.8rem; width:auto;">Cuestionario</button>
        </div>
      </div>
    `;

    el.view.innerHTML = html;
    sanitizeAndRenderMath(el.view);

    document.getElementById('conceptSearch')?.addEventListener('input', (e) => {
      const query = e.target.value.toLowerCase();
      document.querySelectorAll('.concept-card').forEach(card => {
        const text = card.getAttribute('data-search') || '';
        card.style.display = text.includes(query) ? 'flex' : 'none';
      });
    });

    document.getElementById('goToCardsBtn').onclick = () => document.querySelector('[data-module="cards"]').click();
    document.getElementById('goToQuizBtn').onclick = () => document.querySelector('[data-module="quiz"]').click();

  } else if (type === 'formulas') {
    el.resultTitle.textContent = 'Fórmulas del Documento';
    const formulasList = Array.isArray(data) ? data : (data.formulas || []);

    if (formulasList.length === 0) {
      el.view.innerHTML = `
        ${fallbackNoticeHtml}
        <div class="empty-formulas-state">
          Este documento no contiene fórmulas.
        </div>
      `;
      bindRetrySingleModuleButton(type);
      return;
    }

    let html = `${fallbackNoticeHtml}<div class="formulas-list">`;
    formulasList.forEach((f, idx) => {
      const name = formatMathTextHtml(f.name || `Fórmula ${idx + 1}`);
      const exprHtml = formatMathTextHtml(f.formula || '', true);
      const explanation = formatMathTextHtml(f.explanation || '');
      const whenToUse = formatMathTextHtml(f.whenToUse || '');
      const exampleTip = formatMathTextHtml(f.exampleTip || '');

      let variablesHtml = '';
      if (Array.isArray(f.variables) && f.variables.length > 0) {
        variablesHtml = `
          <div class="formula-variables-box">
            <div class="formula-section-label">📌 Desglose de Variables y Unidades</div>
            <div class="formula-vars-grid">
              ${f.variables.map(v => {
                const sym = String(v.symbol || '').trim();
                const formattedSym = sym ? (sym.includes('$') ? formatMathTextHtml(sym) : formatMathTextHtml(`$${sym}$`)) : '';
                return `
                  <div class="formula-var-item">
                    <span class="formula-var-symbol">${formattedSym}</span>
                    <span class="formula-var-meaning">${formatMathTextHtml(v.meaning || '')}</span>
                    ${v.units ? `<span class="formula-var-units">[${formatMathTextHtml(v.units)}]</span>` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      } else if (typeof f.variables === 'string' && f.variables.trim()) {
        variablesHtml = `
          <div class="formula-variables">
            <strong>Variables:</strong> ${formatMathTextHtml(f.variables)}
          </div>
        `;
      }

      html += `
        <div class="formula-card">
          <div class="formula-card-header">
            <div class="formula-name">${name}</div>
            <span class="formula-badge">Fórmula ${idx + 1}</span>
          </div>

          <div class="formula-expression-box">${exprHtml}</div>

          <div class="formula-detail-block">
            <div class="formula-section-label">📖 Explicación Detallada</div>
            <p class="formula-explanation">${explanation}</p>
          </div>

          ${whenToUse ? `
            <div class="formula-when-box">
              <div class="formula-section-label">🎯 ¿Cuándo y cómo se aplica?</div>
              <p>${whenToUse}</p>
            </div>
          ` : ''}

          ${variablesHtml}

          ${exampleTip ? `
            <div class="formula-tip-box">
              <strong>💡 Consejo de estudio / aplicación:</strong> ${exampleTip}
            </div>
          ` : ''}
        </div>
      `;
    });
    html += `</div>`;
    el.view.innerHTML = html;
    sanitizeAndRenderMath(el.view);

  } else if (type === 'cards') {
    el.resultTitle.textContent = 'Tarjetas Flashcards';
    const allCards = Array.isArray(data) ? [...data] : [];
    let remainingCards = [...allCards];
    let idx = 0;

    const resetDeck = () => {
      remainingCards = [...allCards];
      idx = 0;
      const cardEl = document.getElementById('fcCard3d');
      if (cardEl) cardEl.classList.remove('flipped');
      updateCardView();
    };

    const updateCardView = () => {
      const totalCount = allCards.length;
      const masteredCount = Math.max(0, totalCount - remainingCards.length);
      const allDone = totalCount > 0 && remainingCards.length === 0;

      const completedBannerHtml = allDone
        ? `
          <div class="fc-completed-banner" role="status">
            <span>¡Aprendistes todas las tarjetas (${masteredCount} / ${totalCount})!</span>
            <button type="button" class="btn-fc-master" id="resetCardsBannerBtn">Restablecer mazo</button>
          </div>
        `
        : '';

      if (allDone) {
        el.view.innerHTML = `
          ${fallbackNoticeHtml}
          <div class="flashcard-wrapper">
            <div class="flashcard-top-bar">
              <div class="fc-counter-badge">
                <span>0 tarjetas pendientes</span>
                <span class="fc-mastered-chip">${masteredCount} / ${totalCount} aprendidas</span>
              </div>
            </div>

            ${completedBannerHtml}

            <div class="fc-card-3d" style="cursor: default;">
              <div class="fc-card-inner" style="transform: none;">
                <div class="fc-card-front" style="position: relative; backface-visibility: visible;">
                  <span class="fc-badge fc-badge-back">¡Completado!</span>
                  <div class="fc-main-text">Aprendistes todas las tarjetas</div>
                  <span class="fc-hint-flip">Puedes restablecer el mazo cuando quieras</span>
                </div>
              </div>
            </div>

            <div class="fc-controls-row" style="justify-content: center;">
              <button type="button" class="btn-fc-master" id="resetCardsBtn">Restablecer tarjetas</button>
            </div>
          </div>
        `;
        bindRetrySingleModuleButton(type);
        document.getElementById('resetCardsBtn')?.addEventListener('click', resetDeck);
        document.getElementById('resetCardsBannerBtn')?.addEventListener('click', resetDeck);
        return;
      }

      if (idx >= remainingCards.length) idx = 0;
      const c = remainingCards[idx];

      el.view.innerHTML = `
        ${fallbackNoticeHtml}
        <div class="flashcard-wrapper">
          <div class="flashcard-top-bar">
            <div class="fc-counter-badge">
              <span>Tarjeta ${idx + 1} de ${remainingCards.length} restantes</span>
              <span class="fc-mastered-chip">${masteredCount} / ${totalCount} aprendidas</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              ${masteredCount > 0 ? `<button type="button" class="btn-fc-nav" id="resetCardsQuickBtn">Reiniciar</button>` : ''}
              <span style="font-size:0.78rem; color:var(--text-muted);">Toca para voltear</span>
            </div>
          </div>

          <div class="fc-card-3d" id="fcCard3d">
            <div class="fc-card-inner">
              <div class="fc-card-front">
                <span class="fc-badge fc-badge-front">Pregunta / Concepto</span>
                <div class="fc-main-text">${formatMathTextHtml(c.front)}</div>
                <span class="fc-hint-flip">Toca para ver respuesta</span>
              </div>
              <div class="fc-card-back">
                <span class="fc-badge fc-badge-back">Respuesta Correcta</span>
                <div class="fc-main-text">${formatMathTextHtml(c.back)}</div>
                <span class="fc-hint-flip">Toca para volver</span>
              </div>
            </div>
          </div>

          <div class="fc-controls-row">
            <button type="button" class="btn-fc-nav" id="prevCardBtn">Anterior</button>
            <button type="button" class="btn-fc-flip" id="flipCardBtn">Girar</button>
            <button type="button" class="btn-fc-master" id="masterCardBtn">¡Me la sé!</button>
            <button type="button" class="btn-fc-nav" id="nextCardBtn">Siguiente</button>
          </div>
        </div>
      `;

      sanitizeAndRenderMath(el.view);
      bindRetrySingleModuleButton(type);

      const card3d = document.getElementById('fcCard3d');
      const flipBtn = document.getElementById('flipCardBtn');
      const toggleFlip = () => card3d.classList.toggle('flipped');

      card3d.onclick = toggleFlip;
      flipBtn.onclick = toggleFlip;

      document.getElementById('resetCardsQuickBtn')?.addEventListener('click', resetDeck);

      document.getElementById('prevCardBtn').onclick = () => {
        card3d.classList.remove('flipped');
        idx = (idx - 1 + remainingCards.length) % remainingCards.length;
        updateCardView();
      };
      document.getElementById('nextCardBtn').onclick = () => {
        card3d.classList.remove('flipped');
        idx = (idx + 1) % remainingCards.length;
        updateCardView();
      };
      document.getElementById('masterCardBtn').onclick = () => {
        remainingCards.splice(idx, 1);
        if (idx >= remainingCards.length) idx = 0;
        updateCardView();
      };
    };

    updateCardView();
    return;
  } else if (type === 'quiz') {
    el.resultTitle.textContent = 'Cuestionario de Opción Múltiple';
    const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
    let html = `${fallbackNoticeHtml}<div class="quiz-container">`;
    html += `
      <div class="quiz-progress-bar">
        <span>Evaluación (${data.length} preguntas)</span>
        <span id="liveScoreBadge">Listo</span>
      </div>
    `;

    data.forEach((q, i) => {
      html += `
        <div class="quiz-question-card" id="qCard-${i}">
          <span class="quiz-q-tag">Pregunta ${i + 1} de ${data.length}</span>
          <p class="quiz-q-title">${i + 1}. ${formatMathTextHtml(q.question)}</p>
      `;
      q.options.forEach((opt, optIdx) => {
        const letter = letters[optIdx] || String.fromCharCode(65 + optIdx);
        html += `
          <label class="quiz-option-label" id="label-q${i}-${optIdx}">
            <input type="radio" name="q${i}" value="${escapeHtmlBasic(opt)}" data-qid="${i}" data-correct="${encodeURIComponent(q.answer)}">
            <div class="quiz-letter-badge">${letter}</div>
            <span>${formatMathTextHtml(opt)}</span>
          </label>
        `;
      });
      html += `<div id="feedback-q${i}" style="margin-top: 8px; font-size: 0.82rem; font-weight: 600;" hidden></div>`;
      html += `</div>`;
    });

    html += `
      <div style="text-align: center; margin-top: 18px;">
        <button id="checkQuizBtn" class="render-btn-primary" style="padding: 12px 24px; font-size: 0.92rem; width:100%;">Calificar Cuestionario</button>
      </div>
      <div id="qRes" style="margin-top:14px;"></div>
    </div>`;

    el.view.innerHTML = html;
    sanitizeAndRenderMath(el.view);

    el.view.querySelectorAll('input[type="radio"]').forEach(input => {
      input.addEventListener('change', () => {
        const answeredCount = el.view.querySelectorAll('input[type="radio"]:checked').length;
        const badge = document.getElementById('liveScoreBadge');
        if (badge) badge.textContent = `Respondidas: ${answeredCount} / ${data.length}`;
      });
    });

    document.getElementById('checkQuizBtn').onclick = () => {
      let score = 0;

      data.forEach((q, i) => {
        const sel = document.querySelector(`input[name="q${i}"]:checked`);
        const feedbackBox = document.getElementById(`feedback-q${i}`);
        const parentCard = document.getElementById(`qCard-${i}`);
        const correctVal = q.answer;

        parentCard.querySelectorAll('input[type="radio"]').forEach(r => r.disabled = true);

        if (sel && sel.value === correctVal) {
          score++;
          sel.closest('.quiz-option-label').style.background = 'rgba(16, 185, 129, 0.12)';
          sel.closest('.quiz-option-label').style.borderColor = 'var(--success)';
          feedbackBox.innerHTML = `<span style="color: var(--success);">✨ ¡Correcto!</span>`;
        } else {
          if (sel) {
            sel.closest('.quiz-option-label').style.background = 'rgba(239, 68, 68, 0.12)';
            sel.closest('.quiz-option-label').style.borderColor = 'var(--danger)';
          }
          parentCard.querySelectorAll('input[type="radio"]').forEach(r => {
            if (r.value === correctVal) {
              r.closest('.quiz-option-label').style.background = 'rgba(16, 185, 129, 0.12)';
              r.closest('.quiz-option-label').style.borderColor = 'var(--success)';
            }
          });
          feedbackBox.innerHTML = `<span style="color: var(--danger);">❌ Respuesta correcta: <strong>${formatMathTextHtml(correctVal)}</strong></span>`;
        }
        feedbackBox.hidden = false;
        sanitizeAndRenderMath(feedbackBox);
      });

      const pct = Math.round((score / data.length) * 100);
      document.getElementById('qRes').innerHTML = `
        <div style="padding: 14px; background: rgba(99, 102, 241, 0.08); border-radius: 10px; border: 1px solid rgba(99, 102, 241, 0.25); color: var(--primary); text-align: center; font-size: 0.98rem;">
          <strong>Calificación final: ${score} / ${data.length} (${pct}%)</strong>
        </div>
      `;
      document.getElementById('qRes').scrollIntoView({ behavior: 'smooth' });
    };
  } else if (type === 'oral') {
    el.resultTitle.textContent = 'Simulador de Examen Oral';
    let idx = 0;

    const renderOral = () => {
      const q = data[idx];
      el.view.innerHTML = `
        ${fallbackNoticeHtml}
        <div class="oral-container">
          <div class="oral-meta-header">
            <span class="oral-difficulty-badge">Pregunta ${idx + 1} de ${data.length}</span>
            <button id="speakQuestionBtn" style="background:transparent; border:none; color:var(--text-muted); cursor:pointer; font-size:1rem;" title="Escuchar">🔊</button>
          </div>

          <h2 class="oral-question-title">${formatMathTextHtml(q.question)}</h2>

          <div class="oral-points-box">
            <div class="oral-points-title">✦ Puntos clave esperados:</div>
            <ul class="oral-points-list">
              ${(q.keyPoints || q.keywords || []).map(point => `<li>${formatMathTextHtml(point)}</li>`).join('')}
            </ul>
          </div>

          <div style="font-size: 0.8rem; font-weight: 600; margin-bottom: 6px; color: var(--text-muted);">
            Tu respuesta oral (micrófono o texto):
          </div>

          <div class="oral-input-wrapper">
            <textarea id="oralAnswerText" class="oral-textarea" placeholder="Habla o escribe tu respuesta..."></textarea>
            <button id="recMicBtn" class="oral-mic-btn" title="Micrófono">🎙️</button>
          </div>

          <div class="oral-footer-actions">
            <button id="clearOralBtn" style="background:transparent; color:var(--text-muted); border:none; font-weight:600; cursor:pointer; font-size:0.8rem;">Borrar</button>
            <div style="display:flex; gap:6px;">
              <button id="nextOralBtn" class="render-btn-secondary" style="padding: 8px 12px; font-size:0.8rem;">Siguiente</button>
              <button id="evalOralBtn" class="render-btn-primary" style="padding: 8px 14px; font-size:0.8rem; width:auto;">Evaluar</button>
            </div>
          </div>

          <div id="oralFeedbackContainer"></div>
        </div>
      `;

      sanitizeAndRenderMath(el.view);
      bindRetrySingleModuleButton(type);

      document.getElementById('speakQuestionBtn').onclick = () => {
        const u = new SpeechSynthesisUtterance(q.question.replace(/\$/g, ''));
        u.lang = 'es-ES';
        window.speechSynthesis.speak(u);
      };

      const recBtn = document.getElementById('recMicBtn');
      const textarea = document.getElementById('oralAnswerText');

      recBtn.onclick = () => {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) return alert('Reconocimiento de voz no soportado.');
        const r = new SR();
        r.lang = 'es-ES';
        r.start();
        recBtn.classList.add('listening');
        textarea.placeholder = 'Escuchando...';

        r.onresult = (e) => {
          textarea.value += (textarea.value ? ' ' : '') + e.results[0][0].transcript;
          recBtn.classList.remove('listening');
        };
        r.onerror = () => recBtn.classList.remove('listening');
        r.onend = () => recBtn.classList.remove('listening');
      };

      document.getElementById('clearOralBtn').onclick = () => {
        textarea.value = '';
        document.getElementById('oralFeedbackContainer').innerHTML = '';
      };

      document.getElementById('evalOralBtn').onclick = () => {
        const userText = textarea.value.trim().toLowerCase();
        if (!userText) return alert('Escribe o dicta tu respuesta.');

        const points = q.keyPoints || q.keywords || [];
        const matchedPoints = points.filter(p => {
          const words = p.toLowerCase().split(' ').filter(w => w.length > 3);
          return words.some(w => userText.includes(w));
        });

        const scorePct = Math.round((matchedPoints.length / points.length) * 100);
        const feedbackContainer = document.getElementById('oralFeedbackContainer');

        feedbackContainer.innerHTML = `
          <div class="oral-feedback-card">
            <h3 style="font-size: 0.92rem; font-weight: 700; margin-bottom: 6px; color: var(--primary);">
              Evaluación (${scorePct}% de cobertura)
            </h3>
            <ul style="margin-top: 4px; padding-left: 16px; font-size: 0.8rem;">
              ${points.map(p => {
                const found = matchedPoints.includes(p);
                return `<li style="color: ${found ? 'var(--success)' : 'var(--warning)'};">${found ? '✓' : '✗'} ${formatMathTextHtml(p)}</li>`;
              }).join('')}
            </ul>
          </div>
        `;
        sanitizeAndRenderMath(feedbackContainer);
        feedbackContainer.scrollIntoView({ behavior: 'smooth' });
      };

      document.getElementById('nextOralBtn').onclick = () => {
        idx = (idx + 1) % data.length;
        renderOral();
      };
    };

    renderOral();
    return;
  }

  bindRetrySingleModuleButton(type);
}

el.saveTopicBtn.addEventListener('click', () => {
  const hasCached = Object.keys(cachedModulesData).length > 0;
  if (!currentGeneratedData && !hasCached) {
    showBelowSaveMessage('Primero genera un tema antes de guardarlo.', true);
    return;
  }

  let topics = [];
  try {
    topics = JSON.parse(localStorage.getItem('studyline_saved_topics') || '[]');
  } catch (e) {
    topics = [];
  }

  const baseSubject = currentGeneratedData?.subject || inferAutoSubject(cachedModulesData, uploadedFilesList);
  const baseGoal = currentGeneratedData?.goal || el.goal.value.trim() || 'Estudio general';
  const baseDepth = currentGeneratedData?.depth || el.depthSelect.value;
  const activeData = cachedModulesData[currentModule] !== undefined ? cachedModulesData[currentModule] : (cachedModulesData['summary'] || currentGeneratedData?.data);

  const savedFilesSnapshot = uploadedFilesList.map(f => ({
    name: f.name,
    type: f.type,
    dataUrl: f.dataUrl,
    extractedText: f.extractedText || ''
  }));

  const newTopicFull = {
    id: Date.now(),
    date: new Date().toLocaleDateString('es-MX', { day: '2-digit', month: 'short' }),
    subject: baseSubject,
    goal: baseGoal,
    moduleType: currentModule,
    depth: baseDepth,
    data: activeData,
    allCachedData: cachedModulesData,
    filesSnapshot: savedFilesSnapshot
  };

  try {
    const updatedTopics = [newTopicFull, ...topics];
    localStorage.setItem('studyline_saved_topics', JSON.stringify(updatedTopics));
    renderSavedTopics();
    showBelowSaveMessage('Tema guardado en el historial.');
    if (typeof assistantSaveBannerHook === 'function') {
      assistantSaveBannerHook('(Guardado en el historial. Tu yo del futuro te va a agradecer tenerlo listo).');
    }
  } catch (err) {
    try {
      const newTopicLight = {
        ...newTopicFull,
        filesSnapshot: []
      };
      const updatedLight = [newTopicLight, ...topics];
      localStorage.setItem('studyline_saved_topics', JSON.stringify(updatedLight));
      renderSavedTopics();
      showBelowSaveMessage('Tema guardado (sin archivos adjuntos pesados).');
      if (typeof assistantSaveBannerHook === 'function') {
        assistantSaveBannerHook('(Guardado en el historial. Los archivos pesados no entraron, pero tu estudio quedó seguro).');
      }
    } catch (innerErr) {
      showBelowSaveMessage('Almacenamiento lleno. Elimina algún tema antiguo.', true);
    }
  }
});

function renderSavedTopics() {
  let topics = [];
  try {
    topics = JSON.parse(localStorage.getItem('studyline_saved_topics') || '[]');
  } catch (e) {
    topics = [];
  }
  el.savedCountBadge.textContent = topics.length;

  if (topics.length === 0) {
    el.savedTopicsContainer.innerHTML = '<p class="empty-notice">No hay temas guardados.</p>';
    return;
  }

  el.savedTopicsContainer.innerHTML = topics.map(t => {
    const hasFiles = t.filesSnapshot && t.filesSnapshot.length > 0;
    const modLabel = (t.moduleType || 'summary').toUpperCase();
    return `
      <div class="topic-item" style="flex-direction: column; align-items: stretch; gap: 6px;">
        <div class="topic-info" onclick="loadTopic(${t.id})">
          <div class="topic-title">${t.subject}</div>
          <div class="topic-meta">${modLabel} • ${t.date}</div>
        </div>
        ${hasFiles ? `
          <div style="display:flex; flex-direction:column; gap:4px; border-top: 1px solid var(--panel-border); padding-top: 6px;">
            ${t.filesSnapshot.map((file, fIdx) => `
              <button onclick="loadSavedFile(${t.id}, ${fIdx})" style="background:var(--bg-main); color:var(--primary); border:1px solid var(--panel-border); padding:3px 6px; font-size:0.68rem; border-radius:4px; text-align:left; cursor:pointer;">
                📂 ${file.name}
              </button>
            `).join('')}
          </div>
        ` : ''}
        <div style="display:flex; justify-content:flex-end;">
          <button class="btn-del" onclick="deleteTopic(${t.id})">Eliminar</button>
        </div>
      </div>
    `;
  }).join('');
}

window.loadTopic = (id) => {
  const topics = JSON.parse(localStorage.getItem('studyline_saved_topics') || '[]');
  const t = topics.find(item => item.id === id);
  if (!t) return;

  cachedModulesData = t.allCachedData || { [t.moduleType]: t.data };
  failedModulesState = {};
  updateNavTabIndicators();
  currentGeneratedData = t;

  if (t.filesSnapshot && t.filesSnapshot.length > 0) {
    uploadedFilesList = t.filesSnapshot.map(f => ({
      name: f.name,
      type: f.type,
      dataUrl: f.dataUrl,
      extractedText: f.extractedText
    }));
    renderFilePreviews();
  }

  el.subject.value = t.subject;
  el.topTopicSubtitle.textContent = t.subject;
  el.bannerSubject.textContent = t.subject;
  el.bannerGoal.textContent = `Objetivo: ${t.goal || 'Estudio'}`;
  el.studyBanner.hidden = false;
  el.resultCard.hidden = false;
  el.saveTopicBtn.disabled = false;
  el.saveTopicBtn.style.opacity = '1';

  const moduleData = cachedModulesData[currentModule] !== undefined ? cachedModulesData[currentModule] : t.data;
  renderResult(currentModule, moduleData);
  el.resultCard.scrollIntoView({ behavior: 'smooth' });
};

window.loadSavedFile = (topicId, fileIndex) => {
  const topics = JSON.parse(localStorage.getItem('studyline_saved_topics') || '[]');
  const t = topics.find(item => item.id === topicId);
  if (!t || !t.filesSnapshot || !t.filesSnapshot[fileIndex]) return;

  const fileItem = t.filesSnapshot[fileIndex];
  displayFileInViewer(fileItem);
};

window.deleteTopic = (id) => {
  let topics = JSON.parse(localStorage.getItem('studyline_saved_topics') || '[]');
  topics = topics.filter(item => item.id !== id);
  localStorage.setItem('studyline_saved_topics', JSON.stringify(topics));
  renderSavedTopics();
};

const secretVlssBtn = document.getElementById('secretVlssBtn');
const matrixCanvas = document.getElementById('matrixCanvas');
let matrixInterval = null;
let isVlssActive = false;

function initMatrixRain() {
  const ctx = matrixCanvas.getContext('2d');
  matrixCanvas.width = window.innerWidth;
  matrixCanvas.height = window.innerHeight;
  const chars = '日ﾊﾐﾋｰｳｼﾅﾓﾆｻﾜﾂｵﾘｱﾎﾃﾏｹﾒｴｶｷﾑﾕﾗｾﾈｽﾀﾇﾍ1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const fontSize = 16;
  const columns = matrixCanvas.width / fontSize;
  const drops = Array(Math.floor(columns)).fill(1);

  matrixInterval = setInterval(() => {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
    ctx.fillRect(0, 0, matrixCanvas.width, matrixCanvas.height);
    ctx.fillStyle = '#10b981';
    ctx.font = fontSize + 'px monospace';

    drops.forEach((drop, i) => {
      const text = chars.charAt(Math.floor(Math.random() * chars.length));
      ctx.fillText(text, i * fontSize, drop * fontSize);
      if (drop * fontSize > matrixCanvas.height && Math.random() > 0.975) drops[i] = 0;
      drops[i]++;
    });
  }, 33);
}

secretVlssBtn.addEventListener('click', () => {
  isVlssActive = !isVlssActive;
  const vlssAudio = document.getElementById('vlssAudio');

  if (isVlssActive) {
    document.documentElement.setAttribute('data-theme', 'vlss55');
    matrixCanvas.style.display = 'block';
    initMatrixRain();
    secretVlssBtn.style.background = '#047857';
    vlssAudio?.play().catch(() => {});
  } else {
    document.documentElement.removeAttribute('data-theme');
    matrixCanvas.style.display = 'none';
    clearInterval(matrixInterval);
    secretVlssBtn.style.background = '';
    vlssAudio?.pause();
  }
});

window.addEventListener('resize', () => {
  if (isVlssActive && matrixCanvas) {
    matrixCanvas.width = window.innerWidth;
    matrixCanvas.height = window.innerHeight;
  }
});

/* =========================================
   ASISTENTE ESTILO SIGNERY — CLICS + AUDIOS
========================================= */
function startRpgAssistant() {
  const assistantWidget = document.getElementById('rpgAssistantWidget');
  const speechBubble = document.getElementById('rpgSpeechBubble');
  const bubbleText = document.getElementById('rpgBubbleText');
  const closeBtn = document.getElementById('rpgBubbleClose');
  const spriteBtn = document.getElementById('rpgSpriteBtn');
  const genButton = document.getElementById('genBtn');
  const resultCard = document.getElementById('resultCard');
  const secretVlssBtnEl = document.getElementById('secretVlssBtn');
  const filesInput = document.getElementById('files');
  const imageFilesInput = document.getElementById('imageFiles');
  const viewContainer = document.getElementById('view');

  const dropAudioEl = document.getElementById('rpgDropAudio');
  const readyAudioEl = document.getElementById('rpgReadyAudio');
  const generatingAudioEl = document.getElementById('rpgGeneratingAudio');
  const cardsMasteredAudioEl = document.getElementById('rpgCardsMasteredAudio');
  const quizGreatAudioEl = document.getElementById('rpgQuizGreatAudio');
  const quizFailAudioEl = document.getElementById('rpgQuizFailAudio');
  const restoreAudioEl = document.getElementById('rpgRestoreAudio');
  const emptyInputAudioEl = document.getElementById('rpgEmptyInputAudio');

  const clickAudios = [
    document.getElementById('rpgClickAudio0'),
    document.getElementById('rpgClickAudio1'),
    document.getElementById('rpgClickAudio2'),
    document.getElementById('rpgClickAudio3'),
    document.getElementById('rpgClickAudio4')
  ];

  if (!assistantWidget || !speechBubble || !bubbleText) return;

  let dismissBtn = document.getElementById('rpgDismissBtn');
  if (!dismissBtn && spriteBtn && spriteBtn.parentElement) {
    dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.id = 'rpgDismissBtn';
    dismissBtn.title = 'Quitar asistente';
    dismissBtn.textContent = '✕';
    dismissBtn.style.cssText = [
      'pointer-events: auto;',
      'position: relative;',
      'align-self: flex-end;',
      'margin-bottom: 4px;',
      'background: var(--panel-bg);',
      'color: var(--text-muted);',
      'border: 1px solid var(--panel-border);',
      'border-radius: 999px;',
      'width: 20px;',
      'height: 20px;',
      'font-size: 0.68rem;',
      'font-weight: 800;',
      'line-height: 1;',
      'cursor: pointer;',
      'display: inline-flex;',
      'align-items: center;',
      'justify-content: center;',
      'opacity: 0.8;',
      'transition: transform 0.15s ease, color 0.2s ease, opacity 0.2s ease;'
    ].join('');
    dismissBtn.addEventListener('mouseenter', () => {
      dismissBtn.style.opacity = '1';
      dismissBtn.style.color = 'var(--danger)';
      dismissBtn.style.transform = 'scale(1.1)';
    });
    dismissBtn.addEventListener('mouseleave', () => {
      dismissBtn.style.opacity = '0.8';
      dismissBtn.style.color = 'var(--text-muted)';
      dismissBtn.style.transform = 'scale(1)';
    });
    assistantWidget.insertBefore(dismissBtn, spriteBtn);
  }

  let restoreBtn = document.getElementById('restoreRpgBtn');
  if (!restoreBtn) {
    restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.id = 'restoreRpgBtn';
    restoreBtn.className = 'rpg-restore-btn';
    restoreBtn.textContent = '🪧 Regresar cartel';
    restoreBtn.title = 'Regresar al asistente';
    restoreBtn.hidden = true;
    restoreBtn.style.display = 'none';
    document.body.appendChild(restoreBtn);
  }

  const signeryClickInteractions = [
    {
      text: '(¡Hola, pequeño! La verdadera pista para el examen estaba en repasar tus apuntes... o el pasto se pondrá verde de envidia).',
      audioIndex: 0
    },
    {
      text: '(¡Sí! Exactamente así. Sigue leyendo el resumen y verás que todo encaja).',
      audioIndex: 1
    },
    {
      text: '(¡Sonríe de nuevo! Ya llevas buen avance; dale un vistazo a las tarjetas antes de cerrar).',
      audioIndex: 2
    },
    {
      text: '(Casi siempre la respuesta está en entender el concepto, no en memorizarlo a ciegas).',
      audioIndex: 3
    },
    {
      text: '(¡Oye, solo estoy intentando ayudar! No me mires como si fuera un letrero cualquiera).',
      audioIndex: 4
    }
  ];

  let typingTimer = null;
  let autoHideTimer = null;
  let dropStopTimer = null;
  let isGeneratingStudy = false;
  let isDismissing = false;
  let announcedAllMastered = false;
  let spriteClickCount = 0;

  function isSignerySignVisible() {
    if (isDismissing) return false;
    const style = window.getComputedStyle(assistantWidget);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  function stopAllClickAudios() {
    clickAudios.forEach((aud) => {
      if (aud) {
        aud.pause();
        aud.currentTime = 0;
      }
    });
  }

  function playAudioClip(audioEl, maxDurationMs = 0) {
    const sourceEl = audioEl?.querySelector('source');
    const audioSrc = audioEl?.currentSrc || sourceEl?.getAttribute('src') || '';
    if (!audioEl || !audioSrc || audioEl.error) return;

    try {
      if (audioEl.readyState < 2) {
        audioEl.load();
      }
      audioEl.pause();
      audioEl.currentTime = 0;
      audioEl.volume = 1;
      const promise = audioEl.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch((err) => {
          console.warn(`No se pudo reproducir ${audioSrc}:`, err);
        });
      }

      if (maxDurationMs > 0) {
        clearTimeout(dropStopTimer);
        dropStopTimer = setTimeout(() => {
          audioEl.pause();
          audioEl.currentTime = 0;
        }, maxDurationMs);
      }
    } catch (e) {
      console.warn('Error al reproducir clip de audio:', e);
    }
  }

  function hideBubble() {
    clearInterval(typingTimer);
    clearTimeout(autoHideTimer);
    speechBubble.hidden = true;
    speechBubble.style.display = 'none';
  }

  function dismissAssistantWithFall() {
    if (isDismissing) return;
    isDismissing = true;
    stopAllClickAudios();
    hideBubble();
    playAudioClip(dropAudioEl, 2000);
    assistantWidget.classList.remove('returning-in');
    assistantWidget.classList.add('falling-away');

    setTimeout(() => {
      assistantWidget.style.display = 'none';
      if (restoreBtn) {
        restoreBtn.hidden = false;
        restoreBtn.style.display = 'inline-flex';
      }
    }, 860);
  }

  function restoreAssistantCartel() {
    if (!isDismissing) return;
    isDismissing = false;

    if (restoreBtn) {
      restoreBtn.hidden = true;
      restoreBtn.style.display = 'none';
    }

    assistantWidget.classList.remove('falling-away');
    assistantWidget.classList.remove('returning-in');
    assistantWidget.style.display = 'flex';

    void assistantWidget.offsetWidth;
    assistantWidget.classList.add('returning-in');

    playAudioClip(restoreAudioEl);
    showBubbleText('(¡Aquí estoy de vuelta! No me deshago tan fácil).', 7000);

    setTimeout(() => {
      assistantWidget.classList.remove('returning-in');
    }, 600);
  }

  function showBubbleText(message, autoHideMs = 8000) {
    if (!message || !isSignerySignVisible()) return;
    clearInterval(typingTimer);
    clearTimeout(autoHideTimer);

    speechBubble.hidden = false;
    speechBubble.style.display = 'block';
    bubbleText.textContent = '';

    let i = 0;
    typingTimer = setInterval(() => {
      bubbleText.textContent += message.charAt(i);
      i += 1;
      if (i >= message.length) {
        clearInterval(typingTimer);
        bubbleText.textContent = message;
      }
    }, 20);

    if (autoHideMs > 0) {
      autoHideTimer = setTimeout(() => {
        if (!isGeneratingStudy) {
          hideBubble();
        }
      }, autoHideMs);
    }
  }

  assistantSaveBannerHook = (msg) => {
    if (!isSignerySignVisible()) {
      hideBubble();
      return;
    }
    showBubbleText(msg, 6500);
  };

  dismissBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    dismissAssistantWithFall();
  });

  restoreBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    restoreAssistantCartel();
  });

  closeBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    hideBubble();
  });

  spriteBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (isGeneratingStudy || !isSignerySignVisible()) return;

    const item = signeryClickInteractions[spriteClickCount % signeryClickInteractions.length];
    spriteClickCount += 1;

    stopAllClickAudios();
    playAudioClip(clickAudios[item.audioIndex]);
    showBubbleText(item.text, 8500);
  });

  setTimeout(() => {
    if (!isGeneratingStudy && isSignerySignVisible()) {
      showBubbleText(
        '(Es Signery.) ¡Hola! La verdadera pista para el examen estaba en abrir Studyline y ponerte a estudiar.',
        8500
      );
    }
  }, 600);

  if (genButton) {
    genButton.addEventListener('click', () => {
      if (!isSignerySignVisible()) return;

      const hasText = Boolean(el.text?.value.trim());
      const hasUploadedFiles = Array.isArray(uploadedFilesList) && uploadedFilesList.length > 0;
      const hasSelectedDoc = Boolean(filesInput?.files?.length);
      const hasSelectedImg = Boolean(imageFilesInput?.files?.length);
      const hasAnyInput = hasText || hasUploadedFiles || hasSelectedDoc || hasSelectedImg;

      if (!hasAnyInput) {
        playAudioClip(emptyInputAudioEl);
        showBubbleText(
          '(Oye, todavía no pusiste apuntes ni archivos. Agrega algo primero para que pueda armar tu estudio).',
          7000
        );
        return;
      }

      isGeneratingStudy = true;
      announcedAllMastered = false;
      playAudioClip(generatingAudioEl);
      showBubbleText(
        '(Un momento... Signery está leyendo cada página y armando tu estudio. No te vayas lejos).',
        0
      );

      const btnObserver = new MutationObserver(() => {
        if (!genButton.disabled && isGeneratingStudy) {
          btnObserver.disconnect();
          isGeneratingStudy = false;
          if (resultCard && !resultCard.hidden && isSignerySignVisible()) {
            playAudioClip(readyAudioEl);
            showBubbleText(
              '(¡Listo! Ya quedó preparado tu material. Prometo no discutir con el temario... hoy).',
              7500
            );
          } else {
            hideBubble();
          }
        }
      });

      btnObserver.observe(genButton, { attributes: true, attributeFilter: ['disabled'] });
    });
  }

  filesInput?.addEventListener('change', () => {
    if (!isGeneratingStudy && isSignerySignVisible() && filesInput.files?.length) {
      showBubbleText(
        '(Documento listo. Ya puedes generar tu resumen, fórmulas, tarjetas y exámenes).',
        6500
      );
    }
  });

  imageFilesInput?.addEventListener('change', () => {
    if (!isGeneratingStudy && isSignerySignVisible() && imageFilesInput.files?.length) {
      showBubbleText(
        '(¡Imagen cargada! Prometo no olerla más de una vez antes de analizarla).',
        6500
      );
    }
  });

  secretVlssBtnEl?.addEventListener('click', () => {
    if (!isSignerySignVisible()) return;
    if (isVlssActive) {
      showBubbleText('(Modo VLSS55 activo. Modo concentración máxima en marcha).', 6500);
    } else {
      showBubbleText('(Volvimos al tema normal. ¡Sigamos avanzando!).', 5500);
    }
  });

  viewContainer?.addEventListener('click', (e) => {
    if (isGeneratingStudy || !isSignerySignVisible()) return;

    if (e.target.closest('#resetCardsBtn, #resetCardsBannerBtn, #resetCardsQuickBtn')) {
      announcedAllMastered = false;
      return;
    }

    if (e.target.closest('#masterCardBtn')) {
      const cardsData = cachedModulesData.cards;
      const masteredChip = viewContainer.querySelector('.fc-mastered-chip');
      if (Array.isArray(cardsData) && cardsData.length > 0 && masteredChip) {
        const match = masteredChip.textContent.match(/\d+/);
        const currentMastered = match ? parseInt(match[0], 10) : 0;
        const nextMastered = Math.min(cardsData.length, currentMastered + 1);
        if (nextMastered >= cardsData.length && !announcedAllMastered) {
          announcedAllMastered = true;
          playAudioClip(cardsMasteredAudioEl);
          showBubbleText(
            '(¡Todas las tarjetas dominadas! Ya no tienes excusa para fallar esa parte).',
            9000
          );
        }
      }
    }

    if (e.target.closest('#checkQuizBtn')) {
      setTimeout(() => {
        const qResText = document.getElementById('qRes')?.textContent || '';
        const pctMatch = qResText.match(/\((\d+)%\)/);
        if (pctMatch) {
          const pct = parseInt(pctMatch[1], 10);
          if (pct >= 80) {
            playAudioClip(quizGreatAudioEl);
            showBubbleText(`(¡${pct}%! Qué nivel. Dominas este tema sin necesidad de soplos).`, 8500);
          } else {
            playAudioClip(quizFailAudioEl);
            if (pct >= 50) {
              showBubbleText(`(Buen intento: ${pct}%. Repasa las que fallaste y vas a subir).`, 8500);
            } else {
              showBubbleText(`(${pct}%... Nada que no se arregle repasando el resumen o las tarjetas).`, 9000);
            }
          }
        }
      }, 80);
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startRpgAssistant);
} else {
  startRpgAssistant();
}

/* =========================================
   MODO DESCANSO (5 MINUTOS + RÍOS EN BOSQUES + REGRESO CON AUDIO)
========================================= */
function initBreakMode() {
  const breakModeBtn = document.getElementById('breakModeBtn');
  const breakOverlay = document.getElementById('breakOverlay');
  const imgA = document.getElementById('breakNatureImgA');
  const imgB = document.getElementById('breakNatureImgB');
  const breakNatureCanvas = document.getElementById('breakNatureCanvas');
  const breakTimerDisplay = document.getElementById('breakTimerDisplay');
  const exitBreakBtn = document.getElementById('exitBreakBtn');
  const breakRelaxAudio = document.getElementById('breakRelaxAudio');
  const vlssAudio = document.getElementById('vlssAudio');

  if (!breakModeBtn || !breakOverlay || !breakTimerDisplay) return;

  const FOREST_RIVER_IMAGES = [
    'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=2560&q=95',
    'https://images.unsplash.com/photo-1433086966358-54859d0ed716?auto=format&fit=crop&w=2560&q=95',
    'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=2560&q=95',
    'https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=2560&q=95',
    'https://images.unsplash.com/photo-1502082553048-f009c37129b9?auto=format&fit=crop&w=2560&q=95',
    'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=2560&q=95'
  ];

  const BREAK_DURATION_SECONDS = 5 * 60;
  const SLIDE_INTERVAL_MS = 12000;
  let remainingSeconds = BREAK_DURATION_SECONDS;
  let breakInterval = null;
  let slideshowInterval = null;
  let animFrameId = null;
  let wasVlssPlayingBeforeBreak = false;

  let currentImgIdx = 0;
  let activeImgLayer = imgA;
  let standbyImgLayer = imgB;

  function showForestRiverImage(index, immediate = false) {
    if (!imgA || !imgB || FOREST_RIVER_IMAGES.length === 0) return;
    const targetUrl = FOREST_RIVER_IMAGES[index % FOREST_RIVER_IMAGES.length];

    if (immediate) {
      activeImgLayer = imgA;
      standbyImgLayer = imgB;
      imgB.classList.remove('active', 'img-ready');
      imgA.classList.remove('active', 'img-ready');

      const preloader = new Image();
      preloader.onload = () => {
        imgA.src = targetUrl;
        imgA.classList.add('img-ready');
        requestAnimationFrame(() => {
          imgA.classList.add('active');
        });
      };
      preloader.src = targetUrl;
      return;
    }

    const incoming = standbyImgLayer;
    const outgoing = activeImgLayer;

    const preloader = new Image();
    preloader.onload = () => {
      incoming.classList.remove('active', 'img-ready');
      incoming.src = targetUrl;
      incoming.classList.add('img-ready');

      requestAnimationFrame(() => {
        incoming.classList.add('active');
        outgoing.classList.remove('active');
      });

      activeImgLayer = incoming;
      standbyImgLayer = outgoing;

      setTimeout(() => {
        if (standbyImgLayer && standbyImgLayer !== activeImgLayer) {
          standbyImgLayer.classList.remove('img-ready');
        }
      }, 1700);
    };
    preloader.src = targetUrl;
  }

  function startForestSlideshow() {
    clearInterval(slideshowInterval);
    currentImgIdx = Math.floor(Math.random() * FOREST_RIVER_IMAGES.length);
    showForestRiverImage(currentImgIdx, true);

    slideshowInterval = setInterval(() => {
      currentImgIdx = (currentImgIdx + 1) % FOREST_RIVER_IMAGES.length;
      showForestRiverImage(currentImgIdx, false);
    }, SLIDE_INTERVAL_MS);
  }

  function stopForestSlideshow() {
    clearInterval(slideshowInterval);
    slideshowInterval = null;
    [imgA, imgB].forEach((imgEl) => {
      if (imgEl) {
        imgEl.classList.remove('active', 'img-ready');
      }
    });
  }

  function startNatureAnimation() {
    if (!breakNatureCanvas) return;
    const ctx = breakNatureCanvas.getContext('2d');

    const resizeCanvas = () => {
      breakNatureCanvas.width = window.innerWidth;
      breakNatureCanvas.height = window.innerHeight;
    };
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    const fireflies = Array.from({ length: 38 }, () => ({
      x: Math.random() * breakNatureCanvas.width,
      y: Math.random() * (breakNatureCanvas.height * 0.72),
      r: 1.5 + Math.random() * 2.4,
      vx: (Math.random() - 0.5) * 0.45,
      vy: (Math.random() - 0.5) * 0.35,
      phase: Math.random() * Math.PI * 2
    }));

    const leaves = Array.from({ length: 16 }, () => ({
      x: Math.random() * breakNatureCanvas.width,
      y: Math.random() * breakNatureCanvas.height,
      size: 4 + Math.random() * 5,
      speedY: 0.35 + Math.random() * 0.55,
      swayAmp: 18 + Math.random() * 24,
      swaySpeed: 0.01 + Math.random() * 0.015,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.03
    }));

    const mists = Array.from({ length: 12 }, (_, i) => ({
      x: (i / 12) * breakNatureCanvas.width,
      y: breakNatureCanvas.height * (0.68 + Math.random() * 0.12),
      radius: 90 + Math.random() * 110,
      speedX: 0.18 + Math.random() * 0.25,
      alpha: 0.04 + Math.random() * 0.05
    }));

    let t = 0;

    function renderFrame() {
      const w = breakNatureCanvas.width;
      const h = breakNatureCanvas.height;
      const horizonY = h * 0.68;
      t += 0.016;

      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, '#041411');
      skyGrad.addColorStop(0.55, '#0b2e26');
      skyGrad.addColorStop(1, '#14493b');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, horizonY);

      const moonX = w * 0.22;
      const moonY = h * 0.22 + Math.sin(t * 0.4) * 4;
      const moonHalo = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 150);
      moonHalo.addColorStop(0, 'rgba(209, 250, 229, 0.45)');
      moonHalo.addColorStop(0.4, 'rgba(52, 211, 153, 0.12)');
      moonHalo.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = moonHalo;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 150, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(236, 253, 245, 0.85)';
      ctx.beginPath();
      ctx.arc(moonX, moonY, 22, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#07221b';
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      for (let x = 0; x <= w; x += 40) {
        const y = horizonY - 55 - Math.sin(x * 0.004 + 0.6) * 35 - Math.cos(x * 0.009) * 18;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, horizonY);
      ctx.closePath();
      ctx.fill();

      const waterGrad = ctx.createLinearGradient(0, horizonY, 0, h);
      waterGrad.addColorStop(0, '#0a2922');
      waterGrad.addColorStop(1, '#03110e');
      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, horizonY, w, h - horizonY);

      for (let row = 0; row < 18; row++) {
        const progress = row / 18;
        const y = horizonY + progress * (h - horizonY);
        const waveWidth = 30 + progress * 110;
        const offsetX = Math.sin(t * 1.4 + row * 0.7) * (12 + progress * 20);
        ctx.strokeStyle = `rgba(110, 231, 183, ${0.14 * (1 - progress)})`;
        ctx.lineWidth = 1.5 + progress * 1.5;
        ctx.beginPath();
        ctx.moveTo(moonX - waveWidth / 2 + offsetX, y);
        ctx.lineTo(moonX + waveWidth / 2 + offsetX, y);
        ctx.stroke();
      }

      mists.forEach((m) => {
        m.x += m.speedX;
        if (m.x - m.radius > w) m.x = -m.radius;
        const mistGrad = ctx.createRadialGradient(m.x, m.y, 10, m.x, m.y, m.radius);
        mistGrad.addColorStop(0, `rgba(209, 250, 229, ${m.alpha})`);
        mistGrad.addColorStop(1, 'rgba(209, 250, 229, 0)');
        ctx.fillStyle = mistGrad;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
        ctx.fill();
      });

      leaves.forEach((lf) => {
        lf.y += lf.speedY;
        lf.angle += lf.spin;
        const drawX = lf.x + Math.sin(t * 1.5 + lf.y * lf.swaySpeed) * lf.swayAmp;
        if (lf.y > h + 20) {
          lf.y = -20;
          lf.x = Math.random() * w;
        }
        ctx.save();
        ctx.translate(drawX, lf.y);
        ctx.rotate(lf.angle);
        ctx.fillStyle = 'rgba(52, 211, 153, 0.45)';
        ctx.beginPath();
        ctx.ellipse(0, 0, lf.size, lf.size * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      fireflies.forEach((f) => {
        f.x += f.vx + Math.sin(t + f.phase) * 0.2;
        f.y += f.vy + Math.cos(t * 0.9 + f.phase) * 0.2;
        if (f.x < 0) f.x = w;
        if (f.x > w) f.x = 0;
        if (f.y < 0) f.y = horizonY;
        if (f.y > horizonY) f.y = 0;

        const glow = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.5 + f.phase));
        const radGrad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 4.5);
        radGrad.addColorStop(0, `rgba(253, 224, 71, ${glow})`);
        radGrad.addColorStop(0.5, `rgba(110, 231, 183, ${glow * 0.45})`);
        radGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
        ctx.fillStyle = radGrad;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * 4.5, 0, Math.PI * 2);
        ctx.fill();
      });

      animFrameId = requestAnimationFrame(renderFrame);
    }

    cancelAnimationFrame(animFrameId);
    renderFrame();
  }

  function stopNatureAnimation() {
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
  }

  function formatMinutesSeconds(totalSec) {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function startBreakMode() {
    clearInterval(breakInterval);
    remainingSeconds = BREAK_DURATION_SECONDS;
    breakTimerDisplay.textContent = formatMinutesSeconds(remainingSeconds);

    if (vlssAudio && !vlssAudio.paused) {
      wasVlssPlayingBeforeBreak = true;
      vlssAudio.pause();
    } else {
      wasVlssPlayingBeforeBreak = false;
    }

    document.body.classList.add('in-break-mode');
    breakOverlay.hidden = false;

    startNatureAnimation();
    startForestSlideshow();

    if (breakRelaxAudio) {
      breakRelaxAudio.currentTime = 0;
      breakRelaxAudio.volume = 0.85;
      breakRelaxAudio.play().catch((err) => {
        console.warn('No se pudo reproducir el audio de descanso:', err);
      });
    }

    breakInterval = setInterval(() => {
      remainingSeconds -= 1;
      if (remainingSeconds <= 0) {
        breakTimerDisplay.textContent = '00:00';
        stopBreakMode();
        return;
      }
      breakTimerDisplay.textContent = formatMinutesSeconds(remainingSeconds);
    }, 1000);
  }

  function stopBreakMode() {
    clearInterval(breakInterval);
    breakInterval = null;
    stopNatureAnimation();
    stopForestSlideshow();

    if (breakRelaxAudio) {
      breakRelaxAudio.pause();
      breakRelaxAudio.currentTime = 0;
    }

    breakOverlay.hidden = true;
    document.body.classList.remove('in-break-mode');

    if (wasVlssPlayingBeforeBreak && vlssAudio) {
      vlssAudio.play().catch(() => {});
    }

    const heyAudio = document.getElementById('rpgClickAudio0');
    const speechBubble = document.getElementById('rpgSpeechBubble');
    const bubbleText = document.getElementById('rpgBubbleText');
    const assistantWidget = document.getElementById('rpgAssistantWidget');

    if (heyAudio && !heyAudio.error) {
      try {
        heyAudio.pause();
        heyAudio.currentTime = 0;
        heyAudio.volume = 1;
        heyAudio.play().catch(() => {});
      } catch (e) {}
    }

    if (assistantWidget && assistantWidget.style.display !== 'none' && speechBubble && bubbleText) {
      speechBubble.hidden = false;
      speechBubble.style.display = 'block';
      bubbleText.textContent = '(¡Hola, pequeño! Qué bueno que descansaste un rato. ¿Listo para seguir estudiando?)';
    }
  }

  breakModeBtn.addEventListener('click', startBreakMode);
  exitBreakBtn?.addEventListener('click', stopBreakMode);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initBreakMode);
} else {
  initBreakMode();
}