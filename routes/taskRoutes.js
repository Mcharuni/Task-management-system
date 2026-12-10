const express = require("express");
const router = express.Router();
const {
    createTask,
    getTasks,
    getTaskStats,
    getTaskById,
    updateTask,
    deleteTask,
} = require("../controllers/taskController");

router.get("/stats", getTaskStats);
router.route("/").get(getTasks).post(createTask);
router.route("/:id").get(getTaskById).patch(updateTask).delete(deleteTask);

module.exports = router;