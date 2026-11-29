// Mobile Bottom Navigation Dock Controller
function initMobileBottomDock() {
    const mobNavBank = document.getElementById('mob-nav-bank');
    const mobNavCart = document.getElementById('mob-nav-cart');
    const mobNavExams = document.getElementById('mob-nav-exams');
    const mobNavProfile = document.getElementById('mob-nav-profile');

    if (mobNavBank) {
        mobNavBank.addEventListener('click', () => {
            triggerHaptic('light');
            window.location.hash = '#bank';
        });
    }

    if (mobNavCart) {
        mobNavCart.addEventListener('click', () => {
            triggerHaptic('light');
            openCart();
        });
    }

    if (mobNavExams) {
        mobNavExams.addEventListener('click', () => {
            triggerHaptic('light');
            window.location.hash = '#exams';
        });
    }

    if (mobNavProfile) {
        mobNavProfile.addEventListener('click', () => {
            triggerHaptic('light');
            const profileBtn = document.getElementById('user-profile-btn');
            if (profileBtn) {
                profileBtn.click();
            }
        });
    }

    // Auto-hide mobile dock when on-screen keyboard is visible (orientation-safe)
    if (window.visualViewport) {
        const handleViewportResize = () => {
            const dock = document.getElementById('mobile-bottom-dock');
            if (!dock) return;
            // Virtual keyboard reduces visualViewport height relative to window.innerHeight
            const isKeyboardOpen = (window.innerHeight - window.visualViewport.height) > 150;
            if (isKeyboardOpen) {
                dock.classList.add('translate-y-full');
            } else {
                dock.classList.remove('translate-y-full');
            }
        };
        window.visualViewport.addEventListener('resize', handleViewportResize);
        window.addEventListener('orientationchange', () => {
            setTimeout(handleViewportResize, 200);
        });
    }
}

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    initTheme();
    initDensity();
    setupEventListeners();
    setupInactivityListeners();
    initMobileBottomDock();
    updateCartBadge();
    const isAuthed = await checkAuthStatus();
    if (isAuthed) {
        updateUserProfileUI();
        loadMetadata();
        loadQuestions();
        resetInactivityTimer();
        if (typeof handleHashRoute === 'function') handleHashRoute();
    }
});

