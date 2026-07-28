// app.js
// A beginner-friendly Node.js + Express REST API
// Features:
// - CRUD for "courses" stored in a JSON file (courses.json)
// - Endpoints under /api/courses as requested
// - id auto-generated starting from 1
// - name, description, target_date (YYYY-MM-DD), status required
// - created_at timestamp auto-generated on create
// - Status must be one of: "Not Started", "In Progress", "Completed"
// - Auto-create courses.json if it doesn't exist
// - Basic error handling for missing fields, not found, invalid status, file IO errors
// - Server runs on port 5000

const express = require('express');
const fs = require('fs').promises;
const path = require('path');

// Create Express app
const app = express();

// Port configuration
const PORT = process.env.PORT || 5001;

// Path to the JSON storage file
const DATA_FILE = path.resolve(__dirname, 'courses.json');

// Middleware to parse JSON request bodies
app.use(express.json());

/*
  Utility: ensure the data file exists.
  If it doesn't exist, create it with an empty array [].
*/
async function ensureDataFile() {
  try {
    await fs.access(DATA_FILE);
  } catch {
    // Ensure the directory exists, then create the file with an empty array
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    await fs.writeFile(DATA_FILE, '[]', 'utf8');
  }
}

/*
  Utility: read all courses from the JSON file.
  Returns an array of course objects.
*/
async function readAllCourses() {
  try {
    await ensureDataFile();
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const data = JSON.parse(raw);
    if (Array.isArray(data)) return data;
    return [];
  } catch (err) {
    console.error('Error reading courses.json:', err);
    // Return empty array on error to keep API responsive (and log for debugging)
    return [];
  }
}

/*
  Utility: write the full array of courses back to the JSON file.
*/
async function writeAllCourses(data) {
  try {
    await ensureDataFile();
    const json = JSON.stringify(data, null, 2);
    await fs.writeFile(DATA_FILE, json, 'utf8');
  } catch (err) {
    // Rethrow so route handlers can catch and respond with 500
    throw err;
  }
}

/*
  Helper: validate allowed status values
*/
function isValidStatus(status) {
  const allowed = ['Not Started', 'In Progress', 'Completed'];
  return allowed.includes(status);
}

/*
  Helper: validate target_date in format YYYY-MM-DD and that it's a real date
*/
function isValidDateYYYYMMDD(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  // Use UTC to avoid timezone issues
  const date = new Date(Date.UTC(y, m - 1, d));
  // Validate that the components reconstruct the same date
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() + 1 === m &&
    date.getUTCDate() === d
  );
}

/*
  Helper: generate the next id for a new course
  - If there are no courses yet, start at 1
  - Otherwise, use max existing id + 1
*/
async function getNextId(courses) {
  if (!Array.isArray(courses) || courses.length === 0) return 1;
  const max = courses.reduce((acc, c) => (typeof c.id === 'number' && c.id > acc ? c.id : acc), 0);
  return max + 1;
}

/*
  Route: POST /api/courses
  - Add a new course
  - Required fields: name, description, target_date, status
  - target_date must be YYYY-MM-DD
  - status must be one of the allowed values
  - Returns 201 with the created course (including auto-generated id and created_at)
*/
app.post('/api/courses', async (req, res) => {
  try {
    const payload = req.body;

    // Basic presence checks
    if (
      !payload ||
      typeof payload !== 'object' ||
      payload.name == null ||
      payload.description == null ||
      payload.target_date == null ||
      payload.status == null
    ) {
      return res.status(400).json({ error: 'Missing required fields: name, description, target_date, status' });
    }

    const { name, description, target_date, status } = payload;

    // Validate target_date format
    if (!isValidDateYYYYMMDD(target_date)) {
      return res.status(400).json({ error: 'target_date must be in YYYY-MM-DD format and be a valid date' });
    }

    // Validate status value
    if (!isValidStatus(status)) {
      return res.status(400).json({ error: 'Invalid status. Allowed: Not Started, In Progress, Completed' });
    }

    // Read existing courses to determine next id
    const courses = await readAllCourses();
    const newId = await getNextId(courses);

    // Create new course with auto-generated fields
    const newCourse = {
      id: newId,
      name,
      description,
      target_date,
      status,
      created_at: new Date().toISOString(), // ISO timestamp
    };

    // Persist
    courses.push(newCourse);
    await writeAllCourses(courses);

    res.status(201).json(newCourse);
  } catch (err) {
    console.error('POST /api/courses error:', err);
    res.status(500).json({ error: 'Internal server error while saving course' });
  }
});

