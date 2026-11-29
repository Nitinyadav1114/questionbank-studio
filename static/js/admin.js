function formatShortDateTime(isoStr) {
    if (!isoStr) return 'Never';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr);
    return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

async function openUserMgmtModal() {
    if (state.currentUser?.role !== 'admin') return;
    if (createUserMsg) createUserMsg.classList.add('hidden');
    if (createUserForm) createUserForm.reset();
    if (userDropdownMenu) userDropdownMenu.classList.add('hidden');
    if (userMgmtModal) userMgmtModal.classList.remove('hidden');
    await loadUsersList();
}

function closeUserMgmtModal() {
    if (userMgmtModal) userMgmtModal.classList.add('hidden');
}
window.openUserMgmtModal = openUserMgmtModal;
window.closeUserMgmtModal = closeUserMgmtModal;

async function loadUsersList() {
    if (!userMgmtTableBody) return;
    userMgmtTableBody.innerHTML = `<tr><td colspan="5" class="p-4 text-center text-slate-400">Loading registered accounts...</td></tr>`;
    try {
        const res = await apiFetch('/api/admin/users');
        if (!res.ok) throw new Error("Failed to load users");
        const users = await res.json();
        adminUsersCache = users;

        userMgmtTableBody.innerHTML = users.map(u => {
            const isSelf = state.currentUser && (state.currentUser.id === u.id || state.currentUser.user_id === u.id);
            const isAdmin = u.role === 'admin';
            const isActive = u.is_active !== false;
            const createdDate = u.created_at ? String(u.created_at).split(/[T ]/)[0] : '-';
            const activeSess = Number(u.active_sessions || 0);
            const lastAct = u.last_active_at ? formatShortDateTime(u.last_active_at) : 'No active session';
            return `
                <tr class="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors ${!isActive ? 'opacity-70 bg-rose-50/30 dark:bg-rose-950/10' : ''}">
                    <td class="p-3">
                        <div class="font-bold text-slate-800 dark:text-slate-100">${escapeHtml(u.display_name)}</div>
                        <div class="text-[11px] text-slate-400">@${escapeHtml(u.username)} • Created <span>${escapeHtml(createdDate)}</span></div>
                    </td>
                    <td class="p-3">
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            isAdmin ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300' : 'bg-brand-100 dark:bg-brand-900/40 text-brand-800 dark:text-brand-300'
                        }">
                            ${isAdmin ? '👑 Admin' : '🎓 Teacher'}
                        </span>
                    </td>
                    <td class="p-3">
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            isActive ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                        }">
                            ${isActive ? '● Active' : '⛔ Suspended'}
                        </span>
                    </td>
                    <td class="p-3 text-[11px] text-slate-500 dark:text-slate-400">
                        <div class="font-semibold text-slate-700 dark:text-slate-200">${activeSess} active session${activeSess === 1 ? '' : 's'}</div>
                        <div class="text-[10px] text-slate-400">Last: ${escapeHtml(lastAct)}</div>
                    </td>
                    <td class="p-3 text-right">
                        <div class="inline-flex flex-wrap justify-end gap-1">
                            <button type="button" data-user-action="edit" data-user-id="${u.id}" data-username="${escapeHtml(u.username)}" data-display-name="${escapeHtml(u.display_name)}" data-role="${escapeHtml(u.role)}" class="px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 cursor-pointer" title="Edit name & role">
                                ✏️ Edit
                            </button>
                            <button type="button" data-user-action="reset-password" data-user-id="${u.id}" data-username="${escapeHtml(u.username)}" class="px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 cursor-pointer" title="Reset password">
                                🔐 Pass
                            </button>
                            <button type="button" data-user-action="activity" data-user-id="${u.id}" data-username="${escapeHtml(u.username)}" class="px-2 py-1 rounded-lg text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60 cursor-pointer" title="View audit activity">
                                📜 Activity
                            </button>
                            ${activeSess > 0 && !isSelf ? `
                                <button type="button" data-user-action="force-logout" data-user-id="${u.id}" data-username="${escapeHtml(u.username)}" class="px-2 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60 cursor-pointer" title="Force sign out all sessions">
                                    ⏏️ Sign Out
                                </button>
                            ` : ''}
                            ${!isSelf ? `
                                <button type="button" data-user-action="toggle-status" data-user-id="${u.id}" data-username="${escapeHtml(u.username)}" data-active="${isActive ? '1' : '0'}" class="px-2 py-1 rounded-lg text-[11px] font-semibold ${
                                    isActive
                                        ? 'bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                                        : 'bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                } cursor-pointer">
                                    ${isActive ? '⏸️ Suspend' : '▶️ Activate'}
                                </button>
                                <button type="button" data-user-action="delete" data-user-id="${u.id}" data-username="${escapeHtml(u.username)}" class="px-2 py-1 rounded-lg text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 cursor-pointer">
                                    🗑️ Delete
                                </button>
                            ` : `<span class="px-2 py-1 text-[10px] text-slate-400 italic self-center">You</span>`}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    } catch (err) {
        userMgmtTableBody.innerHTML = `<tr><td colspan="5" class="p-4 text-center text-rose-600">Error loading users: ${escapeHtml(err.message)}</td></tr>`;
    }
}

async function handleCreateUserSubmit(e) {
    e.preventDefault();
    const username = newUsernameInput.value.trim();
    const displayName = newDisplayNameInput.value.trim();
    const password = newPasswordInput.value.trim();
    const role = newUserRoleSelect.value;

    if (!username || !displayName || !password) return;

    try {
        const res = await apiFetch('/api/admin/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username,
                display_name: displayName,
                password,
                role
            })
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Failed to create user');
        }

        createUserMsg.className = 'text-xs p-2.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 block';
        createUserMsg.textContent = `Account created successfully for @${username}!`;
        createUserForm.reset();
        await loadUsersList();
    } catch (err) {
        createUserMsg.className = 'text-xs p-2.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 block';
        createUserMsg.textContent = 'Error: ' + err.message;
    }
}

function openEditUserModal(userId, username, displayName, role) {
    const modal = document.getElementById('edit-user-modal');
    if (!modal) return;
    document.getElementById('edit-user-id').value = userId;
    document.getElementById('edit-user-subtitle').textContent = `@${username}`;
    document.getElementById('edit-user-displayname').value = displayName || '';
    document.getElementById('edit-user-role').value = role || 'teacher';
    const msg = document.getElementById('edit-user-msg');
    if (msg) msg.classList.add('hidden');
    modal.classList.remove('hidden');
}

function closeEditUserModal() {
    document.getElementById('edit-user-modal')?.classList.add('hidden');
}

async function handleEditUserSubmit(e) {
    e.preventDefault();
    const userId = parseInt(document.getElementById('edit-user-id')?.value || '0', 10);
    const displayName = document.getElementById('edit-user-displayname')?.value.trim();
    const role = document.getElementById('edit-user-role')?.value;
    const msg = document.getElementById('edit-user-msg');
    if (!userId || !displayName) return;

    try {
        const res = await apiFetch(`/api/admin/users/${userId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ display_name: displayName, role })
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || 'Failed to update account');
        }
        closeEditUserModal();
        showToast("Account updated successfully", "success");
        await loadUsersList();
    } catch (err) {
        if (msg) {
            msg.className = 'text-xs p-2.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 block';
            msg.textContent = err.message;
        }
    }
}

