// Cart State Management
function getCartQuestions() {
    return state.cart.filter(item => item.item_type !== 'section');
}

function isQuestionInCart(id) {
    return id != null && state.cart.some(item => item.item_type !== 'section' && item.id === id);
}

function calcCartTotalMarks() {
    return getCartQuestions().reduce((sum, item) => {
        const m = parseFloat(item.marks);
        return sum + (!isNaN(m) && m > 0 ? m : 0);
    }, 0);
}

function saveCart() {
    localStorage.setItem('qb_cart', JSON.stringify(state.cart));
    updateCartBadge();
    renderCartDrawer();
}

function updateCartBadge() {
    const qCount = getCartQuestions().length;
    cartBadge.textContent = qCount;
    openCartBtn.classList.remove('animate-cart-bounce');
    void openCartBtn.offsetWidth; // trigger reflow
    openCartBtn.classList.add('animate-cart-bounce');

    // Synchronize mobile bottom dock cart badge
    const mobCartBadge = document.getElementById('mob-cart-badge');
    if (mobCartBadge) {
        mobCartBadge.textContent = qCount;
        if (qCount > 0) {
            mobCartBadge.classList.remove('hidden');
        } else {
            mobCartBadge.classList.add('hidden');
        }
    }
}

window.toggleCartQuestion = function(id) {
    const existingIndex = state.cart.findIndex(item => item.item_type !== 'section' && item.id === id);
    if (existingIndex > -1) {
        state.cart.splice(existingIndex, 1);
        triggerHaptic('medium');
        showToast("Removed from Question Cart", "info", 2000);
    } else {
        const question = state.currentQuestions.find(q => q.id === id);
        if (question) {
            state.cart.push(makeCartQuestionItem(question));
            triggerHaptic('light');
            showToast("Added to Question Cart", "success", 2000);
        }
    }
    saveCart();
    reRenderCurrentQuestions();
};

function addCurrentPageToCart() {
    let addedCount = 0;
    state.currentQuestions.forEach(q => {
        if (!isQuestionInCart(q.id)) {
            state.cart.push(makeCartQuestionItem(q));
            addedCount++;
        }
    });
    saveCart();
    reRenderCurrentQuestions();
    if (addedCount > 0) {
        showToast(`Added ${addedCount} page questions to Question Cart`, "success");
    } else {
        showToast("All questions on this page are already in your cart", "info");
    }
}

function addCartSectionDivider() {
    const existingSections = state.cart.filter(it => it.item_type === 'section').length;
    const letter = String.fromCharCode(65 + (existingSections % 26));
    state.cart.push({
        item_type: 'section',
        section_title: `Section ${letter}`
    });
    saveCart();
    triggerHaptic('light');
}

function openCart() {
    triggerHaptic('light');
    cartBackdrop.classList.remove('hidden');
    cartDrawer.classList.remove('translate-x-full');
    renderCartDrawer();
}

function closeCart() {
    cartBackdrop.classList.add('hidden');
    cartDrawer.classList.add('translate-x-full');
}

function clearCart() {
    if (state.cart.length === 0) return;
    if (confirm("Clear all questions and sections from your cart?")) {
        triggerHaptic('medium');
        state.cart = [];
        state.expandedCartItems?.clear();
        saveCart();
        reRenderCurrentQuestions();
    }
}

function syncCartTotalMarksUI() {
    const total = calcCartTotalMarks();
    const formatted = Number.isInteger(total) ? String(total) : total.toFixed(1);
    if (cartTotalMarksEl) cartTotalMarksEl.textContent = formatted;
    if (cartHeaderMaxMarks) {
        cartHeaderMaxMarks.placeholder = total > 0 ? `Auto (${formatted})` : 'Auto';
    }
}

