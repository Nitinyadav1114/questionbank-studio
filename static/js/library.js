// File Selection Handler
function handleFilesSelected(fileList) {
    const validFiles = Array.from(fileList).filter(f => {
        const ext = f.name.toLowerCase();
        return ext.endsWith('.docx') || ext.endsWith('.pdf');
    });

    if (validFiles.length === 0) {
        showToast("Please select valid Word (.docx) or PDF (.pdf) files.", "warning");
        return;
    }

    // Append to selected files
    state.selectedFiles.push(...validFiles);
    renderSelectedFiles();
}

function renderSelectedFiles() {
    if (state.selectedFiles.length === 0) {
        selectedFilesList.classList.add('hidden');
        uploadBtn.disabled = true;
        uploadBtn.className = "inline-flex items-center space-x-2 bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 px-5 py-2.5 rounded-xl text-sm font-semibold cursor-not-allowed transition-all";
        return;
    }

    selectedFilesList.classList.remove('hidden');
    uploadBtn.disabled = false;
    uploadBtn.className = "inline-flex items-center space-x-2 bg-brand-600 hover:bg-brand-700 text-white px-5 py-2.5 rounded-xl text-sm font-semibold cursor-pointer shadow-md shadow-brand-500/20 active:scale-95 transition-all";

    filesContainer.innerHTML = state.selectedFiles.map((file, idx) => `
        <span class="inline-flex items-center space-x-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1.5 rounded-lg text-slate-700 dark:text-slate-200 shadow-sm">
            <span>📄 ${escapeHtml(file.name)}</span>
            <button type="button" onclick="removeSelectedFile(${idx})" class="text-slate-400 hover:text-rose-500 ml-1 font-bold">✕</button>
        </span>
    `).join('');
}

window.removeSelectedFile = function(index) {
    state.selectedFiles.splice(index, 1);
    renderSelectedFiles();
};

// Upload Submission -> Smart Sanitizer & Pre-Import Preview Modal
async function handleUploadSubmit(e) {
    e.preventDefault();
    if (state.selectedFiles.length === 0) return;

    uploadBtn.disabled = true;
    uploadBtn.innerHTML = `
        <svg class="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
        <span>Extracting & Sanitizing...</span>
    `;

    const formData = new FormData();
    state.selectedFiles.forEach(f => formData.append('files', f));
    if (uploadClassInput) formData.append('class_level', uploadClassInput.value.trim());
    formData.append('subject', uploadSubjectInput.value.trim());
    formData.append('topic', uploadTopicInput.value.trim());

    try {
        const response = await apiFetch('/api/upload/preview', {
            method: 'POST',
            body: formData
        });

        if (!response.ok) {
            const err = await response.json();
            throw new Error(err.detail || 'Preview extraction failed');
        }

        const data = await response.json();

        if (!data.items || data.items.length === 0) {
            uploadResultBanner.className = "mt-4 p-4 rounded-xl border bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-sm space-y-1 block";
            uploadResultBanner.innerHTML = `
                <div class="flex items-center space-x-2 font-bold">
                    <span>⚠️ 0 Questions Extracted</span>
                </div>
                <p class="text-xs">
                    No valid questions were found after dropping pure headers/dividers (${data.dropped_dividers_count || 0} divider rows filtered). Please ensure questions are on separate lines or numbered.
                </p>
            `;
            return;
        }

        openImportPreviewModal(data);

    } catch (error) {
        uploadResultBanner.className = "mt-4 p-4 rounded-xl border bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-sm space-y-1 block";
        uploadResultBanner.innerHTML = `<strong>Error:</strong> ${escapeHtml(error.message)}`;
    } finally {
        uploadBtn.disabled = false;
        uploadBtn.innerHTML = `<span>Extract & Preview Questions</span>`;
    }
}

function openImportPreviewModal(previewData) {
    state.previewItems = (previewData.items || []).map(item => ({ ...item }));
    const summaryEl = document.getElementById('import-preview-summary');
    if (summaryEl) {
        summaryEl.textContent = `Extracted ${previewData.total_extracted} clean questions from ${previewData.total_files} file(s) • ${previewData.new_count} New • ${previewData.duplicate_count} Duplicates • ${previewData.needs_review_count} Flagged • ${previewData.dropped_dividers_count || 0} Dividers dropped`;
    }
    const selAllCb = document.getElementById('import-preview-select-all');
    if (selAllCb) selAllCb.checked = true;
    const bClass = document.getElementById('import-batch-class');
    const bSubj = document.getElementById('import-batch-subject');
    const bTopic = document.getElementById('import-batch-topic');
    if (bClass) bClass.value = uploadClassInput?.value.trim() || '';
    if (bSubj) bSubj.value = uploadSubjectInput?.value.trim() || '';
    if (bTopic) bTopic.value = uploadTopicInput?.value.trim() || '';

    renderImportPreviewList();
    document.getElementById('import-preview-modal')?.classList.remove('hidden');
}

function closeImportPreviewModal() {
    document.getElementById('import-preview-modal')?.classList.add('hidden');
}

function updatePreviewIncludedCount() {
    const count = state.previewItems.filter(it => it.include).length;
    const el = document.getElementById('import-preview-included-count');
    if (el) el.textContent = `${count} of ${state.previewItems.length} selected for import`;
}

