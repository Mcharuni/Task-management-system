# Task Management System (Node.js & MongoDB)

A full-stack Task Management System REST API and web interface built with Node.js, Express, and MongoDB Atlas.

## Features
- Create, read, update, and delete tasks persisted in MongoDB Atlas
- Filter tasks by status (`Pending`, `In Progress`, `Completed`) and priority (`Low`, `Medium`, `High`)
- Case-insensitive search by task title and sorting by creation date or due date
- Task statistics summary endpoint (`GET /api/tasks/stats`)
- Input validation and centralized error handling (`400`, `404`, `500`)

## Tech Stack
- **Backend:** Node.js, Express.js, Mongoose, dotenv, cors
- **Database:** MongoDB Atlas
- **Frontend:** HTML5, CSS3, Vanilla JavaScript
- **Testing & Deployment:** Postman, Git & GitHub, Render

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Verify server health |
| `POST` | `/api/tasks` | Create a new task |
| `GET` | `/api/tasks` | Fetch all tasks (`?status=`, `?priority=`, `?search=`, `?sort=`) |
| `GET` | `/api/tasks/stats` | Get task counts by status |
| `GET` | `/api/tasks/:id` | Fetch a single task by ID |
| `PATCH` | `/api/tasks/:id` | Update task fields |
| `DELETE` | `/api/tasks/:id` | Delete a task by ID |

## Setup Instructions
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and set your environment variables:
   ```env
   PORT=5000
   MONGO_URI=your_mongodb_atlas_connection_string
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```

## Postman Testing & Screenshots
- Exported Postman collection saved in the project folder
- Request/response verification screenshots saved in `screenshots/`

![POST Task](<Screenshot 2026-12-10 104343-1.png>) ![POST Task](<Screenshot 2026-12-10 104612-1.png>) ![POST Task](<Screenshot 2026-12-10 104632-1.png>) ![POST Task](<Screenshot 2026-12-10 104657-1.png>) ![POST Task](<Screenshot 2026-12-10 105407-1.png>)

## Deployment
- **Live Render URL:** https://task-management-system-qudc.onrender.com

## AI Usage Note
AI assistance was used for initial code scaffolding, styling refinements, and step-by-step troubleshooting. Database schemas, controllers, routes, API responses, and deployment behavior were tested and verified.
