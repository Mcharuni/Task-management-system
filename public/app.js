const API_BASE = '/api/tasks';

// DOM References
const cursorGlow = document.getElementById('cursorGlow');
const dbStatus = document.getElementById('dbStatus');
const todayDate = document.getElementById('todayDate');
const taskForm = document.getElementById('taskForm');
const taskList = document.getElementById('taskList');
const visibleCount = document.getElementById('visibleCount');

// Form Inputs & Live Priority Preview
const titleInput = document.getElementById('title');
const descriptionInput = document.getElementById('description');
const taskSizeSelect = document.getElementById('taskSize');
const prioritySelect = document.getElementById('priority');
const dueDateInput = document.getElementById('dueDate');
const priorityPreview = document.getElementById('priorityPreview');

// Stat Elements
const statTotal = document.getElementById('statTotal');
const statPending = document.getElementById('statPending');
const statProgress = document.getElementById('statProgress');
const statCompleted = document.getElementById('statCompleted');
const statOverdue = document.getElementById('statOverdue');
const completionPercent = document.getElementById('completionPercent');
const completionFill = document.getElementById('completionFill');

// Filter Controls
const searchInput = document.getElementById('searchInput');
const filterStatus = document.getElementById('filterStatus');
const filterPriority = document.getElementById('filterPriority');
const sortTasks = document.getElementById('sortTasks');
const resetFiltersBtn = document.getElementById('resetFiltersBtn');
const catPills = document.querySelectorAll('.cat-pill');
const statCards = document.querySelectorAll('.stat-card');

// Edit Modal Elements
const editModal = document.getElementById('editModal');
const editForm = document.getElementById('editForm');
const closeModalBtn = document.getElementById('closeModalBtn');
const cancelEditBtn = document.getElementById('cancelEditBtn');
const toastContainer = document.getElementById('toastContainer');

let activeCategory = 'All';
let overdueOnly = false;
let currentTasks = [];
let autoSyncedIds = new Set();
let latestLoadRequestId = 0;
let searchDebounceTimer = null;

// Parse ISO or YYYY-MM-DD date string as local calendar midnight (avoids UTC timezone shifts)
function parseLocalDate(dateInput) {
    if (!dateInput) return null;
    const str = typeof dateInput === 'string' ? dateInput : new Date(dateInput).toISOString();
    const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
        return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    }
    const parsed = new Date(dateInput);
    if (Number.isNaN(parsed.getTime())) return null;
    parsed.setHours(0, 0, 0, 0);
    return parsed;
}

// Format Today's Date in Header
todayDate.textContent = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
});

// Smooth Cursor Spotlight & Card Sheen Tracking
document.addEventListener('pointermove', (e) => {
    if (cursorGlow) {
        cursorGlow.style.left = `${e.clientX}px`;
        cursorGlow.style.top = `${e.clientY}px`;
    }

    const card = e.target.closest('.task-card, .interactive-surface');
    if (card) {
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
        card.style.setProperty('--my', `${e.clientY - rect.top}px`);
    }
});

