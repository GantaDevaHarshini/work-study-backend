const http = require("http");
const fs = require("fs/promises");
const path = require("path");
const { URL } = require("url");

const PORT = process.env.PORT || 4000;
const DB_PATH = path.join(__dirname, "db.json");

async function readDb() {
  const raw = await fs.readFile(DB_PATH, "utf8");
  return JSON.parse(raw);
}

async function writeDb(data) {
  await fs.writeFile(DB_PATH, JSON.stringify(data, null, 2));
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(JSON.stringify(payload));
}

function notFound(res) {
  sendJson(res, 404, { message: "Not found" });
}

function sanitizeUser(user) {
  return {
    id: user.id,
    role: user.role,
    name: user.name
  };
}

function createId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function parseBody(req) {
  const chunks = [];

  for await (const chunk of req) {
    chunks.push(chunk);
  }

  if (chunks.length === 0) {
    return {};
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    res.end();
    return;
  }

  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const pathname = url.pathname;

    if (req.method === "GET" && pathname === "/api/health") {
      sendJson(res, 200, { status: "ok" });
      return;
    }

    if (req.method === "POST" && pathname === "/api/auth/login") {
      const body = await parseBody(req);
      const db = await readDb();
      const user = db.users.find(
        (entry) =>
          entry.id === body.id &&
          entry.password === body.password &&
          entry.role === body.role
      );

      if (!user) {
        sendJson(res, 401, { message: "Invalid credentials" });
        return;
      }

      sendJson(res, 200, { user: sanitizeUser(user) });
      return;
    }

    if (req.method === "GET" && pathname === "/api/jobs") {
      const db = await readDb();
      sendJson(res, 200, db.jobs);
      return;
    }

    if (req.method === "POST" && pathname === "/api/jobs") {
      const body = await parseBody(req);
      const db = await readDb();
      const job = {
        id: createId("job"),
        title: body.title,
        department: body.department,
        hours: body.hours
      };

      db.jobs.push(job);
      await writeDb(db);
      sendJson(res, 201, job);
      return;
    }

    if (req.method === "GET" && pathname === "/api/applications") {
      const db = await readDb();
      const studentId = url.searchParams.get("studentId");
      const applications = studentId
        ? db.applications.filter((entry) => entry.studentId === studentId)
        : db.applications;

      sendJson(res, 200, applications);
      return;
    }

    if (req.method === "POST" && pathname === "/api/applications") {
      const body = await parseBody(req);
      const db = await readDb();
      const job = db.jobs.find((entry) => entry.id === body.jobId);

      if (!job) {
        sendJson(res, 404, { message: "Job not found" });
        return;
      }

      const duplicate = db.applications.find(
        (entry) => entry.studentId === body.studentId && entry.jobId === body.jobId
      );

      if (duplicate) {
        sendJson(res, 409, { message: "Already applied to this job" });
        return;
      }

      const application = {
        id: createId("app"),
        jobId: job.id,
        job: job.title,
        name: body.name,
        studentId: body.studentId,
        status: "Pending"
      };

      db.applications.push(application);
      await writeDb(db);
      sendJson(res, 201, application);
      return;
    }

    if (req.method === "PATCH" && pathname.startsWith("/api/applications/")) {
      const applicationId = pathname.split("/").pop();
      const body = await parseBody(req);
      const db = await readDb();
      const application = db.applications.find((entry) => entry.id === applicationId);

      if (!application) {
        sendJson(res, 404, { message: "Application not found" });
        return;
      }

      application.status = body.status;
      await writeDb(db);
      sendJson(res, 200, application);
      return;
    }

    if (req.method === "GET" && pathname === "/api/work-hours") {
      const db = await readDb();
      const studentId = url.searchParams.get("studentId");
      const workHours = studentId
        ? db.workHours.filter((entry) => entry.studentId === studentId)
        : db.workHours;

      sendJson(res, 200, workHours);
      return;
    }

    if (req.method === "POST" && pathname === "/api/work-hours") {
      const body = await parseBody(req);
      const db = await readDb();
      const entry = {
        id: createId("hours"),
        studentId: body.studentId,
        student: body.student,
        job: body.job,
        date: body.date,
        hours: body.hours
      };

      db.workHours.push(entry);
      await writeDb(db);
      sendJson(res, 201, entry);
      return;
    }

    if (req.method === "GET" && pathname === "/api/feedback") {
      const db = await readDb();
      const studentId = url.searchParams.get("studentId");
      const feedback = studentId
        ? db.feedback.filter((entry) => entry.studentId === studentId)
        : db.feedback;

      sendJson(res, 200, feedback);
      return;
    }

    if (req.method === "POST" && pathname === "/api/feedback") {
      const body = await parseBody(req);
      const db = await readDb();
      const entry = {
        id: createId("feedback"),
        studentId: body.studentId,
        student: body.student,
        message: body.message,
        createdAt: new Date().toISOString()
      };

      db.feedback.push(entry);
      await writeDb(db);
      sendJson(res, 201, entry);
      return;
    }

    notFound(res);
  } catch (error) {
    sendJson(res, 500, {
      message: "Server error",
      error: error.message
    });
  }
});

server.listen(PORT, () => {
  console.log(`Backend listening on http://localhost:${PORT}`);
});