function renderCartDrawer() {
    const qCount = getCartQuestions().length;
    const secCount = state.cart.filter(it => it.item_type === 'section').length;
    cartCountSubtitle.textContent = secCount > 0
        ? `${qCount} questions, ${secCount} section(s)`
        : `${qCount} questions in current paper`;

    syncCartTotalMarksUI();

    if (qCount === 0 && state.cart.length === 0) {
        cartItemsContainer.innerHTML = `
            <div class="h-64 flex flex-col items-center justify-center text-slate-400 space-y-2">
                <svg class="w-10 h-10 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
                </svg>
                <p class="text-sm font-medium">Your question cart is empty</p>
                <p class="text-xs text-slate-400">Click "+ Add to Cart" or use "⚡ Auto-Pick Paper"</p>
            </div>
        `;
        exportDocxBtn.disabled = true;
        exportDocxBtn.className = "w-full flex items-center justify-center space-x-1.5 bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 font-bold py-3 rounded-xl cursor-not-allowed transition-all text-xs sm:text-sm";
        exportPdfBtn.disabled = true;
        exportPdfBtn.className = "w-full flex items-center justify-center space-x-1.5 bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 font-bold py-3 rounded-xl cursor-not-allowed transition-all text-xs sm:text-sm";
        return;
    }

    const canExport = qCount > 0;
    exportDocxBtn.disabled = !canExport;
    exportDocxBtn.className = canExport
        ? "w-full flex items-center justify-center space-x-1.5 bg-brand-600 hover:bg-brand-700 text-white font-bold py-3 rounded-xl transition-all shadow-md shadow-brand-500/25 active:scale-[0.98] cursor-pointer text-xs sm:text-sm"
        : "w-full flex items-center justify-center space-x-1.5 bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 font-bold py-3 rounded-xl cursor-not-allowed transition-all text-xs sm:text-sm";
    exportPdfBtn.disabled = !canExport;
    exportPdfBtn.className = canExport
        ? "w-full flex items-center justify-center space-x-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold py-3 rounded-xl transition-all shadow-md shadow-rose-600/25 active:scale-[0.98] cursor-pointer text-xs sm:text-sm"
        : "w-full flex items-center justify-center space-x-1.5 bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 font-bold py-3 rounded-xl cursor-not-allowed transition-all text-xs sm:text-sm";

    let qNum = 0;
    cartItemsContainer.innerHTML = state.cart.map((item, index) => {
        if (item.item_type === 'section') {
            return `
                <div class="bg-brand-50/70 dark:bg-brand-950/30 border border-brand-200 dark:border-brand-800/70 rounded-xl p-2.5 flex items-center justify-between gap-2 shadow-xs">
                    <div class="flex items-center space-x-2 flex-1 min-w-0">
                        <span class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-brand-600 text-white shrink-0">SEC</span>
                        <input type="text" value="${escapeHtml(item.section_title || '')}" placeholder="Section title (e.g. Section A: Reading)" oninput="updateCartSectionTitle(${index}, this.value)" class="w-full text-xs font-bold px-2 py-1 rounded-lg border border-brand-200 dark:border-brand-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    </div>
                    <div class="flex items-center space-x-0.5 shrink-0">
                        <button onclick="moveCartItem(${index}, -1)" ${index === 0 ? 'disabled' : ''} class="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:bg-brand-100 dark:hover:bg-brand-900 disabled:opacity-25 cursor-pointer" title="Move Up">▲</button>
                        <button onclick="moveCartItem(${index}, 1)" ${index === state.cart.length - 1 ? 'disabled' : ''} class="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:bg-brand-100 dark:hover:bg-brand-900 disabled:opacity-25 cursor-pointer" title="Move Down">▼</button>
                        <button onclick="removeFromCart(${index})" class="w-7 h-7 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-950 font-bold cursor-pointer" title="Remove">✕</button>
                    </div>
                </div>
            `;
        }

        qNum++;
        const isExpanded = state.expandedCartItems && state.expandedCartItems.has(index);
        const isLong = (item.question_text || '').length > 80;
        const marksVal = item.marks != null && item.marks !== '' ? item.marks : '';

        return `
        <div class="bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 rounded-xl p-3 flex items-start justify-between gap-2.5 shadow-xs">
            <div class="flex items-start space-x-2 flex-1 min-w-0">
                <span class="w-5 h-5 rounded-full bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                    ${qNum}
                </span>
                <div class="min-w-0 flex-1">
                    <p class="text-xs text-slate-800 dark:text-slate-100 leading-snug ${isExpanded ? '' : 'line-clamp-2'}">
                        ${escapeHtml(item.question_text)}
                    </p>
                    <div class="flex items-center flex-wrap gap-2 mt-1.5">
                        ${isLong ? `
                            <button type="button" onclick="toggleCartTextExpand(${index})" class="text-[10px] text-brand-600 dark:text-brand-400 font-semibold hover:underline cursor-pointer">
                                ${isExpanded ? 'Show less' : 'Show full'}
                            </button>
                        ` : ''}
                        <label class="inline-flex items-center space-x-1 text-[10px] text-slate-500 dark:text-slate-400">
                            <span>Marks:</span>
                            <input type="number" step="0.5" min="0" value="${marksVal}" placeholder="—" oninput="updateCartItemMarks(${index}, this.value)" class="w-14 text-center text-[11px] font-bold px-1.5 py-0.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white tabular-nums">
                        </label>
                    </div>
                </div>
            </div>

            <!-- Controls: Move Up, Move Down, Remove with comfortable touch targets -->
            <div class="flex items-center space-x-0.5 shrink-0">
                <button onclick="moveCartItem(${index}, -1)" ${index === 0 ? 'disabled' : ''} class="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 disabled:opacity-20 cursor-pointer" title="Move Up">
                    ▲
                </button>
                <button onclick="moveCartItem(${index}, 1)" ${index === state.cart.length - 1 ? 'disabled' : ''} class="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 disabled:opacity-20 cursor-pointer" title="Move Down">
                    ▼
                </button>
                <button onclick="removeFromCart(${index})" class="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-bold ml-0.5 cursor-pointer" title="Remove">
                    ✕
                </button>
            </div>
        </div>
        `;
    }).join('');
}

