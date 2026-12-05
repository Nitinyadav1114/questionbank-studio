// Squire Way - Question Bank Frontend Application Logic

// Application State
const defaultPaperHeader = {
    institute_name: "The Squire's Way",
    class_subject: '',
    time_allowed: '3 Hours',
    max_marks: '',
    instructions: '',
    show_header: true
};

let savedPaperHeader = { ...defaultPaperHeader };
try {
    const rawHeader = localStorage.getItem('qb_paper_header');
    if (rawHeader) savedPaperHeader = { ...defaultPaperHeader, ...JSON.parse(rawHeader) };
} catch (e) {}

const state = {
    currentUser: JSON.parse(sessionStorage.getItem('qb_user') || 'null'),
    cart: JSON.parse(localStorage.getItem('qb_cart') || '[]'),
    paperHeader: savedPaperHeader,
    selectedFiles: [],
    selectedIds: new Set(),
    useTemplate: true,
    theme: localStorage.getItem('qb_theme') || 'system',
    density: localStorage.getItem('qb_density') || 'comfortable',
    currentPage: 1,
    limit: 25,
    totalPages: 1,
    totalQuestions: 0,
    currentQuestions: [],
    filters: {
        search: '',
        class_level: '',
        subject: '',
        topic: '',
        question_type: '',
        difficulty: '',
        source: '',
        needs_review: false,
        sort_by: 'recent'
    },
    previewItems: [],
    pageCache: new Map(),
    maxCacheEntries: 40,
    expandedCartItems: new Set()
};

// Tactile Haptic Touch Feedback Utility
function triggerHaptic(type = 'light') {
    if (!navigator.vibrate) return;
    try {
        if (type === 'light') navigator.vibrate(10);
        else if (type === 'medium') navigator.vibrate(25);
        else if (type === 'success') navigator.vibrate([10, 30, 15]);
        else if (type === 'error') navigator.vibrate([30, 50, 30]);
    } catch (e) {}
}
window.triggerHaptic = triggerHaptic;

// DOM Elements
const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');
const selectedFilesList = document.getElementById('selected-files-list');
const filesContainer = document.getElementById('files-container');
const uploadForm = document.getElementById('upload-form');
const uploadBtn = document.getElementById('upload-btn');
const uploadClassInput = document.getElementById('upload-class');
const uploadSubjectInput = document.getElementById('upload-subject');
const uploadTopicInput = document.getElementById('upload-topic');
const uploadResultBanner = document.getElementById('upload-result-banner');

const statTotal = document.getElementById('stat-total');
const statMerged = document.getElementById('stat-merged');
const statNeedsReview = document.getElementById('stat-needs-review');
const statNeedsReviewCard = document.getElementById('stat-needs-review-card');
const cartBadge = document.getElementById('cart-badge');
const openCartBtn = document.getElementById('open-cart-btn');
const closeCartBtn = document.getElementById('close-cart-btn');
const cartDrawer = document.getElementById('cart-drawer');
const cartBackdrop = document.getElementById('cart-backdrop');
const cartItemsContainer = document.getElementById('cart-items-container');
const cartCountSubtitle = document.getElementById('cart-count-subtitle');
const cartTotalMarksEl = document.getElementById('cart-total-marks');
const addCartSectionBtn = document.getElementById('add-cart-section-btn');
const cartShowHeaderCb = document.getElementById('cart-show-header-cb');
const cartHeaderInstitute = document.getElementById('cart-header-institute');
const cartHeaderClassSubject = document.getElementById('cart-header-class-subject');
const cartHeaderTime = document.getElementById('cart-header-time');
const cartHeaderMaxMarks = document.getElementById('cart-header-max-marks');
const cartHeaderInstructions = document.getElementById('cart-header-instructions');
const clearCartBtn = document.getElementById('clear-cart-btn');
const exportDocxBtn = document.getElementById('export-docx-btn');
const exportPdfBtn = document.getElementById('export-pdf-btn');
const paperTitleInput = document.getElementById('paper-title-input');
const styleDefaultBtn = document.getElementById('style-default-btn');
const styleNormalBtn = document.getElementById('style-normal-btn');
const styleDesc = document.getElementById('style-desc');