// Smart Priority Evaluator (End Date Urgency + Big vs Small Task Scale)
function evaluateSmartPriority({ title = '', description = '', dueDate = '', taskSize = 'Auto' }) {
    const text = `${title} ${description}`.toLowerCase();

    const bigKeywords = [
        'project', 'deploy', 'deployment', 'system', 'architecture', 'exam',
        'presentation', 'report', 'research', 'milestone', 'integration',
        'database', 'full-stack', 'fullstack', 'refactor', 'build', 'thesis', 'assignment'
    ];
    const smallKeywords = [
        'call', 'email', 'mail', 'check', 'quick', 'note', 'buy',
        'reply', 'read', 'ping', 'reminder', 'update link', 'typo', 'fix'
    ];

    let scale = taskSize;
    if (scale === 'Auto') {
        const isBig = bigKeywords.some((kw) => text.includes(kw)) || description.trim().length > 110;
        const isSmall = smallKeywords.some((kw) => text.includes(kw)) && description.trim().length < 50;
        scale = isBig ? 'Large' : isSmall ? 'Small' : 'Medium';
    }

    let daysLeft = null;
    if (dueDate) {
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const due = parseLocalDate(dueDate);
        if (due) {
            daysLeft = Math.round((due - startOfToday) / (1000 * 60 * 60 * 24));
        }
    }

    let level = 'Medium';
    let reason = `${scale} Task`;

    if (daysLeft !== null) {
        if (daysLeft <= 2) {
            level = 'High';
            reason = daysLeft < 0 ? 'Overdue' : daysLeft === 0 ? 'Due Today' : `Due in ${daysLeft}d`;
        } else if (daysLeft <= 5 && scale === 'Large') {
            level = 'High';
            reason = `Large · ${daysLeft}d left`;
        } else if (daysLeft <= 7) {
            level = scale === 'Small' ? 'Medium' : 'High';
            reason = `${scale} · ${daysLeft}d left`;
        } else {
            level = scale === 'Large' ? 'Medium' : 'Low';
            reason = `${scale} · ${daysLeft}d left`;
        }
    } else {
        level = scale === 'Large' ? 'High' : scale === 'Small' ? 'Low' : 'Medium';
        reason = `${scale} · No End Date`;
    }

    return { level, scale, reason };
}

function updatePriorityPreview() {
    const manual = prioritySelect.value;
    if (manual !== 'Auto') {
        priorityPreview.className = `smart-preview badge-priority-${manual}`;
        priorityPreview.textContent = `${manual} · Manual`;
        return;
    }

    const { level, reason } = evaluateSmartPriority({
        title: titleInput.value,
        description: descriptionInput.value,
        dueDate: dueDateInput.value,
        taskSize: taskSizeSelect.value
    });

    priorityPreview.className = `smart-preview badge-priority-${level}`;
    priorityPreview.textContent = `${level} · ${reason}`;
}

[titleInput, descriptionInput, taskSizeSelect, prioritySelect, dueDateInput].forEach((el) => {
    el.addEventListener('input', updatePriorityPreview);
    el.addEventListener('change', updatePriorityPreview);
});

function showToast(message, isError = false) {
    const toast = document.createElement('div');
    toast.className = `toast ${isError ? 'error' : ''}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

function escapeHTML(str = '') {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function isTaskOverdue(task) {
    if (!task.dueDate || task.status === 'Completed') return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = parseLocalDate(task.dueDate);
    return due ? due < today : false;
}

function isDueTodayOrEarlier(task) {
    if (!task.dueDate || task.status === 'Completed') return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = parseLocalDate(task.dueDate);
    return due ? due <= today : false;
}

// Automatically advance Pending tasks whose End Date has arrived/passed to "In Progress"
async function autoSyncTaskStatuses(tasks) {
    const toPromote = tasks.filter(
        (t) => t.status === 'Pending' && isDueTodayOrEarlier(t) && !autoSyncedIds.has(t._id)
    );

    if (!toPromote.length) return false;

    const results = await Promise.all(
        toPromote.map(async (t) => {
            try {
                const res = await fetch(`${API_BASE}/${t._id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ status: 'In Progress' })
                });
                if (res.ok) {
                    autoSyncedIds.add(t._id);
                    return true;
                }
                return false;
            } catch {
                return false;
            }
        })
    );

    const updatedCount = results.filter(Boolean).length;
    if (!updatedCount) return false;

    showToast(`Auto-updated ${updatedCount} due ${updatedCount === 1 ? 'task' : 'tasks'} to In Progress`);
    return true;
}

// Check API & MongoDB Health
async function checkHealth() {
    try {
        const res = await fetch('/api/health');
        const data = await res.json();
        if (res.ok && data.success) {
            dbStatus.className = 'status-pill connected';
            dbStatus.querySelector('.status-text').textContent = 'Atlas Connected';
        } else {
            throw new Error('Disconnected');
        }
    } catch {
        dbStatus.className = 'status-pill disconnected';
        dbStatus.querySelector('.status-text').textContent = 'Database Offline';
    }
}