window.updateCartItemMarks = function(index, val) {
    if (!state.cart[index]) return;
    const num = parseFloat(val);
    state.cart[index].marks = (!isNaN(num) && num > 0) ? num : null;
    localStorage.setItem('qb_cart', JSON.stringify(state.cart));
    syncCartTotalMarksUI();
};

window.updateCartSectionTitle = function(index, title) {
    if (!state.cart[index]) return;
    state.cart[index].section_title = title;
    localStorage.setItem('qb_cart', JSON.stringify(state.cart));
};

window.toggleCartTextExpand = function(index) {
    if (!state.expandedCartItems) state.expandedCartItems = new Set();
    if (state.expandedCartItems.has(index)) {
        state.expandedCartItems.delete(index);
    } else {
        state.expandedCartItems.add(index);
    }
    renderCartDrawer();
};

window.moveCartItem = function(index, direction) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= state.cart.length) return;
    const item = state.cart.splice(index, 1)[0];
    state.cart.splice(targetIndex, 0, item);
    saveCart();
};

window.removeFromCart = function(index) {
    state.cart.splice(index, 1);
    saveCart();
    reRenderCurrentQuestions();
};

function setTemplateMode(useTemplate) {
    state.useTemplate = useTemplate;
    if (useTemplate) {
        styleDefaultBtn.className = "flex items-center justify-center space-x-1.5 py-1.5 px-3 rounded-lg text-xs font-bold cursor-pointer transition-all select-none bg-white dark:bg-slate-800 text-brand-700 dark:text-brand-300 shadow-xs border border-brand-200/60 dark:border-brand-800/60";
        styleNormalBtn.className = "flex items-center justify-center space-x-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-all select-none text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white";
        styleDesc.innerHTML = 'Uses your master printout layout: <strong>A4 size, 0.5" margins, double page border, and Times New Roman</strong>.';
    } else {
        styleNormalBtn.className = "flex items-center justify-center space-x-1.5 py-1.5 px-3 rounded-lg text-xs font-bold cursor-pointer transition-all select-none bg-white dark:bg-slate-800 text-brand-700 dark:text-brand-300 shadow-xs border border-brand-200/60 dark:border-brand-800/60";
        styleDefaultBtn.className = "flex items-center justify-center space-x-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-all select-none text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white";
        styleDesc.innerHTML = 'Standard layout: <strong>Letter size, 1" margins, Calibri</strong>.';
    }
}