function openResetUserPwdModal(userId, username) {
    const modal = document.getElementById('reset-user-pwd-modal');
    if (!modal) return;
    document.getElementById('reset-pwd-user-id').value = userId;
    document.getElementById('reset-user-pwd-subtitle').textContent = `@${username}`;
    const newInp = document.getElementById('reset-pwd-new-input');
    const confInp = document.getElementById('reset-pwd-confirm-input');
    if (newInp) {
        newInp.value = '';
        newInp.type = 'password';
    }
    if (confInp) confInp.value = '';
    const msg = document.getElementById('reset-pwd-msg');
    if (msg) msg.classList.add('hidden');
    modal.classList.remove('hidden');
    setTimeout(() => newInp?.focus(), 60);
}

function closeResetUserPwdModal() {
    document.getElementById('reset-user-pwd-modal')?.classList.add('hidden');
}

async function handleResetUserPwdSubmit(e) {
    e.preventDefault();
    const userId = parseInt(document.getElementById('reset-pwd-user-id')?.value || '0', 10);
    const newPass = document.getElementById('reset-pwd-new-input')?.value || '';
    const confirmPass = document.getElementById('reset-pwd-confirm-input')?.value || '';
    const msg = document.getElementById('reset-pwd-msg');

    if (newPass.length < 4) {
        if (msg) {
            msg.className = 'text-xs p-2.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 block';
            msg.textContent = 'Password must be at least 4 characters.';
        }
        return;
    }
    if (newPass !== confirmPass) {
        if (msg) {
            msg.className = 'text-xs p-2.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 block';
            msg.textContent = 'Passwords do not match.';
        }
        return;
    }

    try {
        const res = await apiFetch(`/api/admin/users/${userId}/reset-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ new_password: newPass })
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || 'Failed to reset password');
        }
        closeResetUserPwdModal();
        showToast("Password reset & active sessions cleared", "success");
        await loadUsersList();
    } catch (err) {
        if (msg) {
            msg.className = 'text-xs p-2.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 block';
            msg.textContent = err.message;
        }
    }
}

async function handleToggleUserStatus(userId, username, currentlyActive) {
    const nextActive = !currentlyActive;
    const verb = nextActive ? 'reactivate' : 'suspend';
    if (!confirm(`Are you sure you want to ${verb} account @${username}?`)) return;
    try {
        const res = await apiFetch(`/api/admin/users/${userId}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ is_active: nextActive })
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || `Failed to ${verb} user`);
        }
        showToast(`Account @${username} ${nextActive ? 'reactivated' : 'suspended'}`, nextActive ? "success" : "warning");
        await loadUsersList();
    } catch (err) {
        showToast(err.message, "error");
    }
}

