const http = require("http");
const { URL } = require("url");
const path = require("path");
const mongoose = require("mongoose");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const PORT = process.env.PORT || 4000;
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/work-study-portal";

const userSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, trim: true },
    password: { type: String, required: true },
    role: { type: String, enum: ["student", "admin"], required: true },
    name: { type: String, required: true }
  },
  { versionKey: false }
);

const jobSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    department: { type: String, required: true, trim: true },
    hours: { type: String, required: true, trim: true }
  },
  { timestamps: true, versionKey: false }
);

const applicationSchema = new mongoose.Schema(
  {
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: "Job", required: true },
    job: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    studentId: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Working", "Completed"],
      default: "Pending"
    }
  },
  { timestamps: true, versionKey: false }
);

applicationSchema.index({ jobId: 1, studentId: 1 }, { unique: true });

const workHourSchema = new mongoose.Schema(
  {
    studentId: { type: String, required: true, trim: true },
    student: { type: String, required: true, trim: true },
    job: { type: String, required: true, trim: true },
    date: { type: String, required: true, trim: true },
    hours: { type: Number, required: true }
  },
  { timestamps: true, versionKey: false }
);

const feedbackSchema = new mongoose.Schema(
  {
    studentId: { type: String, required: true, trim: true },
    student: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true }
  },
  { timestamps: true, versionKey: false }
);

const User = mongoose.model("User", userSchema);
const Job = mongoose.model("Job", jobSchema);
const Application = mongoose.model("Application", applicationSchema);
const WorkHour = mongoose.model("WorkHour", workHourSchema);
const Feedback = mongoose.model("Feedback", feedbackSchema);

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(JSON.stringify(payload));
}

