const express = require('express');
const router = express.Router();
const {
    createTask,
    getAllTasks,
    getTaskStats,
    getTaskById,
    updateTask,
    deleteTask
} = require('../controllers/taskController');

router.get('/stats', getTaskStats);

router.route('/')
    .post(createTask)
    .get(getAllTasks);

router.route('/:id')
    .get(getTaskById)
    .patch(updateTask)
    .delete(deleteTask);

module.exports = router;