// Load Summary Stats
async function loadStats() {
    try {
        const res = await fetch(`${API_BASE}/stats`);
        const result = await res.json();
        if (!result.success) return;

        const { total, pending, inProgress, completed, overdue = 0 } = result.data;
        statTotal.textContent = total;
        statPending.textContent = pending;
        statProgress.textContent = inProgress;
        statCompleted.textContent = completed;
        statOverdue.textContent = overdue;

        const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
        completionPercent.textContent = `${pct}%`;
        completionFill.style.width = `${pct}%`;
    } catch (err) {
        console.error('Failed to load stats:', err);
    }
}

// Load Filtered Tasks
async function loadTasks() {
    const requestId = ++latestLoadRequestId;
    try {
        const params = new URLSearchParams();
        if (filterStatus.value !== 'All') params.append('status', filterStatus.value);
        if (filterPriority.value !== 'All') params.append('priority', filterPriority.value);
        if (activeCategory !== 'All') params.append('category', activeCategory);
        if (overdueOnly) params.append('overdue', 'true');
        if (searchInput.value.trim()) params.append('search', searchInput.value.trim());
        if (sortTasks.value) params.append('sort', sortTasks.value);

        const url = params.toString() ? `${API_BASE}?${params.toString()}` : API_BASE;
        const res = await fetch(url);
        const result = await res.json();

        if (requestId !== latestLoadRequestId) return;
        if (!result.success) throw new Error(result.message);

        const didAutoUpdate = await autoSyncTaskStatuses(result.data);
        if (requestId !== latestLoadRequestId) return;

        if (didAutoUpdate) {
            await loadStats();
            const refreshedRes = await fetch(url);
            const refreshedResult = await refreshedRes.json();
            if (requestId !== latestLoadRequestId) return;
            currentTasks = refreshedResult.data || result.data;
        } else {
            currentTasks = result.data;
        }

        renderTasks(currentTasks);
    } catch (err) {
        if (requestId === latestLoadRequestId) {
            showToast(err.message || 'Error loading tasks', true);
        }
    }
}