const searchInput = document.getElementById('search-input');
const clearSearchBtn = document.getElementById('clear-search-btn');
const sortQuestionsSelect = document.getElementById('sort-questions');
const filterNeedsReviewBtn = document.getElementById('filter-needs-review-btn');
const needsReviewPillCount = document.getElementById('needs-review-pill-count');
const activeFiltersBar = document.getElementById('active-filters-bar');
const activeFilterPills = document.getElementById('active-filter-pills');
const resetFiltersBtn = document.getElementById('reset-filters-btn');
const densityComfortableBtn = document.getElementById('density-comfortable-btn');
const densityCompactBtn = document.getElementById('density-compact-btn');
const filterClass = document.getElementById('filter-class');
const filterSubject = document.getElementById('filter-subject');
const filterTopic = document.getElementById('filter-topic');
const filterType = document.getElementById('filter-type');
const filterDifficulty = document.getElementById('filter-difficulty');
const filterSource = document.getElementById('filter-source');
const questionsContainer = document.getElementById('questions-container');
const paginationInfo = document.getElementById('pagination-info');
const prevPageBtn = document.getElementById('prev-page-btn');
const nextPageBtn = document.getElementById('next-page-btn');
const pageIndicator = document.getElementById('page-indicator');
const addPageToCartBtn = document.getElementById('add-page-to-cart-btn');

// Bulk Action Bar Elements
const bulkActionBar = document.getElementById('bulk-action-bar');
const bulkSelectedCount = document.getElementById('bulk-selected-count');
const selectAllPageCb = document.getElementById('select-all-page-cb');
const bulkAddCartBtn = document.getElementById('bulk-add-cart-btn');
const bulkTagBtn = document.getElementById('bulk-tag-btn');
const bulkApproveBtn = document.getElementById('bulk-approve-btn');
const bulkMergeBtn = document.getElementById('bulk-merge-btn');
const bulkDocxBtn = document.getElementById('bulk-docx-btn');
const bulkPdfBtn = document.getElementById('bulk-pdf-btn');
const bulkDeleteBtn = document.getElementById('bulk-delete-btn');
const clearSelectionBtn = document.getElementById('clear-selection-btn');

// Edit Modal Elements
const editModal = document.getElementById('edit-modal');
const editIdInput = document.getElementById('edit-id');
const editTextInput = document.getElementById('edit-text');
const editClassInput = document.getElementById('edit-class');
const editSubjectInput = document.getElementById('edit-subject');
const editTopicInput = document.getElementById('edit-topic');
const editTypeSelect = document.getElementById('edit-type');
const editDifficultySelect = document.getElementById('edit-difficulty');
const editMarksInput = document.getElementById('edit-marks');
const editNeedsReviewCb = document.getElementById('edit-needs-review');
const editReviewReasonSpan = document.getElementById('edit-review-reason');
const cancelEditBtn = document.getElementById('cancel-edit-btn');
const closeEditBtn = document.getElementById('close-edit-btn');
const saveEditBtn = document.getElementById('save-edit-btn');

// Add Question Modal Elements
const openAddModalBtn = document.getElementById('open-add-modal-btn');
const addModal = document.getElementById('add-modal');
const addQText = document.getElementById('add-q-text');
const addQClass = document.getElementById('add-q-class');
const addQSubject = document.getElementById('add-q-subject');
const addQTopic = document.getElementById('add-q-topic');
const addQType = document.getElementById('add-q-type');
const addQDifficulty = document.getElementById('add-q-difficulty');
const addQMarks = document.getElementById('add-q-marks');
const addQSource = document.getElementById('add-q-source');
const addModalMsg = document.getElementById('add-modal-msg');
const closeAddBtn = document.getElementById('close-add-btn');
const cancelAddBtn = document.getElementById('cancel-add-btn');
const saveAddBtn = document.getElementById('save-add-btn');

