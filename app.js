pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

let currentModule = 'summary';
let currentGeneratedData = null;
let availableModels = ['gemini-3.5-flash-lite', 'gemini-1.5-flash', 'gemini-1.5-pro'];
let cachedModulesData = {};
let uploadedFilesList = [];
let lastSuccessfulModel = null;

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

function transitionLandscapeBackground(isLightTheme) {
  if (!bgLayerA || !bgLayerB) return;
  const nextUrl = pickDistinctLandscape(isLightTheme);
  const incomingLayer = activeBgLayer === bgLayerA ? bgLayerB : bgLayerA;
  const outgoingLayer = activeBgLayer;

  const preloader = new Image();
  preloader.onload = () => {
    incomingLayer.src = nextUrl;
    requestAnimationFrame(() => {
      incomingLayer.classList.add('active');
      outgoingLayer.classList.remove('active');
      activeBgLayer = incomingLayer;
    });
  };
  preloader.onerror = () => {
    incomingLayer.src = nextUrl;
    incomingLayer.classList.add('active');
    outgoingLayer.classList.remove('active');
    activeBgLayer = incomingLayer;
  };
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
  } else if (bgLayerA) {
    const initialUrl = pickDistinctLandscape(!isDark);
    bgLayerA.src = initialUrl;
    bgLayerA.classList.add('active');
    activeBgLayer = bgLayerA;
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
    const validModels = (data.models || []).filter(m => {
      const name = m.name.replace('models/', '');
      return name.toLowerCase().startsWith('gemini-') && m.supportedGenerationMethods?.includes('generateContent');
    });

    if (validModels.length === 0) throw new Error('No se encontraron modelos compatibles.');

    availableModels = validModels.map(m => m.name.replace('models/', ''));
    availableModels.sort((a, b) => (a.includes('3.5-flash-lite') ? -1 : 1));

    el.modelSelect.innerHTML = availableModels.map(m => `<option value="${m}">${m}</option>`).join('');
    updateKeyStatus(key, true, `${availableModels.length} modelos listos`);
  } catch (err) {
    availableModels = ['gemini-3.5-flash-lite', 'gemini-1.5-flash', 'gemini-1.5-pro'];
    el.modelSelect.innerHTML = availableModels.map(m => `<option value="${m}">${m}</option>`).join('');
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

function renderSkeletonLoading(subject, goal) {
  el.resultTitle.textContent = 'Generando Material de Estudio...';
  el.bannerSubject.textContent = subject;
  el.bannerGoal.textContent = `Objetivo: ${goal}`;
  el.studyBanner.hidden = false;
  el.saveTopicBtn.disabled = true;
  el.saveTopicBtn.style.opacity = '0.5';

  el.view.innerHTML = `
    <div class="skeleton-wrapper">
      <div class="skeleton-box skeleton-banner"></div>
      <div class="skeleton-box skeleton-summary"></div>
      <div class="skeleton-header-row">
        <div class="skeleton-box skeleton-title"></div>
        <div class="skeleton-box skeleton-search"></div>
      </div>
      <div class="skeleton-grid">
        <div class="skeleton-box skeleton-card"></div>
        <div class="skeleton-box skeleton-card"></div>
        <div class="skeleton-box skeleton-card"></div>
        <div class="skeleton-box skeleton-card"></div>
      </div>
    </div>
  `;

  el.resultCard.hidden = false;
  el.resultCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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

async function fetchWithModelFallback(text, inlineAttachments, subject, goal, depth, modKey, apiKey, initialModel) {
  const preferred = el.modelSelect.value.trim();
  const pool = [lastSuccessfulModel, preferred, 'gemini-3.5-flash-lite', initialModel, ...availableModels, 'gemini-1.5-flash', 'gemini-1.5-pro'];
  const modelsToTry = [...new Set(pool.filter(m => m))];

  let lastErr = null;

  for (const mTry of modelsToTry) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        showStatus(`Procesando [${modKey.toUpperCase()}] con ${mTry}...`, 'info', true);
        const data = await fetchModuleFromGemini(text, inlineAttachments, subject, goal, depth, modKey, apiKey, mTry, 35000);
        if (data !== null && data !== undefined) {
          lastSuccessfulModel = mTry;
          return data;
        }
      } catch (err) {
        lastErr = err;
        if (err.message?.includes('429') || err.message?.includes('limit')) {
          showStatus(`Límite en ${mTry}. Cambiando modelo...`, 'warning', false);
          await sleep(800);
          break;
        }
        await sleep(800);
      }
    }
  }
  throw lastErr || new Error('Todos los modelos fallaron o alcanzaron su límite.');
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

