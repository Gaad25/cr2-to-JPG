const $ = id => document.getElementById(id);
const appContent = $('appContent');
const dropzone = $('dropzone');
const fileInput = $('fileInput');
const fileList = $('fileList');
const actions = $('actions');
const activityPanel = $('activityPanel');
const activityBadge = $('activityBadge');
const activityCounter = $('activityCounter');
const activityTitle = $('activityTitle');
const activityDetail = $('activityDetail');
const progressBar = $('progressBar');
const progressFill = $('progressFill');
const qualitySlider = $('quality');
const qualityVal = $('qualityVal');
const btnConvert = $('btnConvert');
const btnDownloadAll = $('btnDownloadAll');
const btnClear = $('btnClear');
const summary = $('summary');
const appStatus = $('appStatus');
const duplicateModal = $('duplicateModal');
const duplicateModalCard = $('duplicateModalCard');
const duplicateModalFileName = $('duplicateModalFileName');
const btnKeepDuplicate = $('btnKeepDuplicate');
const btnRemoveDuplicate = $('btnRemoveDuplicate');
const compareModal = $('compareModal');
const compareModalCard = $('compareModalCard');
const compareModalFileName = $('compareModalFileName');
const compareStage = $('compareStage');
const compareBeforeImage = $('compareBeforeImage');
const compareAfterImage = $('compareAfterImage');
const compareSlider = $('compareSlider');
const btnCloseCompare = $('btnCloseCompare');
const QUALITY_STORAGE_KEY = 'cr2-jpg-quality';
const MODAL_FOCUSABLE_SELECTOR = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const DOWNLOAD_ALL_ICON = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
    </svg>`;
const DOWNLOAD_ALL_PROCESSING_ICON = `
    <svg class="processing-pulse" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
    </svg>`;

let queueItems = [];
let nextQueueItemId = 0;
let isConverting = false;
let isDownloadingZip = false;
let duplicatePromptResolver = null;
let duplicateModalHideTimer = null;
let announcementTimer = null;
let lastFocusedElement = null;
let compareModalHideTimer = null;
let lastCompareFocusedElement = null;
let compareActiveItemId = null;

initializeQualityPreference();
setProgress(0);
setDownloadAllButtonLabel();
refreshActivityPanel();

qualitySlider.addEventListener('input', () => {
    syncQualityValue();
    saveQualityPreference();
    if (!isConverting && !isDownloadingZip) refreshActivityPanel();
});

dropzone.addEventListener('click', () => fileInput.click());
dropzone.addEventListener('keydown', handleDropzoneKeydown);

dropzone.addEventListener('dragover', event => {
    event.preventDefault();
    dropzone.classList.add('drag-over');
});

dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('drag-over');
});

dropzone.addEventListener('drop', async event => {
    event.preventDefault();
    dropzone.classList.remove('drag-over');
    const dropped = [...event.dataTransfer.files].filter(file =>
        file.name.toLowerCase().endsWith('.cr2')
    );
    if (dropped.length) await addFiles(dropped);
});

fileInput.addEventListener('change', async () => {
    if (fileInput.files.length) await addFiles([...fileInput.files]);
    fileInput.value = '';
});

fileList.addEventListener('click', event => {
    const compareButton = event.target.closest('[data-compare-id]');
    if (compareButton) {
        if (compareButton.disabled) return;
        openCompareModal(Number(compareButton.dataset.compareId));
        return;
    }

    const downloadButton = event.target.closest('[data-download-id]');
    if (downloadButton) {
        if (downloadButton.disabled) return;
        downloadQueueItem(Number(downloadButton.dataset.downloadId));
        return;
    }

    const removeButton = event.target.closest('[data-remove-id]');
    if (!removeButton || isConverting || isDownloadingZip) return;

    removeQueueItem(Number(removeButton.dataset.removeId));
});

btnKeepDuplicate.addEventListener('click', () => {
    resolveDuplicatePrompt(false);
});

btnRemoveDuplicate.addEventListener('click', () => {
    resolveDuplicatePrompt(true);
});

btnCloseCompare.addEventListener('click', closeCompareModal);
compareSlider.addEventListener('input', () => {
    updateCompareSlider(compareSlider.value);
});

duplicateModal.addEventListener('click', event => {
    if (event.target === duplicateModal) {
        resolveDuplicatePrompt(false);
    }
});

compareModal.addEventListener('click', event => {
    if (event.target === compareModal) {
        closeCompareModal();
    }
});

duplicateModal.addEventListener('keydown', handleDuplicateModalKeydown);
compareModal.addEventListener('keydown', handleCompareModalKeydown);

function createQueueItem(file) {
    return {
        id: nextQueueItemId++,
        file,
        status: 'pending',
        blob: null,
        previewUrl: null,
        originalPreviewUrl: null,
        errorMessage: '',
        originalSize: file.size,
        newSize: null,
        reduction: null
    };
}

function getStoredQualityPreference() {
    try {
        return window.localStorage.getItem(QUALITY_STORAGE_KEY);
    } catch {
        return null;
    }
}

function announceStatus(message) {
    if (!appStatus) return;

    if (announcementTimer) {
        window.clearTimeout(announcementTimer);
    }

    appStatus.textContent = '';
    announcementTimer = window.setTimeout(() => {
        appStatus.textContent = message;
    }, 20);
}

function saveQualityPreference() {
    try {
        window.localStorage.setItem(QUALITY_STORAGE_KEY, qualitySlider.value);
    } catch {
        // Ignore storage failures and keep the UI functional.
    }
}

function syncQualityValue() {
    qualityVal.textContent = qualitySlider.value + '%';
}

function formatFileCount(count) {
    return `${count} arquivo${count === 1 ? '' : 's'}`;
}

function setDownloadAllButtonLabel(label = 'Baixar ZIP', processing = false) {
    btnDownloadAll.innerHTML = `${processing ? DOWNLOAD_ALL_PROCESSING_ICON : DOWNLOAD_ALL_ICON}
    ${label}`;
}

function handleDropzoneKeydown(event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;

    event.preventDefault();
    fileInput.click();
}

function initializeQualityPreference() {
    const savedQuality = Number.parseInt(getStoredQualityPreference() || '', 10);
    const isValidSavedValue = Number.isInteger(savedQuality) && savedQuality >= 50 && savedQuality <= 100;

    if (isValidSavedValue) {
        qualitySlider.value = String(savedQuality);
    }

    syncQualityValue();
}

function getFileFingerprint(file) {
    return `${file.name}::${file.size}::${file.lastModified}`;
}

function getQueueStats() {
    return queueItems.reduce((stats, item) => {
        stats.total++;
        if (item.status === 'done') stats.done++;
        else if (item.status === 'error') stats.error++;
        else if (item.status === 'processing') stats.processing++;
        else stats.pending++;
        return stats;
    }, { total: 0, done: 0, error: 0, processing: 0, pending: 0 });
}

function setActivityState({ mode = '', badge = '', title = '', detail = '', counter = '', visible = true }) {
    activityPanel.className = 'activity-panel';
    if (mode) activityPanel.classList.add(`is-${mode}`);

    activityPanel.hidden = !visible;
    if (!visible) return;

    activityBadge.textContent = badge;
    activityTitle.textContent = title;
    activityDetail.textContent = detail;
    activityCounter.hidden = !counter;
    activityCounter.textContent = counter;
}

function refreshActivityPanel() {
    if (isConverting || isDownloadingZip) return;

    const stats = getQueueStats();
    if (!stats.total) {
        setActivityState({ visible: false });
        return;
    }

    if (stats.pending && !stats.done && !stats.error) {
        setActivityState({
            badge: 'Fila pronta',
            title: `${formatFileCount(stats.pending)} aguardando conversão`,
            detail: `Qualidade atual: ${qualitySlider.value}%. Clique em "Converter tudo" para começar.`,
            counter: `${stats.pending}/${stats.total}`
        });
        return;
    }

    if (stats.pending) {
        setActivityState({
            mode: 'warning',
            badge: 'Fila atualizada',
            title: `${formatFileCount(stats.pending)} ainda aguardando`,
            detail: `${stats.done} prontos e ${stats.error} com erro. Você pode converter os novos itens agora.`,
            counter: `${stats.done + stats.error}/${stats.total}`
        });
        return;
    }

    if (stats.done && !stats.error) {
        setActivityState({
            mode: 'success',
            badge: 'Concluído',
            title: `${formatFileCount(stats.done)} pronto${stats.done === 1 ? '' : 's'} para baixar`,
            detail: 'Baixe individualmente ou gere um ZIP com todos os JPGs.',
            counter: `${stats.done}/${stats.total}`
        });
        return;
    }

    if (stats.done && stats.error) {
        setActivityState({
            mode: 'warning',
            badge: 'Concluído com erros',
            title: `${stats.done} convertido${stats.done === 1 ? '' : 's'} e ${stats.error} com erro`,
            detail: 'Baixe os arquivos prontos ou revise os itens com erro na lista.',
            counter: `${stats.done}/${stats.total}`
        });
        return;
    }

    setActivityState({
        mode: 'error',
        badge: 'Falha na fila',
        title: 'Nenhum arquivo foi convertido',
        detail: `${stats.error} item${stats.error === 1 ? '' : 's'} com erro. Revise a lista e tente novamente.`,
        counter: `0/${stats.total}`
    });
}

function getFocusableElements(container) {
    return [...container.querySelectorAll(MODAL_FOCUSABLE_SELECTOR)];
}

function handleDuplicateModalKeydown(event) {
    if (!duplicatePromptResolver) return;

    if (event.key === 'Escape') {
        event.preventDefault();
        resolveDuplicatePrompt(false);
        return;
    }

    if (event.key !== 'Tab') return;

    const focusableElements = getFocusableElements(duplicateModal);
    if (!focusableElements.length) {
        event.preventDefault();
        duplicateModalCard.focus();
        return;
    }

    const firstFocusable = focusableElements[0];
    const lastFocusable = focusableElements[focusableElements.length - 1];
    const activeElement = document.activeElement;

    if (event.shiftKey && (activeElement === firstFocusable || activeElement === duplicateModalCard)) {
        event.preventDefault();
        lastFocusable.focus();
    } else if (!event.shiftKey && activeElement === lastFocusable) {
        event.preventDefault();
        firstFocusable.focus();
    }
}

function handleCompareModalKeydown(event) {
    if (compareActiveItemId == null) return;

    if (event.key === 'Escape') {
        event.preventDefault();
        closeCompareModal();
        return;
    }

    if (event.key !== 'Tab') return;

    const focusableElements = getFocusableElements(compareModal);
    if (!focusableElements.length) {
        event.preventDefault();
        compareModalCard.focus();
        return;
    }

    const firstFocusable = focusableElements[0];
    const lastFocusable = focusableElements[focusableElements.length - 1];
    const activeElement = document.activeElement;

    if (event.shiftKey && (activeElement === firstFocusable || activeElement === compareModalCard)) {
        event.preventDefault();
        lastFocusable.focus();
    } else if (!event.shiftKey && activeElement === lastFocusable) {
        event.preventDefault();
        firstFocusable.focus();
    }
}

function askDuplicateDecision(file) {
    if (duplicateModalHideTimer) {
        window.clearTimeout(duplicateModalHideTimer);
        duplicateModalHideTimer = null;
    }

    lastFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    duplicateModalFileName.textContent = file.name;
    duplicateModal.hidden = false;
    appContent.setAttribute('aria-hidden', 'true');
    document.body.classList.add('modal-open');
    announceStatus(`${file.name} já está na fila. Escolha remover o duplicado ou manter o arquivo.`);

    requestAnimationFrame(() => {
        duplicateModal.classList.add('visible');
        btnRemoveDuplicate.focus();
    });

    return new Promise(resolve => {
        duplicatePromptResolver = resolve;
    });
}

function resolveDuplicatePrompt(removeDuplicate) {
    if (!duplicatePromptResolver) return;

    const resolve = duplicatePromptResolver;
    duplicatePromptResolver = null;

    duplicateModal.classList.remove('visible');
    appContent.removeAttribute('aria-hidden');
    document.body.classList.remove('modal-open');
    duplicateModalHideTimer = window.setTimeout(() => {
        duplicateModal.hidden = true;
        if (lastFocusedElement?.isConnected && typeof lastFocusedElement.focus === 'function') {
            lastFocusedElement.focus();
        }
        lastFocusedElement = null;
    }, 180);

    announceStatus(removeDuplicate ? 'Arquivo duplicado removido da nova seleção.' : 'Arquivo duplicado mantido na fila.');
    resolve(removeDuplicate);
}

function updateCompareSlider(value) {
    const safeValue = Math.max(0, Math.min(100, Number.parseInt(value, 10) || 0));
    compareSlider.value = String(safeValue);
    compareStage.style.setProperty('--compare-position', `${safeValue}%`);
}

function openCompareModal(itemId) {
    const item = queueItems.find(queueItem => queueItem.id === itemId);
    if (!item?.previewUrl || !item.originalPreviewUrl) return;

    if (compareModalHideTimer) {
        window.clearTimeout(compareModalHideTimer);
        compareModalHideTimer = null;
    }

    compareActiveItemId = itemId;
    lastCompareFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    compareModalFileName.textContent = item.file.name;
    compareBeforeImage.src = item.originalPreviewUrl;
    compareAfterImage.src = item.previewUrl;
    compareModal.hidden = false;
    appContent.setAttribute('aria-hidden', 'true');
    document.body.classList.add('modal-open');
    updateCompareSlider(50);

    requestAnimationFrame(() => {
        compareModal.classList.add('visible');
        compareSlider.focus();
    });

    announceStatus(`Comparação aberta para ${item.file.name}.`);
}

function closeCompareModal() {
    if (compareActiveItemId == null) return;

    compareActiveItemId = null;
    compareModal.classList.remove('visible');
    appContent.removeAttribute('aria-hidden');
    document.body.classList.remove('modal-open');
    compareModalHideTimer = window.setTimeout(() => {
        compareModal.hidden = true;
        compareBeforeImage.removeAttribute('src');
        compareAfterImage.removeAttribute('src');
        if (lastCompareFocusedElement?.isConnected && typeof lastCompareFocusedElement.focus === 'function') {
            lastCompareFocusedElement.focus();
        }
        lastCompareFocusedElement = null;
    }, 180);

    announceStatus('Comparação fechada.');
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[char]));
}

function revokePreviewUrl(item) {
    if (item.previewUrl) {
        URL.revokeObjectURL(item.previewUrl);
        item.previewUrl = null;
    }

    if (item.originalPreviewUrl) {
        URL.revokeObjectURL(item.originalPreviewUrl);
        item.originalPreviewUrl = null;
    }
}

function resetProgress() {
    progressBar.classList.remove('active');
    setProgress(0);
}

function getItemsToConvert() {
    return queueItems.filter(item => item.status !== 'done');
}

function setProgress(value) {
    const safeValue = Math.max(0, Math.min(100, value));
    progressFill.style.width = `${safeValue}%`;
    progressBar.setAttribute('aria-valuenow', String(Math.round(safeValue)));
}

function updateActionState() {
    const hasItems = queueItems.length > 0;
    const hasConvertedItems = queueItems.some(item => item.blob);

    actions.style.display = hasItems ? 'flex' : 'none';
    btnConvert.disabled = !getItemsToConvert().length || isConverting || isDownloadingZip;
    btnDownloadAll.disabled = !hasConvertedItems || isConverting || isDownloadingZip;
    btnClear.disabled = !hasItems || isConverting || isDownloadingZip;
}

function getStatusClass(item) {
    if (item.status === 'processing') return 'file-status status-processing processing-pulse';
    if (item.status === 'done') return 'file-status status-done';
    if (item.status === 'error') return 'file-status status-error';
    return 'file-status status-pending';
}

function getStatusLabel(item) {
    if (item.status === 'processing') return 'convertendo';
    if (item.status === 'done') return 'pronto';
    if (item.status === 'error') return 'erro';
    return 'aguardando';
}

function getFileMeta(item) {
    if (item.status === 'error' && item.errorMessage) {
        return escapeHTML(item.errorMessage);
    }

    if (item.blob && item.newSize != null && item.reduction != null) {
        return `${formatSize(item.originalSize)} → ${formatSize(item.newSize)} (−${item.reduction}%)`;
    }

    return formatSize(item.originalSize);
}

function getThumbMarkup(item) {
    if (item.previewUrl) {
        return `<img src="${item.previewUrl}" alt="preview">`;
    }

    return `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
        </svg>`;
}

function renderFileList() {
    fileList.innerHTML = queueItems.map((item, index) => `
    <div class="file-item${item.status === 'done' ? ' done' : item.status === 'error' ? ' error' : ''}" id="item-${item.id}" style="animation-delay: ${index * 0.04}s">
      <div class="file-thumb" id="thumb-${item.id}">
        ${getThumbMarkup(item)}
      </div>
      <div class="file-info">
        <div class="file-name">${escapeHTML(item.file.name)}</div>
        <div class="file-meta" id="meta-${item.id}">${getFileMeta(item)}</div>
      </div>
      <span class="${getStatusClass(item)}" id="status-${item.id}">${getStatusLabel(item)}</span>
      <div class="file-item-actions">
        <button
          class="file-action-btn file-compare"
          type="button"
          data-compare-id="${item.id}"
          aria-label="Comparar preview de ${escapeHTML(item.file.name)}"
          ${item.previewUrl && item.originalPreviewUrl && !isConverting && !isDownloadingZip ? '' : 'disabled'}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M2 12h20" />
              <path d="M12 2v20" />
              <circle cx="12" cy="12" r="9" />
          </svg>
        </button>
        <button
          class="file-action-btn file-download"
          type="button"
          data-download-id="${item.id}"
          aria-label="Baixar ${escapeHTML(item.file.name.replace(/\.cr2$/i, '.jpg'))}"
          ${item.blob ? '' : 'disabled'}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
        </button>
        <button
          class="file-action-btn file-remove"
          type="button"
          data-remove-id="${item.id}"
          aria-label="Remover ${escapeHTML(item.file.name)}"
          ${isConverting || isDownloadingZip ? 'disabled' : ''}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
    </div>
  `).join('');

    updateActionState();
}

async function addFiles(newFiles) {
    const knownFingerprints = new Set(queueItems.map(item => getFileFingerprint(item.file)));
    const acceptedFiles = [];

    for (const file of newFiles) {
        const fingerprint = getFileFingerprint(file);
        const isDuplicate = knownFingerprints.has(fingerprint);

        if (isDuplicate) {
            const shouldRemove = await askDuplicateDecision(file);
            if (shouldRemove) continue;
        }

        knownFingerprints.add(fingerprint);
        acceptedFiles.push(file);
    }

    if (!acceptedFiles.length) return;

    queueItems = [...queueItems, ...acceptedFiles.map(createQueueItem)];
    summary.classList.remove('visible');
    resetProgress();
    renderFileList();
    refreshActivityPanel();
    announceStatus(`${acceptedFiles.length} arquivo${acceptedFiles.length > 1 ? 's' : ''} adicionado${acceptedFiles.length > 1 ? 's' : ''} à fila.`);
}

function removeQueueItem(itemId) {
    const itemIndex = queueItems.findIndex(item => item.id === itemId);
    if (itemIndex === -1) return;

    if (compareActiveItemId === itemId) {
        closeCompareModal();
    }

    const [removedItem] = queueItems.splice(itemIndex, 1);
    revokePreviewUrl(removedItem);

    if (!queueItems.length) {
        summary.classList.remove('visible');
        resetProgress();
    } else if (summary.classList.contains('visible')) {
        updateSummary();
    }

    renderFileList();
    refreshActivityPanel();
    announceStatus(`${removedItem.file.name} removido da fila.`);
}

function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
}

function getOutputFileName(file) {
    return file.name.replace(/\.cr2$/i, '.jpg');
}

function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
}

function downloadQueueItem(itemId) {
    const item = queueItems.find(queueItem => queueItem.id === itemId);
    if (!item?.blob) return;

    downloadBlob(item.blob, getOutputFileName(item.file));
    announceStatus(`Download de ${getOutputFileName(item.file)} iniciado.`);
}

function extractJPEGCandidatesFromCR2(buffer) {
    const data = new Uint8Array(buffer);
    const view = new DataView(buffer);

    if (data.length < 16) return [];

    const littleEndian = data[0] === 0x49 && data[1] === 0x49;
    const bigEndian = data[0] === 0x4D && data[1] === 0x4D;
    if (!littleEndian && !bigEndian) {
        return extractJPEGsByMarkerScan(data);
    }

    const isLE = littleEndian;
    const TIFF_MAGIC = view.getUint16(2, isLE);
    if (TIFF_MAGIC !== 42) {
        return extractJPEGsByMarkerScan(data);
    }

    const firstIFD = view.getUint32(4, isLE);
    const visited = new Set();
    const queue = [firstIFD];
    const candidates = [];

    const TYPE_SIZE = {
        1: 1,
        2: 1,
        3: 2,
        4: 4,
        5: 8,
        7: 1,
        9: 4,
        10: 8
    };

    function readTagValues(type, count, valueOrOffset) {
        const size = TYPE_SIZE[type] || 0;
        const totalBytes = size * count;
        const values = [];

        if (!size || count <= 0) return values;

        if (totalBytes <= 4) {
            if (type === 3 && count === 1) {
                values.push(valueOrOffset & 0xFFFF);
            } else if (type === 4 && count === 1) {
                values.push(valueOrOffset >>> 0);
            } else {
                const temp = new ArrayBuffer(4);
                const tempView = new DataView(temp);
                tempView.setUint32(0, valueOrOffset, isLE);
                for (let i = 0; i < count; i++) {
                    const at = i * size;
                    if (type === 3) values.push(tempView.getUint16(at, isLE));
                    else if (type === 4) values.push(tempView.getUint32(at, isLE));
                    else if (type === 1 || type === 7 || type === 2) values.push(tempView.getUint8(at));
                }
            }
            return values;
        }

        if (valueOrOffset + totalBytes > data.length) return values;

        for (let i = 0; i < count; i++) {
            const at = valueOrOffset + i * size;
            if (type === 3) values.push(view.getUint16(at, isLE));
            else if (type === 4) values.push(view.getUint32(at, isLE));
            else if (type === 1 || type === 7 || type === 2) values.push(view.getUint8(at));
        }
        return values;
    }

    function parseIFD(offset) {
        if (offset <= 0 || offset + 2 > data.length || visited.has(offset)) return;
        visited.add(offset);

        const entryCount = view.getUint16(offset, isLE);
        const entriesStart = offset + 2;
        const ifdEnd = entriesStart + entryCount * 12;
        if (ifdEnd + 4 > data.length) return;

        let jpegOffset = null;
        let jpegLength = null;
        let stripOffsets = null;
        let stripByteCounts = null;

        for (let i = 0; i < entryCount; i++) {
            const entryOffset = entriesStart + i * 12;
            const tag = view.getUint16(entryOffset, isLE);
            const type = view.getUint16(entryOffset + 2, isLE);
            const count = view.getUint32(entryOffset + 4, isLE);
            const valueOrOffset = view.getUint32(entryOffset + 8, isLE);

            if (tag === 0x0201) {
                const vals = readTagValues(type, count, valueOrOffset);
                if (vals.length) jpegOffset = vals[0];
            } else if (tag === 0x0202) {
                const vals = readTagValues(type, count, valueOrOffset);
                if (vals.length) jpegLength = vals[0];
            } else if (tag === 0x0111) {
                stripOffsets = readTagValues(type, count, valueOrOffset);
            } else if (tag === 0x0117) {
                stripByteCounts = readTagValues(type, count, valueOrOffset);
            } else if (tag === 0x014A) {
                const subIfds = readTagValues(type, count, valueOrOffset);
                for (const subOffset of subIfds) {
                    if (typeof subOffset === 'number') queue.push(subOffset);
                }
            }
        }

        if (jpegOffset != null && jpegLength != null) {
            candidates.push({ start: jpegOffset, length: jpegLength });
        }

        if (stripOffsets?.length && stripByteCounts?.length) {
            for (let i = 0; i < Math.min(stripOffsets.length, stripByteCounts.length); i++) {
                candidates.push({ start: stripOffsets[i], length: stripByteCounts[i] });
            }
        }

        const nextIFD = view.getUint32(ifdEnd, isLE);
        if (nextIFD) queue.push(nextIFD);
    }

    while (queue.length) {
        parseIFD(queue.shift());
    }

    const extractedFromTags = pickValidJPEGs(data, candidates);
    if (extractedFromTags.length) return extractedFromTags;

    return extractJPEGsByMarkerScan(data);
}

function pickValidJPEGs(data, candidates) {
    const valid = [];

    for (const candidate of candidates) {
        if (!candidate || typeof candidate.start !== 'number' || typeof candidate.length !== 'number') continue;
        if (candidate.start < 0 || candidate.length <= 0 || candidate.start + candidate.length > data.length) continue;

        const chunk = data.slice(candidate.start, candidate.start + candidate.length);
        if (chunk.length < 4 || chunk[0] !== 0xFF || chunk[1] !== 0xD8) continue;

        let end = chunk.length;
        for (let i = chunk.length - 2; i >= 0; i--) {
            if (chunk[i] === 0xFF && chunk[i + 1] === 0xD9) {
                end = i + 2;
                break;
            }
        }

        const jpg = chunk.slice(0, end);
        if (jpg.length >= 4 && jpg[jpg.length - 2] === 0xFF && jpg[jpg.length - 1] === 0xD9) {
            valid.push(jpg);
        }
    }

    if (!valid.length) return [];
    valid.sort((a, b) => b.length - a.length);
    return valid;
}

function extractJPEGsByMarkerScan(data) {
    const found = [];

    for (let i = 0; i < data.length - 3; i++) {
        if (data[i] === 0xFF && data[i + 1] === 0xD8) {
            const marker = data[i + 3];
            if (data[i + 2] !== 0xFF || marker === 0x00) continue;

            for (let j = i + 2; j < data.length - 1; j++) {
                if (data[j] === 0xFF && data[j + 1] === 0xD9) {
                    const chunk = data.slice(i, j + 2);
                    if (chunk.length > 1024) found.push(chunk);
                    i = j;
                    break;
                }
            }
        }
    }

    if (!found.length) return [];
    found.sort((a, b) => b.length - a.length);
    return found;
}

function reencodeJPEG(jpegBytes, quality) {
    return new Promise((resolve, reject) => {
        const blob = new Blob([jpegBytes], { type: 'image/jpeg' });
        const url = URL.createObjectURL(blob);
        const img = new Image();

        img.onload = () => {
            URL.revokeObjectURL(url);
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const ctx = canvas.getContext('2d');

            if (!ctx) {
                reject(new Error('Canvas 2D indisponível'));
                return;
            }

            ctx.drawImage(img, 0, 0);
            canvas.toBlob(
                newBlob => newBlob ? resolve(newBlob) : reject(new Error('Canvas toBlob failed')),
                'image/jpeg',
                quality / 100
            );
        };

        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('Failed to load extracted JPEG'));
        };

        img.src = url;
    });
}

function updateSummary() {
    const converted = queueItems.filter(item => item.status === 'done').length;
    const errors = queueItems.filter(item => item.status === 'error').length;

    let totalOriginal = 0;
    let totalNew = 0;

    queueItems.forEach(item => {
        if (!item.blob || item.newSize == null) return;
        totalOriginal += item.originalSize;
        totalNew += item.newSize;
    });

    $('sumConverted').textContent = converted;
    $('sumErrors').textContent = errors;
    $('sumSaved').textContent = totalOriginal > 0
        ? `${((1 - totalNew / totalOriginal) * 100).toFixed(0)}%`
        : '0%';

    summary.classList.add('visible');
    refreshActivityPanel();
    announceStatus(`Conversão concluída: ${converted} arquivo${converted === 1 ? '' : 's'} convertido${converted === 1 ? '' : 's'} e ${errors} erro${errors === 1 ? '' : 's'}.`);
}

function normalizeErrorMessage(error) {
    if (error instanceof Error && error.message) return error.message;
    return 'Erro inesperado na conversão';
}

btnConvert.addEventListener('click', async () => {
    const itemsToConvert = getItemsToConvert();
    if (!itemsToConvert.length || isConverting) return;

    const quality = parseInt(qualitySlider.value, 10);
    isConverting = true;
    summary.classList.remove('visible');
    progressBar.classList.add('active');
    setProgress(0);
    updateActionState();
    setActivityState({
        mode: 'processing',
        badge: 'Convertendo',
        title: 'Preparando conversão',
        detail: `${formatFileCount(itemsToConvert.length)} serão processados com qualidade ${quality}%.`,
        counter: `0/${itemsToConvert.length}`
    });
    announceStatus(`Conversão iniciada para ${itemsToConvert.length} arquivo${itemsToConvert.length === 1 ? '' : 's'}.`);

    try {
        for (let index = 0; index < itemsToConvert.length; index++) {
            const item = itemsToConvert[index];
            item.status = 'processing';
            item.errorMessage = '';
            setActivityState({
                mode: 'processing',
                badge: 'Convertendo',
                title: `Convertendo ${index + 1} de ${itemsToConvert.length}`,
                detail: item.file.name,
                counter: `${index + 1}/${itemsToConvert.length}`
            });
            renderFileList();

            try {
                const buffer = await item.file.arrayBuffer();
                const jpegCandidates = extractJPEGCandidatesFromCR2(buffer);

                if (!jpegCandidates.length) {
                    throw new Error('JPEG não encontrado no CR2');
                }

                let blob = null;
                let selectedJpegBytes = null;
                let decodeErrors = 0;

                for (const jpegBytes of jpegCandidates) {
                    try {
                        blob = await reencodeJPEG(jpegBytes, quality);
                        selectedJpegBytes = jpegBytes;
                        break;
                    } catch {
                        decodeErrors++;
                    }
                }

                if (!blob) {
                    throw new Error(
                        decodeErrors > 0
                            ? 'Preview JPEG do CR2 não pôde ser decodificado no navegador'
                            : 'Falha ao converter CR2'
                    );
                }

                revokePreviewUrl(item);
                item.blob = blob;
                item.newSize = blob.size;
                item.reduction = ((1 - item.newSize / item.originalSize) * 100).toFixed(0);
                item.originalPreviewUrl = URL.createObjectURL(new Blob([selectedJpegBytes], { type: 'image/jpeg' }));
                item.previewUrl = URL.createObjectURL(blob);
                item.status = 'done';
            } catch (error) {
                revokePreviewUrl(item);
                item.blob = null;
                item.newSize = null;
                item.reduction = null;
                item.status = 'error';
                item.errorMessage = normalizeErrorMessage(error);
            }

            setProgress(((index + 1) / itemsToConvert.length) * 100);
            renderFileList();
        }

        updateSummary();
    } finally {
        isConverting = false;
        resetProgress();
        renderFileList();
        updateActionState();
        refreshActivityPanel();
    }
});

btnDownloadAll.addEventListener('click', async () => {
    const convertedItems = queueItems.filter(item => item.blob);
    if (!convertedItems.length || isDownloadingZip) return;

    isDownloadingZip = true;
    setDownloadAllButtonLabel('Gerando ZIP 0%', true);
    progressBar.classList.add('active');
    setProgress(0);
    updateActionState();
    setActivityState({
        mode: 'zip',
        badge: 'Preparando ZIP',
        title: 'Gerando arquivo ZIP',
        detail: `Compactando ${formatFileCount(convertedItems.length)} para download.`,
        counter: '0%'
    });
    announceStatus(`Gerando ZIP com ${convertedItems.length} arquivo${convertedItems.length === 1 ? '' : 's'}.`);

    try {
        const zip = new JSZip();
        const folder = zip.folder('JPG') || zip;

        convertedItems.forEach(item => {
            folder.file(getOutputFileName(item.file), item.blob);
        });

        const content = await zip.generateAsync({ type: 'blob' }, metadata => {
            const percent = Math.round(metadata.percent);
            setProgress(metadata.percent);
            setDownloadAllButtonLabel(`Gerando ZIP ${percent}%`, true);
            setActivityState({
                mode: 'zip',
                badge: 'Preparando ZIP',
                title: 'Gerando arquivo ZIP',
                detail: `Compactando ${formatFileCount(convertedItems.length)} para download.`,
                counter: `${percent}%`
            });
        });
        downloadBlob(content, 'fotos_convertidas.zip');
        setActivityState({
            mode: 'success',
            badge: 'ZIP pronto',
            title: 'Download do ZIP iniciado',
            detail: `${formatFileCount(convertedItems.length)} enviados para download em um unico arquivo.`,
            counter: String(convertedItems.length)
        });
        announceStatus('ZIP gerado com sucesso. O download foi iniciado.');
    } catch (error) {
        setActivityState({
            mode: 'error',
            badge: 'Erro no ZIP',
            title: 'Nao foi possivel gerar o ZIP',
            detail: normalizeErrorMessage(error),
            counter: ''
        });
        announceStatus('Erro ao gerar o ZIP.');
    } finally {
        isDownloadingZip = false;
        setDownloadAllButtonLabel();
        resetProgress();
        renderFileList();
        updateActionState();
        refreshActivityPanel();
    }
});

btnClear.addEventListener('click', () => {
    closeCompareModal();
    queueItems.forEach(revokePreviewUrl);
    queueItems = [];
    fileList.innerHTML = '';
    summary.classList.remove('visible');
    resetProgress();
    updateActionState();
    refreshActivityPanel();
    announceStatus('Fila limpa.');
});