// Backup & Restore Elements (In User Profile Dropdown)
const btnBackupLibrary = document.getElementById('btn-backup-library');
const btnRestoreLibrary = document.getElementById('btn-restore-library');
const restoreFileInput = document.getElementById('restore-file-input');

// Modern Toast Notification Container
const toastContainer = document.getElementById('toast-container');

// Mobile Collapsible Filters Elements
const toggleFiltersBtn = document.getElementById('toggle-filters-btn');
const filtersContainer = document.getElementById('filters-container');
const activeFiltersBadge = document.getElementById('active-filters-badge');

// Auth Overlay Elements
const authLockOverlay = document.getElementById('auth-lock-overlay');
const authForm = document.getElementById('auth-form');
const authUsernameInput = document.getElementById('auth-username-input');
const authPasswordInput = document.getElementById('auth-password-input');
const btnToggleLoginPwd = document.getElementById('btn-toggle-login-pwd');
const authLockoutBanner = document.getElementById('auth-lockout-banner');
const authErrorMsg = document.getElementById('auth-error-msg');
const authBtnText = document.getElementById('auth-btn-text');
const authBtnSpinner = document.getElementById('auth-btn-spinner');

// User Profile Elements (Unified Desktop & Mobile)
const userProfileContainer = document.getElementById('user-profile-container');
const userProfileBtn = document.getElementById('user-profile-btn');
const userDropdownMenu = document.getElementById('user-dropdown-menu');
const userAvatar = document.getElementById('user-avatar');
const userDisplayName = document.getElementById('user-display-name');
const userRoleBadge = document.getElementById('user-role-badge');
const dropdownUsername = document.getElementById('dropdown-username');
const dropdownRole = document.getElementById('dropdown-role');
const btnOpenManageUsers = document.getElementById('btn-open-manage-users');
const btnOpenAuditLog = document.getElementById('btn-open-audit-log');
const btnOpenChangePassword = document.getElementById('btn-open-change-password');
const btnLogout = document.getElementById('btn-logout');

// Theme Switcher Elements (Inside User Dropdown)
const themeBtnLight = document.getElementById('theme-btn-light');
const themeBtnDark = document.getElementById('theme-btn-dark');
const themeBtnSystem = document.getElementById('theme-btn-system');
const themeActiveLabel = document.getElementById('theme-active-label');

// User Management Modal Elements
const userMgmtModal = document.getElementById('user-mgmt-modal');
const closeUserMgmtBtn = document.getElementById('close-user-mgmt-btn');
const createUserForm = document.getElementById('create-user-form');
const newUsernameInput = document.getElementById('new-user-username');
const newDisplayNameInput = document.getElementById('new-user-displayname');
const newPasswordInput = document.getElementById('new-user-password');
const newUserRoleSelect = document.getElementById('new-user-role');
const createUserMsg = document.getElementById('create-user-msg');
const userMgmtTableBody = document.getElementById('user-mgmt-table-body');

// Change Password Modal Elements
const changePasswordModal = document.getElementById('change-password-modal');
const closeChangePwdBtn = document.getElementById('close-change-pwd-btn');
const cancelChangePwdBtn = document.getElementById('cancel-change-pwd-btn');
const changePwdForm = document.getElementById('change-pwd-form');
const oldPwdInput = document.getElementById('old-pwd-input');
const newPwdInput = document.getElementById('new-pwd-input');
const confirmNewPwdInput = document.getElementById('confirm-new-pwd-input');
const changePwdMsg = document.getElementById('change-pwd-msg');

// ================= Auth, Session & RBAC Core =================

// 24-Hour Inactivity Auto-Lock (aligned with DB rolling session expiry)
let inactivityTimer = null;
const INACTIVITY_TIMEOUT_MS = 24 * 60 * 60 * 1000;