function renderImportPreviewList() {
    const container = document.getElementById('import-preview-list');
    if (!container) return;

    container.innerHTML = state.previewItems.map((it, idx) => `
        <div class="bg-white dark:bg-slate-800 rounded-xl border ${it.include ? (it.needs_review ? 'border-amber-300 dark:border-amber-700' : 'border-slate-200 dark:border-slate-700') : 'border-slate-200/50 dark:border-slate-800 opacity-55'} p-3.5 space-y-2.5 shadow-2xs">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center flex-wrap gap-2">
                    <label class="inline-flex items-center space-x-2 cursor-pointer">
                        <input type="checkbox" data-preview-idx="${idx}" class="preview-include-cb w-4 h-4 rounded text-brand-600 focus:ring-brand-500" ${it.include ? 'checked' : ''}>
                        <span class="text-xs font-bold text-slate-600 dark:text-slate-300">#${idx + 1}</span>
                    </label>
                    <span class="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-medium">📄 ${escapeHtml(it.source_filename)}</span>
                    ${it.is_duplicate ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">🔁 Duplicate (Freq ${it.existing_frequency}x → merges)</span>` : `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">✨ New</span>`}
                    ${it.needs_review ? `<button type="button" data-preview-idx="${idx}" class="preview-clear-review-btn text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 hover:bg-emerald-100 hover:text-emerald-800 cursor-pointer" title="${escapeHtml(it.review_reason || '')} — Click to mark reviewed">⚠️ ${escapeHtml(it.review_reason || 'Needs Review')} ✕</button>` : ''}
                </div>
            </div>
            <textarea rows="2" data-preview-idx="${idx}" class="preview-text-input w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100">${escapeHtml(it.question_text)}</textarea>
            <div class="grid grid-cols-2 sm:grid-cols-6 gap-2">
                <input type="text" data-preview-idx="${idx}" data-field="class_level" list="class-level-options" placeholder="Class" value="${escapeHtml(it.class_level || '')}" class="preview-meta-input text-[11px] px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200">
                <input type="text" data-preview-idx="${idx}" data-field="subject" placeholder="Subject" value="${escapeHtml(it.subject || '')}" class="preview-meta-input text-[11px] px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200">
                <input type="text" data-preview-idx="${idx}" data-field="topic" placeholder="Chapter / Topic" value="${escapeHtml(it.topic || '')}" class="preview-meta-input text-[11px] px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200">
                <select data-preview-idx="${idx}" data-field="question_type" class="preview-meta-input text-[11px] px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200">
                    ${['', 'Short Answer', 'Long Answer', 'MCQ', 'Extract / Reference', 'Writing / Composition', 'Grammar'].map(t => `<option value="${t}"${(it.question_type || '') === t ? ' selected' : ''}>${t || 'Type'}</option>`).join('')}
                </select>
                <select data-preview-idx="${idx}" data-field="difficulty" class="preview-meta-input text-[11px] px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200">
                    ${['', 'Easy', 'Medium', 'Hard'].map(d => `<option value="${d}"${(it.difficulty || '') === d ? ' selected' : ''}>${d || 'Difficulty'}</option>`).join('')}
                </select>
                <input type="number" step="0.5" min="0.5" data-preview-idx="${idx}" data-field="default_marks" placeholder="Marks" value="${it.default_marks != null ? it.default_marks : ''}" class="preview-meta-input text-[11px] px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200">
            </div>
        </div>
    `).join('');

    container.querySelectorAll('.preview-include-cb').forEach(cb => {
        cb.addEventListener('change', (e) => {
            const idx = parseInt(e.target.getAttribute('data-preview-idx'), 10);
            if (state.previewItems[idx]) state.previewItems[idx].include = Boolean(e.target.checked);
            updatePreviewIncludedCount();
        });
    });

    container.querySelectorAll('.preview-text-input').forEach(ta => {
        ta.addEventListener('input', (e) => {
            const idx = parseInt(e.target.getAttribute('data-preview-idx'), 10);
            if (state.previewItems[idx]) state.previewItems[idx].question_text = e.target.value;
        });
    });

    container.querySelectorAll('.preview-meta-input').forEach(inp => {
        const handler = (e) => {
            const idx = parseInt(e.target.getAttribute('data-preview-idx'), 10);
            const field = e.target.getAttribute('data-field');
            if (!state.previewItems[idx] || !field) return;
            if (field === 'default_marks') {
                const v = parseFloat(e.target.value);
                state.previewItems[idx].default_marks = isNaN(v) ? null : v;
            } else {
                state.previewItems[idx][field] = e.target.value.trim();
            }
        };
        inp.addEventListener('input', handler);
        inp.addEventListener('change', handler);
    });

    container.querySelectorAll('.preview-clear-review-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const idx = parseInt(btn.getAttribute('data-preview-idx'), 10);
            if (state.previewItems[idx]) {
                state.previewItems[idx].needs_review = false;
                state.previewItems[idx].review_reason = '';
                renderImportPreviewList();
            }
        });
    });

    updatePreviewIncludedCount();
}

function toggleImportPreviewSelectAll(checked) {
    state.previewItems.forEach(it => { it.include = Boolean(checked); });
    renderImportPreviewList();
}

function applyBatchTagsToPreview() {
    const cls = document.getElementById('import-batch-class')?.value.trim() || '';
    const subj = document.getElementById('import-batch-subject')?.value.trim() || '';
    const top = document.getElementById('import-batch-topic')?.value.trim() || '';
    state.previewItems.forEach(it => {
        if (!it.include) return;
        if (cls) it.class_level = cls;
        if (subj) it.subject = subj;
        if (top) it.topic = top;
    });
    renderImportPreviewList();
    showToast("Applied tags to included preview rows.", "info", 2000);
}

async function handleConfirmImport() {
    const confirmBtn = document.getElementById('confirm-import-preview-btn');
    const included = state.previewItems.filter(it => it.include && (it.question_text || '').trim());
    if (included.length === 0) {
        showToast("Select at least 1 question to import.", "warning");
        return;
    }

    if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Saving to Library...';
    }

    try {
        const res = await apiFetch('/api/upload/confirm', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: included })
        });
        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Import confirmation failed');
        }
        const data = await res.json();
        closeImportPreviewModal();

        uploadResultBanner.className = "mt-4 p-4 rounded-xl border bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-sm space-y-1 block";
        uploadResultBanner.innerHTML = `
            <div class="flex items-center space-x-2 font-bold">
                <span>✓ Import Confirmed!</span>
            </div>
            <p class="text-xs">
                Saved <strong>${data.total_extracted}</strong> questions from ${data.total_files} file(s):
                <strong>${data.total_new}</strong> added as new, <strong>${data.total_merged}</strong> merged with existing duplicates.
            </p>
        `;

        state.selectedFiles = [];
        if (uploadClassInput) uploadClassInput.value = '';
        uploadSubjectInput.value = '';
        uploadTopicInput.value = '';
        renderSelectedFiles();

        clearPageCache();
        await loadMetadata();
        await loadQuestions(true);
        triggerHaptic('success');
        showToast(`Imported ${data.total_extracted} questions successfully!`, "success");
    } catch (err) {
        showToast("Error importing questions: " + err.message, "error");
    } finally {
        if (confirmBtn) {
            confirmBtn.disabled = false;
            confirmBtn.textContent = '1-Click Confirm Import ✓';
        }
    }
}

// Load Metadata for Stats & Dropdowns
async function loadMetadata() {
    try {
        const res = await apiFetch('/api/metadata');
        if (!res.ok) return;
        const data = await res.json();

        if (statTotal) statTotal.textContent = data.total_unique || 0;
        if (statMerged) statMerged.textContent = data.merged_duplicates || 0;
        if (statNeedsReview) statNeedsReview.textContent = data.needs_review_count || 0;
        if (needsReviewPillCount) needsReviewPillCount.textContent = data.needs_review_count || 0;

        // Populate Class Levels (Filter + Auto-Pick)
        if (filterClass) {
            const curCls = filterClass.value;
            filterClass.innerHTML = '<option value="">All Classes</option>' +
                (data.class_levels || []).map(c => `<option value="${escapeHtml(c)}"${c === curCls ? ' selected' : ''}>${escapeHtml(c)}</option>`).join('');
        }
        const autoClass = document.getElementById('auto-pick-class');
        if (autoClass) {
            const cur = autoClass.value;
            autoClass.innerHTML = '<option value="">Any Class</option>' +
                (data.class_levels || []).map(c => `<option value="${escapeHtml(c)}"${c === cur ? ' selected' : ''}>${escapeHtml(c)}</option>`).join('');
        }

        // Populate Subjects (Filter + Auto-Pick)
        const currentSub = filterSubject.value;
        filterSubject.innerHTML = '<option value="">All Subjects</option>' +
            (data.subjects || []).map(s => `<option value="${escapeHtml(s)}"${s === currentSub ? ' selected' : ''}>${escapeHtml(s)}</option>`).join('');
        const autoSub = document.getElementById('auto-pick-subject');
        if (autoSub) {
            const cur = autoSub.value;
            autoSub.innerHTML = '<option value="">Any Subject</option>' +
                (data.subjects || []).map(s => `<option value="${escapeHtml(s)}"${s === cur ? ' selected' : ''}>${escapeHtml(s)}</option>`).join('');
        }

        // Populate Topics (Filter + Auto-Pick)
        const currentTopic = filterTopic.value;
        filterTopic.innerHTML = '<option value="">All Chapters</option>' +
            (data.topics || []).map(t => `<option value="${escapeHtml(t)}"${t === currentTopic ? ' selected' : ''}>${escapeHtml(t)}</option>`).join('');
        const autoTopic = document.getElementById('auto-pick-topic');
        if (autoTopic) {
            const cur = autoTopic.value;
            autoTopic.innerHTML = '<option value="">Any Chapter (Spread across chapters)</option>' +
                (data.topics || []).map(t => `<option value="${escapeHtml(t)}"${t === cur ? ' selected' : ''}>${escapeHtml(t)}</option>`).join('');
        }

        // Populate Question Types (Filter + Auto-Pick)
        if (filterType) {
            const curType = filterType.value;
            filterType.innerHTML = '<option value="">All Types</option>' +
                (data.question_types || []).map(t => `<option value="${escapeHtml(t)}"${t === curType ? ' selected' : ''}>${escapeHtml(t)}</option>`).join('');
        }
        const autoType = document.getElementById('auto-pick-type');
        if (autoType) {
            const cur = autoType.value;
            autoType.innerHTML = '<option value="">Any Type</option>' +
                (data.question_types || []).map(t => `<option value="${escapeHtml(t)}"${t === cur ? ' selected' : ''}>${escapeHtml(t)}</option>`).join('');
        }

        // Populate Difficulties (Filter + Auto-Pick)
        if (filterDifficulty) {
            const curDiff = filterDifficulty.value;
            filterDifficulty.innerHTML = '<option value="">All Difficulties</option>' +
                (data.difficulties || []).map(d => `<option value="${escapeHtml(d)}"${d === curDiff ? ' selected' : ''}>${escapeHtml(d)}</option>`).join('');
        }
        const autoDiff = document.getElementById('auto-pick-difficulty');
        if (autoDiff) {
            const cur = autoDiff.value;
            autoDiff.innerHTML = '<option value="">Any Difficulty</option>' +
                (data.difficulties || []).map(d => `<option value="${escapeHtml(d)}"${d === cur ? ' selected' : ''}>${escapeHtml(d)}</option>`).join('');
        }

        // Populate Sources
        const currentSrc = filterSource.value;
        filterSource.innerHTML = '<option value="">All Source Files</option>' +
            (data.sources || []).map(src => `<option value="${escapeHtml(src)}"${src === currentSrc ? ' selected' : ''}>${escapeHtml(src)}</option>`).join('');

    } catch (err) {
        console.error("Error loading metadata:", err);
    }
}

function renderSkeletonCards(count = 4) {
    if (!questionsContainer) return;
    questionsContainer.innerHTML = Array.from({ length: count }).map(() => `
        <div class="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shadow-xs space-y-3">
            <div class="flex items-center justify-between">
                <div class="flex items-center space-x-2">
                    <div class="w-4 h-4 rounded skeleton-shimmer"></div>
                    <div class="w-16 h-5 rounded-md skeleton-shimmer"></div>
                    <div class="w-20 h-5 rounded-md skeleton-shimmer"></div>
                </div>
                <div class="w-12 h-4 rounded skeleton-shimmer"></div>
            </div>
            <div class="space-y-2">
                <div class="w-full h-4 rounded skeleton-shimmer"></div>
                <div class="w-3/4 h-4 rounded skeleton-shimmer"></div>
            </div>
            <div class="flex justify-between items-center pt-2">
                <div class="w-24 h-4 rounded skeleton-shimmer"></div>
                <div class="flex space-x-2">
                    <div class="w-14 h-7 rounded-lg skeleton-shimmer"></div>
                    <div class="w-14 h-7 rounded-lg skeleton-shimmer"></div>
                </div>
            </div>
        </div>
    `).join('');
}

// Active Filters Bar & Reset Controller
function updateActiveFiltersBar() {
    if (!activeFiltersBar || !activeFilterPills) return;
    activeFilterPills.innerHTML = '';
    let count = 0;

    const addPill = (label, onRemove, cls = "bg-slate-100 dark:bg-slate-700/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700") => {
        count++;
        const pill = document.createElement('span');
        pill.className = `inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg border text-xs font-semibold shadow-2xs ${cls}`;
        pill.innerHTML = `<span>${label}</span><button type="button" class="hover:opacity-75 ml-1 font-bold cursor-pointer">✕</button>`;
        pill.querySelector('button').addEventListener('click', () => {
            onRemove();
            state.currentPage = 1;
            triggerHaptic('light');
            loadQuestions();
        });
        activeFilterPills.appendChild(pill);
    };

    if (state.filters.search) {
        addPill(`🔍 "${escapeHtml(state.filters.search)}"`, () => {
            searchInput.value = '';
            if (clearSearchBtn) clearSearchBtn.classList.add('hidden');
            state.filters.search = '';
        }, "bg-brand-50 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 border-brand-200/60 dark:border-brand-800/60");
    }

    if (state.filters.class_level) {
        addPill(`🎓 ${escapeHtml(state.filters.class_level)}`, () => {
            if (filterClass) filterClass.value = '';
            state.filters.class_level = '';
        });
    }

    if (state.filters.subject) {
        addPill(`📚 ${escapeHtml(state.filters.subject)}`, () => {
            filterSubject.value = '';
            state.filters.subject = '';
        });
    }

    if (state.filters.topic) {
        addPill(`🏷️ ${escapeHtml(state.filters.topic)}`, () => {
            filterTopic.value = '';
            state.filters.topic = '';
        });
    }

    if (state.filters.question_type) {
        addPill(`📝 ${escapeHtml(state.filters.question_type)}`, () => {
            if (filterType) filterType.value = '';
            state.filters.question_type = '';
        });
    }

    if (state.filters.difficulty) {
        addPill(`🎯 ${escapeHtml(state.filters.difficulty)}`, () => {
            if (filterDifficulty) filterDifficulty.value = '';
            state.filters.difficulty = '';
        });
    }

    if (state.filters.source) {
        addPill(`📄 ${escapeHtml(state.filters.source)}`, () => {
            filterSource.value = '';
            state.filters.source = '';
        });
    }

    if (state.filters.needs_review) {
        addPill(`⚠️ Needs Review Only`, () => {
            state.filters.needs_review = false;
        }, "bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700");
    }

    if (filterNeedsReviewBtn) {
        if (state.filters.needs_review) {
            filterNeedsReviewBtn.className = "shrink-0 inline-flex items-center space-x-1.5 px-3 py-2.5 rounded-xl border border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-950/50 text-xs font-bold text-amber-800 dark:text-amber-200 cursor-pointer transition-colors";
        } else {
            filterNeedsReviewBtn.className = "shrink-0 inline-flex items-center space-x-1.5 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-amber-400 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer transition-colors";
        }
    }

    if (activeFiltersBadge) {
        activeFiltersBadge.textContent = count;
        activeFiltersBadge.classList.toggle('hidden', count === 0);
    }

    if (count > 0) {
        activeFiltersBar.classList.remove('hidden');
    } else {
        activeFiltersBar.classList.add('hidden');
    }
}

function resetAllFilters() {
    searchInput.value = '';
    if (clearSearchBtn) clearSearchBtn.classList.add('hidden');
    if (filterClass) filterClass.value = '';
    filterSubject.value = '';
    filterTopic.value = '';
    if (filterType) filterType.value = '';
    if (filterDifficulty) filterDifficulty.value = '';
    filterSource.value = '';
    if (sortQuestionsSelect) sortQuestionsSelect.value = 'recent';
    state.filters.search = '';
    state.filters.class_level = '';
    state.filters.subject = '';
    state.filters.topic = '';
    state.filters.question_type = '';
    state.filters.difficulty = '';
    state.filters.source = '';
    state.filters.needs_review = false;
    state.filters.sort_by = 'recent';
    state.currentPage = 1;
    triggerHaptic('light');
    loadQuestions();
}

// Load Questions List with Client-Side Page Caching
async function loadQuestions(skipCache = false) {
    updateActiveFiltersBar();
    const cacheKey = getPageCacheKey(state.currentPage, state.limit, state.filters);

    if (!skipCache && state.pageCache.has(cacheKey)) {
        const cached = state.pageCache.get(cacheKey);
        state.currentQuestions = cached.items;
        state.totalQuestions = cached.total;
        state.totalPages = Math.max(1, Math.ceil(cached.total / state.limit));
        renderQuestions(cached);
        return;
    }

    renderSkeletonCards(4);

    const params = new URLSearchParams({
        page: state.currentPage,
        limit: state.limit,
        sort_by: state.filters.sort_by || 'recent'
    });

    if (state.filters.search) params.append('search', state.filters.search);
    if (state.filters.class_level) params.append('class_level', state.filters.class_level);
    if (state.filters.subject) params.append('subject', state.filters.subject);
    if (state.filters.topic) params.append('topic', state.filters.topic);
    if (state.filters.question_type) params.append('question_type', state.filters.question_type);
    if (state.filters.difficulty) params.append('difficulty', state.filters.difficulty);
    if (state.filters.source) params.append('source', state.filters.source);
    if (state.filters.needs_review) params.append('needs_review', 'true');

    try {
        const res = await apiFetch(`/api/questions?${params.toString()}`);
        if (!res.ok) throw new Error("Failed to load questions");
        const data = await res.json();

        // Save into LRU in-memory page cache
        if (state.pageCache.size >= state.maxCacheEntries) {
            const firstKey = state.pageCache.keys().next().value;
            state.pageCache.delete(firstKey);
        }
        state.pageCache.set(cacheKey, data);

        state.currentQuestions = data.items;
        state.totalQuestions = data.total;
        state.totalPages = Math.max(1, Math.ceil(data.total / state.limit));

        renderQuestions(data);
    } catch (err) {
        questionsContainer.innerHTML = `
            <div class="p-6 text-center text-rose-600 bg-rose-50 rounded-xl border border-rose-200 text-sm">
                Failed to load questions: ${escapeHtml(err.message)}
            </div>
        `;
    }
}

function reRenderCurrentQuestions() {
    if (!questionsContainer || !Array.isArray(state.currentQuestions)) return;
    const fallbackTotal = parseInt(statTotal?.textContent || '0', 10) || state.currentQuestions.length;
    const total = (state.totalQuestions != null && state.totalQuestions > 0)
        ? state.totalQuestions
        : (state.currentQuestions.length === 0 ? 0 : fallbackTotal);
    renderQuestions({ items: state.currentQuestions, total });
}

// Render Question Cards
function renderQuestions(data) {
    if (!data.items || data.items.length === 0) {
        questionsContainer.innerHTML = `
            <div class="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 p-12 text-center text-slate-400 space-y-3">
                <div class="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-700/60 mx-auto flex items-center justify-center text-slate-400">
                    <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                </div>
                <h3 class="font-bold text-slate-700 dark:text-slate-200 text-base">No questions found</h3>
                <p class="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">Upload Word (.docx) or PDF question banks above or try a different search filter.</p>
            </div>
        `;
        paginationInfo.textContent = "Showing 0 questions";
        prevPageBtn.disabled = true;
        nextPageBtn.disabled = true;
        return;
    }

    const startIdx = (state.currentPage - 1) * state.limit + 1;
    const endIdx = Math.min(startIdx + data.items.length - 1, data.total);
    paginationInfo.textContent = `Showing ${startIdx}–${endIdx} of ${data.total} questions`;

    pageIndicator.textContent = `${state.currentPage} / ${state.totalPages}`;
    prevPageBtn.disabled = state.currentPage <= 1;
    nextPageBtn.disabled = state.currentPage >= state.totalPages;
    prevPageBtn.className = state.currentPage <= 1 ? "px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-400 dark:text-slate-500 cursor-not-allowed" : "px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer";
    nextPageBtn.className = state.currentPage >= state.totalPages ? "px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-400 dark:text-slate-500 cursor-not-allowed" : "px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer";

    const isCompact = state.density === 'compact';

    questionsContainer.innerHTML = data.items.map((q) => {
        const inCart = isQuestionInCart(q.id);
        const freq = q.frequency || 1;
        const isRepeated = freq > 1;
        const isSelected = state.selectedIds.has(q.id);
        const diffColors = {
            Easy: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-800/60',
            Medium: 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200/70 dark:border-blue-800/60',
            Hard: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200/70 dark:border-rose-800/60'
        };
        const diffCls = diffColors[q.difficulty] || 'bg-slate-100 dark:bg-slate-700/60 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700';

        if (isCompact) {
            return `
                <div data-id="${q.id}" class="question-card compact-view bg-white dark:bg-slate-800 p-3 sm:py-2.5 sm:px-4 rounded-xl border ${isSelected ? 'border-brand-500 bg-brand-50/20 dark:bg-brand-950/20 ring-1 ring-brand-500' : (q.needs_review ? 'border-amber-300/80 dark:border-amber-700/70' : 'border-slate-200/80 dark:border-slate-700/80')} shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-all">
                    <div class="flex items-center space-x-3 flex-1 min-w-0">
                        <input type="checkbox" data-q-select="${q.id}" ${isSelected ? 'checked' : ''} class="w-4 h-4 rounded text-brand-600 focus:ring-brand-500 cursor-pointer shrink-0" title="Select question">
                        <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-1.5 flex-wrap mb-0.5">
                                ${isRepeated ? `<span class="inline-flex items-center text-[10px] font-bold px-1.5 py-0.2 rounded-full high-frequency-badge">🔥 ${freq}x</span>` : ''}
                                ${q.class_level ? `<span class="inline-flex items-center text-[10px] font-semibold px-1.5 py-0.2 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300">🎓 ${escapeHtml(q.class_level)}</span>` : ''}
                                ${q.subject ? `<span class="inline-flex items-center text-[10px] font-semibold px-2 py-0.2 rounded-full bg-brand-50 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 border border-brand-100 dark:border-brand-800/60">📚 ${escapeHtml(q.subject)}</span>` : ''}
                                ${q.topic ? `<span class="inline-flex items-center text-[10px] font-medium px-1.5 py-0.2 rounded-full bg-slate-100 dark:bg-slate-700/60 text-slate-600 dark:text-slate-300">🏷️ ${escapeHtml(q.topic)}</span>` : ''}
                                ${q.question_type ? `<span class="inline-flex items-center text-[10px] font-medium px-1.5 py-0.2 rounded-full bg-slate-100 dark:bg-slate-700/60 text-slate-700 dark:text-slate-200">${escapeHtml(q.question_type)}</span>` : ''}
                                ${q.default_marks != null ? `<span class="inline-flex items-center text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-slate-200/70 dark:bg-slate-700 text-slate-800 dark:text-slate-100 tabular-nums">[${q.default_marks}m]</span>` : ''}
                                ${q.needs_review ? `<span class="inline-flex items-center text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300" title="${escapeHtml(q.review_reason || 'Needs Review')}">⚠️ Review</span>` : ''}
                            </div>
                            <p data-q-action="toggle-expand" class="question-body text-xs font-medium text-slate-900 dark:text-slate-100 cursor-pointer hover:text-brand-600 dark:hover:text-brand-400" title="Click to expand/collapse full question">
                                ${escapeHtml(q.question_text)}
                            </p>
                        </div>
                    </div>

                    <!-- Compact Action Buttons -->
                    <div class="flex items-center space-x-1 shrink-0 justify-end pt-1 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-700/60">
                        ${q.needs_review ? `<button type="button" data-q-action="approve" data-q-id="${q.id}" class="px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-600 hover:text-white cursor-pointer" title="Approve & clear Needs Review">✓ Approve</button>` : ''}
                        <button type="button" data-q-action="toggle-cart" data-q-id="${q.id}" class="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            inCart
                                ? 'bg-emerald-600 text-white'
                                : 'bg-brand-50 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 hover:bg-brand-600 hover:text-white'
                        }" title="${inCart ? 'Remove from Cart' : 'Add to Cart'}">
                            <span>${inCart ? '✓ In Cart' : '+ Cart'}</span>
                        </button>
                        <button type="button" data-q-action="copy" data-q-id="${q.id}" class="p-1.5 rounded-lg text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer text-xs" title="Copy question text">
                            📋
                        </button>
                        <button type="button" data-q-action="download-docx" data-q-id="${q.id}" class="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/30 transition-colors cursor-pointer text-xs" title="Download Word (.docx)">
                            📄
                        </button>
                        <button type="button" data-q-action="download-pdf" data-q-id="${q.id}" class="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 transition-colors cursor-pointer text-xs" title="Download PDF (.pdf)">
                            📕
                        </button>
                        <button type="button" data-q-action="edit" data-q-id="${q.id}" class="p-1.5 rounded-lg text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer text-xs" title="Edit Question">
                            ✏️
                        </button>
                        ${(state.currentUser && state.currentUser.role === 'admin') ? `
                        <button type="button" data-q-action="delete" data-q-id="${q.id}" class="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 transition-colors cursor-pointer text-xs" title="Delete Question">
                            🗑️
                        </button>
                        ` : ''}
                    </div>
                </div>
            `;
        }

        // Comfortable Academic Card Layout
        return `
            <div data-id="${q.id}" class="question-card bg-white dark:bg-slate-800 p-5 rounded-2xl border ${isSelected ? 'border-brand-500 bg-brand-50/20 dark:bg-brand-950/20 ring-1 ring-brand-500' : (q.needs_review ? 'border-amber-300/90 dark:border-amber-700/80' : 'border-slate-200/80 dark:border-slate-700/80')} shadow-sm flex flex-col md:flex-row md:items-start justify-between gap-4 transition-all">
                <div class="flex items-start space-x-3.5 flex-1">
                    <!-- Checkbox for multi-select -->
                    <input type="checkbox" data-q-select="${q.id}" ${isSelected ? 'checked' : ''} class="w-4 h-4 rounded text-brand-600 focus:ring-brand-500 cursor-pointer mt-1 shrink-0" title="Select to tag, merge, export, or add to cart">

                    <div class="space-y-2 flex-1">
                        <!-- Badges Row -->
                        <div class="flex flex-wrap items-center gap-1.5">
                            ${isRepeated ? `
                                <span class="inline-flex items-center space-x-1 text-xs font-bold px-2.5 py-0.5 rounded-full high-frequency-badge shadow-xs">
                                    <span>🔥 Appeared ${freq}x</span>
                                </span>
                            ` : `
                                <span class="inline-flex items-center text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700/60 text-slate-600 dark:text-slate-300">
                                    Appeared 1x
                                </span>
                            `}

                            ${q.class_level ? `
                                <span class="inline-flex items-center text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60">
                                    🎓 ${escapeHtml(q.class_level)}
                                </span>
                            ` : ''}

                            ${q.subject ? `
                                <span class="inline-flex items-center text-xs font-semibold px-2.5 py-0.5 rounded-full bg-brand-50 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 border border-brand-100 dark:border-brand-800/60">
                                    📚 ${escapeHtml(q.subject)}
                                </span>
                            ` : ''}

                            ${q.topic ? `
                                <span class="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700/60 text-slate-600 dark:text-slate-300">
                                    🏷️ ${escapeHtml(q.topic)}
                                </span>
                            ` : ''}

                            ${q.question_type ? `
                                <span class="inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200">
                                    ${escapeHtml(q.question_type)}
                                </span>
                            ` : ''}

                            ${q.difficulty ? `
                                <span class="inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full border ${diffCls}">
                                    ${escapeHtml(q.difficulty)}
                                </span>
                            ` : ''}

                            ${q.default_marks != null ? `
                                <span class="inline-flex items-center text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-800 dark:text-slate-100 tabular-nums">
                                    [${q.default_marks}m]
                                </span>
                            ` : ''}

                            ${q.needs_review ? `
                                <span class="inline-flex items-center space-x-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-700/70" title="${escapeHtml(q.review_reason || 'Flagged for teacher verification')}">
                                    <span>⚠️ ${escapeHtml(q.review_reason || 'Needs Review')}</span>
                                </span>
                                <button type="button" data-q-action="approve" data-q-id="${q.id}" class="inline-flex items-center text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs cursor-pointer transition">
                                    ✓ Approve
                                </button>
                            ` : ''}

                            ${q.sources && q.sources.length ? `
                                <span class="inline-flex items-center text-[11px] text-slate-400 dark:text-slate-500 px-1.5 py-0.5" title="Found in: ${escapeHtml(q.sources.join(', '))}">
                                    📄 ${q.sources.length} source file(s)
                                </span>
                            ` : ''}
                        </div>

                        <!-- Question Text -->
                        <p class="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed pt-1">
                            ${escapeHtml(q.question_text)}
                        </p>
                        ${(q.updated_by_name || q.approved_by_name) ? `
                            <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-slate-400 dark:text-slate-500 pt-0.5">
                                ${q.approved_by_name ? `<span>✓ Approved by ${escapeHtml(q.approved_by_name)}</span>` : ''}
                                ${q.updated_by_name ? `<span>✏️ Edited by ${escapeHtml(q.updated_by_name)}</span>` : ''}
                            </div>
                        ` : ''}
                    </div>
                </div>

                <!-- Action Buttons: Responsive 2-Tier on Mobile, Single Row on Desktop -->
                <div class="w-full sm:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-2 shrink-0 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-700/60">
                    <!-- Primary Actions (Add to Cart & Quick Exports) -->
                    <div class="flex items-center space-x-2 w-full sm:w-auto">
                        <button type="button" data-q-action="toggle-cart" data-q-id="${q.id}" class="flex-1 sm:flex-none inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-bold transition-all min-h-[38px] sm:min-h-0 cursor-pointer ${
                            inCart
                                ? 'bg-emerald-600 text-white shadow-sm hover:bg-emerald-700'
                                : 'bg-brand-50 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 hover:bg-brand-600 dark:hover:bg-brand-600 hover:text-white'
                        }">
                            ${inCart ? '✓ In Cart' : '+ Add to Cart'}
                        </button>
                        
                        <!-- Quick Download Word / PDF & Copy options on Question Card -->
                        <div class="flex items-center space-x-1 border-l border-slate-200 dark:border-slate-700 pl-2">
                            <button type="button" data-q-action="copy" data-q-id="${q.id}" class="px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-brand-600 dark:hover:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/30 transition-colors flex items-center space-x-1 cursor-pointer min-h-[38px] sm:min-h-0" title="Copy question text to clipboard">
                                <span>📋 Copy</span>
                            </button>
                            <button type="button" data-q-action="download-docx" data-q-id="${q.id}" class="px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-brand-600 dark:hover:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/30 transition-colors flex items-center space-x-1 cursor-pointer min-h-[38px] sm:min-h-0" title="Download this question as Word (.docx)">
                                <span>📄 Word</span>
                            </button>
                            <button type="button" data-q-action="download-pdf" data-q-id="${q.id}" class="px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 transition-colors flex items-center space-x-1 cursor-pointer min-h-[38px] sm:min-h-0" title="Download this question as PDF (.pdf)">
                                <span>📕 PDF</span>
                            </button>
                        </div>
                    </div>

                    <!-- Secondary Actions (Edit & Delete) -->
                    <div class="flex items-center justify-end space-x-2 sm:space-x-1 sm:border-l sm:border-slate-200 sm:dark:border-slate-700 sm:pl-2">
                        <button type="button" data-q-action="edit" data-q-id="${q.id}" class="inline-flex items-center space-x-1 px-2.5 py-1.5 sm:p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer text-xs sm:text-inherit" title="Edit Question">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                            </svg>
                            <span class="sm:hidden font-medium">Edit</span>
                        </button>
                        ${(state.currentUser && state.currentUser.role === 'admin') ? `
                        <button type="button" data-q-action="delete" data-q-id="${q.id}" class="inline-flex items-center space-x-1 px-2.5 py-1.5 sm:p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 transition-colors cursor-pointer text-xs sm:text-inherit" title="Delete Question">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                            <span class="sm:hidden font-medium">Delete</span>
                        </button>
                        ` : ''}
                    </div>
                </div>
            </div>
        `;
    }).join('');

    updateBulkActionBar();
}

// Multi-Select & Bulk Actions
window.toggleSelectQuestion = function(id, isChecked) {
    if (isChecked) {
        state.selectedIds.add(id);
    } else {
        state.selectedIds.delete(id);
    }
    updateBulkActionBar();
    const card = document.querySelector(`.question-card[data-id="${id}"]`);
    if (card) {
        if (isChecked) {
            card.classList.add('border-brand-500', 'bg-brand-50/20', 'dark:bg-brand-950/20', 'ring-1', 'ring-brand-500');
            card.classList.remove('border-slate-200/80', 'dark:border-slate-700/80');
        } else {
            card.classList.remove('border-brand-500', 'bg-brand-50/20', 'dark:bg-brand-950/20', 'ring-1', 'ring-brand-500');
            card.classList.add('border-slate-200/80', 'dark:border-slate-700/80');
        }
    }
};

function toggleSelectAllPage(isChecked) {
    state.currentQuestions.forEach(q => {
        if (isChecked) {
            state.selectedIds.add(q.id);
        } else {
            state.selectedIds.delete(q.id);
        }
    });
    updateBulkActionBar();
    reRenderCurrentQuestions();
}

function clearSelection() {
    state.selectedIds.clear();
    updateBulkActionBar();
    reRenderCurrentQuestions();
}

function updateBulkActionBar() {
    const count = state.selectedIds.size;
    bulkSelectedCount.textContent = `${count} selected`;
    const isAdmin = state.currentUser && state.currentUser.role === 'admin';

    if (bulkDeleteBtn) {
        if (isAdmin) {
            bulkDeleteBtn.classList.remove('hidden');
        } else {
            bulkDeleteBtn.classList.add('hidden');
        }
        bulkDeleteBtn.innerHTML = `
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            <span>Delete (${count})</span>
        `;
    }
    if (bulkMergeBtn) {
        bulkMergeBtn.disabled = count < 2;
        bulkMergeBtn.classList.toggle('opacity-50', count < 2);
    }
    bulkAddCartBtn.textContent = `+ Cart (${count})`;

    if (count > 0) {
        bulkActionBar.classList.remove('hidden');
    } else {
        bulkActionBar.classList.add('hidden');
    }

    if (state.currentQuestions.length > 0 && state.currentQuestions.every(q => state.selectedIds.has(q.id))) {
        selectAllPageCb.checked = true;
    } else {
        selectAllPageCb.checked = false;
    }
}

async function handleBulkDelete() {
    const ids = Array.from(state.selectedIds);
    if (ids.length === 0) return;

    if (!confirm(`Are you sure you want to permanently delete all ${ids.length} selected questions from the library?`)) {
        return;
    }

    bulkDeleteBtn.disabled = true;
    bulkDeleteBtn.innerHTML = `
        <svg class="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
        <span>Deleting...</span>
    `;

    try {
        const res = await apiFetch('/api/questions/bulk-delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ question_ids: ids })
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Failed to delete questions');
        }

        // Also remove from cart if present
        state.cart = state.cart.filter(item => item.item_type === 'section' || !state.selectedIds.has(item.id));
        saveCart();

        // Clear selection
        state.selectedIds.clear();
        updateBulkActionBar();

        showToast(`Successfully deleted ${ids.length} questions`, "info");
        clearPageCache();
        await loadMetadata();
        await loadQuestions(true);

    } catch (err) {
        showToast("Error deleting questions: " + err.message, "error");
    } finally {
        bulkDeleteBtn.disabled = false;
        updateBulkActionBar();
    }
}

function makeCartQuestionItem(question) {
    return {
        item_type: 'question',
        id: question.id,
        question_text: question.question_text,
        class_level: question.class_level || '',
        subject: question.subject || '',
        topic: question.topic || '',
        marks: question.default_marks != null ? question.default_marks : null
    };
}

async function handleBulkAddToCart() {
    const ids = Array.from(state.selectedIds);
    if (ids.length === 0) return;

    const qMap = new Map((state.currentQuestions || []).map(q => [q.id, q]));
    const missingIds = ids.filter(id => !qMap.has(id));
    if (missingIds.length > 0) {
        try {
            const res = await apiFetch('/api/questions/by-ids', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ question_ids: missingIds })
            });
            if (res.ok) {
                const extraQuestions = await res.json();
                (extraQuestions || []).forEach(q => qMap.set(q.id, q));
            }
        } catch (err) {
            console.warn('Could not fetch cross-page selected questions:', err);
        }
    }

    let addedCount = 0;
    ids.forEach(id => {
        if (!isQuestionInCart(id)) {
            const question = qMap.get(id);
            if (question) {
                state.cart.push(makeCartQuestionItem(question));
                addedCount++;
            }
        }
    });

    saveCart();
    state.selectedIds.clear();
    updateBulkActionBar();
    reRenderCurrentQuestions();
    showToast(`Added ${addedCount} questions to Question Cart`, "success");
}

// ---------- Bulk Tag, Approve, Merge, Near-Duplicates, Auto-Pick & Curation ----------
window.approveQuestion = async function(id) {
    try {
        const res = await apiFetch(`/api/questions/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ needs_review: false, review_reason: '' })
        });
        if (!res.ok) throw new Error('Failed to approve question');
        triggerHaptic('success');
        showToast("Question marked Approved ✓", "success", 1800);
        clearPageCache();
        await loadMetadata();
        await loadQuestions(true);
    } catch (err) {
        showToast("Approval failed: " + err.message, "error");
    }
};