function sanitizeUser(user) {
  return {
    id: user.id,
    role: user.role,
    name: user.name
  };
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

function mapDocument(doc) {
  return {
    id: doc._id.toString(),
    ...doc.toObject()
  };
}

async function seedDatabase() {
  const userCount = await User.countDocuments();
  if (userCount === 0) {
    await User.insertMany([
      {
        id: "student",
        password: "1234",
        role: "student",
        name: "Student User"
      },
      {
        id: "admin",
        password: "1234",
        role: "admin",
        name: "Admin User"
      }
    ]);
  }

  const jobCount = await Job.countDocuments();
  if (jobCount === 0) {
    await Job.create({
      title: "Library Assistant",
      department: "Library",
      hours: "10 hrs/week"
    });
  }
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
      sendJson(res, 200, {
        status: "ok",
        database: mongoose.connection.readyState === 1 ? "connected" : "disconnected"
      });
      return;
    }

    if (req.method === "POST" && pathname === "/api/auth/login") {
      const body = await parseBody(req);
      const user = await User.findOne({
        id: body.id,
        password: body.password,
        role: body.role
      }).lean();

      if (!user) {
        sendJson(res, 401, { message: "Invalid credentials" });
        return;
      }

      sendJson(res, 200, { user: sanitizeUser(user) });
      return;
    }

    if (req.method === "GET" && pathname === "/api/jobs") {
      const jobs = await Job.find().sort({ createdAt: -1 }).lean();
      sendJson(res, 200, jobs.map((job) => ({ id: job._id.toString(), ...job })));
      return;
    }

    if (req.method === "GET" && pathname === "/api/users") {
      const role = url.searchParams.get("role");
      const filter = role ? { role } : {};
      const users = await User.find(filter).sort({ role: 1, name: 1 }).lean();
      sendJson(
        res,
        200,
        users.map((user) => ({
          id: user.id,
          role: user.role,
          name: user.name
        }))
      );
      return;
    }

    if (req.method === "POST" && pathname === "/api/users") {
      const body = await parseBody(req);
      const existingUser = await User.findOne({ id: body.id }).lean();

      if (existingUser) {
        sendJson(res, 409, { message: "User ID already exists" });
        return;
      }

      const user = await User.create({
        id: body.id,
        password: body.password,
        role: body.role,
        name: body.name
      });

      sendJson(res, 201, sanitizeUser(user));
      return;
    }

    if (req.method === "POST" && pathname === "/api/jobs") {
      const body = await parseBody(req);
      const job = await Job.create({
        title: body.title,
        department: body.department,
        hours: body.hours
      });

      sendJson(res, 201, mapDocument(job));
      return;
    }

    if (req.method === "GET" && pathname === "/api/applications") {
      const studentId = url.searchParams.get("studentId");
      const filter = studentId ? { studentId } : {};
      const applications = await Application.find(filter).sort({ createdAt: -1 }).lean();

      sendJson(
        res,
        200,
        applications.map((application) => ({
          id: application._id.toString(),
          ...application,
          jobId: application.jobId.toString()
        }))
      );
      return;
    }

    if (req.method === "POST" && pathname === "/api/applications") {
      const body = await parseBody(req);
      const job = await Job.findById(body.jobId).lean();

      if (!job) {
        sendJson(res, 404, { message: "Job not found" });
        return;
      }

      const duplicate = await Application.findOne({
        studentId: body.studentId,
        jobId: body.jobId
      }).lean();

      if (duplicate) {
        sendJson(res, 409, { message: "Already applied to this job" });
        return;
      }

      const application = await Application.create({
        jobId: job._id,
        job: job.title,
        name: body.name,
        studentId: body.studentId,
        status: "Pending"
      });

      sendJson(res, 201, {
        id: application._id.toString(),
        ...application.toObject(),
        jobId: application.jobId.toString()
      });
      return;
    }

    if (req.method === "PATCH" && pathname.startsWith("/api/applications/")) {
      const applicationId = pathname.split("/").pop();
      const body = await parseBody(req);
      const application = await Application.findByIdAndUpdate(
        applicationId,
        { status: body.status },
        { new: true, runValidators: true }
      );

      if (!application) {
        sendJson(res, 404, { message: "Application not found" });
        return;
      }

      sendJson(res, 200, {
        id: application._id.toString(),
        ...application.toObject(),
        jobId: application.jobId.toString()
      });
      return;
    }

    if (req.method === "GET" && pathname === "/api/work-hours") {
      const studentId = url.searchParams.get("studentId");
      const filter = studentId ? { studentId } : {};
      const workHours = await WorkHour.find(filter).sort({ createdAt: -1 }).lean();
      sendJson(res, 200, workHours.map((entry) => ({ id: entry._id.toString(), ...entry })));
      return;
    }

    if (req.method === "POST" && pathname === "/api/work-hours") {
      const body = await parseBody(req);
      const workHour = await WorkHour.create({
        studentId: body.studentId,
        student: body.student,
        job: body.job,
        date: body.date,
        hours: Number(body.hours)
      });

      sendJson(res, 201, mapDocument(workHour));
      return;
    }

    if (req.method === "GET" && pathname === "/api/feedback") {
      const studentId = url.searchParams.get("studentId");
      const filter = studentId ? { studentId } : {};
      const feedback = await Feedback.find(filter).sort({ createdAt: -1 }).lean();
      sendJson(res, 200, feedback.map((entry) => ({ id: entry._id.toString(), ...entry })));
      return;
    }

    if (req.method === "POST" && pathname === "/api/feedback") {
      const body = await parseBody(req);
      const feedback = await Feedback.create({
        studentId: body.studentId,
        student: body.student,
        message: body.message
      });

      sendJson(res, 201, mapDocument(feedback));
      return;
    }

    sendJson(res, 404, { message: "Not found" });
  } catch (error) {
    sendJson(res, 500, {
      message: "Server error",
      error: error.message
    });
  }
});

async function startServer() {
  try {
    await mongoose.connect(MONGODB_URI);
    await seedDatabase();

    server.listen(PORT, () => {
      console.log(`Backend listening on http://localhost:${PORT}`);
      console.log(`MongoDB connected: ${MONGODB_URI}`);
    });
  } catch (error) {
    console.error("Failed to start backend:", error.message);
    process.exit(1);
  }
}

startServer();