function resetInactivityTimer() {
    if (inactivityTimer) clearTimeout(inactivityTimer);
    const token = sessionStorage.getItem('qb_token');
    if (token) {
        inactivityTimer = setTimeout(() => {
            handleInactivityLogout();
        }, INACTIVITY_TIMEOUT_MS);
    }
}

function setupInactivityListeners() {
    ['mousemove', 'keydown', 'touchstart', 'scroll', 'click'].forEach(evt => {
        window.addEventListener(evt, resetInactivityTimer, { passive: true });
    });
}

async function handleInactivityLogout() {
    await performLogout(false);
    showAuthOverlay("Session locked after 24 hours of inactivity. Please sign in again.");
}

function getPageCacheKey(page, limit, filters) {
    return [
        page,
        limit,
        filters.search || '',
        filters.class_level || '',
        filters.subject || '',
        filters.topic || '',
        filters.question_type || '',
        filters.difficulty || '',
        filters.source || '',
        filters.needs_review ? '1' : '0',
        filters.sort_by || 'recent'
    ].join('|');
}

function clearPageCache() {
    state.pageCache.clear();
}

let wakeupBannerTimer = null;
let isWakingUp = false;

function showWakeupBanner() {
    let banner = document.getElementById('render-wakeup-banner');
    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'render-wakeup-banner';
        banner.className = 'fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 dark:bg-slate-800/95 text-white dark:text-slate-100 px-4 py-2 rounded-full shadow-2xl border border-slate-700/80 flex items-center space-x-2.5 text-xs font-semibold backdrop-blur-md transition-all duration-300';
        banner.innerHTML = `
            <span class="inline-block w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping"></span>
            <span>⚡ Connecting to server... (Waking from free tier idle)</span>
        `;
        document.body.appendChild(banner);
    }
    banner.classList.remove('hidden');
    isWakingUp = true;
}

function hideWakeupBanner() {
    const banner = document.getElementById('render-wakeup-banner');
    if (banner && isWakingUp) {
        banner.classList.add('hidden');
        isWakingUp = false;
    }
}

function getAuthHeaders(existingHeaders = {}) {
    const token = sessionStorage.getItem('qb_token');
    if (token) {
        return { ...existingHeaders, 'Authorization': `Bearer ${token}` };
    }
    return existingHeaders;
}

async function apiFetch(url, options = {}, retries = 1) {
    options.headers = getAuthHeaders(options.headers || {});
    
    // Set timer for polite wake-up feedback if request takes > 3.5s (free container wake-up)
    const wakeupTimer = setTimeout(() => {
        showWakeupBanner();
    }, 3500);

    try {
        const res = await fetch(url, options);
        clearTimeout(wakeupTimer);
        hideWakeupBanner();

        if (res.status === 401) {
            clearSession();
            showAuthOverlay("Session expired. Please sign in again.");
        }
        return res;
    } catch (err) {
        clearTimeout(wakeupTimer);
        if (retries > 0) {
            // Wait 2s and retry once in case network dropped during cold container start
            await new Promise(r => setTimeout(r, 2000));
            return apiFetch(url, options, retries - 1);
        }
        hideWakeupBanner();
        throw err;
    }
}

async function checkAuthStatus() {
    try {
        const token = sessionStorage.getItem('qb_token');
        if (!token) {
            const res = await fetch('/api/auth/status');
            if (res.ok) {
                const data = await res.json();
                if (!data.protected) {
                    state.currentUser = data.user || { username: 'admin', role: 'admin' };
                    updateUserProfileUI();
                    return true;
                }
            }
            showAuthOverlay();
            return false;
        }

        const res = await fetch('/api/auth/status', {
            headers: getAuthHeaders()
        });
        if (res.ok) {
            const data = await res.json();
            if (data.authenticated && data.user) {
                state.currentUser = data.user;
                sessionStorage.setItem('qb_user', JSON.stringify(data.user));
                updateUserProfileUI();
                resetInactivityTimer();
                return true;
            }
        }
    } catch (e) {
        console.error("Auth status check failed:", e);
    }
    clearSession();
    showAuthOverlay();
    return false;
}

