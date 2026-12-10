const API = "/api/tasks";

const form = document.getElementById("task-form");
const container = document.getElementById("tasks-container");
const errorText = document.getElementById("error-text");

const searchEl = document.getElementById("search");
const statusFilterEl = document.getElementById("filter-status");
const priorityFilterEl = document.getElementById("filter-priority");
const sortEl = document.getElementById("sort");

async function loadStats() {
    const res = await fetch(`${API}/stats`);
    const json = await res.json();
    if (json.success) {
        document.getElementById("stat-total").textContent = json.data.total;
        document.getElementById("stat-pending").textContent = json.data.pending;
        document.getElementById("stat-progress").textContent = json.data.inProgress;
        document.getElementById("stat-completed").textContent = json.data.completed;
    }
}

async function loadTasks() {
    const params = new URLSearchParams();
    if (searchEl.value.trim()) params.set("search", searchEl.value.trim());
    if (statusFilterEl.value) params.set("status", statusFilterEl.value);
    if (priorityFilterEl.value) params.set("priority", priorityFilterEl.value);
    if (sortEl.value) params.set("sort", sortEl.value);

    const res = await fetch(`${API}?${params.toString()}`);
    const json = await res.json();

    container.innerHTML = "";

    if (!json.data || json.data.length === 0) {
        container.innerHTML = "<p>No tasks found. Add a task on the left!</p>";
        return;
    }

    json.data.forEach((task) => {
        const div = document.createElement("div");
        div.className = "task-item";

        const due = task.dueDate
            ? `Due: ${new Date(task.dueDate).toLocaleDateString()}`
            : "No due date";

        div.innerHTML = `
      <div class="task-head">
        <h3 class="${task.status === "Completed" ? "done" : ""}"></h3>
        <span class="pill ${task.priority}">${task.priority}</span>
      </div>
      <p class="task-desc"></p>
      <span class="task-due">${due}</span>
      <div class="task-foot">
        <select class="status-dropdown">
          <option value="Pending" ${task.status === "Pending" ? "selected" : ""}>Pending</option>
          <option value="In Progress" ${task.status === "In Progress" ? "selected" : ""}>In Progress</option>
          <option value="Completed" ${task.status === "Completed" ? "selected" : ""}>Completed</option>
        </select>
        <button type="button" class="del-btn">Delete</button>
      </div>
    `;

        div.querySelector("h3").textContent = task.title;
        div.querySelector(".task-desc").textContent = task.description || "";

        div.querySelector(".status-dropdown").addEventListener("change", async (e) => {
            await fetch(`${API}/${task._id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: e.target.value }),
            });
            refresh();
        });

        div.querySelector(".del-btn").addEventListener("click", async () => {
            await fetch(`${API}/${task._id}`, { method: "DELETE" });
            refresh();
        });

        container.appendChild(div);
    });
}

function refresh() {
    loadTasks();
    loadStats();
}

form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorText.textContent = "";

    const body = {
        title: document.getElementById("title").value.trim(),
        description: document.getElementById("description").value.trim(),
        priority: document.getElementById("priority").value,
        status: document.getElementById("status").value,
        dueDate: document.getElementById("dueDate").value || null,
    };

    const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    const json = await res.json();

    if (!res.ok) {
        errorText.textContent = json.message || "Could not create task";
        return;
    }

    form.reset();
    refresh();
});

[searchEl, statusFilterEl, priorityFilterEl, sortEl].forEach((el) =>
    el.addEventListener("input", loadTasks)
);

refresh();