function renderTasks(tasks) {
    visibleCount.textContent = `Showing ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`;

    if (!tasks.length) {
        taskList.innerHTML = `
      <div class="empty-state">
        <h3>No matching tasks found</h3>
        <p>Create a new task on the left or reset your active filters to view all items.</p>
      </div>
    `;
        return;
    }

    taskList.innerHTML = tasks
        .map((task, idx) => {
            const overdue = isTaskOverdue(task);
            const isCompleted = task.status === 'Completed';
            const statusClass = `status-${task.status.replace(/\s+/g, '-')}`;
            const parsedDue = parseLocalDate(task.dueDate);
            const dueLabel = parsedDue
                ? `End Date: ${parsedDue.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
                : 'No end date set';
            const createdLabel = `Created ${new Date(task.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;

            return `
        <article class="task-card priority-${task.priority} ${isCompleted ? 'is-completed' : ''}" style="animation-delay: ${Math.min(idx * 45, 300)}ms">
          <input
            type="checkbox"
            class="complete-toggle"
            data-action="toggle-complete"
            data-id="${task._id}"
            aria-label="Mark ${escapeHTML(task.title)} as completed"
            ${isCompleted ? 'checked' : ''}
          />

          <div class="task-main">
            <div class="badge-row">
              <span class="badge badge-category">${escapeHTML(task.category || 'Work')}</span>
              <span class="badge badge-priority-${task.priority}">${task.priority}</span>
              <button
                type="button"
                class="badge status-cycle-btn ${statusClass}"
                data-action="cycle"
                data-id="${task._id}"
                title="Click to cycle status"
              >
                ${task.status} ↻
              </button>
              ${overdue ? '<span class="badge badge-overdue">Overdue</span>' : ''}
            </div>

            <h3 class="task-title">${escapeHTML(task.title)}</h3>
            ${task.description ? `<p class="task-desc">${escapeHTML(task.description)}</p>` : ''}

            <div class="task-footer-meta">
              <span>📅 ${dueLabel}</span>
              <span>🕒 ${createdLabel}</span>
            </div>
          </div>

          <div class="task-actions">
            <button type="button" class="action-btn" data-action="edit" data-id="${task._id}">Edit</button>
            <button type="button" class="action-btn delete" data-action="delete" data-id="${task._id}">Delete</button>
          </div>
        </article>
      `;
        })
        .join('');
}

// Create Task Submit (Auto-prioritizes if Priority is "Auto" / not manually specified)
taskForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = titleInput.value.trim();

    if (!title) {
        showToast('Please enter a task title', true);
        titleInput.focus();
        return;
    }

    const rawEndDate = dueDateInput.value;
    let initialStatus = document.getElementById('status').value;

    if (rawEndDate && initialStatus === 'Pending') {
        const selected = parseLocalDate(rawEndDate);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (selected && selected <= today) {
            initialStatus = 'In Progress';
        }
    }

    const chosenPriority =
        prioritySelect.value === 'Auto'
            ? evaluateSmartPriority({
                title,
                description: descriptionInput.value,
                dueDate: rawEndDate,
                taskSize: taskSizeSelect.value
            }).level
            : prioritySelect.value;

    const payload = {
        title,
        description: descriptionInput.value.trim(),
        category: document.getElementById('category').value,
        priority: chosenPriority,
        status: initialStatus,
        dueDate: rawEndDate || null
    };

    try {
        const res = await fetch(API_BASE, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const result = await res.json();

        if (!res.ok || !result.success) throw new Error(result.message || 'Failed to create task');

        taskForm.reset();
        document.getElementById('category').value = 'Work';
        taskSizeSelect.value = 'Auto';
        prioritySelect.value = 'Auto';
        document.getElementById('status').value = 'Pending';
        updatePriorityPreview();

        showToast(`Task created (${chosenPriority} priority)`);
        await Promise.all([loadTasks(), loadStats()]);
    } catch (err) {
        showToast(err.message, true);
    }
});

// Task Card Actions (Checkbox Auto-Complete, Cycle Status, Edit, Delete)
taskList.addEventListener('change', async (e) => {
    const checkbox = e.target.closest('input[data-action="toggle-complete"]');
    if (!checkbox) return;

    const id = checkbox.dataset.id;
    const newStatus = checkbox.checked ? 'Completed' : 'Pending';

    try {
        if (newStatus === 'Pending') {
            autoSyncedIds.add(id);
        }
        const res = await fetch(`${API_BASE}/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus })
        });
        if (!res.ok) throw new Error('Could not update status');
        showToast(checkbox.checked ? 'Marked Completed ✓' : 'Reopened to Pending');
        await Promise.all([loadTasks(), loadStats()]);
    } catch (err) {
        checkbox.checked = !checkbox.checked;
        showToast(err.message, true);
    }
});

taskList.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;

    const { action, id } = btn.dataset;
    const task = currentTasks.find((t) => t._id === id);
    if (!task) return;

    if (action === 'cycle') {
        const order = ['Pending', 'In Progress', 'Completed'];
        const nextStatus = order[(order.indexOf(task.status) + 1) % order.length];

        try {
            if (nextStatus === 'Pending') {
                autoSyncedIds.add(id);
            }
            const res = await fetch(`${API_BASE}/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: nextStatus })
            });
            if (!res.ok) throw new Error('Could not update status');
            showToast(`Status updated to ${nextStatus}`);
            await Promise.all([loadTasks(), loadStats()]);
        } catch (err) {
            showToast(err.message, true);
        }
    }

    if (action === 'edit') {
        document.getElementById('editTaskId').value = task._id;
        document.getElementById('editTitle').value = task.title;
        document.getElementById('editDescription').value = task.description || '';
        document.getElementById('editCategory').value = task.category || 'Work';
        document.getElementById('editPriority').value = task.priority;
        document.getElementById('editStatus').value = task.status;
        document.getElementById('editDueDate').value = task.dueDate
            ? new Date(task.dueDate).toISOString().split('T')[0]
            : '';
        editModal.classList.remove('hidden');
    }

    if (action === 'delete') {
        try {
            const res = await fetch(`${API_BASE}/${id}`, { method: 'DELETE' });
            if (!res.ok) throw new Error('Failed to delete task');
            showToast('Task removed');
            await Promise.all([loadTasks(), loadStats()]);
        } catch (err) {
            showToast(err.message, true);
        }
    }
});

