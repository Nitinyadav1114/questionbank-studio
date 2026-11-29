// ==========================================
// Digital Exams & Evaluation Studio (Feature #5)
// ==========================================

const examsState = {
    currentExams: [],
    activeExamId: null,
    activeExam: null,
    activeSubmissions: [],
    filteredSubmissions: [],
    activeStats: null,
    subSearchQuery: '',
    subStatusFilter: 'all',
    activeSubmissionDetail: null,
    photoZoom: { scale: 1.0, rotation: 0 },
    isGradingDirty: false
};

function toLocalDatetimeInputValue(d) {
    const dt = d instanceof Date ? d : new Date(d);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const hh = String(dt.getHours()).padStart(2, '0');
    const min = String(dt.getMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

// 1. Hash Routing and Tab Switching
function switchView(viewName, param) {
    const navTabBank = document.getElementById('nav-tab-bank');
    const navTabExams = document.getElementById('nav-tab-exams');
    const mobNavBank = document.getElementById('mob-nav-bank');
    const mobNavExams = document.getElementById('mob-nav-exams');
    const bankView = document.getElementById('bank-view');
    const examsView = document.getElementById('exams-view');
    const examsDashView = document.getElementById('exams-dashboard-view');
    const subView = document.getElementById('submissions-subview');

    if (!bankView || !examsView) return;

    if (viewName === 'exams' || viewName === 'submissions') {
        bankView.classList.add('hidden');
        examsView.classList.remove('hidden');

        if (navTabBank && navTabExams) {
            navTabBank.className = "px-3 py-1.5 rounded-lg text-xs font-medium transition-all text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center space-x-1.5 cursor-pointer";
            navTabExams.className = "px-3 py-1.5 rounded-lg text-xs font-bold transition-all text-brand-700 dark:text-brand-300 bg-white dark:bg-slate-700 shadow-xs flex items-center space-x-1.5 cursor-pointer";
        }
        if (mobNavBank && mobNavExams) {
            mobNavBank.className = "flex flex-col items-center justify-center py-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium pressable cursor-pointer";
            mobNavExams.className = "relative flex flex-col items-center justify-center py-1 text-brand-600 dark:text-brand-400 font-bold pressable cursor-pointer";
        }

        if (viewName === 'submissions' && param) {
            examsDashView?.classList.add('hidden');
            subView?.classList.remove('hidden');
            loadSubmissionsList(param);
        } else {
            subView?.classList.add('hidden');
            examsDashView?.classList.remove('hidden');
            loadExamsList();
        }
    } else {
        examsView.classList.add('hidden');
        bankView.classList.remove('hidden');

        if (navTabBank && navTabExams) {
            navTabBank.className = "px-3 py-1.5 rounded-lg text-xs font-bold transition-all text-brand-700 dark:text-brand-300 bg-white dark:bg-slate-700 shadow-xs flex items-center space-x-1.5 cursor-pointer";
            navTabExams.className = "px-3 py-1.5 rounded-lg text-xs font-medium transition-all text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center space-x-1.5 cursor-pointer";
        }
        if (mobNavBank && mobNavExams) {
            mobNavBank.className = "flex flex-col items-center justify-center py-1 text-brand-600 dark:text-brand-400 font-bold pressable cursor-pointer";
            mobNavExams.className = "relative flex flex-col items-center justify-center py-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium pressable cursor-pointer";
        }
    }
}

function handleHashRoute() {
    const hash = window.location.hash || '#bank';
    if (hash.startsWith('#exams/submissions/')) {
        const examId = hash.replace('#exams/submissions/', '');
        switchView('submissions', parseInt(examId));
    } else if (hash.startsWith('#exams')) {
        switchView('exams');
    } else {
        switchView('bank');
    }
}

window.addEventListener('hashchange', handleHashRoute);

// Helper to flatten Cart questions with preceding Section Dividers attached
function getStructuredCartQuestions() {
    let activeSection = null;
    const list = [];
    for (const item of state.cart) {
        if (item.item_type === 'section') {
            activeSection = (item.section_title || '').trim() || null;
        } else {
            list.push({ ...item, section_title: activeSection });
        }
    }
    return list;
}

// 2. Exam Setup Modal Logic
function openExamSetupModal() {
    const cartQuestions = getStructuredCartQuestions();
    if (cartQuestions.length === 0) {
        showToast("Please add at least 1 question to your cart first.", "warning");
        return;
    }

    // Close cart drawer
    if (typeof closeCart === 'function') closeCart();

    const setupModal = document.getElementById('exam-setup-modal');
    const titleInput = document.getElementById('setup-exam-title');
    const instInput = document.getElementById('setup-exam-institute');
    const classInput = document.getElementById('setup-exam-class');
    const subjInput = document.getElementById('setup-exam-subject');
    const durationInput = document.getElementById('setup-exam-duration');
    const deadlineInput = document.getElementById('setup-exam-deadline');
    const instructionsInput = document.getElementById('setup-exam-instructions');

    // Pre-populate Title, School Header, Class, Subject
    const paperTitleVal = document.getElementById('paper-title-input')?.value.trim();
    const subjects = cartQuestions.map(q => q.subject).filter(Boolean);
    const classes = cartQuestions.map(q => q.class_level).filter(Boolean);
    const mostFreqSubject = subjects.length ? subjects[0] : "";
    const firstClass = classes.length ? classes[0] : "";
    if (instInput) instInput.value = state.paperHeader?.institute_name || "The Squire's Way";
    if (classInput) classInput.value = firstClass;
    titleInput.value = paperTitleVal || (mostFreqSubject ? `${mostFreqSubject} Examination 2026` : "General Digital Examination");
    subjInput.value = mostFreqSubject || "General";
    durationInput.value = 60;

    // Pre-populate Deadline (Tomorrow at 23:59 local time)
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(23, 59, 0, 0);
    deadlineInput.value = toLocalDatetimeInputValue(tomorrow);

    const defaultInstructions = "1. Answer all questions.\n2. You can type answers or upload clear photos of your handwritten sheets.\n3. Verify your answers before submitting. Submission is final.";
    if (instructionsInput) {
        instructionsInput.value = (state.paperHeader?.instructions || '').trim() || defaultInstructions;
    }

    // Automatically select Custom Marks mode if Cart questions carry per-question marks
    const hasCustomMarks = cartQuestions.some(q => q.marks != null && q.marks !== '');
    const customRadio = document.getElementById('marks-mode-custom');
    const equalRadio = document.getElementById('marks-mode-equal');
    if (hasCustomMarks && customRadio) {
        customRadio.checked = true;
    } else if (equalRadio) {
        equalRadio.checked = true;
    }

    renderSetupMarksAllocation();
    setupModal?.classList.remove('hidden');
}

function renderSetupMarksAllocation() {
    const cartQuestions = getStructuredCartQuestions();
    const isCustom = document.getElementById('marks-mode-custom')?.checked;
    const equalContainer = document.getElementById('equal-marks-container');
    const customContainer = document.getElementById('custom-marks-container');
    const totalMarksLabel = document.getElementById('setup-total-marks-label');
    const equalValInput = document.getElementById('setup-equal-marks-val');

    if (isCustom) {
        equalContainer?.classList.add('hidden');
        customContainer?.classList.remove('hidden');

        customContainer.innerHTML = cartQuestions.map((q, idx) => {
            const prefill = q.marks != null && !isNaN(parseFloat(q.marks)) ? parseFloat(q.marks) : 5;
            return `
            <div class="flex items-center justify-between text-xs p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <span class="font-bold text-slate-500 mr-2 shrink-0">Q${idx + 1}</span>
                <p class="text-slate-800 dark:text-slate-200 truncate flex-1 mr-3">${q.section_title ? `<span class="text-brand-600 font-bold">[${escapeHtml(q.section_title)}]</span> ` : ''}${escapeHtml(q.question_text)}</p>
                <div class="flex items-center space-x-1 shrink-0">
                    <input type="number" min="0.5" step="0.5" value="${prefill}" data-idx="${idx}" class="setup-custom-mark-input w-16 text-center text-xs px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold">
                    <span class="text-slate-400">pts</span>
                </div>
            </div>
        `;}).join('');

        updateCustomTotalMarks();
        customContainer.querySelectorAll('.setup-custom-mark-input').forEach(input => {
            input.addEventListener('input', updateCustomTotalMarks);
        });
    } else {
        customContainer?.classList.add('hidden');
        equalContainer?.classList.remove('hidden');
        const eqVal = parseFloat(equalValInput?.value || 5.0);
        const total = cartQuestions.length * eqVal;
        if (totalMarksLabel) totalMarksLabel.textContent = total;
    }
}

function updateCustomTotalMarks() {
    const inputs = document.querySelectorAll('.setup-custom-mark-input');
    let total = 0;
    inputs.forEach(inp => {
        total += parseFloat(inp.value || 0);
    });
    const totalMarksLabel = document.getElementById('setup-total-marks-label');
    if (totalMarksLabel) totalMarksLabel.textContent = total;
}

// 3. Publishing Exam to Backend
async function handlePublishExam(e) {
    if (e) e.preventDefault();

    const cartQuestions = getStructuredCartQuestions();
    const titleInput = document.getElementById('setup-exam-title');
    const instInput = document.getElementById('setup-exam-institute');
    const classInput = document.getElementById('setup-exam-class');
    const subjInput = document.getElementById('setup-exam-subject');
    const durationInput = document.getElementById('setup-exam-duration');
    const deadlineInput = document.getElementById('setup-exam-deadline');
    const instructionsInput = document.getElementById('setup-exam-instructions');
    const isCustom = document.getElementById('marks-mode-custom')?.checked;
    const equalValInput = document.getElementById('setup-equal-marks-val');
    const publishBtn = document.getElementById('btn-publish-exam-submit');

    const title = titleInput.value.trim();
    const instituteName = instInput ? (instInput.value.trim() || "The Squire's Way") : "The Squire's Way";
    const classLevel = classInput ? classInput.value.trim() : '';
    const subject = subjInput.value.trim();
    const duration = parseInt(durationInput.value) || 60;
    const deadline = deadlineInput.value;
    const instructions = instructionsInput.value.trim();

    if (!title) {
        showToast("Please enter an exam title.", "warning");
        return;
    }
    if (!deadline) {
        showToast("Please select a scheduled deadline.", "warning");
        return;
    }

    const eqVal = parseFloat(equalValInput?.value || 5.0);
    const questionsPayload = cartQuestions.map((q, idx) => {
        let marks = eqVal;
        if (isCustom) {
            const customInp = document.querySelector(`.setup-custom-mark-input[data-idx="${idx}"]`);
            marks = customInp ? parseFloat(customInp.value || 0) : eqVal;
        }
        return {
            question_id: q.id || null,
            question_text: q.question_text,
            marks: marks,
            question_order: idx + 1,
            section_title: q.section_title || null
        };
    });

    const totalMarks = questionsPayload.reduce((sum, q) => sum + q.marks, 0);

    publishBtn.disabled = true;
    publishBtn.innerHTML = `<span>Publishing... ⏳</span>`;

    try {
        const res = await apiFetch('/api/exams', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title: title,
                subject: subject,
                class_level: classLevel,
                institute_name: instituteName,
                duration_minutes: duration,
                deadline: new Date(deadline).toISOString(),
                instructions: instructions,
                total_marks: totalMarks,
                questions: questionsPayload
            })
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Failed to create exam');
        }

        const data = await res.json();
        document.getElementById('exam-setup-modal')?.classList.add('hidden');
        showExamSuccessModal(data);
        showToast("Digital Exam Published Successfully! 🚀", "success");
    } catch (err) {
        showToast("Error publishing exam: " + err.message, "error");
    } finally {
        publishBtn.disabled = false;
        publishBtn.innerHTML = `<span>Publish Exam 🚀</span>`;
    }
}