/*
  Route: GET /api/courses
  - If query parameter id is provided (e.g., /api/courses?id=2), return that specific course
  - If no id is provided, return all courses
  Note: This single route serves both "get all" and "get a specific course" as per requirements.
*/
app.get('/api/courses', async (req, res) => {
  try {
    const idQuery = req.query.id;
    const courses = await readAllCourses();

    if (idQuery != null) {
      const id = Number(idQuery);
      if (Number.isNaN(id)) {
        return res.status(400).json({ error: 'Invalid id parameter' });
      }
      const course = courses.find((c) => c.id === id);
      if (!course) {
        return res.status(404).json({ error: 'Course not found' });
      }
      return res.json(course);
    }

    // No id provided -> return all
    res.json(courses);
  } catch (err) {
    console.error('GET /api/courses error:', err);
    res.status(500).json({ error: 'Internal server error while reading courses' });
  }
});

/*
  Route: PUT /api/courses
  - Update an existing course
  - Required in body: id, name, description, target_date, status
  - Validate fields and ensure course exists
  - Keep original created_at timestamp
*/
app.put('/api/courses', async (req, res) => {
  try {
    const payload = req.body;

    if (!payload || typeof payload !== 'object' || payload.id == null) {
      return res.status(400).json({ error: 'Missing required field: id' });
    }

    const { id, name, description, target_date, status } = payload;

    if (name == null || description == null || target_date == null || status == null) {
      return res.status(400).json({ error: 'Missing required fields: name, description, target_date, status' });
    }

    // Validate fields
    if (!isValidDateYYYYMMDD(target_date)) {
      return res.status(400).json({ error: 'target_date must be in YYYY-MM-DD format and be a valid date' });
    }
    if (!isValidStatus(status)) {
      return res.status(400).json({ error: 'Invalid status. Allowed: Not Started, In Progress, Completed' });
    }

    const courses = await readAllCourses();
    const idx = courses.findIndex((c) => c.id === Number(id));
    if (idx === -1) {
      return res.status(404).json({ error: 'Course not found' });
    }

    // Preserve created_at; update other fields
    const existing = courses[idx];
    const updatedCourse = {
      id: Number(id),
      name,
      description,
      target_date,
      status,
      created_at: existing.created_at,
    };

    courses[idx] = updatedCourse;
    await writeAllCourses(courses);

    res.json(updatedCourse);
  } catch (err) {
    console.error('PUT /api/courses error:', err);
    res.status(500).json({ error: 'Internal server error while updating course' });
  }
});

/*
  Route: DELETE /api/courses
  - Delete a course by id (provided in request body)
  - Returns the deleted course on success
*/
app.delete('/api/courses', async (req, res) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== 'object' || payload.id == null) {
      return res.status(400).json({ error: 'Missing required field: id' });
    }

    const id = Number(payload.id);
    const courses = await readAllCourses();
    const idx = courses.findIndex((c) => c.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Course not found' });
    }

    const [removed] = courses.splice(idx, 1);
    await writeAllCourses(courses);

    res.json(removed);
  } catch (err) {
    console.error('DELETE /api/courses error:', err);
    res.status(500).json({ error: 'Internal server error while deleting course' });
  }
});

/*
  Basic root endpoint to help determine server is running (optional)
*/
app.get('/', (req, res) => {
  res.send('CodeCraftHub API is running. Use /api/courses for course operations.');
});

/*
  Start the server
*/
app.listen(PORT, () => {
  console.log(`CodeCraftHub API server is running on http://localhost:${PORT}`);
  // Ensure the storage file exists on startup
  ensureDataFile().then(() => {
    console.log('courses.json is ready (auto-created if missing).');
  }).catch((err) => {
    console.error('Error ensuring courses.json on startup:', err);
  });
});