// Save Edited Task
editForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('editTaskId').value;
    const title = document.getElementById('editTitle').value.trim();

    if (!title) {
        showToast('Task title cannot be empty', true);
        return;
    }

    const description = document.getElementById('editDescription').value.trim();
    const dueDate = document.getElementById('editDueDate').value || null;
    const rawPriority = document.getElementById('editPriority').value;
    const resolvedPriority =
        rawPriority === 'Auto'
            ? evaluateSmartPriority({ title, description, dueDate, taskSize: 'Auto' }).level
            : rawPriority;

    const payload = {
        title,
        description,
        category: document.getElementById('editCategory').value,
        priority: resolvedPriority,
        status: document.getElementById('editStatus').value,
        dueDate
    };

    try {
        if (payload.status === 'Pending') {
            autoSyncedIds.add(id);
        }
        const res = await fetch(`${API_BASE}/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const result = await res.json();
        if (!res.ok || !result.success) throw new Error(result.message || 'Update failed');

        editModal.classList.add('hidden');
        showToast('Task updated');
        await Promise.all([loadTasks(), loadStats()]);
    } catch (err) {
        showToast(err.message, true);
    }
});

closeModalBtn.addEventListener('click', () => editModal.classList.add('hidden'));
cancelEditBtn.addEventListener('click', () => editModal.classList.add('hidden'));
editModal.addEventListener('click', (e) => {
    if (e.target === editModal) editModal.classList.add('hidden');
});
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !editModal.classList.contains('hidden')) {
        editModal.classList.add('hidden');
    }
});

// Category Pills
catPills.forEach((pill) => {
    pill.addEventListener('click', () => {
        catPills.forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        activeCategory = pill.dataset.category;
        loadTasks();
    });
});

// Quick-Filter Stat Cards (including Overdue)
statCards.forEach((card) => {
    card.addEventListener('click', () => {
        statCards.forEach((c) => c.classList.remove('active'));
        card.classList.add('active');

        const mode = card.dataset.quickFilter;
        overdueOnly = false;

        if (mode === 'all') {
            filterStatus.value = 'All';
        } else if (mode === 'overdue') {
            filterStatus.value = 'All';
            overdueOnly = true;
        } else {
            filterStatus.value = mode;
        }
        loadTasks();
    });
});

// Filter & Sort Listeners
searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(loadTasks, 220);
});
filterStatus.addEventListener('change', () => {
    overdueOnly = false;
    const targetMode = filterStatus.value === 'All' ? 'all' : filterStatus.value;
    statCards.forEach((c) => c.classList.toggle('active', c.dataset.quickFilter === targetMode));
    loadTasks();
});
filterPriority.addEventListener('change', loadTasks);
sortTasks.addEventListener('change', loadTasks);

resetFiltersBtn.addEventListener('click', () => {
    searchInput.value = '';
    filterStatus.value = 'All';
    filterPriority.value = 'All';
    sortTasks.value = 'latest';
    activeCategory = 'All';
    overdueOnly = false;

    catPills.forEach((p) => p.classList.toggle('active', p.dataset.category === 'All'));
    statCards.forEach((c) => c.classList.toggle('active', c.dataset.quickFilter === 'all'));
    loadTasks();
});

// Initialize App
updatePriorityPreview();
checkHealth();
loadStats();
loadTasks();