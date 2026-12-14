const mongoose = require('mongoose');
const Task = require('../models/taskModel');

const PRIORITY_RANK = { High: 1, Medium: 2, Low: 3 };

function getStartOfTodayUTC() {
    const now = new Date();
    return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Smart Priority Engine based on End Date urgency + Task Size (Big vs Small)
function computeSmartPriority({ title = '', description = '', dueDate = null, taskSize = '' }) {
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

    // Determine task scale: Small, Medium, or Large
    let size = taskSize;
    if (!['Small', 'Medium', 'Large'].includes(size)) {
        const isBig = bigKeywords.some((kw) => text.includes(kw)) || description.trim().length > 110;
        const isSmall = smallKeywords.some((kw) => text.includes(kw)) && description.trim().length < 50;
        size = isBig ? 'Large' : isSmall ? 'Small' : 'Medium';
    }

    // Calculate days remaining until End Date (timezone-safe UTC calendar comparison)
    let daysLeft = null;
    if (dueDate) {
        const parsedDue = new Date(dueDate);
        if (!Number.isNaN(parsedDue.getTime())) {
            const todayUTC = getStartOfTodayUTC().getTime();
            const dueUTC = Date.UTC(
                parsedDue.getUTCFullYear(),
                parsedDue.getUTCMonth(),
                parsedDue.getUTCDate()
            );
            daysLeft = Math.round((dueUTC - todayUTC) / (1000 * 60 * 60 * 24));
        }
    }

    if (daysLeft !== null) {
        if (daysLeft <= 2) return 'High';
        if (daysLeft <= 5 && size === 'Large') return 'High';
        if (daysLeft <= 7) return size === 'Small' ? 'Medium' : 'High';
        return size === 'Large' ? 'Medium' : 'Low';
    }

    // Fallback when End Date is omitted: prioritize by task scale
    if (size === 'Large') return 'High';
    if (size === 'Small') return 'Low';
    return 'Medium';
}

// @desc    Create a new task
// @route   POST /api/tasks
const createTask = async (req, res, next) => {
    try {
        const { title, description, category, status, priority, dueDate, taskSize } = req.body;

        if (!title || !title.trim()) {
            res.status(400);
            throw new Error('Task title is required');
        }

        const resolvedPriority =
            !priority || priority === 'Auto'
                ? computeSmartPriority({ title, description, dueDate, taskSize })
                : priority;

        const task = await Task.create({
            title: title.trim(),
            description: description ? description.trim() : '',
            category: category || 'Work',
            status: status || 'Pending',
            priority: resolvedPriority,
            dueDate: dueDate || null
        });

        res.status(201).json({
            success: true,
            message: 'Task created successfully',
            data: task
        });
    } catch (error) {
        if (error.name === 'ValidationError') {
            res.status(400);
            error.message = Object.values(error.errors)
                .map((val) => val.message)
                .join(', ');
        }
        next(error);
    }
};

// @desc    Get all tasks with filter, category, overdue, search & sort
// @route   GET /api/tasks
const getAllTasks = async (req, res, next) => {
    try {
        const { status, priority, category, overdue, search, sort } = req.query;
        const query = {};
        const andConditions = [];

        if (status && status !== 'All') {
            query.status = status;
        }

        if (priority && priority !== 'All') {
            query.priority = priority;
        }

        if (category && category !== 'All') {
            if (category === 'Work') {
                andConditions.push({
                    $or: [{ category: 'Work' }, { category: { $exists: false } }, { category: null }]
                });
            } else {
                query.category = category;
            }
        }

        if (overdue === 'true') {
            if (status === 'Completed') {
                return res.status(200).json({
                    success: true,
                    count: 0,
                    data: []
                });
            }
            const startOfToday = getStartOfTodayUTC();
            query.dueDate = { $lt: startOfToday, $ne: null };
            if (!status || status === 'All') {
                query.status = { $ne: 'Completed' };
            }
        }

        if (search && search.trim()) {
            const safeSearch = escapeRegex(search.trim());
            andConditions.push({
                $or: [
                    { title: { $regex: safeSearch, $options: 'i' } },
                    { description: { $regex: safeSearch, $options: 'i' } }
                ]
            });
        }

        if (andConditions.length > 0) {
            query.$and = andConditions;
        }

        let sortOption = { createdAt: -1 };
        if (sort === 'oldest') {
            sortOption = { createdAt: 1 };
        }

        const tasks = await Task.find(query).sort(sortOption);

        if (sort === 'dueDate') {
            tasks.sort((a, b) => {
                if (!a.dueDate && !b.dueDate) return new Date(b.createdAt) - new Date(a.createdAt);
                if (!a.dueDate) return 1;
                if (!b.dueDate) return -1;
                const diff = new Date(a.dueDate) - new Date(b.dueDate);
                return diff !== 0 ? diff : new Date(b.createdAt) - new Date(a.createdAt);
            });
        } else if (sort === 'priority') {
            tasks.sort((a, b) => {
                const rankA = PRIORITY_RANK[a.priority] ?? 99;
                const rankB = PRIORITY_RANK[b.priority] ?? 99;
                if (rankA !== rankB) return rankA - rankB;
                return new Date(b.createdAt) - new Date(a.createdAt);
            });
        }

        res.status(200).json({
            success: true,
            count: tasks.length,
            data: tasks
        });
    } catch (error) {
        next(error);
    }
};

// @desc    Get task summary statistics (including overdue count)
// @route   GET /api/tasks/stats
const getTaskStats = async (req, res, next) => {
    try {
        const startOfToday = getStartOfTodayUTC();

        const [total, pending, inProgress, completed, overdue] = await Promise.all([
            Task.countDocuments(),
            Task.countDocuments({ status: 'Pending' }),
            Task.countDocuments({ status: 'In Progress' }),
            Task.countDocuments({ status: 'Completed' }),
            Task.countDocuments({
                dueDate: { $lt: startOfToday, $ne: null },
                status: { $ne: 'Completed' }
            })
        ]);

        res.status(200).json({
            success: true,
            data: {
                total,
                pending,
                inProgress,
                completed,
                overdue
            }
        });
    } catch (error) {
        next(error);
    }
};

// @desc    Get single task by ID
// @route   GET /api/tasks/:id
const getTaskById = async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            res.status(400);
            throw new Error('Invalid task ID format');
        }

        const task = await Task.findById(id);

        if (!task) {
            res.status(404);
            throw new Error('Task not found');
        }

        res.status(200).json({
            success: true,
            data: task
        });
    } catch (error) {
        next(error);
    }
};