async function generateAllModulesSequential() {
  const combinedText = getCombinedStudyText();
  const inlineAttachments = getInlineAttachmentsPayload();
  const apiKey = (localStorage.getItem('studyline_gemini_key') || el.apiKeyInput.value).trim();
  const preferredModel = el.modelSelect.value.trim() || 'gemini-3.5-flash-lite';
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

  setControlsDisabled(true);
  cachedModulesData = {};
  currentGeneratedData = null;

  renderSkeletonLoading(initialSubject, goal);

  const modules = [
    { key: 'summary', name: 'Resumen y Conceptos' },
    { key: 'formulas', name: 'Fórmulas' },
    { key: 'cards', name: 'Tarjetas' },
    { key: 'quiz', name: 'Cuestionario' },
    { key: 'oral', name: 'Examen Oral' }
  ];

  const failedModules = [];

  for (let i = 0; i < modules.length; i++) {
    const mod = modules[i];
    try {
      const data = await fetchWithModelFallback(combinedText, inlineAttachments, initialSubject, goal, depth, mod.key, apiKey, preferredModel);
      if (data !== null && data !== undefined) {
        cachedModulesData[mod.key] = data;
      } else {
        failedModules.push(mod.name);
      }
    } catch (err) {
      failedModules.push(`${mod.name} (${err.message})`);
      if (mod.key === 'formulas') {
        cachedModulesData.formulas = [];
      }
    }
    await sleep(400);
  }

  if (Object.keys(cachedModulesData).length === 0) {
    el.resultCard.hidden = true;
    showStatus(`Error en la generación: ${failedModules.join(' | ')}`, 'error', false);
    setControlsDisabled(false);
    return;
  }

  const finalSubject = inferAutoSubject(cachedModulesData, uploadedFilesList);
  if (!el.subject.value.trim()) {
    el.subject.value = finalSubject;
  }

  const initialData = cachedModulesData[currentModule] !== undefined
    ? cachedModulesData[currentModule]
    : (cachedModulesData['summary'] ?? cachedModulesData['formulas']);

  currentGeneratedData = {
    subject: finalSubject,
    goal,
    moduleType: currentModule,
    depth,
    data: initialData
  };

  el.topTopicSubtitle.textContent = finalSubject;
  el.bannerSubject.textContent = finalSubject;
  el.saveTopicBtn.disabled = false;
  el.saveTopicBtn.style.opacity = '1';

  renderResult(currentModule, initialData);

  if (failedModules.length > 0) {
    showStatus(`Generado con avisos en: ${failedModules.join(' | ')}`, 'warning', false);
  } else {
    hideStatus();
  }

  setControlsDisabled(false);
}

async function processModuleRequest(moduleType) {
  if (cachedModulesData[moduleType] !== undefined) {
    renderResult(moduleType, cachedModulesData[moduleType]);
    return;
  }

  const combinedText = getCombinedStudyText();
  const inlineAttachments = getInlineAttachmentsPayload();
  const apiKey = (localStorage.getItem('studyline_gemini_key') || el.apiKeyInput.value).trim();
  const preferredModel = el.modelSelect.value.trim() || 'gemini-3.5-flash-lite';
  const subject = inferAutoSubject(cachedModulesData, uploadedFilesList);
  const goal = el.goal.value.trim() || 'Estudio general';
  const depth = el.depthSelect.value;

  if (!apiKey || (!combinedText && inlineAttachments.length === 0)) {
    return;
  }

  setControlsDisabled(true);
  try {
    const data = await fetchWithModelFallback(combinedText, inlineAttachments, subject, goal, depth, moduleType, apiKey, preferredModel);
    cachedModulesData[moduleType] = data;
    el.resultCard.hidden = false;
    renderResult(moduleType, data);
    hideStatus();
  } catch (err) {
    showStatus(`No se pudo cargar ${moduleType}: ${err.message}`, 'error', false);
  }
  setControlsDisabled(false);
}