// Event Listeners Setup
function setupEventListeners() {
    // Dropzone Events
    dropzone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => handleFilesSelected(e.target.files));

    ['dragenter', 'dragover'].forEach(name => {
        dropzone.addEventListener(name, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.classList.add('border-brand-500', 'bg-brand-50/50');
        });
    });

    ['dragleave', 'drop'].forEach(name => {
        dropzone.addEventListener(name, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.classList.remove('border-brand-500', 'bg-brand-50/50');
        });
    });

    dropzone.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        if (dt && dt.files && dt.files.length) {
            handleFilesSelected(dt.files);
        }
    });

    // Upload Form Submit
    uploadForm.addEventListener('submit', handleUploadSubmit);

    // Search and Filter Events (Debounced search)
    let searchTimeout;
    if (clearSearchBtn) {
        clearSearchBtn.addEventListener('click', () => {
            searchInput.value = '';
            clearSearchBtn.classList.add('hidden');
            state.filters.search = '';
            state.currentPage = 1;
            triggerHaptic('light');
            loadQuestions();
        });
    }

    if (resetFiltersBtn) {
        resetFiltersBtn.addEventListener('click', resetAllFilters);
    }

    searchInput.addEventListener('input', (e) => {
        if (clearSearchBtn) {
            clearSearchBtn.classList.toggle('hidden', !e.target.value.trim());
        }
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            state.filters.search = e.target.value;
            state.currentPage = 1;
            loadQuestions();
        }, 300);
    });

    if (sortQuestionsSelect) {
        sortQuestionsSelect.addEventListener('change', (e) => {
            state.filters.sort_by = e.target.value || 'recent';
            state.currentPage = 1;
            loadQuestions();
        });
    }

    const toggleNeedsReviewFilter = () => {
        state.filters.needs_review = !state.filters.needs_review;
        state.currentPage = 1;
        triggerHaptic('light');
        loadQuestions();
    };
    if (filterNeedsReviewBtn) filterNeedsReviewBtn.addEventListener('click', toggleNeedsReviewFilter);
    if (statNeedsReviewCard) statNeedsReviewCard.addEventListener('click', toggleNeedsReviewFilter);

    if (filterClass) {
        filterClass.addEventListener('change', (e) => {
            state.filters.class_level = e.target.value;
            state.currentPage = 1;
            loadQuestions();
        });
    }

    filterSubject.addEventListener('change', (e) => {
        state.filters.subject = e.target.value;
        state.currentPage = 1;
        loadQuestions();
    });

    filterTopic.addEventListener('change', (e) => {
        state.filters.topic = e.target.value;
        state.currentPage = 1;
        loadQuestions();
    });

    if (filterType) {
        filterType.addEventListener('change', (e) => {
            state.filters.question_type = e.target.value;
            state.currentPage = 1;
            loadQuestions();
        });
    }

    if (filterDifficulty) {
        filterDifficulty.addEventListener('change', (e) => {
            state.filters.difficulty = e.target.value;
            state.currentPage = 1;
            loadQuestions();
        });
    }

    filterSource.addEventListener('change', (e) => {
        state.filters.source = e.target.value;
        state.currentPage = 1;
        loadQuestions();
    });

    // Pagination
    prevPageBtn.addEventListener('click', () => {
        if (state.currentPage > 1) {
            state.currentPage--;
            loadQuestions();
        }
    });

    nextPageBtn.addEventListener('click', () => {
        if (state.currentPage < state.totalPages) {
            state.currentPage++;
            loadQuestions();
        }
    });

    // Paper Title & School Paper Header Persistence
    if (paperTitleInput) {
        const savedTitle = localStorage.getItem('qb_paper_title');
        if (savedTitle) paperTitleInput.value = savedTitle;
        paperTitleInput.addEventListener('input', () => {
            localStorage.setItem('qb_paper_title', paperTitleInput.value);
        });
    }

    const savePaperHeaderState = () => {
        if (cartShowHeaderCb) state.paperHeader.show_header = Boolean(cartShowHeaderCb.checked);
        if (cartHeaderInstitute) state.paperHeader.institute_name = cartHeaderInstitute.value;
        if (cartHeaderClassSubject) state.paperHeader.class_subject = cartHeaderClassSubject.value;
        if (cartHeaderTime) state.paperHeader.time_allowed = cartHeaderTime.value;
        if (cartHeaderMaxMarks) state.paperHeader.max_marks = cartHeaderMaxMarks.value;
        if (cartHeaderInstructions) state.paperHeader.instructions = cartHeaderInstructions.value;
        try {
            localStorage.setItem('qb_paper_header', JSON.stringify(state.paperHeader));
        } catch (err) {}
    };

    if (cartShowHeaderCb) cartShowHeaderCb.checked = state.paperHeader.show_header !== false;
    if (cartHeaderInstitute) cartHeaderInstitute.value = state.paperHeader.institute_name || "The Squire's Way";
    if (cartHeaderClassSubject) cartHeaderClassSubject.value = state.paperHeader.class_subject || '';
    if (cartHeaderTime) cartHeaderTime.value = state.paperHeader.time_allowed || '3 Hours';
    if (cartHeaderMaxMarks && state.paperHeader.max_marks) cartHeaderMaxMarks.value = state.paperHeader.max_marks;
    if (cartHeaderInstructions) cartHeaderInstructions.value = state.paperHeader.instructions || '';

    [cartShowHeaderCb, cartHeaderInstitute, cartHeaderClassSubject, cartHeaderTime, cartHeaderMaxMarks, cartHeaderInstructions].forEach(el => {
        if (el) {
            el.addEventListener('input', savePaperHeaderState);
            el.addEventListener('change', savePaperHeaderState);
        }
    });

    // Cart Drawer Controls
    openCartBtn.addEventListener('click', openCart);
    closeCartBtn.addEventListener('click', closeCart);
    cartBackdrop.addEventListener('click', closeCart);
    clearCartBtn.addEventListener('click', clearCart);
    exportDocxBtn.addEventListener('click', () => exportFromCart('docx'));
    exportPdfBtn.addEventListener('click', () => exportFromCart('pdf'));
    if (addCartSectionBtn) addCartSectionBtn.addEventListener('click', addCartSectionDivider);

    if (styleDefaultBtn && styleNormalBtn) {
        styleDefaultBtn.addEventListener('click', () => setTemplateMode(true));
        styleNormalBtn.addEventListener('click', () => setTemplateMode(false));
    }

    // Bulk Add to Cart
    addPageToCartBtn.addEventListener('click', addCurrentPageToCart);

    // Bulk Actions Toolbar Events
    selectAllPageCb.addEventListener('change', (e) => toggleSelectAllPage(e.target.checked));
    bulkAddCartBtn.addEventListener('click', handleBulkAddToCart);
    if (bulkTagBtn) bulkTagBtn.addEventListener('click', openBulkTagModal);
    if (bulkApproveBtn) bulkApproveBtn.addEventListener('click', handleBulkApprove);
    if (bulkMergeBtn) bulkMergeBtn.addEventListener('click', openMergeModalForSelection);
    bulkDocxBtn.addEventListener('click', () => handleBulkDownload('docx'));
    bulkPdfBtn.addEventListener('click', () => handleBulkDownload('pdf'));
    bulkDeleteBtn.addEventListener('click', handleBulkDelete);
    clearSelectionBtn.addEventListener('click', clearSelection);

    // Library Action Buttons & New Productivity Modals
    document.getElementById('open-auto-pick-btn')?.addEventListener('click', openAutoPickModal);
    document.getElementById('open-find-dups-btn')?.addEventListener('click', openFindDuplicatesModal);
    document.getElementById('open-curate-btn')?.addEventListener('click', openCurateModal);
    document.getElementById('btn-open-curate-menu')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (userDropdownMenu) userDropdownMenu.classList.add('hidden');
        openCurateModal();
    });

    // Pre-Import Preview Modal Listeners
    document.getElementById('close-import-preview-modal')?.addEventListener('click', closeImportPreviewModal);
    document.getElementById('cancel-import-preview-btn')?.addEventListener('click', closeImportPreviewModal);
    document.getElementById('confirm-import-preview-btn')?.addEventListener('click', handleConfirmImport);
    document.getElementById('import-preview-select-all')?.addEventListener('change', (e) => toggleImportPreviewSelectAll(e.target.checked));
    document.getElementById('btn-apply-import-batch')?.addEventListener('click', applyBatchTagsToPreview);

    // Bulk Tag Modal Listeners
    document.getElementById('close-bulk-tag-modal')?.addEventListener('click', closeBulkTagModal);
    document.getElementById('cancel-bulk-tag-btn')?.addEventListener('click', closeBulkTagModal);
    document.getElementById('save-bulk-tag-btn')?.addEventListener('click', handleSaveBulkTag);

    // Merge Duplicates Modal Listeners
    document.getElementById('close-merge-dups-modal')?.addEventListener('click', closeMergeDupsModal);
    document.getElementById('close-merge-dups-footer')?.addEventListener('click', closeMergeDupsModal);

    // Auto-Pick Modal Listeners
    document.getElementById('close-auto-pick-modal')?.addEventListener('click', closeAutoPickModal);
    document.getElementById('cancel-auto-pick-btn')?.addEventListener('click', closeAutoPickModal);
    document.getElementById('auto-pick-form')?.addEventListener('submit', handleAutoPickSubmit);

    // Admin Smart Curation Modal Listeners
    document.getElementById('close-curate-modal')?.addEventListener('click', closeCurateModal);
    document.getElementById('cancel-curate-btn')?.addEventListener('click', closeCurateModal);
    document.getElementById('btn-curate-preview')?.addEventListener('click', runCuratePreview);
    document.getElementById('btn-curate-apply')?.addEventListener('click', runCurateApply);

    // Extend Deadline Modal Listeners
    document.getElementById('close-extend-deadline-modal')?.addEventListener('click', closeExtendDeadlineModal);
    document.getElementById('cancel-extend-deadline-btn')?.addEventListener('click', closeExtendDeadlineModal);
    document.getElementById('extend-deadline-form')?.addEventListener('submit', handleExtendDeadlineSubmit);
    document.querySelectorAll('.quick-extend-chip').forEach(btn => {
        btn.addEventListener('click', () => {
            const hrs = parseInt(btn.getAttribute('data-add-hours') || '0', 10);
            const inp = document.getElementById('extend-deadline-input');
            if (!inp || !hrs) return;
            const base = inp.value ? new Date(inp.value) : new Date();
            const safeBase = (isNaN(base.getTime()) || base < new Date()) ? new Date() : base;
            safeBase.setHours(safeBase.getHours() + hrs);
            inp.value = toLocalDatetimeInputValue(safeBase);
        });
    });

    // Edit Modal Events
    cancelEditBtn.addEventListener('click', closeEditModal);
    closeEditBtn.addEventListener('click', closeEditModal);
    saveEditBtn.addEventListener('click', handleSaveEdit);

    // Add Question Manually Events
    openAddModalBtn.addEventListener('click', openAddModal);
    closeAddBtn.addEventListener('click', closeAddModal);
    cancelAddBtn.addEventListener('click', closeAddModal);
    saveAddBtn.addEventListener('click', handleSaveManualQuestion);

    // Backup & Restore Events (Inside User Dropdown)
    const btnFullSystemBackup = document.getElementById('btn-full-system-backup');
    if (btnFullSystemBackup) {
        btnFullSystemBackup.addEventListener('click', (e) => {
            e.stopPropagation();
            if (userDropdownMenu) userDropdownMenu.classList.add('hidden');
            handleFullSystemBackup();
        });
    }
    if (btnBackupLibrary) {
        btnBackupLibrary.addEventListener('click', (e) => {
            e.stopPropagation();
            if (userDropdownMenu) userDropdownMenu.classList.add('hidden');
            handleBackupLibrary();
        });
    }
    if (btnRestoreLibrary) {
        btnRestoreLibrary.addEventListener('click', (e) => {
            e.stopPropagation();
            if (userDropdownMenu) userDropdownMenu.classList.add('hidden');
            if (restoreFileInput) {
                restoreFileInput.value = '';
                restoreFileInput.click();
            }
        });
    }
    if (restoreFileInput) restoreFileInput.addEventListener('change', handleRestoreFileSelected);

    // User Profile Dropdown Events (Unified Desktop & Mobile)
    if (userProfileBtn && userDropdownMenu) {
        userProfileBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            userDropdownMenu.classList.toggle('hidden');
        });
        document.addEventListener('click', (e) => {
            if (!userDropdownMenu.contains(e.target) && !userProfileBtn.contains(e.target)) {
                userDropdownMenu.classList.add('hidden');
            }
        });
    }

    if (btnOpenManageUsers) {
        btnOpenManageUsers.addEventListener('click', (e) => {
            e.stopPropagation();
            if (userDropdownMenu) userDropdownMenu.classList.add('hidden');
            openUserMgmtModal();
        });
    }
    if (btnOpenAuditLog) {
        btnOpenAuditLog.addEventListener('click', (e) => {
            e.stopPropagation();
            if (userDropdownMenu) userDropdownMenu.classList.add('hidden');
            openAuditLogModal();
        });
    }
    document.getElementById('btn-users-open-audit')?.addEventListener('click', () => {
        closeUserMgmtModal();
        openAuditLogModal();
    });
    if (btnOpenChangePassword) {
        btnOpenChangePassword.addEventListener('click', (e) => {
            e.stopPropagation();
            if (userDropdownMenu) userDropdownMenu.classList.add('hidden');
            openChangePasswordModal();
        });
    }
    if (btnLogout) {
        btnLogout.addEventListener('click', (e) => {
            e.stopPropagation();
            if (userDropdownMenu) userDropdownMenu.classList.add('hidden');
            performLogout(true);
        });
    }

    // User Management Form & Delegated Table Actions
    if (createUserForm) createUserForm.addEventListener('submit', handleCreateUserSubmit);
    if (changePwdForm) changePwdForm.addEventListener('submit', handleChangePasswordSubmit);
    if (userMgmtTableBody) {
        userMgmtTableBody.addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-user-action]');
            if (!btn) return;
            const action = btn.dataset.userAction;
            const userId = parseInt(btn.dataset.userId || '0', 10);
            const username = btn.dataset.username || '';
            if (!userId) return;
            if (action === 'edit') {
                openEditUserModal(userId, username, btn.dataset.displayName || '', btn.dataset.role || 'teacher');
            } else if (action === 'reset-password') {
                openResetUserPwdModal(userId, username);
            } else if (action === 'toggle-status') {
                handleToggleUserStatus(userId, username, btn.dataset.active === '1');
            } else if (action === 'force-logout') {
                handleForceLogoutUser(userId, username);
            } else if (action === 'activity') {
                closeUserMgmtModal();
                openAuditLogModal(userId);
            } else if (action === 'delete') {
                window.handleDeleteUser(userId, username);
            }
        });
    }

    // Edit User & Masked Reset Password Modal Listeners
    document.getElementById('close-edit-user-btn')?.addEventListener('click', closeEditUserModal);
    document.getElementById('cancel-edit-user-btn')?.addEventListener('click', closeEditUserModal);
    document.getElementById('edit-user-form')?.addEventListener('submit', handleEditUserSubmit);
    document.getElementById('close-reset-user-pwd-btn')?.addEventListener('click', closeResetUserPwdModal);
    document.getElementById('cancel-reset-user-pwd-btn')?.addEventListener('click', closeResetUserPwdModal);
    document.getElementById('reset-user-pwd-form')?.addEventListener('submit', handleResetUserPwdSubmit);
    document.getElementById('btn-toggle-reset-pwd')?.addEventListener('click', () => {
        const inp = document.getElementById('reset-pwd-new-input');
        const conf = document.getElementById('reset-pwd-confirm-input');
        if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
        if (conf) conf.type = inp ? inp.type : 'password';
    });

    // Audit Log Modal Listeners
    document.getElementById('close-audit-log-btn')?.addEventListener('click', closeAuditLogModal);
    document.getElementById('btn-refresh-audit-logs')?.addEventListener('click', () => loadAuditLogs());
    document.getElementById('btn-export-audit-csv')?.addEventListener('click', handleExportAuditCsv);
    document.getElementById('audit-category-filter')?.addEventListener('change', () => {
        auditState.page = 1;
        loadAuditLogs();
    });
    document.getElementById('audit-user-filter')?.addEventListener('change', () => {
        auditState.page = 1;
        loadAuditLogs();
    });
    let auditSearchDebounce = null;
    document.getElementById('audit-search-input')?.addEventListener('input', () => {
        clearTimeout(auditSearchDebounce);
        auditSearchDebounce = setTimeout(() => {
            auditState.page = 1;
            loadAuditLogs();
        }, 300);
    });
    document.getElementById('audit-prev-btn')?.addEventListener('click', () => {
        if (auditState.page > 1) {
            auditState.page--;
            loadAuditLogs();
        }
    });
    document.getElementById('audit-next-btn')?.addEventListener('click', () => {
        if (auditState.page < auditState.totalPages) {
            auditState.page++;
            loadAuditLogs();
        }
    });
    document.getElementById('audit-logs-container')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-audit-restore]');
        if (!btn) return;
        const logId = parseInt(btn.dataset.auditRestore || '0', 10);
        if (logId) handleAuditRestore(logId);
    });

    // Modal Close Buttons
    if (closeUserMgmtBtn) closeUserMgmtBtn.addEventListener('click', closeUserMgmtModal);
    if (closeChangePwdBtn) closeChangePwdBtn.addEventListener('click', closeChangePasswordModal);
    if (cancelChangePwdBtn) cancelChangePwdBtn.addEventListener('click', closeChangePasswordModal);

    // Universal Outside-Backdrop Click Dismissal for all Modals
    const modalBackdropConfigs = [
        { id: 'import-preview-modal', close: closeImportPreviewModal },
        { id: 'bulk-tag-modal', close: closeBulkTagModal },
        { id: 'merge-duplicates-modal', close: closeMergeDupsModal },
        { id: 'auto-pick-modal', close: closeAutoPickModal },
        { id: 'curate-modal', close: closeCurateModal },
        { id: 'extend-deadline-modal', close: closeExtendDeadlineModal },
        { id: 'edit-modal', close: closeEditModal },
        { id: 'add-modal', close: closeAddModal },
        { id: 'edit-user-modal', close: closeEditUserModal },
        { id: 'reset-user-pwd-modal', close: closeResetUserPwdModal },
        { id: 'audit-log-modal', close: closeAuditLogModal },
        { id: 'user-mgmt-modal', close: closeUserMgmtModal },
        { id: 'change-password-modal', close: closeChangePasswordModal },
        { id: 'exam-setup-modal', close: () => document.getElementById('exam-setup-modal')?.classList.add('hidden') },
        { id: 'exam-success-modal', close: () => document.getElementById('exam-success-modal')?.classList.add('hidden') },
        { id: 'grading-workspace-modal', close: safeCloseGradingStudio },
        { id: 'photo-zoom-modal', close: () => document.getElementById('photo-zoom-modal')?.classList.add('hidden') },
        { id: 'exam-qr-modal', close: () => document.getElementById('exam-qr-modal')?.classList.add('hidden') }
    ];

    modalBackdropConfigs.forEach(({ id, close }) => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('click', (e) => {
                if (e.target === el) close();
            });
        }
    });

    // Global Unified Escape Key to dismiss topmost active modal / drawer / dropdown
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            const photoZoom = document.getElementById('photo-zoom-modal');
            if (photoZoom && !photoZoom.classList.contains('hidden')) {
                photoZoom.classList.add('hidden');
                return;
            }
            const extendDeadlineModal = document.getElementById('extend-deadline-modal');
            if (extendDeadlineModal && !extendDeadlineModal.classList.contains('hidden')) {
                closeExtendDeadlineModal();
                return;
            }
            const curateModal = document.getElementById('curate-modal');
            if (curateModal && !curateModal.classList.contains('hidden')) {
                closeCurateModal();
                return;
            }
            const autoPickModal = document.getElementById('auto-pick-modal');
            if (autoPickModal && !autoPickModal.classList.contains('hidden')) {
                closeAutoPickModal();
                return;
            }
            const mergeDupsModal = document.getElementById('merge-duplicates-modal');
            if (mergeDupsModal && !mergeDupsModal.classList.contains('hidden')) {
                closeMergeDupsModal();
                return;
            }
            const bulkTagModal = document.getElementById('bulk-tag-modal');
            if (bulkTagModal && !bulkTagModal.classList.contains('hidden')) {
                closeBulkTagModal();
                return;
            }
            const importPreviewModal = document.getElementById('import-preview-modal');
            if (importPreviewModal && !importPreviewModal.classList.contains('hidden')) {
                closeImportPreviewModal();
                return;
            }
            const examQr = document.getElementById('exam-qr-modal');
            if (examQr && !examQr.classList.contains('hidden')) {
                examQr.classList.add('hidden');
                return;
            }
            const grading = document.getElementById('grading-workspace-modal');
            if (grading && !grading.classList.contains('hidden')) {
                safeCloseGradingStudio();
                return;
            }
            const examSuccess = document.getElementById('exam-success-modal');
            if (examSuccess && !examSuccess.classList.contains('hidden')) {
                examSuccess.classList.add('hidden');
                return;
            }
            const examSetup = document.getElementById('exam-setup-modal');
            if (examSetup && !examSetup.classList.contains('hidden')) {
                examSetup.classList.add('hidden');
                return;
            }
            const resetUserPwdM = document.getElementById('reset-user-pwd-modal');
            if (resetUserPwdM && !resetUserPwdM.classList.contains('hidden')) {
                closeResetUserPwdModal();
                return;
            }
            const editUserM = document.getElementById('edit-user-modal');
            if (editUserM && !editUserM.classList.contains('hidden')) {
                closeEditUserModal();
                return;
            }
            const auditLogM = document.getElementById('audit-log-modal');
            if (auditLogM && !auditLogM.classList.contains('hidden')) {
                closeAuditLogModal();
                return;
            }
            if (userMgmtModal && !userMgmtModal.classList.contains('hidden')) {
                closeUserMgmtModal();
                return;
            }
            if (changePasswordModal && !changePasswordModal.classList.contains('hidden')) {
                closeChangePasswordModal();
                return;
            }
            if (editModal && !editModal.classList.contains('hidden')) {
                closeEditModal();
                return;
            }
            if (addModal && !addModal.classList.contains('hidden')) {
                closeAddModal();
                return;
            }
            if (cartDrawer && !cartDrawer.classList.contains('translate-x-full')) {
                closeCart();
                return;
            }
            if (userDropdownMenu && !userDropdownMenu.classList.contains('hidden')) {
                userDropdownMenu.classList.add('hidden');
                return;
            }
        }
    });

    // Toggle Login Password Visibility
    if (btnToggleLoginPwd && authPasswordInput) {
        btnToggleLoginPwd.addEventListener('click', () => {
            const isPassword = authPasswordInput.type === 'password';
            authPasswordInput.type = isPassword ? 'text' : 'password';
            btnToggleLoginPwd.textContent = isPassword ? '🙈' : '👁️';
        });
    }

    // Mobile Collapsible Filters Events
    if (toggleFiltersBtn && filtersContainer) {
        toggleFiltersBtn.addEventListener('click', () => {
            filtersContainer.classList.toggle('hidden');
        });
    }

    // Theme Switcher Click Events
    if (themeBtnLight) themeBtnLight.addEventListener('click', () => setTheme('light'));
    if (themeBtnDark) themeBtnDark.addEventListener('click', () => setTheme('dark'));
    if (themeBtnSystem) themeBtnSystem.addEventListener('click', () => setTheme('system'));

    // View Density Switcher Click Events
    if (densityComfortableBtn) densityComfortableBtn.addEventListener('click', () => setDensity('comfortable'));
    if (densityCompactBtn) densityCompactBtn.addEventListener('click', () => setDensity('compact'));

    // Auth Form Event
    if (authForm) authForm.addEventListener('submit', handleAuthSubmit);

    // Delegated Question Card Actions (eliminates inline onclick/onchange strings)
    if (questionsContainer) {
        questionsContainer.addEventListener('click', (e) => {
            const target = e.target.closest('[data-q-action]');
            if (!target) return;
            const action = target.dataset.qAction;
            if (action === 'toggle-expand') {
                target.closest('.question-card')?.classList.toggle('expanded');
                return;
            }
            const qid = parseInt(target.dataset.qId || '0', 10);
            if (!qid) return;
            if (action === 'approve') window.approveQuestion(qid);
            else if (action === 'toggle-cart') window.toggleCartQuestion(qid);
            else if (action === 'copy') window.copyQuestionText(qid);
            else if (action === 'download-docx') window.downloadSingleQuestion(qid, 'docx');
            else if (action === 'download-pdf') window.downloadSingleQuestion(qid, 'pdf');
            else if (action === 'edit') window.openEditModal(qid);
            else if (action === 'delete') window.deleteQuestion(qid);
        });
        questionsContainer.addEventListener('change', (e) => {
            const cb = e.target.closest('input[data-q-select]');
            if (!cb) return;
            const qid = parseInt(cb.dataset.qSelect || '0', 10);
            if (qid) window.toggleSelectQuestion(qid, Boolean(cb.checked));
        });
    }
}