function openBulkTagModal() {
    const count = state.selectedIds.size;
    if (count === 0) {
        showToast("Select at least 1 question first.", "info");
        return;
    }
    const sub = document.getElementById('bulk-tag-subtitle');
    if (sub) sub.textContent = `Applying changes to ${count} selected question(s). Blank fields remain unchanged.`;
    ['bulk-tag-class', 'bulk-tag-subject', 'bulk-tag-topic', 'bulk-tag-type', 'bulk-tag-difficulty', 'bulk-tag-marks', 'bulk-tag-review'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    document.getElementById('bulk-tag-modal')?.classList.remove('hidden');
}

function closeBulkTagModal() {
    document.getElementById('bulk-tag-modal')?.classList.add('hidden');
}

async function handleSaveBulkTag() {
    const ids = Array.from(state.selectedIds);
    if (ids.length === 0) return;

    const payload = { question_ids: ids };
    const cls = document.getElementById('bulk-tag-class')?.value.trim();
    const subj = document.getElementById('bulk-tag-subject')?.value.trim();
    const top = document.getElementById('bulk-tag-topic')?.value.trim();
    const qtype = document.getElementById('bulk-tag-type')?.value;
    const diff = document.getElementById('bulk-tag-difficulty')?.value;
    const marksRaw = document.getElementById('bulk-tag-marks')?.value.trim();
    const rev = document.getElementById('bulk-tag-review')?.value;

    if (cls) payload.class_level = cls;
    if (subj) payload.subject = subj;
    if (top) payload.topic = top;
    if (qtype) payload.question_type = qtype;
    if (diff) payload.difficulty = diff;
    if (marksRaw) {
        const m = parseFloat(marksRaw);
        if (!isNaN(m) && m > 0) payload.default_marks = m;
    }
    if (rev === 'approve') {
        payload.needs_review = false;
        payload.review_reason = '';
    } else if (rev === 'flag') {
        payload.needs_review = true;
        payload.review_reason = 'Flagged manually by teacher';
    }

    if (Object.keys(payload).length <= 1) {
        showToast("Enter or choose at least one tag/field to apply.", "warning");
        return;
    }

    const btn = document.getElementById('save-bulk-tag-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Updating...'; }
    try {
        const res = await apiFetch('/api/questions/bulk-update', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Bulk update failed');
        }
        const data = await res.json();
        closeBulkTagModal();
        state.selectedIds.clear();
        updateBulkActionBar();
        clearPageCache();
        await loadMetadata();
        await loadQuestions(true);
        triggerHaptic('success');
        showToast(data.message || `Updated ${data.updated_count} question(s)!`, "success");
    } catch (err) {
        showToast("Bulk tag failed: " + err.message, "error");
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Apply Tags'; }
    }
}

async function handleBulkApprove() {
    const ids = Array.from(state.selectedIds);
    if (ids.length === 0) return;
    try {
        const res = await apiFetch('/api/questions/bulk-update', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ question_ids: ids, needs_review: false, review_reason: '' })
        });
        if (!res.ok) throw new Error('Failed to approve selected questions');
        state.selectedIds.clear();
        updateBulkActionBar();
        clearPageCache();
        await loadMetadata();
        await loadQuestions(true);
        triggerHaptic('success');
        showToast(`Approved ${ids.length} question(s) ✓`, "success");
    } catch (err) {
        showToast("Error: " + err.message, "error");
    }
}