function clearSession() {
    sessionStorage.removeItem('qb_token');
    sessionStorage.removeItem('qb_user');
    state.currentUser = null;
    if (inactivityTimer) clearTimeout(inactivityTimer);
    updateUserProfileUI();
}

function showAuthOverlay(customMessage = '') {
    if (authLockOverlay) {
        authLockOverlay.classList.remove('hidden');
        if (authPasswordInput) authPasswordInput.value = '';
        if (authErrorMsg) {
            if (customMessage) {
                authErrorMsg.textContent = customMessage;
                authErrorMsg.classList.remove('hidden');
            } else {
                authErrorMsg.classList.add('hidden');
            }
        }
        if (authUsernameInput) {
            authUsernameInput.focus();
        }
    }
}

function hideAuthOverlay() {
    if (authLockOverlay) {
        authLockOverlay.classList.add('hidden');
    }
}

// Modern Floating Toast Notification System
function showToast(message, type = 'info', duration = 3500) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = 'toast-item toast-enter flex items-center space-x-2.5 p-3 sm:p-3.5 rounded-xl shadow-lg border text-xs font-semibold';

    let icon = 'ℹ️';
    let bgClasses = 'bg-white text-slate-800 border-slate-200';
    if (type === 'success') {
        icon = '✅';
        bgClasses = 'bg-emerald-50 text-emerald-900 border-emerald-200';
    } else if (type === 'error') {
        icon = '❌';
        bgClasses = 'bg-rose-50 text-rose-900 border-rose-200';
    } else if (type === 'warning') {
        icon = '⚠️';
        bgClasses = 'bg-amber-50 text-amber-900 border-amber-200';
    }
    toast.className += ` ${bgClasses}`;

    toast.innerHTML = `
        <span class="text-sm shrink-0 select-none">${icon}</span>
        <span class="flex-1 leading-snug">${escapeHtml(message)}</span>
        <button class="text-slate-400 hover:text-slate-600 font-bold px-1 cursor-pointer" title="Dismiss">✕</button>
    `;

    const closeBtn = toast.querySelector('button');
    const dismiss = () => {
        toast.classList.remove('toast-enter');
        toast.classList.add('toast-exit');
        setTimeout(() => toast.remove(), 250);
    };

    closeBtn.addEventListener('click', dismiss);
    container.appendChild(toast);

    if (duration > 0) {
        setTimeout(dismiss, duration);
    }
}
window.showToast = showToast;

// User Profile Dropdown Helper
function toggleUserDropdown(e) {
    if (e) {
        e.preventDefault();
        e.stopPropagation();
    }
    if (userDropdownMenu) {
        userDropdownMenu.classList.toggle('hidden');
    }
}
window.toggleUserDropdown = toggleUserDropdown;

let lockoutTimer = null;
function startLockoutCountdown(totalSeconds) {
    if (lockoutTimer) clearInterval(lockoutTimer);
    const submitBtn = document.getElementById('btn-auth-unlock');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.classList.add('opacity-50', 'cursor-not-allowed');
    }

    let remaining = totalSeconds;
    if (authLockoutBanner) {
        authLockoutBanner.classList.remove('hidden');
    }

    const updateMsg = () => {
        const mins = Math.floor(remaining / 60);
        const secs = remaining % 60;
        const timeStr = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
        if (authLockoutBanner) {
            authLockoutBanner.textContent = `Too many failed attempts. Login locked for ${timeStr}.`;
        }
    };

    updateMsg();

    lockoutTimer = setInterval(() => {
        remaining--;
        if (remaining <= 0) {
            clearInterval(lockoutTimer);
            lockoutTimer = null;
            if (authLockoutBanner) authLockoutBanner.classList.add('hidden');
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.classList.remove('opacity-50', 'cursor-not-allowed');
            }
        } else {
            updateMsg();
        }
    }, 1000);
}