// @desc    Update task by ID
// @route   PATCH /api/tasks/:id
const updateTask = async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            res.status(400);
            throw new Error('Invalid task ID format');
        }

        const updates = { ...req.body };
        const { taskSize } = updates;
        delete updates.taskSize;

        if (updates.dueDate === '') {
            updates.dueDate = null;
        }

        if (updates.priority === 'Auto') {
            const existingTask = await Task.findById(id);
            if (!existingTask) {
                res.status(404);
                throw new Error('Task not found');
            }
            updates.priority = computeSmartPriority({
                title: updates.title !== undefined ? updates.title : existingTask.title,
                description: updates.description !== undefined ? updates.description : existingTask.description,
                dueDate: updates.dueDate !== undefined ? updates.dueDate : existingTask.dueDate,
                taskSize
            });
        }

        const task = await Task.findByIdAndUpdate(id, updates, {
            new: true,
            runValidators: true
        });

        if (!task) {
            res.status(404);
            throw new Error('Task not found');
        }

        res.status(200).json({
            success: true,
            message: 'Task updated successfully',
            data: task
        });
    } catch (error) {
        if (error.name === 'ValidationError') {
            res.status(400);
            error.message = Object.values(error.errors)
                .map((val) => val.message)
                .join(', ');
        }
        next(error);
    }
};

// @desc    Delete task by ID
// @route   DELETE /api/tasks/:id
const deleteTask = async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            res.status(400);
            throw new Error('Invalid task ID format');
        }

        const task = await Task.findByIdAndDelete(id);

        if (!task) {
            res.status(404);
            throw new Error('Task not found');
        }

        res.status(200).json({
            success: true,
            message: 'Task deleted successfully',
            data: { id }
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    createTask,
    getAllTasks,
    getTaskStats,
    getTaskById,
    updateTask,
    deleteTask
};