// Unified Export Function for Word and PDF with Loading States
async function downloadQuestions(questionIds, format = 'docx', title = '', extraPayload = null) {
    const hasItems = extraPayload && Array.isArray(extraPayload.items) && extraPayload.items.length > 0;
    if ((!questionIds || questionIds.length === 0) && !hasItems) return;

    const isPdf = format.toLowerCase() === 'pdf';
    const label = isPdf ? 'PDF' : 'Word';

    const activeBtn = isPdf ? exportPdfBtn : exportDocxBtn;
    const originalContent = activeBtn ? activeBtn.innerHTML : '';
    if (activeBtn) {
        activeBtn.disabled = true;
        activeBtn.innerHTML = `<span>Generating ${label}... ⏳</span>`;
    }
    if (exportDocxBtn) exportDocxBtn.disabled = true;
    if (exportPdfBtn) exportPdfBtn.disabled = true;

    const bodyPayload = extraPayload
        ? { ...extraPayload, title: title, format: format, use_template: state.useTemplate }
        : { question_ids: questionIds, title: title, format: format, use_template: state.useTemplate, show_marks: true };

    try {
        const response = await apiFetch('/api/export', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyPayload)
        });

        if (!response.ok) {
            const err = await response.json();
            throw new Error(err.detail || `Failed to generate ${label} document`);
        }

        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;
        const cleanName = title ? title.replace(/[^a-zA-Z0-9_-]/g, '_') : 'Question_Paper';
        a.download = `${cleanName}.${isPdf ? 'pdf' : 'docx'}`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);

        triggerHaptic('success');
        showToast(`${label} document generated successfully!`, "success");
    } catch (err) {
        triggerHaptic('error');
        showToast(`Failed to export ${label}: ${err.message}`, "error");
    } finally {
        if (activeBtn && originalContent) {
            activeBtn.innerHTML = originalContent;
        }
        if (getCartQuestions().length > 0) {
            if (exportDocxBtn) exportDocxBtn.disabled = false;
            if (exportPdfBtn) exportPdfBtn.disabled = false;
        }
    }
}

// Download a single question directly from its Question Card
window.downloadSingleQuestion = function(id, format) {
    downloadQuestions([id], format, '');
};

// Download all questions & sections currently in the Cart with School Paper Header
function exportFromCart(format) {
    const questionsInCart = getCartQuestions();
    if (questionsInCart.length === 0) {
        showToast("Your cart is empty. Please add questions first.", "info");
        return;
    }

    const title = paperTitleInput ? paperTitleInput.value.trim() : '';
    const totalAutoMarks = calcCartTotalMarks();
    const formattedAuto = totalAutoMarks > 0
        ? (Number.isInteger(totalAutoMarks) ? String(totalAutoMarks) : totalAutoMarks.toFixed(1))
        : '';

    const showHeader = cartShowHeaderCb ? Boolean(cartShowHeaderCb.checked) : true;
    const rawMax = cartHeaderMaxMarks ? cartHeaderMaxMarks.value.trim() : '';
    const parsedMax = parseFloat(rawMax || formattedAuto);
    const paperHeader = {
        institute_name: (cartHeaderInstitute?.value.trim() || "The Squire's Way"),
        exam_title: title,
        class_subject: cartHeaderClassSubject ? cartHeaderClassSubject.value.trim() : '',
        time_allowed: cartHeaderTime ? cartHeaderTime.value.trim() : '',
        max_marks: (!isNaN(parsedMax) && parsedMax > 0) ? parsedMax : null,
        instructions: cartHeaderInstructions ? cartHeaderInstructions.value.trim() : '',
        show_header: showHeader
    };

    const itemsPayload = state.cart.map(item => {
        if (item.item_type === 'section') {
            return {
                item_type: 'section',
                section_title: (item.section_title || '').trim() || 'Section'
            };
        }
        const m = parseFloat(item.marks);
        return {
            item_type: 'question',
            question_id: item.id,
            question_text: item.question_text,
            marks: (!isNaN(m) && m > 0) ? m : null
        };
    });

    showToast(`Generating ${format.toUpperCase()} question paper...`, "info", 2000);
    downloadQuestions([], format, title, {
        items: itemsPayload,
        paper_header: paperHeader,
        show_marks: true
    });
}

// Download all selected questions from Bulk Selection Bar
function handleBulkDownload(format) {
    const ids = Array.from(state.selectedIds);
    if (ids.length === 0) {
        showToast("Please select at least one question first.", "info");
        return;
    }
    showToast(`Generating ${format.toUpperCase()} export...`, "info", 2000);
    downloadQuestions(ids, format, '');
}