function closeMergeDupsModal() {
    document.getElementById('merge-duplicates-modal')?.classList.add('hidden');
}

async function openMergeModalForSelection() {
    const ids = Array.from(state.selectedIds);
    if (ids.length < 2) {
        showToast("Select at least 2 questions to merge.", "warning");
        return;
    }

    const qMap = new Map((state.currentQuestions || []).map(q => [q.id, q]));
    const missingIds = ids.filter(id => !qMap.has(id));
    if (missingIds.length > 0) {
        try {
            const res = await apiFetch('/api/questions/by-ids', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ question_ids: missingIds })
            });
            if (res.ok) {
                const extraQuestions = await res.json();
                (extraQuestions || []).forEach(q => qMap.set(q.id, q));
            }
        } catch (err) {
            showToast("Failed to load selected questions across pages.", "error");
            return;
        }
    }

    const questions = ids.map(id => qMap.get(id)).filter(Boolean);
    if (questions.length < 2) {
        showToast("Could not load at least 2 selected questions to merge.", "warning");
        return;
    }

    const subEl = document.getElementById('merge-dups-subtitle');
    if (subEl) subEl.textContent = `Choose which of the ${questions.length} selected versions to keep; others will merge into its frequency and sources.`;

    const body = document.getElementById('merge-dups-body');
    if (!body) return;

    const defaultKeep = questions[0].id;
    body.innerHTML = `
        <div class="space-y-3">
            <p class="text-xs font-bold text-slate-700 dark:text-slate-200">Select the primary question version to keep:</p>
            ${questions.map((q, idx) => `
                <label class="flex items-start space-x-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 cursor-pointer hover:border-brand-400">
                    <input type="radio" name="manual-merge-target" value="${q.id}" ${idx === 0 ? 'checked' : ''} class="mt-1 text-brand-600 focus:ring-brand-500">
                    <div class="text-xs space-y-1 flex-1">
                        <div class="flex flex-wrap items-center gap-1.5">
                            <span class="font-bold text-brand-600 dark:text-brand-400">ID #${q.id}</span>
                            <span class="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 font-semibold">${q.frequency || 1}x</span>
                            ${q.topic ? `<span class="text-slate-500">${escapeHtml(q.topic)}</span>` : ''}
                        </div>
                        <p class="text-slate-900 dark:text-slate-100 font-medium">${escapeHtml(q.question_text)}</p>
                    </div>
                </label>
            `).join('')}
            <div>
                <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Merged Question Text (Optional Override)</label>
                <textarea id="manual-merge-text" rows="3" class="w-full text-xs p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">${escapeHtml(questions.find(q => q.id === defaultKeep)?.question_text || '')}</textarea>
            </div>
            <div class="flex justify-end">
                <button type="button" id="confirm-manual-merge-btn" class="px-5 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-sm cursor-pointer">🔗 Merge Selected Questions</button>
            </div>
        </div>
    `;

    body.querySelectorAll('input[name="manual-merge-target"]').forEach(r => {
        r.addEventListener('change', (e) => {
            const picked = questions.find(q => q.id === parseInt(e.target.value, 10));
            const ta = document.getElementById('manual-merge-text');
            if (picked && ta) ta.value = picked.question_text;
        });
    });

    document.getElementById('confirm-manual-merge-btn')?.addEventListener('click', async () => {
        const checked = body.querySelector('input[name="manual-merge-target"]:checked');
        const targetId = checked ? parseInt(checked.value, 10) : defaultKeep;
        const sourceIds = ids.filter(id => id !== targetId);
        const mergedText = document.getElementById('manual-merge-text')?.value.trim();

        const btn = document.getElementById('confirm-manual-merge-btn');
        if (btn) { btn.disabled = true; btn.textContent = 'Merging...'; }
        try {
            const res = await apiFetch('/api/questions/merge', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ target_id: targetId, source_ids: sourceIds, merged_text: mergedText || null })
            });
            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.detail || 'Merge failed');
            }
            state.cart = state.cart.filter(it => it.item_type === 'section' || !sourceIds.includes(it.id));
            saveCart();
            state.selectedIds.clear();
            updateBulkActionBar();
            closeMergeDupsModal();
            clearPageCache();
            await loadMetadata();
            await loadQuestions(true);
            triggerHaptic('success');
            showToast(`Merged ${sourceIds.length + 1} questions cleanly!`, "success");
        } catch (err) {
            showToast("Merge failed: " + err.message, "error");
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = '🔗 Merge Selected Questions'; }
        }
    });

    document.getElementById('merge-duplicates-modal')?.classList.remove('hidden');
}