function setControlsDisabled(disabled) {
  el.genBtn.disabled = disabled;
  el.navTabBtns.forEach(b => b.style.pointerEvents = disabled ? 'none' : 'auto');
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
          fileText += `--- Página ${i} ---\n` + textContent.items.map(item => item.str).join(' ') + '\n\n';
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

// Limpia notación LaTeX o bloques de código en texto plano
function sanitizeFormulaText(str = '') {
  return String(str)
    .replace(/```[a-z]*\n?/gi, '')
    .replace(/```/g, '')
    .replace(/\$\$/g, '')
    .replace(/\$/g, '')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\mathrm\{([^}]*)\}/g, '$1')
    .replace(/\\sqrt\{([^}]*)\}/g, '√($1)')
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1) / ($2)')
    .replace(/\\cdot/g, '·')
    .replace(/\\times/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\neq/g, '≠')
    .replace(/\\approx/g, '≈')
    .replace(/\\leq/g, '≤')
    .replace(/\\geq/g, '≥')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\delta/g, 'δ')
    .replace(/\\pi/g, 'π')
    .replace(/\\theta/g, 'θ')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\sum/g, '∑')
    .replace(/\\int/g, '∫')
    .trim();
}

// Convierte subíndices (_x, _(x)) y exponentes (^2, ^(x)) a HTML limpio (<sub> y <sup>)
function formatFormulaHtml(str = '') {
  const clean = sanitizeFormulaText(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return clean
    .replace(/\^\{([^}]+)\}/g, '<sup>$1</sup>')
    .replace(/\^\(([^)]+)\)/g, '<sup>$1</sup>')
    .replace(/\^([a-zA-Z0-9]+)/g, '<sup>$1</sup>')
    .replace(/_\{([^}]+)\}/g, '<sub>$1</sub>')
    .replace(/_\(([^)]+)\)/g, '<sub>$1</sub>')
    .replace(/_([a-zA-Z0-9,]+)/g, '<sub>$1</sub>');
}