async function handleForceLogoutUser(userId, username) {
    if (!confirm(`Force sign-out all active sessions for @${username}?`)) return;
    try {
        const res = await apiFetch(`/api/admin/users/${userId}/force-logout`, { method: 'POST' });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || 'Failed to sign out user');
        }
        showToast(`Signed out all sessions for @${username}`, "info");
        await loadUsersList();
    } catch (err) {
        showToast(err.message, "error");
    }
}

window.handleDeleteUser = async function(userId, username) {
    if (!confirm(`Are you sure you want to permanently delete account @${username}?`)) return;

    try {
        const res = await apiFetch(`/api/admin/users/${userId}`, { method: 'DELETE' });
        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Failed to delete user');
        }
        showToast(`Account @${username} deleted successfully`, "info");
        await loadUsersList();
    } catch (err) {
        showToast("Error deleting user: " + err.message, "error");
    }
};

// Audit Log Modal Handlers
async function openAuditLogModal(filterUserId = '') {
    if (state.currentUser?.role !== 'admin') return;
    if (userDropdownMenu) userDropdownMenu.classList.add('hidden');
    const modal = document.getElementById('audit-log-modal');
    if (!modal) return;
    modal.classList.remove('hidden');

    if (adminUsersCache.length === 0) {
        try {
            const ur = await apiFetch('/api/admin/users');
            if (ur.ok) adminUsersCache = await ur.json();
        } catch (e) {}
    }
    const userSel = document.getElementById('audit-user-filter');
    if (userSel) {
        const currentVal = filterUserId ? String(filterUserId) : (userSel.value || '');
        userSel.innerHTML = `<option value="">All Users</option>` + adminUsersCache.map(u =>
            `<option value="${u.id}">${escapeHtml(u.display_name)} (@${escapeHtml(u.username)})</option>`
        ).join('');
        userSel.value = currentVal;
    }

    auditState.page = 1;
    await loadAuditLogs();
}

function closeAuditLogModal() {
    document.getElementById('audit-log-modal')?.classList.add('hidden');
}