async function openFindDuplicatesModal() {
    const modal = document.getElementById('merge-duplicates-modal');
    const body = document.getElementById('merge-dups-body');
    const subEl = document.getElementById('merge-dups-subtitle');
    if (!modal || !body) return;

    if (subEl) subEl.textContent = "Scanning the library for near-identical phrasing, spelling typos, or quote variations...";
    body.innerHTML = `<div class="p-10 text-center text-slate-400 text-xs"><span class="inline-block animate-spin text-2xl mb-2">⏳</span><p>Finding duplicate clusters...</p></div>`;
    modal.classList.remove('hidden');

    try {
        const res = await apiFetch('/api/questions/duplicates?threshold=0.80&limit_groups=40');
        if (!res.ok) throw new Error('Duplicate scan failed');
        const data = await res.json();
        const groups = data.groups || [];

        if (subEl) subEl.textContent = `Found ${data.total_groups} near-duplicate cluster(s) across the library.`;

        if (groups.length === 0) {
            body.innerHTML = `
                <div class="p-10 text-center text-slate-500 dark:text-slate-400 space-y-2">
                    <span class="text-3xl block">✨</span>
                    <p class="text-sm font-bold">No near-duplicate clusters found!</p>
                    <p class="text-xs">Your question library looks clean at 80%+ similarity threshold.</p>
                </div>
            `;
            return;
        }

        body.innerHTML = groups.map((g, gIdx) => `
            <div class="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/40 p-4 space-y-2.5" id="dup-group-${gIdx}">
                <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/60 px-2.5 py-0.5 rounded-full">
                        Cluster #${gIdx + 1} • ${Math.round(g.similarity || 80)}% Match (${g.questions.length} variants)
                    </span>
                    <button type="button" data-group-idx="${gIdx}" class="merge-cluster-btn px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white cursor-pointer transition">
                        🔗 Merge Into Selected
                    </button>
                </div>
                <div class="space-y-1.5">
                    ${g.questions.map((q) => `
                        <label class="flex items-start space-x-2.5 p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 cursor-pointer text-xs">
                            <input type="radio" name="dup-keep-${gIdx}" value="${q.id}" ${q.id === g.suggested_target_id ? 'checked' : ''} class="mt-0.5 text-brand-600 focus:ring-brand-500">
                            <div class="flex-1">
                                <div class="flex flex-wrap items-center gap-1.5 mb-0.5">
                                    <span class="font-bold text-slate-700 dark:text-slate-200">#${q.id}</span>
                                    <span class="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-700 font-semibold">${q.frequency || 1}x</span>
                                    ${q.topic ? `<span class="text-slate-400">🏷️ ${escapeHtml(q.topic)}</span>` : ''}
                                </div>
                                <p class="text-slate-800 dark:text-slate-100">${escapeHtml(q.question_text)}</p>
                            </div>
                        </label>
                    `).join('')}
                </div>
            </div>
        `).join('');

        body.querySelectorAll('.merge-cluster-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                const gIdx = parseInt(btn.getAttribute('data-group-idx'), 10);
                const g = groups[gIdx];
                const radio = body.querySelector(`input[name="dup-keep-${gIdx}"]:checked`);
                const targetId = radio ? parseInt(radio.value, 10) : g.suggested_target_id;
                const sourceIds = g.questions.map(q => q.id).filter(id => id !== targetId);

                btn.disabled = true;
                btn.textContent = 'Merging...';
                try {
                    const mRes = await apiFetch('/api/questions/merge', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ target_id: targetId, source_ids: sourceIds })
                    });
                    if (!mRes.ok) {
                        const err = await mRes.json();
                        throw new Error(err.detail || 'Merge failed');
                    }
                    document.getElementById(`dup-group-${gIdx}`)?.remove();
                    const remainingClusters = body.querySelectorAll('[id^="dup-group-"]').length;
                    if (subEl) {
                        subEl.textContent = remainingClusters > 0
                            ? `${remainingClusters} near-duplicate cluster(s) remaining in view.`
                            : 'All displayed near-duplicate clusters have been resolved!';
                    }
                    if (remainingClusters === 0) {
                        body.innerHTML = `
                            <div class="p-10 text-center text-slate-500 dark:text-slate-400 space-y-2">
                                <span class="text-3xl block">✨</span>
                                <p class="text-sm font-bold">All duplicate clusters merged!</p>
                                <p class="text-xs">Close this modal or reopen Find Duplicates to re-scan the library.</p>
                            </div>
                        `;
                    }
                    state.cart = state.cart.filter(it => it.item_type === 'section' || !sourceIds.includes(it.id));
                    saveCart();
                    clearPageCache();
                    await loadMetadata();
                    await loadQuestions(true);
                    triggerHaptic('success');
                    showToast("Cluster merged cleanly!", "success", 2000);
                } catch (err) {
                    btn.disabled = false;
                    btn.textContent = '🔗 Merge Into Selected';
                    showToast("Merge failed: " + err.message, "error");
                }
            });
        });
    } catch (err) {
        body.innerHTML = `<div class="p-6 text-center text-rose-500 text-xs">${escapeHtml(err.message)}</div>`;
    }
}