// 4. Success Modal
function showExamSuccessModal(data) {
    const successModal = document.getElementById('exam-success-modal');
    const codeEl = document.getElementById('success-exam-code');
    const urlInput = document.getElementById('success-exam-url');
    const qrContainer = document.getElementById('success-qr-container');
    const whatsappBtn = document.getElementById('btn-whatsapp-share');
    const openRoomBtn = document.getElementById('btn-open-exam-room');

    if (codeEl) codeEl.textContent = data.exam_code;
    if (urlInput) urlInput.value = data.exam_url;
    if (qrContainer) qrContainer.innerHTML = data.qr_svg;

    if (openRoomBtn) openRoomBtn.href = data.exam_url;
    if (whatsappBtn) {
        const msg = encodeURIComponent(`Join the ${data.title} exam:\n${data.exam_url}\nCode: ${data.exam_code}`);
        whatsappBtn.href = `https://wa.me/?text=${msg}`;
    }

    // QR Download
    const downloadQrBtn = document.getElementById('btn-download-qr');
    if (downloadQrBtn) {
        downloadQrBtn.onclick = () => {
            const blob = new Blob([data.qr_svg], { type: 'image/svg+xml' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${data.exam_code}-qr.svg`;
            a.click();
            URL.revokeObjectURL(url);
        };
    }

    successModal?.classList.remove('hidden');
}

// 5. Load and Render Exams Dashboard
function renderExamsSkeleton(container) {
    if (!container) return;
    container.innerHTML = `
        <div class="p-4 sm:p-6 space-y-3">
            ${Array.from({ length: 4 }).map(() => `
                <div class="p-4 rounded-2xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-800/60 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div class="space-y-2 flex-1">
                        <div class="flex items-center space-x-2">
                            <div class="w-20 h-6 rounded-lg skeleton-shimmer"></div>
                            <div class="w-36 h-5 rounded-md skeleton-shimmer"></div>
                        </div>
                        <div class="w-48 h-4 rounded skeleton-shimmer"></div>
                    </div>
                    <div class="flex items-center space-x-3">
                        <div class="w-20 h-6 rounded-full skeleton-shimmer"></div>
                        <div class="w-24 h-8 rounded-xl skeleton-shimmer"></div>
                    </div>
                </div>
            `).join('')}
        </div>
    `;
}

function renderSubmissionsSkeleton(container) {
    if (!container) return;
    container.innerHTML = `
        <div class="p-4 sm:p-6 space-y-3">
            ${Array.from({ length: 4 }).map(() => `
                <div class="p-4 rounded-2xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-800/60 shadow-xs flex items-center justify-between">
                    <div class="space-y-2">
                        <div class="w-32 h-5 rounded-md skeleton-shimmer"></div>
                        <div class="w-24 h-4 rounded skeleton-shimmer"></div>
                    </div>
                    <div class="flex items-center space-x-2">
                        <div class="w-16 h-6 rounded-full skeleton-shimmer"></div>
                        <div class="w-20 h-8 rounded-xl skeleton-shimmer"></div>
                    </div>
                </div>
            `).join('')}
        </div>
    `;
}

async function loadExamsList() {
    const statusFilter = document.getElementById('filter-exam-status')?.value || "";
    const container = document.getElementById('exams-table-container');
    if (!container) return;

    renderExamsSkeleton(container);

    try {
        let url = '/api/exams?limit=100';
        if (statusFilter) url += `&status=${statusFilter}`;
        const res = await apiFetch(url);
        if (!res.ok) throw new Error('Failed to load exams');

        const data = await res.json();
        examsState.currentExams = data.exams || [];

        // Update stats
        const total = examsState.currentExams.length;
        const active = examsState.currentExams.filter(e => e.status === 'active').length;
        const totalSubs = examsState.currentExams.reduce((sum, e) => sum + (e.submissions_count || 0), 0);
        const pendingGrading = examsState.currentExams.reduce((sum, e) => sum + (e.pending_count || 0), 0);

        const statTotal = document.getElementById('stat-total-exams');
        const statActive = document.getElementById('stat-active-exams');
        const statSubs = document.getElementById('stat-total-submissions');
        const statPending = document.getElementById('stat-pending-grading');

        if (statTotal) statTotal.textContent = total;
        if (statActive) statActive.textContent = active;
        if (statSubs) statSubs.textContent = totalSubs;
        if (statPending) statPending.textContent = pendingGrading;

        const navBadge = document.getElementById('nav-exams-badge');
        const mobNavBadge = document.getElementById('mob-exams-badge');
        if (pendingGrading > 0) {
            if (navBadge) {
                navBadge.textContent = pendingGrading;
                navBadge.classList.remove('hidden');
            }
            if (mobNavBadge) {
                mobNavBadge.textContent = pendingGrading;
                mobNavBadge.classList.remove('hidden');
            }
        } else {
            if (navBadge) navBadge.classList.add('hidden');
            if (mobNavBadge) mobNavBadge.classList.add('hidden');
        }

        renderExamsList(examsState.currentExams);
    } catch (err) {
        container.innerHTML = `
            <div class="p-8 text-center text-rose-500 text-xs font-medium">
                Error loading exams: ${escapeHtml(err.message)}
            </div>
        `;
    }
}

function renderExamsList(exams) {
    const container = document.getElementById('exams-table-container');
    if (!container) return;

    const isAdmin = state.currentUser && state.currentUser.role === 'admin';

    if (!exams || exams.length === 0) {
        container.innerHTML = `
            <div class="p-12 text-center text-slate-400 dark:text-slate-500">
                <span class="text-3xl block mb-2">📝</span>
                <p class="text-sm font-semibold">No digital exams found</p>
                <p class="text-xs mt-1">Select questions into your cart and click "Generate Digital Exam 🚀" to publish one.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <table class="w-full text-left text-xs">
            <thead class="bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-700/80 uppercase font-semibold">
                <tr>
                    <th class="py-3 px-4">Code</th>
                    <th class="py-3 px-4">Exam Info</th>
                    <th class="py-3 px-4">Duration &amp; Deadline</th>
                    <th class="py-3 px-4">Questions &amp; Marks</th>
                    <th class="py-3 px-4">Submissions</th>
                    <th class="py-3 px-4">Status</th>
                    <th class="py-3 px-4 text-right">Actions</th>
                </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                ${exams.map(e => {
                    const isClosed = e.status === 'closed';
                    const deadlineDate = new Date(e.deadline);
                    const isExpired = new Date() > deadlineDate;
                    const origin = window.location.origin;
                    const examUrl = `${origin}/exam/${encodeURIComponent(e.exam_code)}`;

                    return `
                        <tr class="hover:bg-slate-50/75 dark:hover:bg-slate-700/30 transition-colors">
                            <td class="py-3.5 px-4 font-mono font-bold text-brand-600 dark:text-brand-400">
                                <span class="bg-brand-50 dark:bg-brand-950/60 px-2.5 py-1 rounded-lg border border-brand-200/60 dark:border-brand-800/60">
                                    ${escapeHtml(e.exam_code)}
                                </span>
                            </td>
                            <td class="py-3.5 px-4">
                                <p class="font-bold text-slate-900 dark:text-white">${escapeHtml(e.title)}</p>
                                <p class="text-[11px] text-slate-400 dark:text-slate-400">${e.class_level ? `${escapeHtml(e.class_level)} • ` : ''}${escapeHtml(e.subject || 'General')}</p>
                            </td>
                            <td class="py-3.5 px-4">
                                <p class="font-medium text-slate-700 dark:text-slate-300">⏱ ${e.duration_minutes} min</p>
                                <p class="text-[11px] ${isExpired ? 'text-rose-500 font-semibold' : 'text-slate-400'}">
                                    ${isExpired ? '⚠️ Expired: ' : '📅 '} ${deadlineDate.toLocaleString()}
                                </p>
                            </td>
                            <td class="py-3.5 px-4">
                                <span class="font-semibold text-slate-800 dark:text-slate-200">${e.questions_count} Qs</span>
                                <span class="text-slate-400">• ${e.total_marks} pts</span>
                            </td>
                            <td class="py-3.5 px-4">
                                <button type="button" data-exam-action="submissions" data-exam-id="${e.id}" class="inline-flex items-center space-x-1 font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300 hover:underline cursor-pointer">
                                    <span>${e.submissions_count || 0} Submissions</span>
                                    ${e.pending_count > 0 
                                        ? `<span class="px-1.5 py-0.2 bg-amber-500 text-white text-[10px] rounded-full font-bold">${(e.submissions_count || 0) - e.pending_count}/${e.submissions_count || 0} Graded (${e.pending_count} pending)</span>` 
                                        : (e.submissions_count > 0 ? `<span class="px-1.5 py-0.2 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[10px] rounded-full font-bold">All Graded ✓</span>` : '')}
                                </button>
                            </td>
                            <td class="py-3.5 px-4">
                                <button type="button" data-exam-action="toggle-status" data-exam-id="${e.id}" class="px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider transition cursor-pointer ${
                                    isClosed 
                                        ? 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300'
                                        : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200'
                                }" title="Click to toggle active/closed">
                                    ${isClosed ? 'Closed' : 'Active'}
                                </button>
                            </td>
                            <td class="py-3.5 px-4 text-right space-x-1 shrink-0 whitespace-nowrap">
                                <button type="button" data-exam-action="submissions" data-exam-id="${e.id}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold transition cursor-pointer" title="View Submissions &amp; Grade">
                                    📋 Grade
                                </button>
                                <button type="button" data-exam-action="clone" data-exam-id="${e.id}" class="px-2.5 py-1.5 rounded-lg border border-brand-200 dark:border-brand-800/70 bg-brand-50/60 dark:bg-brand-950/40 hover:bg-brand-100 dark:hover:bg-brand-900/50 text-brand-700 dark:text-brand-300 font-semibold transition cursor-pointer" title="Clone Exam questions &amp; marks into Cart">
                                    📄 Clone → Cart
                                </button>
                                <button type="button" data-exam-action="extend" data-exam-id="${e.id}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold transition cursor-pointer" title="Extend Deadline">
                                    ⏱️ Extend
                                </button>
                                <button type="button" data-exam-action="copy-link" data-exam-id="${e.id}" data-exam-url="${escapeHtml(examUrl)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold transition cursor-pointer" title="Copy Student Room Link">
                                    🔗 Link
                                </button>
                                <button type="button" data-exam-action="show-qr" data-exam-id="${e.id}" data-exam-code="${escapeHtml(e.exam_code)}" data-exam-title="${escapeHtml(e.title)}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold transition cursor-pointer" title="Show QR Code">
                                    📱 QR
                                </button>
                                ${isAdmin ? `
                                <button type="button" data-exam-action="delete" data-exam-id="${e.id}" class="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-semibold transition cursor-pointer" title="Delete Exam (Admin Only)">
                                    🗑️
                                </button>
                                ` : ''}
                            </td>
                        </tr>
                    `;
                }).join('')}
            </tbody>
        </table>
    `;
}

window.cloneExamToCart = async function(examId) {
    try {
        const res = await apiFetch(`/api/exams/${examId}/detail`);
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || 'Failed to load exam details');
        }
        const exam = await res.json();
        const qs = exam.questions || [];
        if (qs.length === 0) {
            showToast("This exam has no questions to clone.", "warning");
            return;
        }
        if (state.cart.length > 0 && !confirm(`Replace your current Question Cart (${getCartQuestions().length} items) with "${exam.title}"?`)) {
            return;
        }

        const clonedCart = [];
        let lastSection = null;
        qs.forEach(q => {
            const sec = (q.section_title || '').trim() || null;
            if (sec && sec !== lastSection) {
                clonedCart.push({ item_type: 'section', section_title: sec });
                lastSection = sec;
            }
            clonedCart.push({
                item_type: 'question',
                id: q.question_id != null ? q.question_id : null,
                question_text: q.question_text,
                class_level: exam.class_level || '',
                subject: exam.subject || '',
                topic: '',
                marks: q.marks != null ? q.marks : null
            });
        });

        state.cart = clonedCart;
        state.expandedCartItems?.clear();
        if (paperTitleInput) {
            paperTitleInput.value = `${exam.title} (Copy)`;
            localStorage.setItem('qb_paper_title', paperTitleInput.value);
        }
        if (cartHeaderInstitute) {
            cartHeaderInstitute.value = exam.institute_name || "The Squire's Way";
            state.paperHeader.institute_name = cartHeaderInstitute.value;
        }
        if (cartHeaderClassSubject) {
            const clsSubj = [exam.class_level, exam.subject].filter(Boolean).join(' — ');
            cartHeaderClassSubject.value = clsSubj;
            state.paperHeader.class_subject = clsSubj;
        }
        if (cartHeaderTime) {
            cartHeaderTime.value = exam.duration_minutes ? `${exam.duration_minutes} Minutes` : '';
            state.paperHeader.time_allowed = cartHeaderTime.value;
        }
        if (cartHeaderMaxMarks) {
            cartHeaderMaxMarks.value = '';
        }
        state.paperHeader.max_marks = '';
        if (cartHeaderInstructions) {
            cartHeaderInstructions.value = exam.instructions || '';
            state.paperHeader.instructions = cartHeaderInstructions.value;
        }
        try {
            localStorage.setItem('qb_paper_header', JSON.stringify(state.paperHeader));
        } catch (err) {}

        saveCart();
        if (state.currentQuestions && state.currentQuestions.length > 0) {
            reRenderCurrentQuestions();
        }
        window.location.hash = '#bank';
        setTimeout(() => {
            openCart();
            triggerHaptic('success');
            showToast(`Cloned ${qs.length} questions from "${exam.title}" into Cart!`, "success");
        }, 100);
    } catch (err) {
        showToast("Clone error: " + err.message, "error");
    }
};

window.openExtendDeadlineModal = function(examId) {
    const exam = examsState.currentExams.find(e => e.id === examId);
    const modal = document.getElementById('extend-deadline-modal');
    if (!modal || !exam) return;

    document.getElementById('extend-deadline-exam-id').value = examId;
    const nameEl = document.getElementById('extend-deadline-exam-name');
    if (nameEl) nameEl.textContent = `${exam.title} (${exam.exam_code})`;

    const dlInput = document.getElementById('extend-deadline-input');
    const durInput = document.getElementById('extend-duration-input');
    const reopenCb = document.getElementById('extend-reopen-cb');

    const baseDate = new Date(exam.deadline);
    const targetDate = (!isNaN(baseDate.getTime()) && baseDate > new Date())
        ? baseDate
        : new Date(Date.now() + 24 * 3600 * 1000);
    if (dlInput) dlInput.value = toLocalDatetimeInputValue(targetDate);
    if (durInput) durInput.value = exam.duration_minutes || 60;
    if (reopenCb) reopenCb.checked = true;

    modal.classList.remove('hidden');
};

function closeExtendDeadlineModal() {
    document.getElementById('extend-deadline-modal')?.classList.add('hidden');
}

async function handleExtendDeadlineSubmit(e) {
    e.preventDefault();
    const examId = document.getElementById('extend-deadline-exam-id')?.value;
    const dlVal = document.getElementById('extend-deadline-input')?.value;
    const durVal = document.getElementById('extend-duration-input')?.value;
    const reopen = document.getElementById('extend-reopen-cb')?.checked ?? true;
    if (!examId || !dlVal) return;

    try {
        const res = await apiFetch(`/api/exams/${examId}/deadline`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                deadline: new Date(dlVal).toISOString(),
                reopen_if_closed: reopen,
                duration_minutes: durVal ? parseInt(durVal, 10) : null
            })
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || 'Failed to extend deadline');
        }
        closeExtendDeadlineModal();
        triggerHaptic('success');
        showToast("Exam deadline updated successfully! ⏱️", "success");
        await loadExamsList();
    } catch (err) {
        showToast("Error: " + err.message, "error");
    }
}

window.copyExamLink = function(url) {
    navigator.clipboard.writeText(url).then(() => {
        showToast("Exam room link copied to clipboard! 📋", "success");
    }).catch(() => {
        showToast("Link: " + url, "info");
    });
};

window.toggleExamStatus = async function(examId) {
    try {
        const res = await apiFetch(`/api/exams/${examId}/toggle`, { method: 'PATCH' });
        if (!res.ok) throw new Error('Failed to toggle status');
        const data = await res.json();
        showToast(`Exam status changed to ${data.status}.`, "info");
        loadExamsList();
    } catch (err) {
        showToast("Error updating status: " + err.message, "error");
    }
};

window.deleteExam = async function(examId) {
    if (!confirm("Are you sure you want to delete this exam? All student submissions and grades will be permanently deleted.")) return;

    try {
        const res = await apiFetch(`/api/exams/${examId}`, { method: 'DELETE' });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || 'Failed to delete exam');
        }
        showToast("Exam deleted successfully.", "info");
        loadExamsList();
    } catch (err) {
        showToast("Error deleting exam: " + err.message, "error");
    }
};

// 6. Submissions & Grading Studio View
window.openExamSubmissions = function(examId) {
    window.location.hash = `#exams/submissions/${examId}`;
};

function renderSubmissionsClassStats(stats, submissions) {
    const totalEl = document.getElementById('sub-stat-total');
    const pendingEl = document.getElementById('sub-stat-pending');
    const avgEl = document.getElementById('sub-stat-avg');
    const highEl = document.getElementById('sub-stat-highest');
    const passEl = document.getElementById('sub-stat-pass');

    if (stats) {
        if (totalEl) totalEl.textContent = stats.total_submissions ?? (submissions?.length || 0);
        if (pendingEl) pendingEl.textContent = stats.pending_count ?? 0;
        if (avgEl) avgEl.textContent = stats.graded_count > 0 ? `${stats.average_score} (${stats.average_percentage}%)` : '—';
        if (highEl) highEl.textContent = stats.graded_count > 0 ? `${stats.highest_score}` : '—';
        if (passEl) passEl.textContent = stats.graded_count > 0 ? `${stats.pass_rate}%` : '—';
    }
}

function applySubmissionsFilter() {
    const q = (examsState.subSearchQuery || '').trim().toLowerCase();
    const statusFilter = examsState.subStatusFilter || 'all';
    const allSubs = examsState.activeSubmissions || [];

    const filtered = allSubs.filter(s => {
        if (statusFilter === 'pending' && s.status === 'graded') return false;
        if (statusFilter === 'graded' && s.status !== 'graded') return false;
        if (q) {
            const hay = `${s.student_name || ''} ${s.roll_number || ''} ${s.section || ''}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    examsState.filteredSubmissions = filtered;
    renderSubmissionsTable(filtered, examsState.activeExam || {});
}

async function loadSubmissionsList(examId) {
    const isNewExam = examsState.activeExamId !== examId;
    examsState.activeExamId = examId;
    if (isNewExam) {
        examsState.subSearchQuery = '';
        examsState.subStatusFilter = 'all';
        const subSearchInput = document.getElementById('sub-search-input');
        if (subSearchInput) subSearchInput.value = '';
        document.querySelectorAll('.sub-filter-btn').forEach(b => {
            const isAll = (b.getAttribute('data-sub-filter') || 'all') === 'all';
            b.className = isAll
                ? "sub-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-slate-800 text-brand-700 dark:text-brand-300 shadow-xs cursor-pointer"
                : "sub-filter-btn px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer";
        });
    }
    const container = document.getElementById('submissions-table-container');
    if (!container) return;

    renderSubmissionsSkeleton(container);

    try {
        const res = await apiFetch(`/api/exams/${examId}/submissions`);
        if (!res.ok) throw new Error('Failed to load submissions');

        const data = await res.json();
        const exam = data.exam;
        examsState.activeExam = exam;
        examsState.activeSubmissions = data.submissions || [];
        examsState.activeStats = data.stats || null;

        // Update header metadata
        const codeBadge = document.getElementById('sub-view-code-badge');
        const titleEl = document.getElementById('sub-view-title');
        const metaEl = document.getElementById('sub-view-meta');

        if (codeBadge) codeBadge.textContent = exam.exam_code;
        if (titleEl) titleEl.textContent = exam.title;
        if (metaEl) metaEl.textContent = `${exam.class_level ? `${exam.class_level} • ` : ''}${exam.subject || 'General'} • Total Marks: ${exam.total_marks} • Duration: ${exam.duration_minutes} min`;

        renderSubmissionsClassStats(data.stats, examsState.activeSubmissions);
        applySubmissionsFilter();
    } catch (err) {
        container.innerHTML = `
            <div class="p-8 text-center text-rose-500 text-xs font-medium">
                Error loading submissions: ${escapeHtml(err.message)}
            </div>
        `;
    }
}

async function exportMarksheetCsv() {
    if (!examsState.activeExamId) return;
    const btn = document.getElementById('btn-export-marksheet-csv');
    if (btn) btn.disabled = true;
    try {
        const res = await apiFetch(`/api/exams/${examsState.activeExamId}/marksheet.csv`);
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || 'Failed to export marksheet CSV');
        }
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;
        const code = examsState.activeExam?.exam_code || `exam_${examsState.activeExamId}`;
        a.download = `${code}_marksheet.csv`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        triggerHaptic('success');
        showToast("Marksheet CSV exported! 📊", "success");
    } catch (err) {
        showToast("Marksheet export error: " + err.message, "error");
    } finally {
        if (btn) btn.disabled = false;
    }
}

function renderSubmissionsTable(submissions, exam) {
    const container = document.getElementById('submissions-table-container');
    if (!container) return;

    if (!submissions || submissions.length === 0) {
        const hasTotal = (examsState.activeSubmissions || []).length > 0;
        container.innerHTML = `
            <div class="p-12 text-center text-slate-400 dark:text-slate-500">
                <span class="text-3xl block mb-2">${hasTotal ? '🔍' : '📥'}</span>
                <p class="text-sm font-semibold">${hasTotal ? 'No submissions match your search/filter' : 'No student submissions yet'}</p>
                <p class="text-xs mt-1">${hasTotal ? 'Try clearing the search box or switching status filter.' : 'Share the exam link or QR code with your students to start receiving submissions.'}</p>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <table class="w-full text-left text-xs">
            <thead class="bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-700/80 uppercase font-semibold">
                <tr>
                    <th class="py-3 px-4">Roll Number</th>
                    <th class="py-3 px-4">Student Name</th>
                    <th class="py-3 px-4">Section</th>
                    <th class="py-3 px-4">Submitted At &amp; Time Taken</th>
                    <th class="py-3 px-4">Evaluation Status</th>
                    <th class="py-3 px-4">Total Score</th>
                    <th class="py-3 px-4 text-right">Actions</th>
                </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                ${submissions.map(s => {
                    const isGraded = s.status === 'graded';
                    const submittedAt = new Date(s.submitted_at);
                    const timeMins = Math.floor(s.time_taken_seconds / 60);
                    const timeSecs = s.time_taken_seconds % 60;

                    return `
                        <tr class="hover:bg-slate-50/75 dark:hover:bg-slate-700/30 transition-colors">
                            <td class="py-3.5 px-4 font-mono font-bold text-slate-900 dark:text-white">
                                <div>${escapeHtml(s.roll_number)}</div>
                                ${s.is_emergency ? `<span class="inline-flex items-center space-x-1 mt-0.5 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-sans font-bold"><span>⚠️</span><span>Emergency Import</span></span>` : ''}
                            </td>
                            <td class="py-3.5 px-4 font-semibold text-slate-800 dark:text-slate-200">
                                ${escapeHtml(s.student_name)}
                            </td>
                            <td class="py-3.5 px-4 text-slate-500 dark:text-slate-400">
                                ${escapeHtml(s.section || '—')}
                            </td>
                            <td class="py-3.5 px-4">
                                <p class="text-slate-700 dark:text-slate-300 font-medium">${submittedAt.toLocaleString()}</p>
                                <p class="text-[11px] text-slate-400">⏱ ${timeMins}m ${timeSecs}s taken</p>
                            </td>
                            <td class="py-3.5 px-4">
                                <span class="px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                                    isGraded
                                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                        : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 animate-pulse'
                                }">
                                    ${isGraded ? 'Graded ✓' : 'Pending Evaluation'}
                                </span>
                            </td>
                            <td class="py-3.5 px-4 font-mono font-bold ${isGraded ? 'text-slate-800 dark:text-slate-100' : 'text-slate-400'}">
                                ${isGraded ? `
                                    <div class="flex items-center space-x-1.5">
                                        <span>${s.total_score} / ${s.total_marks}</span>
                                        <span class="inline-block px-1.5 py-0.2 rounded-md text-[10px] font-sans font-bold ${
                                            (s.total_marks > 0 ? (s.total_score / s.total_marks) * 100 : 0) >= 75
                                                ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300'
                                                : ((s.total_marks > 0 ? (s.total_score / s.total_marks) * 100 : 0) >= 40
                                                    ? 'bg-blue-100 dark:bg-blue-950/80 text-blue-800 dark:text-blue-300'
                                                    : 'bg-rose-100 dark:bg-rose-950/80 text-rose-800 dark:text-rose-300')
                                        }">
                                            ${s.total_marks > 0 ? Math.round((s.total_score / s.total_marks) * 100) : 0}%
                                        </span>
                                    </div>
                                ` : `— / ${s.total_marks}`}
                            </td>
                            <td class="py-3.5 px-4 text-right">
                                <button onclick="openGradingStudio(${s.id})" class="px-3.5 py-1.5 rounded-xl font-bold transition shadow-xs active:scale-95 cursor-pointer ${
                                    isGraded
                                        ? 'bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-600'
                                        : 'bg-brand-600 hover:bg-brand-700 text-white shadow-brand-500/20'
                                }">
                                    ${isGraded ? 'Review / Edit ✎' : 'Grade Answer Sheet 🚀'}
                                </button>
                            </td>
                        </tr>
                    `;
                }).join('')}
            </tbody>
        </table>
    `;
}

// 7. Grading Workspace Modal Logic
function getGradingQueueList() {
    if (examsState.filteredSubmissions && examsState.filteredSubmissions.length > 0) {
        return examsState.filteredSubmissions;
    }
    return examsState.activeSubmissions || [];
}

function updateGradingNavUI(submissionId) {
    const queue = getGradingQueueList();
    const idx = queue.findIndex(s => s.id === submissionId);
    const posBadge = document.getElementById('grade-position-badge');
    const prevBtn = document.getElementById('btn-grade-prev');
    const nextBtn = document.getElementById('btn-grade-next');
    if (posBadge) {
        posBadge.textContent = idx >= 0 ? `${idx + 1} / ${queue.length}` : `— / ${queue.length}`;
    }
    if (prevBtn) prevBtn.disabled = idx <= 0;
    if (nextBtn) nextBtn.disabled = idx < 0 || idx >= queue.length - 1;
}

function navigateGradingSubmission(delta) {
    if (!examsState.activeSubmissionDetail) return;
    if (examsState.isGradingDirty) {
        if (!confirm("You have unsaved changes for this student. Discard and move to another student?")) return;
    }
    const queue = getGradingQueueList();
    const curId = examsState.activeSubmissionDetail.id;
    const idx = queue.findIndex(s => s.id === curId);
    const target = queue[idx + delta];
    if (target) {
        openGradingStudio(target.id);
    }
}

window.openGradingStudio = async function(submissionId) {
    const modal = document.getElementById('grading-workspace-modal');
    const container = document.getElementById('grading-questions-container');
    if (!modal || !container) return;

    updateGradingNavUI(submissionId);
    container.innerHTML = `
        <div class="p-12 text-center text-slate-400">
            <span class="inline-block animate-spin text-3xl mb-2">⏳</span>
            <p class="text-sm font-semibold">Loading student answer sheet...</p>
        </div>
    `;
    modal.classList.remove('hidden');

    try {
        const res = await apiFetch(`/api/submissions/${submissionId}`);
        if (!res.ok) throw new Error('Failed to load submission details');

        const sub = await res.json();
        examsState.activeSubmissionDetail = sub;
        examsState.isGradingDirty = false;

        // Populate header
        document.getElementById('grade-student-name').textContent = sub.student_name;
        document.getElementById('grade-roll-badge').textContent = sub.roll_number;
        const secBadge = document.getElementById('grade-section-badge');
        if (secBadge) {
            secBadge.textContent = sub.section ? `Section: ${sub.section}` : '';
            secBadge.style.display = sub.section ? 'inline-block' : 'none';
        }
        let metaText = `${sub.exam_title} • Submitted: ${new Date(sub.submitted_at).toLocaleString()} • Duration: ${Math.floor(sub.time_taken_seconds/60)}m ${sub.time_taken_seconds%60}s`;
        if (sub.is_emergency) {
            metaText += ' • ⚠️ Offline Emergency Import (Verified)';
        }
        document.getElementById('grade-exam-meta').textContent = metaText;
        document.getElementById('grade-max-score').textContent = sub.total_marks;
        document.getElementById('grade-overall-feedback').value = sub.feedback || '';

        updateGradingNavUI(sub.id);
        renderGradingQuestions(sub.answers);
        updateLiveAwardedScore();
    } catch (err) {
        container.innerHTML = `
            <div class="p-8 text-center text-rose-500 text-xs font-medium">
                Error loading submission: ${escapeHtml(err.message)}
            </div>
        `;
    }
};

function renderGradingQuestions(answers) {
    const container = document.getElementById('grading-questions-container');
    if (!container) return;

    if (!answers || answers.length === 0) {
        container.innerHTML = `<p class="text-center text-slate-400 text-xs">No questions found.</p>`;
        return;
    }

    container.innerHTML = answers.map((ans, idx) => {
        const defaultMarks = ans.marks_awarded !== null ? ans.marks_awarded : 0;
        const hasImage = Boolean(ans.image_data && ans.image_data.startsWith('data:image/'));

        return `
            <div class="bg-white dark:bg-slate-900/80 rounded-2xl border border-slate-200 dark:border-slate-700/80 p-5 shadow-xs space-y-4" data-q-id="${ans.question_id}">
                <!-- Question Header -->
                <div class="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                    <div class="flex items-start space-x-2.5">
                        <span class="w-6 h-6 rounded-full bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                            ${ans.question_order || idx + 1}
                        </span>
                        <div>
                            ${ans.section_title ? `<span class="inline-block mb-1 px-2 py-0.5 rounded-md bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 border border-brand-200/60 dark:border-brand-800/60 text-[10px] font-bold uppercase tracking-wider">${escapeHtml(ans.section_title)}</span>` : ''}
                            <p class="text-sm font-semibold text-slate-900 dark:text-white leading-relaxed">
                                ${escapeHtml(ans.question_text)}
                            </p>
                        </div>
                    </div>
                    <span class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold shrink-0">
                        Max: ${ans.max_marks} pts
                    </span>
                </div>

                <!-- Student Answer Body (Typed Text & Photo) -->
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <!-- Typed Answer Box -->
                    <div class="space-y-1.5">
                        <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Typed Response:</span>
                        <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-800 dark:text-slate-200 min-h-[90px] whitespace-pre-wrap leading-relaxed select-text">
                            ${ans.typed_answer ? escapeHtml(ans.typed_answer) : '<span class="text-slate-400 italic">No typed text submitted.</span>'}
                        </div>
                    </div>

                    <!-- Photo Sheet Box -->
                    <div class="space-y-1.5">
                        <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Handwritten Photo Sheet:</span>
                        ${hasImage ? `
                            <div class="relative group border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-950 flex items-center justify-center h-[90px]">
                                <img src="${escapeHtml(ans.image_data)}" alt="Answer Sheet Photo" class="object-cover w-full h-full">
                                <div class="absolute inset-0 bg-slate-950/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                    <button type="button" data-grade-action="zoom-photo" data-q-id="${ans.question_id}" data-photo-title="${escapeHtml('Question ' + (ans.question_order || idx + 1))}" class="px-3 py-1.5 rounded-lg bg-white/90 dark:bg-slate-900/90 text-xs font-bold text-slate-900 dark:text-white shadow-md hover:scale-105 transition cursor-pointer flex items-center space-x-1">
                                        <span>🔍</span>
                                        <span>Zoom &amp; Inspect</span>
                                    </button>
                                </div>
                            </div>
                        ` : `
                            <div class="p-3.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 text-xs text-slate-400 italic flex items-center justify-center h-[90px]">
                                No photo sheet uploaded.
                            </div>
                        `}
                    </div>
                </div>

                <!-- Teacher Marks & Feedback Inputs -->
                <div class="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2.5 bg-slate-50/60 dark:bg-slate-950/30 -mx-5 -mb-5 p-4 rounded-b-2xl">
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div class="flex items-center space-x-2 flex-wrap gap-y-1.5">
                            <label class="text-xs font-bold text-slate-700 dark:text-slate-300">Awarded Marks:</label>
                            <input type="number" min="0" max="${ans.max_marks}" step="0.5" value="${defaultMarks}" data-max="${ans.max_marks}" class="grade-marks-input w-20 text-center font-bold text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 text-sm">
                            <span class="text-xs text-slate-400">/ ${ans.max_marks} pts</span>

                            <!-- Quick-Grade Shortcuts -->
                            <div class="flex items-center space-x-1 pl-1">
                                <button type="button" data-grade-action="quick-grade" data-marks="${ans.max_marks}" class="px-2 py-1 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/80 border border-emerald-200 dark:border-emerald-800 transition cursor-pointer" title="Award full marks">
                                    Full [${ans.max_marks}]
                                </button>
                                <button type="button" data-grade-action="quick-grade" data-marks="${ans.max_marks / 2}" class="px-2 py-1 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/80 border border-amber-200 dark:border-amber-800 transition cursor-pointer" title="Award half marks">
                                    Half [${ans.max_marks / 2}]
                                </button>
                                <button type="button" data-grade-action="quick-grade" data-marks="0" class="px-2 py-1 rounded-md text-[10px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/80 border border-rose-200 dark:border-rose-800 transition cursor-pointer" title="Award zero marks">
                                    Zero [0]
                                </button>
                            </div>
                        </div>
                        <div class="flex-1 max-w-md space-y-1">
                            <input type="text" placeholder="Question-specific feedback / note..." value="${escapeHtml(ans.feedback || '')}" class="grade-feedback-input w-full text-xs px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200">
                            <div class="flex flex-wrap gap-1">
                                ${['Correct ✓', 'Well explained', 'Key point missing', 'Check spelling/grammar', 'Incomplete'].map(chip => `
                                    <button type="button" data-grade-action="feedback-chip" data-chip="${escapeHtml(chip)}" class="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 hover:bg-brand-100 dark:hover:bg-brand-900/40 text-[10px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer">+ ${escapeHtml(chip)}</button>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    // Attach live score calculation listener and dirty state tracker
    container.querySelectorAll('.grade-marks-input').forEach(inp => {
        inp.addEventListener('input', () => {
            const max = parseFloat(inp.getAttribute('data-max') || 100);
            let val = parseFloat(inp.value || 0);
            if (val > max) inp.value = max;
            if (val < 0) inp.value = 0;
            examsState.isGradingDirty = true;
            updateLiveAwardedScore();
        });
    });

    container.querySelectorAll('.grade-feedback-input').forEach(inp => {
        inp.addEventListener('input', () => {
            examsState.isGradingDirty = true;
        });
    });
}

window.appendQuestionFeedback = function(btn, text) {
    const card = btn.closest('[data-q-id]');
    if (!card) return;
    const inp = card.querySelector('.grade-feedback-input');
    if (!inp) return;
    const cur = inp.value.trim();
    inp.value = cur ? `${cur}; ${text}` : text;
    examsState.isGradingDirty = true;
    triggerHaptic('light');
};

window.setQuickGrade = function(btn, marks) {
    const card = btn.closest('[data-q-id]');
    if (!card) return;
    const inp = card.querySelector('.grade-marks-input');
    if (!inp) return;
    inp.value = marks;
    examsState.isGradingDirty = true;
    updateLiveAwardedScore();
    triggerHaptic('light');
};

function safeCloseGradingStudio() {
    if (examsState.isGradingDirty) {
        if (!confirm("You have unsaved grading evaluations. Are you sure you want to close without publishing?")) {
            return;
        }
    }
    examsState.isGradingDirty = false;
    document.getElementById('grading-workspace-modal')?.classList.add('hidden');
}

function updateLiveAwardedScore() {
    const inputs = document.querySelectorAll('.grade-marks-input');
    let total = 0;
    inputs.forEach(inp => {
        total += parseFloat(inp.value || 0);
    });
    const label = document.getElementById('live-awarded-score');
    if (label) label.textContent = total;
}

async function handlePublishEvaluation(advanceNextPending = false) {
    if (!examsState.activeSubmissionDetail) return;
    const subId = examsState.activeSubmissionDetail.id;
    const overallFeedback = document.getElementById('grade-overall-feedback')?.value.trim() || '';
    const qCards = document.querySelectorAll('#grading-questions-container > div');

    const grades = [];
    qCards.forEach(card => {
        const qId = parseInt(card.getAttribute('data-q-id'));
        const marksInp = card.querySelector('.grade-marks-input');
        const fbInp = card.querySelector('.grade-feedback-input');
        grades.push({
            question_id: qId,
            marks_awarded: parseFloat(marksInp?.value || 0),
            feedback: fbInp?.value.trim() || ''
        });
    });

    const publishBtn = document.getElementById('btn-publish-evaluation');
    const publishNextBtn = document.getElementById('btn-publish-and-next');
    if (publishBtn) publishBtn.disabled = true;
    if (publishNextBtn) publishNextBtn.disabled = true;
    if (publishNextBtn && advanceNextPending) publishNextBtn.innerHTML = `<span>Saving &amp; Loading Next... ⏳</span>`;
    else if (publishBtn) publishBtn.innerHTML = `<span>Publishing... ⏳</span>`;

    try {
        const res = await apiFetch(`/api/submissions/${subId}/grade`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                grades: grades,
                overall_feedback: overallFeedback,
                is_published: true
            })
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Failed to publish grades');
        }

        examsState.isGradingDirty = false;
        triggerHaptic('success');
        showToast("Student grades published! 🎉", "success", 2200);

        if (examsState.activeExamId) {
            await loadSubmissionsList(examsState.activeExamId);
        }

        if (advanceNextPending) {
            const pool = (examsState.filteredSubmissions && examsState.filteredSubmissions.length > 0)
                ? examsState.filteredSubmissions
                : (examsState.activeSubmissions || []);
            let nextPending = pool.find(s => s.status !== 'graded' && s.id !== subId);
            if (!nextPending) {
                nextPending = (examsState.activeSubmissions || []).find(s => s.status !== 'graded' && s.id !== subId);
            }
            if (nextPending) {
                await openGradingStudio(nextPending.id);
                return;
            }
            document.getElementById('grading-workspace-modal')?.classList.add('hidden');
            showToast("All submissions in this exam are now graded! ✨", "success", 3500);
        } else {
            document.getElementById('grading-workspace-modal')?.classList.add('hidden');
        }
    } catch (err) {
        showToast("Error publishing evaluation: " + err.message, "error");
    } finally {
        if (publishBtn) {
            publishBtn.disabled = false;
            publishBtn.innerHTML = `<span>Publish &amp; Close</span>`;
        }
        if (publishNextBtn) {
            publishNextBtn.disabled = false;
            publishNextBtn.innerHTML = `<span>Publish &amp; Next Pending →</span>`;
        }
    }
}

// 8. Photo Zoom Modal / Lightbox Logic
window.openPhotoZoomModal = function(imgSrc, title) {
    const modal = document.getElementById('photo-zoom-modal');
    const img = document.getElementById('photo-zoom-img');
    const titleEl = document.getElementById('photo-zoom-title');
    if (!modal || !img) return;

    if (titleEl) titleEl.textContent = title || "Handwritten Answer Sheet";
    img.src = imgSrc;
    examsState.photoZoom.scale = 1.0;
    examsState.photoZoom.rotation = 0;
    applyPhotoZoomTransform();
    modal.classList.remove('hidden');
};

function applyPhotoZoomTransform() {
    const img = document.getElementById('photo-zoom-img');
    if (!img) return;
    img.style.transform = `scale(${examsState.photoZoom.scale}) rotate(${examsState.photoZoom.rotation}deg)`;
}

// 9. Dashboard QR Modal
window.openExamQrModal = function(examCode, title) {
    const modal = document.getElementById('exam-qr-modal');
    const titleEl = document.getElementById('dash-qr-title');
    const codeEl = document.getElementById('dash-qr-code');
    const container = document.getElementById('dash-qr-container');
    const downloadBtn = document.getElementById('btn-download-dash-qr');
    if (!modal) return;

    if (titleEl) titleEl.textContent = title || "Exam QR Code";
    if (codeEl) codeEl.textContent = examCode;
    const origin = window.location.origin;
    const examUrl = `${origin}/exam/${examCode}`;

    if (container) {
        container.innerHTML = `<img src="/api/exams/${encodeURIComponent(examCode)}/qr" alt="QR Code" class="w-full h-full object-contain">`;
    }

    if (downloadBtn) {
        downloadBtn.onclick = async () => {
            try {
                const res = await fetch(`/api/exams/${encodeURIComponent(examCode)}/qr`);
                const svgText = await res.text();
                const blob = new Blob([svgText], { type: 'image/svg+xml' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${examCode}-qr.svg`;
                a.click();
                URL.revokeObjectURL(url);
            } catch (err) {
                showToast("Download failed: " + err.message, "error");
            }
        };
    }

    modal.classList.remove('hidden');
};

// 10. Initialization & Event Listeners Attachment
function initExamsStudio() {
    // Navigation tabs
    document.getElementById('nav-tab-bank')?.addEventListener('click', () => {
        window.location.hash = '#bank';
    });
    document.getElementById('nav-tab-exams')?.addEventListener('click', () => {
        window.location.hash = '#exams';
    });

    // Cart "Generate Digital Exam" button
    document.getElementById('btn-generate-exam')?.addEventListener('click', openExamSetupModal);

    // Dashboard create exam button
    document.getElementById('btn-dashboard-create-exam')?.addEventListener('click', () => {
        if (getCartQuestions().length === 0) {
            showToast("Your cart is empty. Add questions from the Question Bank first.", "info");
            window.location.hash = '#bank';
            return;
        }
        openExamSetupModal();
    });

    // Refresh & CSV Marksheet export buttons
    document.getElementById('btn-refresh-exams')?.addEventListener('click', loadExamsList);
    document.getElementById('btn-refresh-submissions')?.addEventListener('click', () => {
        if (examsState.activeExamId) loadSubmissionsList(examsState.activeExamId);
    });
    document.getElementById('btn-export-marksheet-csv')?.addEventListener('click', exportMarksheetCsv);

    // Submissions search & status filter
    const subSearchInput = document.getElementById('sub-search-input');
    if (subSearchInput) {
        subSearchInput.addEventListener('input', (e) => {
            examsState.subSearchQuery = e.target.value;
            applySubmissionsFilter();
        });
    }
    document.querySelectorAll('.sub-filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            examsState.subStatusFilter = btn.getAttribute('data-sub-filter') || 'all';
            document.querySelectorAll('.sub-filter-btn').forEach(b => {
                const isActive = b === btn;
                b.className = isActive
                    ? "sub-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-slate-800 text-brand-700 dark:text-brand-300 shadow-xs cursor-pointer"
                    : "sub-filter-btn px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer";
            });
            applySubmissionsFilter();
        });
    });

    // Emergency offline submission import (.squire)
    const btnImportEmergencySub = document.getElementById('btn-import-emergency-sub');
    const emergencyFileInput = document.getElementById('emergency-file-input');
    if (btnImportEmergencySub && emergencyFileInput) {
        btnImportEmergencySub.addEventListener('click', () => {
            emergencyFileInput.value = '';
            emergencyFileInput.click();
        });

        emergencyFileInput.addEventListener('change', async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;

            try {
                showToast("Reading emergency submission file...", "info", 1500);
                const text = await file.text();
                const payload = JSON.parse(text);

                if (!payload.exam_code || !payload.roll_number || !payload.integrity_hash) {
                    throw new Error("Invalid emergency file format. Missing exam_code, roll_number, or integrity_hash.");
                }

                const res = await apiFetch(`/api/exams/${payload.exam_code}/import-emergency`, {
                    method: 'POST',
                    body: JSON.stringify(payload)
                });

                if (!res.ok) {
                    const errData = await res.json();
                    throw new Error(errData.detail || "Failed to import emergency submission.");
                }

                const result = await res.json();
                showToast(`Emergency submission for Roll ${result.roll_number} verified and imported!`, "success", 4000);
                if (examsState.activeExamId) {
                    loadSubmissionsList(examsState.activeExamId);
                }
            } catch (err) {
                showToast("Import error: " + err.message, "error", 5000);
            }
        });
    }

    document.getElementById('filter-exam-status')?.addEventListener('change', loadExamsList);

    // Back to exams
    document.getElementById('btn-back-to-exams')?.addEventListener('click', () => {
        window.location.hash = '#exams';
    });

    // Exam setup modal events
    document.getElementById('close-exam-setup-modal')?.addEventListener('click', () => {
        document.getElementById('exam-setup-modal')?.classList.add('hidden');
    });
    document.getElementById('cancel-exam-setup-btn')?.addEventListener('click', () => {
        document.getElementById('exam-setup-modal')?.classList.add('hidden');
    });
    document.getElementById('marks-mode-equal')?.addEventListener('change', renderSetupMarksAllocation);
    document.getElementById('marks-mode-custom')?.addEventListener('change', renderSetupMarksAllocation);
    document.getElementById('setup-equal-marks-val')?.addEventListener('input', renderSetupMarksAllocation);
    document.getElementById('exam-setup-form')?.addEventListener('submit', handlePublishExam);

    // Success popup events
    document.getElementById('btn-copy-exam-link')?.addEventListener('click', () => {
        const urlInput = document.getElementById('success-exam-url');
        if (urlInput) {
            navigator.clipboard.writeText(urlInput.value).then(() => {
                const icon = document.getElementById('copy-btn-icon');
                const text = document.getElementById('copy-btn-text');
                if (icon) icon.textContent = '✓';
                if (text) text.textContent = 'Copied!';
                setTimeout(() => {
                    if (icon) icon.textContent = '📋';
                    if (text) text.textContent = 'Copy';
                }, 2000);
            });
        }
    });
    document.getElementById('btn-success-to-dashboard')?.addEventListener('click', () => {
        document.getElementById('exam-success-modal')?.classList.add('hidden');
        window.location.hash = '#exams';
    });

    // Grading modal events
    document.getElementById('close-grading-modal')?.addEventListener('click', safeCloseGradingStudio);
    document.getElementById('btn-cancel-grading')?.addEventListener('click', safeCloseGradingStudio);
    document.getElementById('btn-grade-prev')?.addEventListener('click', () => navigateGradingSubmission(-1));
    document.getElementById('btn-grade-next')?.addEventListener('click', () => navigateGradingSubmission(1));
    document.getElementById('btn-publish-evaluation')?.addEventListener('click', () => handlePublishEvaluation(false));
    document.getElementById('btn-publish-and-next')?.addEventListener('click', () => handlePublishEvaluation(true));
    document.querySelectorAll('.grade-overall-chip').forEach(btn => {
        btn.addEventListener('click', () => {
            const inp = document.getElementById('grade-overall-feedback');
            const chip = btn.getAttribute('data-chip') || '';
            if (!inp || !chip) return;
            const cur = inp.value.trim();
            inp.value = cur ? `${cur} ${chip}` : chip;
            examsState.isGradingDirty = true;
            triggerHaptic('light');
        });
    });
    document.getElementById('grade-overall-feedback')?.addEventListener('input', () => {
        examsState.isGradingDirty = true;
    });

    // Photo zoom modal events
    document.getElementById('close-photo-zoom-modal')?.addEventListener('click', () => {
        document.getElementById('photo-zoom-modal')?.classList.add('hidden');
    });
    document.getElementById('btn-photo-zoom-in')?.addEventListener('click', () => {
        examsState.photoZoom.scale = Math.min(3.0, examsState.photoZoom.scale + 0.25);
        applyPhotoZoomTransform();
    });
    document.getElementById('btn-photo-zoom-out')?.addEventListener('click', () => {
        examsState.photoZoom.scale = Math.max(0.5, examsState.photoZoom.scale - 0.25);
        applyPhotoZoomTransform();
    });
    document.getElementById('btn-photo-rotate')?.addEventListener('click', () => {
        examsState.photoZoom.rotation = (examsState.photoZoom.rotation + 90) % 360;
        applyPhotoZoomTransform();
    });
    document.getElementById('btn-photo-reset')?.addEventListener('click', () => {
        examsState.photoZoom.scale = 1.0;
        examsState.photoZoom.rotation = 0;
        applyPhotoZoomTransform();
    });

    // Dashboard QR modal events
    document.getElementById('close-exam-qr-modal')?.addEventListener('click', () => {
        document.getElementById('exam-qr-modal')?.classList.add('hidden');
    });

    // Delegated click handler for Exams Dashboard table actions
    const examsTableContainer = document.getElementById('exams-table-container');
    if (examsTableContainer) {
        examsTableContainer.addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-exam-action]');
            if (!btn) return;
            const action = btn.dataset.examAction;
            const examId = parseInt(btn.dataset.examId || '0', 10);
            const examObj = examsState.currentExams.find(ex => ex.id === examId);
            if (action === 'submissions' && examId) {
                window.openExamSubmissions(examId);
            } else if (action === 'toggle-status' && examId) {
                window.toggleExamStatus(examId);
            } else if (action === 'clone' && examId) {
                window.cloneExamToCart(examId);
            } else if (action === 'extend' && examId) {
                window.openExtendDeadlineModal(examId);
            } else if (action === 'copy-link') {
                const url = btn.dataset.examUrl || (examObj ? `${window.location.origin}/exam/${encodeURIComponent(examObj.exam_code)}` : '');
                if (url) window.copyExamLink(url);
            } else if (action === 'show-qr') {
                const code = examObj?.exam_code || btn.dataset.examCode || '';
                const title = examObj?.title || btn.dataset.examTitle || '';
                if (code) window.openExamQrModal(code, title);
            } else if (action === 'delete' && examId) {
                window.deleteExam(examId);
            }
        });
    }

    // Delegated click handler for Grading Studio question actions
    const gradingQuestionsContainer = document.getElementById('grading-questions-container');
    if (gradingQuestionsContainer) {
        gradingQuestionsContainer.addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-grade-action]');
            if (!btn) return;
            const action = btn.dataset.gradeAction;
            if (action === 'zoom-photo') {
                const qId = parseInt(btn.dataset.qId || btn.closest('[data-q-id]')?.getAttribute('data-q-id') || '0', 10);
                const ans = (examsState.activeSubmissionDetail?.answers || []).find(a => a.question_id === qId);
                const src = (ans && ans.image_data && ans.image_data.startsWith('data:image/'))
                    ? ans.image_data
                    : (btn.closest('.relative')?.querySelector('img')?.getAttribute('src') || '');
                if (src && src.startsWith('data:image/')) {
                    window.openPhotoZoomModal(src, btn.dataset.photoTitle || 'Handwritten Answer Sheet');
                }
            } else if (action === 'quick-grade') {
                const marks = parseFloat(btn.dataset.marks || '0');
                if (!isNaN(marks)) window.setQuickGrade(btn, marks);
            } else if (action === 'feedback-chip') {
                window.appendQuestionFeedback(btn, btn.dataset.chip || '');
            }
        });
    }
}

// Automatically initialize exams studio when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initExamsStudio);
} else {
    initExamsStudio();
}