async function handleAuthSubmit(e) {
    e.preventDefault();
    const username = authUsernameInput ? authUsernameInput.value.trim() : '';
    const password = authPasswordInput ? authPasswordInput.value.trim() : '';
    if (!username || !password) return;

    if (authErrorMsg) authErrorMsg.classList.add('hidden');
    const submitBtn = document.getElementById('btn-auth-unlock');
    if (submitBtn) submitBtn.disabled = true;
    if (authBtnText) authBtnText.textContent = 'Signing in...';
    if (authBtnSpinner) authBtnSpinner.classList.remove('hidden');

    try {
        const res = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });

        if (!res.ok) {
            const err = await res.json();
            if (res.status === 429) {
                const retryAfter = parseInt(res.headers.get('Retry-After') || '300');
                startLockoutCountdown(retryAfter);
                return;
            }
            clearSession();
            throw new Error(err.detail || 'Invalid username or password.');
        }

        const data = await res.json();
        sessionStorage.setItem('qb_token', data.token);
        sessionStorage.setItem('qb_user', JSON.stringify(data.user));
        state.currentUser = data.user;

        hideAuthOverlay();
        updateUserProfileUI();
        resetInactivityTimer();

        await loadMetadata();
        await loadQuestions();
        if (typeof handleHashRoute === 'function' && window.location.hash.startsWith('#exams')) {
            handleHashRoute();
        }
    } catch (err) {
        clearSession();
        if (authErrorMsg) {
            authErrorMsg.textContent = err.message || 'Invalid username or password.';
            authErrorMsg.classList.remove('hidden');
        }
    } finally {
        if (submitBtn && !lockoutTimer) {
            submitBtn.disabled = false;
        }
        if (authBtnText) authBtnText.textContent = 'Sign In';
        if (authBtnSpinner) authBtnSpinner.classList.add('hidden');
    }
}

async function performLogout(askConfirm = true) {
    if (askConfirm && !confirm("Are you sure you want to log out of Squire Way Question Bank?")) return;
    const token = sessionStorage.getItem('qb_token');
    if (token) {
        try {
            await fetch('/api/auth/logout', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
        } catch (e) {}
    }
    clearSession();
    showAuthOverlay();
}
window.performLogout = performLogout;

function applyRoleVisibility() {
    const isAdmin = state.currentUser && state.currentUser.role === 'admin';
    document.querySelectorAll('.admin-only').forEach(el => {
        if (isAdmin) {
            el.classList.remove('hidden');
        } else {
            el.classList.add('hidden');
        }
    });
    if (typeof updateBulkActionBar === 'function' && bulkActionBar) {
        updateBulkActionBar();
    }
    if (state.currentQuestions && state.currentQuestions.length > 0 && typeof renderQuestions === 'function') {
        reRenderCurrentQuestions();
    }
}

function updateUserProfileUI() {
    const user = state.currentUser;
    if (!user) {
        if (userProfileContainer) userProfileContainer.classList.add('hidden');
        return;
    }

    if (userProfileContainer) userProfileContainer.classList.remove('hidden');

    const firstLetter = (user.display_name || user.username || 'U').charAt(0).toUpperCase();
    const isAdmin = user.role === 'admin';

    // Unified Profile Pill (Desktop & Mobile)
    if (userAvatar) userAvatar.textContent = firstLetter;
    if (userDisplayName) userDisplayName.textContent = user.display_name || user.username;
    if (userRoleBadge) {
        userRoleBadge.textContent = isAdmin ? 'Admin' : 'Teacher';
        userRoleBadge.className = `hidden sm:inline-block px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
            isAdmin ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300' : 'bg-brand-100 dark:bg-brand-900/40 text-brand-800 dark:text-brand-300'
        }`;
    }
    if (dropdownUsername) dropdownUsername.textContent = `@${user.username}`;
    if (dropdownRole) dropdownRole.textContent = isAdmin ? '👑 Administrator' : '🎓 Teacher';

    const mobProfileLabel = document.getElementById('mob-nav-profile-label');
    if (mobProfileLabel) {
        mobProfileLabel.textContent = (user.display_name || user.username || 'Account').split(' ')[0];
    }

    updateThemeUI();
    applyRoleVisibility();
}

// ================= Theme & Appearance (Light / Dark / System) =================
function initTheme() {
    applyThemeToHtml(state.theme);
    updateThemeUI();
    if (window.matchMedia) {
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
            if (state.theme === 'system') {
                applyThemeToHtml('system');
                updateThemeUI();
            }
        });
    }
}