function openAutoPickModal() {
    document.getElementById('auto-pick-modal')?.classList.remove('hidden');
}

function closeAutoPickModal() {
    document.getElementById('auto-pick-modal')?.classList.add('hidden');
}

async function handleAutoPickSubmit(e) {
    e.preventDefault();
    const btn = document.getElementById('submit-auto-pick-btn');
    const cls = document.getElementById('auto-pick-class')?.value || null;
    const subj = document.getElementById('auto-pick-subject')?.value || null;
    const topicVal = document.getElementById('auto-pick-topic')?.value || '';
    const qtype = document.getElementById('auto-pick-type')?.value || null;
    const diff = document.getElementById('auto-pick-difficulty')?.value || null;
    const countVal = parseInt(document.getElementById('auto-pick-count')?.value || '10', 10);
    const targetMarksRaw = document.getElementById('auto-pick-target-marks')?.value.trim();
    const targetMarksNum = targetMarksRaw ? parseFloat(targetMarksRaw) : NaN;
    if (targetMarksRaw && (isNaN(targetMarksNum) || targetMarksNum < 1)) {
        showToast("Target total marks must be at least 1.", "warning");
        return;
    }
    const useTargetMarks = Boolean(targetMarksRaw) && !isNaN(targetMarksNum) && targetMarksNum >= 1;
    const preferRepeated = document.getElementById('auto-pick-most-repeated')?.checked ?? true;
    const spreadTopics = document.getElementById('auto-pick-spread-topics')?.checked ?? true;
    const excludeReview = document.getElementById('auto-pick-exclude-review')?.checked ?? true;

    const existingIds = getCartQuestions().map(c => c.id).filter(id => id != null);
    const payload = {
        class_level: cls,
        subject: subj,
        topics: topicVal ? [topicVal] : null,
        question_type: qtype,
        difficulty: diff,
        count: useTargetMarks ? null : (countVal > 0 ? countVal : 10),
        target_marks: useTargetMarks ? targetMarksNum : null,
        prefer_most_repeated: preferRepeated,
        spread_topics: spreadTopics,
        exclude_needs_review: excludeReview,
        exclude_ids: existingIds
    };

    if (btn) { btn.disabled = true; btn.textContent = 'Picking Questions...'; }
    try {
        const res = await apiFetch('/api/questions/auto-pick', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Auto-pick failed');
        }
        const data = await res.json();
        const picked = data.questions || [];
        if (picked.length === 0) {
            showToast("No matching questions found (outside your current Cart). Try loosening filters.", "warning");
            return;
        }
        picked.forEach(q => {
            if (!isQuestionInCart(q.id)) state.cart.push(makeCartQuestionItem(q));
        });
        saveCart();
        reRenderCurrentQuestions();
        closeAutoPickModal();
        openCart();
        triggerHaptic('success');
        showToast(`Auto-picked ${picked.length} questions (${data.total_marks} marks) into your Cart! ⚡`, "success");
    } catch (err) {
        showToast("Auto-pick error: " + err.message, "error");
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = '⚡ Auto-Pick & Open Cart'; }
    }
}


