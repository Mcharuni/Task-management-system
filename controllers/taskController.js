const Task = require("../models/taskModel");

// 1. POST /api/tasks - Create a new task
const createTask = async (req, res, next) => {
    try {
        const { title, description, status, priority, dueDate } = req.body;

        if (!title || !title.trim()) {
            res.status(400);
            throw new Error("Task title is required");
        }

        const task = await Task.create({
            title: title.trim(),
            description,
            status,
            priority,
            dueDate: dueDate || undefined,
        });

        res.status(201).json({
            success: true,
            message: "Task created successfully",
            data: task,
        });
    } catch (error) {
        next(error);
    }
};

// 2. GET /api/tasks - Get all tasks (with status, priority, search, sort)
const getTasks = async (req, res, next) => {
    try {
        const { status, priority, search, sort } = req.query;
        const filter = {};

        if (status) filter.status = status;
        if (priority) filter.priority = priority;
        if (search) filter.title = { $regex: search.trim(), $options: "i" };

        let sortOption = { createdAt: -1 }; // default: latest
        if (sort === "oldest") sortOption = { createdAt: 1 };
        if (sort === "dueDate") sortOption = { dueDate: 1 };

        const tasks = await Task.find(filter).sort(sortOption);

        res.status(200).json({
            success: true,
            count: tasks.length,
            data: tasks,
        });
    } catch (error) {
        next(error);
    }
};

// 3. GET /api/tasks/stats - Get task counts by status
const getTaskStats = async (req, res, next) => {
    try {
        const total = await Task.countDocuments();
        const pending = await Task.countDocuments({ status: "Pending" });
        const inProgress = await Task.countDocuments({ status: "In Progress" });
        const completed = await Task.countDocuments({ status: "Completed" });

        res.status(200).json({
            success: true,
            data: { total, pending, inProgress, completed },
        });
    } catch (error) {
        next(error);
    }
};

// 4. GET /api/tasks/:id - Get single task
const getTaskById = async (req, res, next) => {
    try {
        const task = await Task.findById(req.params.id);

        if (!task) {
            res.status(404);
            throw new Error("Task not found");
        }

        res.status(200).json({
            success: true,
            data: task,
        });
    } catch (error) {
        next(error);
    }
};

// 5. PATCH /api/tasks/:id - Update task
const updateTask = async (req, res, next) => {
    try {
        const updatedTask = await Task.findByIdAndUpdate(req.params.id, req.body, {
            new: true,
            runValidators: true,
        });

        if (!updatedTask) {
            res.status(404);
            throw new Error("Task not found");
        }

        res.status(200).json({
            success: true,
            message: "Task updated successfully",
            data: updatedTask,
        });
    } catch (error) {
        next(error);
    }
};

// 6. DELETE /api/tasks/:id - Delete task
const deleteTask = async (req, res, next) => {
    try {
        const deletedTask = await Task.findByIdAndDelete(req.params.id);

        if (!deletedTask) {
            res.status(404);
            throw new Error("Task not found");
        }

        res.status(200).json({
            success: true,
            message: "Task deleted successfully",
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    createTask,
    getTasks,
    getTaskStats,
    getTaskById,
    updateTask,
    deleteTask,
};