async function fetchModuleFromGemini(text, inlineAttachments, subject, goal, depth, moduleType, apiKey, model, timeoutMs = 35000) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const depthLimits = {
    rapido: { summary: 3, cards: 4, quiz: 4, oral: 3 },
    medio: { summary: 6, cards: 8, quiz: 7, oral: 5 },
    extenso: { summary: 12, cards: 18, quiz: 15, oral: 12 }
  };

  const limits = depthLimits[depth] || depthLimits.medio;
  const formulaInstruction =
    'Escribe TODAS las fórmulas de forma fiel al documento usando símbolos matemáticos estándar (², ³, √, ×, ÷, ·, =, ≠, ≈, Δ, δ, π, θ, α, β, ∑, ∫, ṁ, Q̇, Ẇ). Conserva los nombres de subíndices tal como aparecen en el material (por ejemplo: _entreada,masa, _mi, _e, _i) y usa ^ para exponentes (por ejemplo: v_i^2 / 2). Cuida siempre la ortografía y acentuación en español. PROHIBIDO usar sintaxis LaTeX (nada de \\frac, \\sqrt, \\text, \\left, \\right ni signos $ o $$) y PROHIBIDO usar formato de código.';

  const prompts = {
    summary: `Genera un análisis completo sobre "${subject}" (Objetivo: ${goal}). ${formulaInstruction} Devuelve ÚNICAMENTE un objeto JSON válido con este formato estricto: {"generalSummary": "Un párrafo completo y detallado explicando el resumen general del tema y su contexto principal.", "concepts": [{"title": "Nombre del Concepto", "desc": "Descripción detallada", "relevance": "Por qué es importante"}], con exactamente ${limits.summary} conceptos clave. Sin texto adicional ni formato markdown extra.`,
    formulas: `Analiza exhaustivamente el material de estudio, imágenes y diapositivas de "${subject}". Extrae ÚNICAMENTE las fórmulas matemáticas, físicas, químicas, financieras o expresiones técnicas formales que aparezcan en el documento, respetando tal cual la notación y subíndices del original. ${formulaInstruction} Si el documento NO contiene ninguna fórmula o ecuación, devuelve ÚNICAMENTE un array JSON vacío: []. Si SÍ hay fórmulas, devuelve ÚNICAMENTE un array JSON válido con este formato estricto: [{"name": "Nombre exacto de la fórmula", "formula": "Expresión fiel al documento", "explanation": "Explicación profunda y paso a paso de qué representa físicamente o matemáticamente cada término de la ecuación, cómo se relacionan entre sí y por qué se formula así", "whenToUse": "En qué situaciones, problemas o condiciones específicas se aplica esta fórmula (por ejemplo: sistemas abiertos, flujo estacionario, régimen transitorio, etc.)", "variables": [{"symbol": "Símbolo exacto con subíndices (ej. E_entreada,masa)", "meaning": "Qué representa", "units": "Unidades típicas en el SI o sistema correspondiente (ej. kJ, m/s, kg)"}], "exampleTip": "Ejemplo breve de aplicación o consejo clave para evitar errores al despejarla o sustituir valores"}]. Sin texto adicional ni markdown.`,
    cards: `Genera ${limits.cards} tarjetas de estudio detalladas para "${subject}". ${formulaInstruction} Devuelve ÚNICAMENTE un array JSON válido de objetos: [{"front": "Pregunta, Concepto o Fórmula", "back": "Respuesta, Definición o Explicación"}]. Sin texto adicional.`,
    quiz: `Genera ${limits.quiz} preguntas completas de opción múltiple sobre "${subject}". ${formulaInstruction} Devuelve ÚNICAMENTE un array JSON válido de objetos: [{"id": 0, "question": "Pregunta", "options": ["Opción A", "Opción B", "Opción C", "Opción D"], "answer": "Opción exacta"}]. Sin texto adicional.`,
    oral: `Genera ${limits.oral} preguntas abiertas profundas para examen oral sobre "${subject}". ${formulaInstruction} Devuelve ÚNICAMENTE un array JSON válido de objetos con este formato estricto: [{"id": 0, "question": "Pregunta detallada", "keyPoints": ["Punto clave 1", "Punto clave 2", "Punto clave 3"], "keywords": ["palabra1", "palabra2"]}]. Sin texto adicional.`
  };

  const promptText = `${prompts[moduleType]}\n\nMaterial de estudio:\n${text.slice(0, 28000)}`;
  const contentParts = [{ text: promptText }];
  if (inlineAttachments && inlineAttachments.length > 0) {
    inlineAttachments.forEach(att => contentParts.push(att));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: contentParts }],
        generationConfig: { response_mime_type: "application/json", maxOutputTokens: 8192, temperature: 0.2 }
      })
    });

    clearTimeout(timer);
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error?.message || `Error HTTP ${res.status}`);
    }

    const resData = await res.json();
    let rawText = resData.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) throw new Error('Respuesta vacía del servidor.');

    const match = rawText.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    if (match) rawText = match[0];

    return JSON.parse(rawText);
  } catch (err) {
    clearTimeout(timer);
    if (err.name === 'AbortError') throw new Error('Tiempo agotado (35s)');
    throw err;
  }
}