// Edit Question Modal Handling
window.openEditModal = function(id) {
    const q = state.currentQuestions.find(item => item.id === id);
    if (!q) return;

    editIdInput.value = q.id;
    editTextInput.value = q.question_text;
    if (editClassInput) editClassInput.value = q.class_level || '';
    editSubjectInput.value = q.subject || '';
    editTopicInput.value = q.topic || '';
    if (editTypeSelect) editTypeSelect.value = q.question_type || '';
    if (editDifficultySelect) editDifficultySelect.value = q.difficulty || '';
    if (editMarksInput) editMarksInput.value = q.default_marks != null ? q.default_marks : '';
    if (editNeedsReviewCb) editNeedsReviewCb.checked = Boolean(q.needs_review);
    if (editReviewReasonSpan) editReviewReasonSpan.textContent = q.review_reason || '';

    const attrBar = document.getElementById('edit-attribution-bar');
    if (attrBar) {
        const parts = [];
        if (q.approved_by_name) parts.push(`✓ Approved by ${escapeHtml(q.approved_by_name)}`);
        if (q.updated_by_name) parts.push(`✏️ Last edited by ${escapeHtml(q.updated_by_name)}`);
        if (parts.length > 0) {
            attrBar.innerHTML = parts.map(p => `<span>${p}</span>`).join('');
            attrBar.classList.remove('hidden');
        } else {
            attrBar.classList.add('hidden');
        }
    }

    editModal.classList.remove('hidden');
};