function renderAuditDiffBlock(diff) {
    if (!diff || typeof diff !== 'object') return '';
    if (diff.before && diff.after) {
        const keys = Array.from(new Set([...Object.keys(diff.before), ...Object.keys(diff.after)]));
        const rows = keys.map(k => {
            const bv = diff.before[k] == null || diff.before[k] === '' ? '(empty)' : String(diff.before[k]);
            const av = diff.after[k] == null || diff.after[k] === '' ? '(empty)' : String(diff.after[k]);
            return `
                <div class="grid grid-cols-12 gap-2 py-1 border-b border-slate-100 dark:border-slate-800 last:border-b-0 text-[11px]">
                    <span class="col-span-3 font-bold text-slate-600 dark:text-slate-300">${escapeHtml(k)}</span>
                    <span class="col-span-4 text-rose-700 dark:text-rose-400 break-words line-through">${escapeHtml(bv)}</span>
                    <span class="col-span-5 text-emerald-700 dark:text-emerald-400 break-words">${escapeHtml(av)}</span>
                </div>
            `;
        }).join('');
        return `
            <details class="mt-2 bg-slate-50 dark:bg-slate-900/60 rounded-lg border border-slate-200/80 dark:border-slate-700/80 px-3 py-1.5">
                <summary class="text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">View Field Changes (${keys.length})</summary>
                <div class="mt-1.5 space-y-0.5">${rows}</div>
            </details>
        `;
    }
    return `
        <details class="mt-2 bg-slate-50 dark:bg-slate-900/60 rounded-lg border border-slate-200/80 dark:border-slate-700/80 px-3 py-1.5">
            <summary class="text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">View Details</summary>
            <pre class="mt-1.5 text-[10px] text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words">${escapeHtml(JSON.stringify(diff, null, 2))}</pre>
        </details>
    `;
}

async function loadAuditLogs() {
    const container = document.getElementById('audit-logs-container');
    if (!container) return;
    container.innerHTML = `<div class="text-center text-slate-400 text-xs py-8">Loading audit history...</div>`;

    const params = new URLSearchParams();
    params.set('page', String(auditState.page));
    params.set('page_size', String(auditState.pageSize));
    const q = document.getElementById('audit-search-input')?.value.trim();
    const cat = document.getElementById('audit-category-filter')?.value;
    const uid = document.getElementById('audit-user-filter')?.value;
    if (q) params.set('q', q);
    if (cat) params.set('category', cat);
    if (uid) params.set('actor_user_id', uid);

    try {
        const res = await apiFetch(`/api/admin/audit-logs?${params.toString()}`);
        if (!res.ok) throw new Error('Failed to load audit logs');
        const data = await res.json();
        auditState.total = data.total || 0;
        auditState.totalPages = Math.max(1, Math.ceil(auditState.total / auditState.pageSize));

        const infoEl = document.getElementById('audit-pagination-info');
        const pageEl = document.getElementById('audit-page-indicator');
        const prevBtn = document.getElementById('audit-prev-btn');
        const nextBtn = document.getElementById('audit-next-btn');
        if (infoEl) infoEl.textContent = `${auditState.total} event${auditState.total === 1 ? '' : 's'}`;
        if (pageEl) pageEl.textContent = `${auditState.page} / ${auditState.totalPages}`;
        if (prevBtn) prevBtn.disabled = auditState.page <= 1;
        if (nextBtn) nextBtn.disabled = auditState.page >= auditState.totalPages;

        if (!data.items || data.items.length === 0) {
            container.innerHTML = `<div class="text-center text-slate-400 text-xs py-10">No matching audit log events found.</div>`;
            return;
        }

        container.innerHTML = data.items.map(item => {
            const act = item.action || '';
            let badgeCls = 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200';
            if (act.includes('delete') || act.includes('suspend') || act.includes('failed') || act.includes('blocked')) {
                badgeCls = 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300';
            } else if (act.includes('approve') || act.includes('restore') || act.includes('create') || act.includes('reactivate')) {
                badgeCls = 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300';
            } else if (act.includes('update') || act.includes('grade') || act.includes('deadline')) {
                badgeCls = 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300';
            } else if (act.includes('merge') || act.includes('curate') || act.includes('reset')) {
                badgeCls = 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300';
            }

            const canRestore = item.has_snapshot && (act === 'question.delete' || act === 'question.bulk_delete');
            const actorText = item.actor_username ? `@${item.actor_username}` : (item.actor_display_name || 'System');
            return `
                <div class="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-800/70 space-y-1.5">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-1.5">
                            <span class="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${badgeCls}">${escapeHtml(act)}</span>
                            <span class="text-xs font-bold text-slate-800 dark:text-slate-100">${escapeHtml(item.actor_display_name || actorText)}</span>
                            <span class="text-[11px] text-slate-400">${escapeHtml(actorText)}</span>
                            ${item.ip_address ? `<span class="text-[10px] text-slate-400 font-mono">(${escapeHtml(item.ip_address)})</span>` : ''}
                        </div>
                        <div class="flex items-center space-x-2">
                            ${canRestore ? (
                                item.restored
                                    ? `<span class="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">✓ Restored</span>`
                                    : `<button type="button" data-audit-restore="${item.id}" class="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs cursor-pointer">♻️ Restore Question</button>`
                            ) : ''}
                            <span class="text-[11px] text-slate-400">${escapeHtml(formatShortDateTime(item.created_at))}</span>
                        </div>
                    </div>
                    <p class="text-xs text-slate-700 dark:text-slate-200 font-medium">${escapeHtml(item.summary)}</p>
                    ${renderAuditDiffBlock(item.diff)}
                </div>
            `;
        }).join('');
    } catch (err) {
        container.innerHTML = `<div class="text-center text-rose-600 text-xs py-8">Error loading audit logs: ${escapeHtml(err.message)}</div>`;
    }
}