function applyThemeToHtml(theme) {
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (theme === 'dark' || (theme === 'system' && prefersDark)) {
        document.documentElement.classList.add('dark');
    } else {
        document.documentElement.classList.remove('dark');
    }
}

function setTheme(theme) {
    state.theme = theme;
    localStorage.setItem('qb_theme', theme);
    applyThemeToHtml(theme);
    updateThemeUI();
    showToast(`Theme switched to ${theme.charAt(0).toUpperCase() + theme.slice(1)}`, "info");
}

function updateThemeUI() {
    if (!themeActiveLabel) return;
    themeActiveLabel.textContent = state.theme;

    const themeButtons = [
        { btn: themeBtnLight, key: 'light' },
        { btn: themeBtnDark, key: 'dark' },
        { btn: themeBtnSystem, key: 'system' }
    ];

    themeButtons.forEach(({ btn, key }) => {
        if (!btn) return;
        if (state.theme === key) {
            btn.className = "theme-choice-btn flex items-center justify-center space-x-1 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer bg-white dark:bg-slate-800 text-brand-700 dark:text-brand-300 shadow-xs border border-brand-200/60 dark:border-brand-800/60";
        } else {
            btn.className = "theme-choice-btn flex items-center justify-center space-x-1 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white";
        }
    });
}

// ================= View Density (Comfortable vs Compact) =================
function initDensity() {
    updateDensityUI();
}

function setDensity(mode) {
    state.density = mode;
    localStorage.setItem('qb_density', mode);
    updateDensityUI();
    if (state.currentQuestions && state.currentQuestions.length > 0) {
        reRenderCurrentQuestions();
    }
    showToast(`View density set to ${mode.charAt(0).toUpperCase() + mode.slice(1)}`, "info");
}

function updateDensityUI() {
    if (!densityComfortableBtn || !densityCompactBtn) return;
    if (state.density === 'compact') {
        densityCompactBtn.className = "px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1 transition-all cursor-pointer bg-white dark:bg-slate-800 text-brand-700 dark:text-brand-300 shadow-xs border border-brand-200/60 dark:border-brand-800/60";
        densityComfortableBtn.className = "px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center space-x-1 transition-all cursor-pointer text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white";
    } else {
        densityComfortableBtn.className = "px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1 transition-all cursor-pointer bg-white dark:bg-slate-800 text-brand-700 dark:text-brand-300 shadow-xs border border-brand-200/60 dark:border-brand-800/60";
        densityCompactBtn.className = "px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center space-x-1 transition-all cursor-pointer text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white";
    }
}

// ================= Quick Copy Question =================
window.copyQuestionText = async function(id) {
    const q = state.currentQuestions.find(item => item.id === id);
    if (!q || !q.question_text) return;
    try {
        await navigator.clipboard.writeText(q.question_text);
        showToast("Question copied to clipboard!", "success");
    } catch (err) {
        showToast("Failed to copy question text", "error");
    }
};

// User Management & Audit Log Modal Handlers
let adminUsersCache = [];
const auditState = {
    page: 1,
    pageSize: 30,
    total: 0,
    totalPages: 1
};


// Utility function to escape HTML to prevent XSS
function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