function closeEditModal() {
    editModal.classList.add('hidden');
}

async function handleSaveEdit() {
    const id = editIdInput.value;
    const text = editTextInput.value.trim();
    const classLevel = editClassInput ? editClassInput.value.trim() : '';
    const subject = editSubjectInput.value.trim();
    const topic = editTopicInput.value.trim();
    const questionType = editTypeSelect ? editTypeSelect.value : '';
    const difficulty = editDifficultySelect ? editDifficultySelect.value : '';
    const marksRaw = editMarksInput ? editMarksInput.value.trim() : '';
    const needsReview = editNeedsReviewCb ? Boolean(editNeedsReviewCb.checked) : false;

    if (!text) {
        showToast("Question text cannot be empty.", "warning");
        return;
    }

    const payload = {
        question_text: text,
        class_level: classLevel,
        subject: subject,
        topic: topic,
        question_type: questionType,
        difficulty: difficulty,
        needs_review: needsReview
    };
    if (!needsReview) {
        payload.review_reason = '';
    }
    if (marksRaw) {
        const parsed = parseFloat(marksRaw);
        if (!isNaN(parsed) && parsed > 0) payload.default_marks = parsed;
    } else {
        payload.clear_default_marks = true;
    }

    try {
        const res = await apiFetch(`/api/questions/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || "Failed to save changes");
        }

        closeEditModal();
        showToast("Question updated successfully", "success");
        clearPageCache();
        await loadMetadata();
        await loadQuestions(true);

        // Also update in cart if present
        const cartIndex = state.cart.findIndex(c => c.item_type !== 'section' && c.id === parseInt(id, 10));
        if (cartIndex > -1) {
            state.cart[cartIndex].question_text = text;
            state.cart[cartIndex].class_level = classLevel;
            state.cart[cartIndex].subject = subject;
            state.cart[cartIndex].topic = topic;
            if (payload.default_marks != null) {
                state.cart[cartIndex].marks = payload.default_marks;
            }
            saveCart();
        }

    } catch (err) {
        showToast("Error saving: " + err.message, "error");
    }
}

// Delete Question Handling
window.deleteQuestion = async function(id) {
    if (!confirm("Are you sure you want to delete this question from the library?")) return;

    try {
        const res = await apiFetch(`/api/questions/${id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error("Failed to delete question");

        // Remove from cart if present
        const cartIndex = state.cart.findIndex(c => c.item_type !== 'section' && c.id === id);
        if (cartIndex > -1) {
            state.cart.splice(cartIndex, 1);
            saveCart();
        }

        showToast("Question deleted from library", "info");
        clearPageCache();
        await loadMetadata();
        await loadQuestions(true);
    } catch (err) {
        showToast("Error deleting question: " + err.message, "error");
    }
};

// Add Question Manually Modal Handling
function openAddModal() {
    addQText.value = '';
    if (addQClass) addQClass.value = '';
    addQSubject.value = '';
    addQTopic.value = '';
    if (addQType) addQType.value = '';
    if (addQDifficulty) addQDifficulty.value = '';
    if (addQMarks) addQMarks.value = '';
    addQSource.value = 'Manual Entry';
    addModalMsg.className = 'hidden text-xs p-3 rounded-xl';
    addModalMsg.innerHTML = '';
    saveAddBtn.disabled = false;
    saveAddBtn.innerHTML = `<span>Save to Library</span>`;
    addModal.classList.remove('hidden');
    setTimeout(() => addQText.focus(), 50);
}

function closeAddModal() {
    addModal.classList.add('hidden');
}

async function handleSaveManualQuestion() {
    const text = addQText.value.trim();
    const classLevel = addQClass ? addQClass.value.trim() : '';
    const subject = addQSubject.value.trim();
    const topic = addQTopic.value.trim();
    const questionType = addQType ? addQType.value : '';
    const difficulty = addQDifficulty ? addQDifficulty.value : '';
    const marksRaw = addQMarks ? addQMarks.value.trim() : '';
    const source = addQSource.value.trim() || 'Manual Entry';

    if (!text) {
        addModalMsg.className = 'text-xs p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 block';
        addModalMsg.textContent = 'Please enter question text.';
        return;
    }

    saveAddBtn.disabled = true;
    saveAddBtn.innerHTML = `
        <svg class="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
        <span>Saving...</span>
    `;

    const bodyPayload = {
        question_text: text,
        class_level: classLevel,
        subject: subject,
        topic: topic,
        question_type: questionType,
        difficulty: difficulty,
        source: source
    };
    if (marksRaw) {
        const m = parseFloat(marksRaw);
        if (!isNaN(m) && m > 0) bodyPayload.default_marks = m;
    }

    try {
        const res = await apiFetch('/api/questions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyPayload)
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Failed to add question');
        }

        const data = await res.json();

        // Show feedback inside modal before closing
        if (data.is_merged) {
            addModalMsg.className = 'text-xs p-3 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 block';
            addModalMsg.textContent = 'Duplicate found: This question already existed in the library, so its frequency counter was increased!';
            showToast("Duplicate merged into existing question frequency", "info");
        } else {
            addModalMsg.className = 'text-xs p-3 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 block';
            addModalMsg.textContent = 'Question added to library successfully!';
            showToast("Question added to library successfully!", "success");
        }

        clearPageCache();
        await loadMetadata();
        await loadQuestions(true);

        setTimeout(() => {
            closeAddModal();
        }, 1100);

    } catch (err) {
        addModalMsg.className = 'text-xs p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 block';
        addModalMsg.textContent = 'Error: ' + err.message;
        showToast("Error adding question: " + err.message, "error");
        saveAddBtn.disabled = false;
        saveAddBtn.innerHTML = `<span>Save to Library</span>`;
    }
}