async function handleAuditRestore(logId) {
    if (!confirm("Restore deleted question(s) from this audit record back into the Question Library?")) return;
    try {
        const res = await apiFetch(`/api/admin/audit-logs/${logId}/restore`, { method: 'POST' });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || 'Restore failed');
        }
        const data = await res.json();
        showToast(data.message || "Question restored!", "success");
        clearPageCache();
        await loadMetadata();
        await loadQuestions(true);
        await loadAuditLogs();
    } catch (err) {
        showToast(err.message, "error");
    }
}

async function handleExportAuditCsv() {
    const params = new URLSearchParams();
    const q = document.getElementById('audit-search-input')?.value.trim();
    const cat = document.getElementById('audit-category-filter')?.value;
    const uid = document.getElementById('audit-user-filter')?.value;
    if (q) params.set('q', q);
    if (cat) params.set('category', cat);
    if (uid) params.set('actor_user_id', uid);

    try {
        const res = await apiFetch(`/api/admin/audit-logs/export?${params.toString()}`);
        if (!res.ok) throw new Error('Failed to export CSV');
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `audit_logs_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
        showToast("Audit Log CSV downloaded", "success");
    } catch (err) {
        showToast(err.message, "error");
    }
}

// Change Password Modal Handlers
function openChangePasswordModal() {
    if (changePwdForm) changePwdForm.reset();
    if (changePwdMsg) changePwdMsg.classList.add('hidden');
    if (userDropdownMenu) userDropdownMenu.classList.add('hidden');
    if (changePasswordModal) changePasswordModal.classList.remove('hidden');
}

function closeChangePasswordModal() {
    if (changePasswordModal) changePasswordModal.classList.add('hidden');
}
window.openChangePasswordModal = openChangePasswordModal;
window.closeChangePasswordModal = closeChangePasswordModal;

async function handleChangePasswordSubmit(e) {
    e.preventDefault();
    const oldPass = oldPwdInput.value;
    const newPass = newPwdInput.value;
    const confirmPass = confirmNewPwdInput.value;

    if (newPass !== confirmPass) {
        changePwdMsg.className = 'text-xs p-2.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 block';
        changePwdMsg.textContent = 'New passwords do not match.';
        return;
    }
    if (newPass.length < 4) {
        changePwdMsg.className = 'text-xs p-2.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 block';
        changePwdMsg.textContent = 'New password must be at least 4 characters.';
        return;
    }

    try {
        const res = await apiFetch('/api/auth/change-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ old_password: oldPass, new_password: newPass })
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Failed to change password');
        }

        changePwdMsg.className = 'text-xs p-2.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 block';
        changePwdMsg.textContent = 'Password changed successfully!';
        setTimeout(() => {
            closeChangePasswordModal();
        }, 1200);
    } catch (err) {
        changePwdMsg.className = 'text-xs p-2.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 block';
        changePwdMsg.textContent = 'Error: ' + err.message;
    }
}

async function handleBackupLibrary() {
    try {
        const token = sessionStorage.getItem('qb_token');
        const url = token ? `/api/backup?auth_token=${encodeURIComponent(token)}` : '/api/backup';
        showToast("Generating library backup...", "info", 2000);
        window.location.href = url;
    } catch (e) {
        showToast("Failed to download backup: " + e.message, "error");
    }
}

async function handleFullSystemBackup() {
    try {
        const token = sessionStorage.getItem('qb_token');
        const url = token ? `/api/admin/backup?auth_token=${encodeURIComponent(token)}` : '/api/admin/backup';
        showToast("Generating complete disaster recovery system backup...", "info", 2500);
        window.location.href = url;
    } catch (e) {
        showToast("Failed to download system backup: " + e.message, "error");
    }
}

async function handleRestoreFileSelected(e) {
    const file = e.target.files[0];
    if (!file) return;

    if (!confirm(`Restore and merge questions from "${file.name}" into your library?`)) {
        return;
    }

    const formData = new FormData();
    formData.append('file', file);
    showToast("Restoring question bank from file...", "info", 2500);

    try {
        const res = await apiFetch('/api/restore', {
            method: 'POST',
            body: formData
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Failed to restore backup');
        }

        const result = await res.json();
        showToast(result.message || "Library restored successfully!", "success");
        clearPageCache();
        await loadMetadata();
        await loadQuestions(true);
    } catch (err) {
        showToast(`Error restoring backup: ${err.message}`, "error");
    }
}


function openCurateModal() {
    document.getElementById('curate-modal')?.classList.remove('hidden');
}

function closeCurateModal() {
    document.getElementById('curate-modal')?.classList.add('hidden');
}

function renderCurateReport(data) {
    const body = document.getElementById('curate-preview-body');
    if (!body) return;
    body.innerHTML = `
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <span class="text-[10px] uppercase text-slate-400 block">Before → After</span>
                <span class="font-extrabold text-sm text-slate-900 dark:text-white">${data.total_before} → ${data.total_after}</span>
            </div>
            <div class="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60">
                <span class="text-[10px] uppercase text-rose-500 block">Dividers Dropped</span>
                <span class="font-extrabold text-sm text-rose-700 dark:text-rose-300">${data.dividers_removed}</span>
            </div>
            <div class="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60">
                <span class="text-[10px] uppercase text-emerald-500 block">Duplicates Merged</span>
                <span class="font-extrabold text-sm text-emerald-700 dark:text-emerald-300">${data.duplicates_merged}</span>
            </div>
            <div class="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60">
                <span class="text-[10px] uppercase text-amber-600 block">Needs Review</span>
                <span class="font-extrabold text-sm text-amber-800 dark:text-amber-300">${data.needs_review_count}</span>
            </div>
        </div>
        <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-1">
            <p><strong>Cleaned Texts:</strong> ${data.questions_cleaned} &nbsp;|&nbsp; <strong>Footers Stripped:</strong> ${data.footers_stripped} &nbsp;|&nbsp; <strong>Markers Stripped:</strong> ${data.markers_stripped} &nbsp;|&nbsp; <strong>Dual OR Split:</strong> ${data.dual_or_split}</p>
            ${data.backup_path ? `<p class="text-emerald-700 dark:text-emerald-300 font-semibold">✓ JSON Backup Created: ${escapeHtml(data.backup_path)}</p>` : ''}
            <p class="text-slate-500">${data.dry_run ? 'Preview only — database has NOT been modified yet.' : 'Applied successfully to live database!'}</p>
        </div>
    `;
}

async function runCuratePreview() {
    const btn = document.getElementById('btn-curate-preview');
    const body = document.getElementById('curate-preview-body');
    if (btn) { btn.disabled = true; btn.textContent = 'Analyzing...'; }
    if (body) body.innerHTML = `<div class="p-6 text-center text-slate-400">Scanning database safely...</div>`;
    try {
        const res = await apiFetch('/api/admin/curate/preview', { method: 'POST' });
        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Preview failed');
        }
        const data = await res.json();
        renderCurateReport(data);
    } catch (err) {
        if (body) body.innerHTML = `<div class="p-4 text-rose-500">${escapeHtml(err.message)}</div>`;
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = '🔍 Run Dry-Run Preview'; }
    }
}

async function runCurateApply() {
    if (!confirm("Create a JSON backup first and apply Automated Smart Curation to the entire Question Library?")) return;
    const btn = document.getElementById('btn-curate-apply');
    if (btn) { btn.disabled = true; btn.textContent = 'Curating...'; }
    try {
        const res = await apiFetch('/api/admin/curate/run', { method: 'POST' });
        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Curation failed');
        }
        const data = await res.json();
        renderCurateReport(data);
        state.selectedIds.clear();
        clearPageCache();
        await loadMetadata();
        await loadQuestions(true);
        triggerHaptic('success');
        showToast("Smart Curation completed with backup!", "success");
    } catch (err) {
        showToast("Curation failed: " + err.message, "error");
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = '✨ Backup & Apply Curation'; }
    }
}