async function renderResult(type, data) {
  if (data === null || data === undefined) return;
  el.view.className = 'animate-fade-in';

  if (type === 'summary') {
    el.resultTitle.textContent = 'Resumen y Conceptos Clave';

    const generalSummaryText = data.generalSummary || 'Resumen general no disponible.';
    const conceptsList = data.concepts || (Array.isArray(data) ? data : []);

    let html = `
      <div class="love-banner">
        <span style="font-size: 1.2rem;">❤️</span>
        <div><strong>Para Ti:</strong> ¡Tú puedes con todo, mi amor! Cada minuto que dedicas a estudiar te acerca a tu meta. Eres brillante, confía en tu preparación. ✨</div>
      </div>

      <div class="general-summary-box">
        <h4>📖 Resumen General del Tema</h4>
        <p>${generalSummaryText}</p>
      </div>

      <div class="summary-header-row">
        <div>
          <h3 style="font-size: 1.05rem; font-weight: 800;">Conceptos Clave Indispensables</h3>
          <p style="font-size: 0.8rem; color: var(--text-muted);">${conceptsList.length} términos analizados</p>
        </div>
        <input type="text" id="conceptSearch" class="summary-search-input" placeholder="Buscar término...">
      </div>
      <div class="concepts-grid" id="conceptsGridContainer">
    `;

    conceptsList.forEach(item => {
      const title = item.title || 'Concepto';
      const desc = item.desc || item;
      const relevance = item.relevance || 'Fundamental para el examen.';

      html += `
        <div class="concept-card" data-search="${title.toLowerCase()} ${desc.toLowerCase()}">
          <div>
            <div class="concept-card-header">
              <div class="concept-title">${title}</div>
              <span class="concept-badge-exam">Examen</span>
            </div>
            <div class="concept-body">${desc}</div>
          </div>
          <div class="concept-footer-relevance">
            <strong>Relevancia:</strong> ${relevance}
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
        <div class="empty-formulas-state">
          Este documento no contiene fórmulas.
        </div>
      `;
      return;
    }

    let html = `<div class="formulas-list">`;
    formulasList.forEach((f, idx) => {
      const name = sanitizeFormulaText(f.name || `Fórmula ${idx + 1}`);
      const exprHtml = formatFormulaHtml(f.formula || '');
      const explanation = formatFormulaHtml(f.explanation || '');
      const whenToUse = formatFormulaHtml(f.whenToUse || '');
      const exampleTip = formatFormulaHtml(f.exampleTip || '');

      let variablesHtml = '';
      if (Array.isArray(f.variables) && f.variables.length > 0) {
        variablesHtml = `
          <div class="formula-variables-box">
            <div class="formula-section-label">📌 Desglose de Variables y Unidades</div>
            <div class="formula-vars-grid">
              ${f.variables.map(v => `
                <div class="formula-var-item">
                  <span class="formula-var-symbol">${formatFormulaHtml(v.symbol || '')}</span>
                  <span class="formula-var-meaning">${formatFormulaHtml(v.meaning || '')}</span>
                  ${v.units ? `<span class="formula-var-units">[${sanitizeFormulaText(v.units)}]</span>` : ''}
                </div>
              `).join('')}
            </div>
          </div>
        `;
      } else if (typeof f.variables === 'string' && f.variables.trim()) {
        variablesHtml = `
          <div class="formula-variables">
            <strong>Variables:</strong> ${formatFormulaHtml(f.variables)}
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

  } else if (type === 'cards') {
    el.resultTitle.textContent = 'Tarjetas Flashcards';
    let idx = 0;
    let masteredCount = 0;

    const updateCardView = () => {
      const c = data[idx];
      el.view.innerHTML = `
        <div class="flashcard-wrapper">
          <div class="flashcard-top-bar">
            <div class="fc-counter-badge">
              <span>Tarjeta ${idx + 1} de ${data.length}</span>
              <span class="fc-mastered-chip">${masteredCount} dominadas</span>
            </div>
            <div style="font-size:0.78rem; color:var(--text-muted);">Toca para voltear</div>
          </div>

          <div class="fc-card-3d" id="fcCard3d">
            <div class="fc-card-inner">
              <div class="fc-card-front">
                <span class="fc-badge fc-badge-front">Pregunta / Concepto</span>
                <div class="fc-main-text">${formatFormulaHtml(c.front)}</div>
                <span class="fc-hint-flip">Toca para ver respuesta</span>
              </div>
              <div class="fc-card-back">
                <span class="fc-badge fc-badge-back">Respuesta Correcta</span>
                <div class="fc-main-text">${formatFormulaHtml(c.back)}</div>
                <span class="fc-hint-flip">Toca para volver</span>
              </div>
            </div>
          </div>

          <div class="fc-controls-row">
            <button class="btn-fc-nav" id="prevCardBtn">Anterior</button>
            <button class="btn-fc-flip" id="flipCardBtn">Girar</button>
            <button class="btn-fc-master" id="masterCardBtn">¡Me la sé!</button>
            <button class="btn-fc-nav" id="nextCardBtn">Siguiente</button>
          </div>
        </div>
      `;

      const card3d = document.getElementById('fcCard3d');
      const flipBtn = document.getElementById('flipCardBtn');
      const toggleFlip = () => card3d.classList.toggle('flipped');

      card3d.onclick = toggleFlip;
      flipBtn.onclick = toggleFlip;

      document.getElementById('prevCardBtn').onclick = () => { idx = (idx - 1 + data.length) % data.length; updateCardView(); };
      document.getElementById('nextCardBtn').onclick = () => { idx = (idx + 1) % data.length; updateCardView(); };
      document.getElementById('masterCardBtn').onclick = () => { masteredCount = Math.min(data.length, masteredCount + 1); idx = (idx + 1) % data.length; updateCardView(); };
    };

    updateCardView();
  } else if (type === 'quiz') {
    el.resultTitle.textContent = 'Cuestionario de Opción Múltiple';
    const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
    let html = `<div class="quiz-container">`;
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
          <p class="quiz-q-title">${i + 1}. ${formatFormulaHtml(q.question)}</p>
      `;
      q.options.forEach((opt, optIdx) => {
        const letter = letters[optIdx] || String.fromCharCode(65 + optIdx);
        html += `
          <label class="quiz-option-label" id="label-q${i}-${optIdx}">
            <input type="radio" name="q${i}" value="${opt}" data-qid="${i}" data-correct="${encodeURIComponent(q.answer)}">
            <div class="quiz-letter-badge">${letter}</div>
            <span>${formatFormulaHtml(opt)}</span>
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
          feedbackBox.innerHTML = `<span style="color: var(--danger);">❌ Respuesta correcta: <strong>${formatFormulaHtml(correctVal)}</strong></span>`;
        }
        feedbackBox.hidden = false;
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
        <div class="oral-container">
          <div class="oral-meta-header">
            <span class="oral-difficulty-badge">Pregunta ${idx + 1} de ${data.length}</span>
            <button id="speakQuestionBtn" style="background:transparent; border:none; color:var(--text-muted); cursor:pointer; font-size:1rem;" title="Escuchar">🔊</button>
          </div>

          <h2 class="oral-question-title">${formatFormulaHtml(q.question)}</h2>

          <div class="oral-points-box">
            <div class="oral-points-title">✦ Puntos clave esperados:</div>
            <ul class="oral-points-list">
              ${(q.keyPoints || q.keywords || []).map(point => `<li>${formatFormulaHtml(point)}</li>`).join('')}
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

      document.getElementById('speakQuestionBtn').onclick = () => {
        const u = new SpeechSynthesisUtterance(q.question);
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

        document.getElementById('oralFeedbackContainer').innerHTML = `
          <div class="oral-feedback-card">
            <h3 style="font-size: 0.92rem; font-weight: 700; margin-bottom: 6px; color: var(--primary);">
              Evaluación (${scorePct}% de cobertura)
            </h3>
            <ul style="margin-top: 4px; padding-left: 16px; font-size: 0.8rem;">
              ${points.map(p => {
                const found = matchedPoints.includes(p);
                return `<li style="color: ${found ? 'var(--success)' : 'var(--warning)'};">${found ? '✓' : '✗'} ${formatFormulaHtml(p)}</li>`;
              }).join('')}
            </ul>
          </div>
        `;
        document.getElementById('oralFeedbackContainer').scrollIntoView({ behavior: 'smooth' });
      };

      document.getElementById('nextOralBtn').onclick = () => {
        idx = (idx + 1) % data.length;
        renderOral();
      };
    };

    renderOral();
  }
}

el.saveTopicBtn.addEventListener('click', () => {
  const hasCached = Object.keys(cachedModulesData).length > 0;
  if (!currentGeneratedData && !hasCached) {
    alert('Primero genera un tema antes de guardarlo.');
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
    alert('¡Tema guardado con éxito!');
  } catch (err) {
    try {
      const newTopicLight = {
        ...newTopicFull,
        filesSnapshot: []
      };
      const updatedLight = [newTopicLight, ...topics];
      localStorage.setItem('studyline_saved_topics', JSON.stringify(updatedLight));
      renderSavedTopics();
      alert('¡Tema guardado con éxito! (Los archivos adjuntos eran muy pesados y no se incluyeron en el historial, pero todo el contenido generado quedó guardado).');
    } catch (innerErr) {
      alert('El almacenamiento local de tu navegador está lleno. Elimina algún tema antiguo del historial e inténtalo de nuevo.');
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