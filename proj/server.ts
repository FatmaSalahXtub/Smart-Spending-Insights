import express from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

let aiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "200kb" }));
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

// ---------- Sessions (signed tokens) ----------
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
if (!process.env.SESSION_SECRET) {
  console.warn("[security] SESSION_SECRET is not set: users will be logged out at every server restart. Set it in your hosting environment.");
}
const SESSION_DAYS = 30;
function signToken(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ u: userId, e: Date.now() + SESSION_DAYS * 86400000 })).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  return payload + "." + sig;
}
function verifyToken(token: string): string | null {
  const [payload, sig] = String(token || "").split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data || typeof data.u !== "string" || typeof data.e !== "number" || data.e < Date.now()) return null;
    return data.u;
  } catch {
    return null;
  }
}

// ---------- Simple in-memory rate limiter ----------
const hits = new Map<string, { n: number; reset: number }>();
function limited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    return false;
  }
  h.n += 1;
  return h.n > max;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
}, 600000).unref();

// Ensure database folder exists
const dbDir = process.env.DATA_DIR || path.join(process.cwd(), "database");
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const dbFilePath = path.join(dbDir, "expenses.json");

interface User {
  user_id: string;
  name: string;
  email: string;
  password_hash: string;
  created_at: string;
  currency: string;
  default_category: string;
  theme: "dark" | "light";
  budget_rollover_enabled?: boolean;
}

interface Expense {
  expense_id: string;
  user_id: string;
  amount: number;
  category: string;
  date: string;
  description: string;
  payment_method: string;
  created_at: string;
}

interface CategoryLimit {
  limit_id: string;
  user_id: string;
  category: string;
  limit_amount: number;
  created_at: string;
}

interface RecurringExpense {
  recurring_id: string;
  user_id: string;
  name: string;
  amount: number;
  category: string;
  frequency: "daily" | "weekly" | "monthly";
  start_date: string;
  payment_method: string;
  created_at: string;
}

interface Budget {
  budget_id: string;
  user_id: string;
  month: string; // YYYY-MM
  amount: number;
  created_at: string;
}

interface SavingsGoal {
  goal_id: string;
  user_id: string;
  goal_name: string;
  target_amount: number;
  saved_amount: number;
  target_date: string;
  created_at: string;
}

interface Notification {
  notification_id: string;
  user_id: string;
  message: string;
  type: "warning" | "alert" | "info" | "success";
  is_read: boolean;
  created_at: string;
}

interface DatabaseSchema {
  users: User[];
  expenses: Expense[];
  budgets: Budget[];
  category_limits: CategoryLimit[];
  recurring_expenses: RecurringExpense[];
  savings_goals: SavingsGoal[];
  notifications: Notification[];
}

// ---------- Storage ----------
// All data lives in memory (fast). Every change is saved right after, either to PostgreSQL
// (when DATABASE_URL is set: production) or to a JSON file (local development).
const DATABASE_URL = process.env.DATABASE_URL || "";
const COLLECTIONS = ["expenses", "budgets", "category_limits", "recurring_expenses", "savings_goals", "notifications"] as const;
let pool: any = null;
const persisted = new Map<string, string>(); // user_id -> last JSON saved to the database
let MASTER: DatabaseSchema = emptyDB();
let pendingSave = false;
let saveTimer: NodeJS.Timeout | null = null;
let flushPromise: Promise<void> | null = null;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function emptyDB(): DatabaseSchema {
  return { users: [], expenses: [], budgets: [], category_limits: [], recurring_expenses: [], savings_goals: [], notifications: [] };
}

function normalizeDB(parsed: any): DatabaseSchema {
  const db = emptyDB();
  for (const k of ["users", ...COLLECTIONS] as const) {
    if (parsed && Array.isArray(parsed[k])) (db as any)[k] = parsed[k];
  }
  return db;
}

function loadDB(): DatabaseSchema {
  return MASTER;
}

function saveDB(_db: DatabaseSchema) {
  pendingSave = true;
  if (!saveTimer) {
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void runFlush();
    }, 250);
  }
}

function buildDocs(): Map<string, { email: string; profile: string; data: string; json: string }> {
  const group = (arr: any[]) => {
    const m = new Map<string, any[]>();
    for (const r of arr) {
      let a = m.get(r.user_id);
      if (!a) m.set(r.user_id, (a = []));
      a.push(r);
    }
    return m;
  };
  const groups: Record<string, Map<string, any[]>> = {};
  for (const k of COLLECTIONS) groups[k] = group((MASTER as any)[k]);
  const out = new Map<string, { email: string; profile: string; data: string; json: string }>();
  for (const u of MASTER.users) {
    const data: Record<string, any[]> = {};
    for (const k of COLLECTIONS) data[k] = groups[k].get(u.user_id) || [];
    // JSON text cannot carry NUL characters into PostgreSQL
    const profile = JSON.stringify(u).replace(/\\u0000/g, "");
    const dataJson = JSON.stringify(data).replace(/\\u0000/g, "");
    out.set(u.user_id, { email: u.email.toLowerCase(), profile, data: dataJson, json: profile + "|" + dataJson });
  }
  return out;
}

async function persistOnce() {
  if (!pool) {
    const tmp = dbFilePath + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(MASTER));
    fs.renameSync(tmp, dbFilePath);
    return;
  }
  const docs = buildDocs();
  for (const [id, d] of docs) {
    if (persisted.get(id) === d.json) continue;
    await pool.query(
      "INSERT INTO accounts (user_id, email, profile, data, updated_at) VALUES ($1, $2, $3::jsonb, $4::jsonb, now()) " +
        "ON CONFLICT (user_id) DO UPDATE SET email = EXCLUDED.email, profile = EXCLUDED.profile, data = EXCLUDED.data, updated_at = now()",
      [id, d.email, d.profile, d.data]
    );
    persisted.set(id, d.json);
  }
  for (const id of [...persisted.keys()]) {
    if (!docs.has(id)) {
      await pool.query("DELETE FROM accounts WHERE user_id = $1", [id]);
      persisted.delete(id);
    }
  }
}

function runFlush(): Promise<void> {
  if (!flushPromise) {
    flushPromise = (async () => {
      let delay = 0;
      while (pendingSave) {
        pendingSave = false;
        try {
          await persistOnce();
          delay = 0;
        } catch (e: any) {
          pendingSave = true; // try again, nothing is lost: the data is still in memory
          delay = Math.min(30000, delay ? delay * 2 : 1000);
          console.error("[storage] save failed, retrying in " + delay / 1000 + "s:", e?.message || e);
          await sleep(delay);
        }
      }
    })().finally(() => {
      flushPromise = null;
    });
  }
  return flushPromise;
}

async function flushNow() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  pendingSave = true;
  await runFlush();
}

async function openPool(): Promise<any> {
  const pg: any = await import("pg");
  const Pool = pg.Pool || pg.default?.Pool;
  const local = /localhost|127\.0\.0\.1/.test(DATABASE_URL);
  const p = new Pool({
    connectionString: DATABASE_URL,
    ssl: local ? false : { rejectUnauthorized: false },
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 20000,
  });
  p.on("error", (e: any) => console.error("[storage] idle connection error:", e?.message || e));
  return p;
}

async function initStorage() {
  const fromFile = (): DatabaseSchema | null => {
    try {
      if (fs.existsSync(dbFilePath)) return normalizeDB(JSON.parse(fs.readFileSync(dbFilePath, "utf-8")));
    } catch (e) {
      console.error("[storage] cannot read " + dbFilePath, e);
    }
    return null;
  };

  if (!DATABASE_URL) {
    MASTER = fromFile() || emptyDB();
    console.log(`[storage] JSON file ${dbFilePath} (${MASTER.users.length} users). Set DATABASE_URL to use PostgreSQL.`);
    return;
  }

  pool = await openPool();
  let lastErr: any = null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      await pool.query(
        "CREATE TABLE IF NOT EXISTS accounts (" +
          "user_id text PRIMARY KEY, email text UNIQUE NOT NULL, profile jsonb NOT NULL, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())"
      );
      lastErr = null;
      break;
    } catch (e: any) {
      lastErr = e;
      console.warn(`[storage] database not reachable (attempt ${attempt}/5): ${e?.message || e}`);
      await sleep(2000 * attempt);
    }
  }
  if (lastErr) throw lastErr;

  const { rows } = await pool.query("SELECT user_id, profile, data FROM accounts");
  const db = emptyDB();
  for (const r of rows) {
    db.users.push(r.profile);
    const d = r.data || {};
    for (const k of COLLECTIONS) if (Array.isArray(d[k])) for (const x of d[k]) (db as any)[k].push(x);
  }

  if (rows.length > 0) {
    MASTER = db;
    for (const [id, d] of buildDocs()) persisted.set(id, d.json);
    console.log(`[storage] PostgreSQL connected, ${rows.length} accounts loaded.`);
  } else {
    const legacy = fromFile();
    if (legacy && legacy.users.length > 0) {
      MASTER = legacy;
      console.log(`[storage] PostgreSQL is empty: importing ${legacy.users.length} accounts from the local JSON file.`);
      saveDB(MASTER);
    } else {
      MASTER = db;
      console.log("[storage] PostgreSQL connected (empty database).");
    }
  }
}
// ---------- end storage ----------

const DATE_RE = /^\d{4}-\d{2}-\d{2}/;
function cleanAmount(v: any): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= 1e12 ? n : null;
}
function cleanText(v: any, max: number): string {
  return String(v ?? "").trim().slice(0, max);
}

// Demo data generator helper
function generateDemoDataForUser(userId: string) {
  const db = loadDB();

  // Remove existing user data
  db.expenses = db.expenses.filter((e) => e.user_id !== userId);
  db.budgets = db.budgets.filter((b) => b.user_id !== userId);
  db.category_limits = db.category_limits.filter((c) => c.user_id !== userId);
  db.recurring_expenses = db.recurring_expenses.filter((r) => r.user_id !== userId);
  db.savings_goals = db.savings_goals.filter((g) => g.user_id !== userId);
  db.notifications = db.notifications.filter((n) => n.user_id !== userId);

  const now = new Date();
  const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthStr = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, "0")}`;

  // Monthly Budgets
  db.budgets.push({
    budget_id: "b_" + crypto.randomUUID() + "_1",
    user_id: userId,
    month: currentMonthStr,
    amount: 15000, // ₹15,000
    created_at: new Date().toISOString(),
  });

  db.budgets.push({
    budget_id: "b_" + crypto.randomUUID() + "_2",
    user_id: userId,
    month: prevMonthStr,
    amount: 15000,
    created_at: new Date().toISOString(),
  });

  // Category Limits
  db.category_limits.push(
    {
      limit_id: "cl_" + crypto.randomUUID() + "_1",
      user_id: userId,
      category: "Food",
      limit_amount: 5000,
      created_at: new Date().toISOString(),
    },
    {
      limit_id: "cl_" + crypto.randomUUID() + "_2",
      user_id: userId,
      category: "Education",
      limit_amount: 3000,
      created_at: new Date().toISOString(),
    },
    {
      limit_id: "cl_" + crypto.randomUUID() + "_3",
      user_id: userId,
      category: "Entertainment",
      limit_amount: 2000,
      created_at: new Date().toISOString(),
    }
  );

  // Recurring Expenses
  db.recurring_expenses.push(
    {
      recurring_id: "rec_" + crypto.randomUUID() + "_1",
      user_id: userId,
      name: "Shared Flat Rent",
      amount: 4500,
      category: "Personal",
      frequency: "monthly",
      start_date: `${currentMonthStr}-01`,
      payment_method: "Bank Transfer",
      created_at: new Date().toISOString(),
    },
    {
      recurring_id: "rec_" + crypto.randomUUID() + "_2",
      user_id: userId,
      name: "Ooredoo Internet Recharge",
      amount: 299,
      category: "Mobile/Internet",
      frequency: "monthly",
      start_date: `${currentMonthStr}-05`,
      payment_method: "D17",
      created_at: new Date().toISOString(),
    }
  );

  // Sample expenses
  const sampleExpenses = [
    { amount: 180, category: "Food", desc: "Lunch Out", pay: "D17", offsetDays: 0 },
    { amount: 45, category: "Food", desc: "Coffee & Croissant", pay: "Cash", offsetDays: 0 },
    { amount: 850, category: "Education", desc: "Textbook", pay: "Debit Card", offsetDays: 1 },
    { amount: 120, category: "Transportation", desc: "Louage Ticket", pay: "D17", offsetDays: 2 },
    { amount: 4500, category: "Personal", desc: "Monthly Rent", pay: "Bank Transfer", offsetDays: 3 },
    { amount: 299, category: "Mobile/Internet", desc: "Ooredoo Mobile Data Recharge", pay: "D17", offsetDays: 4 },
    { amount: 350, category: "Entertainment", desc: "Movie Night with Friends", pay: "Flouci", offsetDays: 5 },
    { amount: 1200, category: "Shopping", desc: "New Sneakers", pay: "Flouci", offsetDays: 6 },
    { amount: 250, category: "Food", desc: "Weekend Pizza Delivery", pay: "D17", offsetDays: 7 },
    { amount: 150, category: "Education", desc: "Lab Notebook & Stationery", pay: "Cash", offsetDays: 8 },
    { amount: 60, category: "Transportation", desc: "Taxi Fare", pay: "Cash", offsetDays: 9 },
    { amount: 500, category: "Personal", desc: "Haircut & Grooming", pay: "D17", offsetDays: 10 },
    // Previous month expenses for comparison
    { amount: 220, category: "Food", desc: "Dinner at Café", pay: "D17", offsetDays: 32 },
    { amount: 4500, category: "Personal", desc: "Shared Flat Rent", pay: "Bank Transfer", offsetDays: 35 },
    { amount: 1500, category: "Education", desc: "Reference Books", pay: "Debit Card", offsetDays: 38 },
    { amount: 600, category: "Entertainment", desc: "Festival Concert Ticket", pay: "D17", offsetDays: 40 },
  ];

  sampleExpenses.forEach((item, idx) => {
    const expDate = new Date();
    expDate.setDate(expDate.getDate() - item.offsetDays);
    const dateStr = expDate.toISOString().split("T")[0];

    db.expenses.push({
      expense_id: `e_${crypto.randomUUID()}`,
      user_id: userId,
      amount: item.amount,
      category: item.category,
      date: dateStr,
      description: item.desc,
      payment_method: item.pay,
      created_at: expDate.toISOString(),
    });
  });

  // Savings Goals
  db.savings_goals.push({
    goal_id: "g_" + crypto.randomUUID() + "_1",
    user_id: userId,
    goal_name: "New Laptop for Coding",
    target_amount: 50000,
    saved_amount: 32500,
    target_date: "2026-11-30",
    created_at: new Date().toISOString(),
  });

  db.savings_goals.push({
    goal_id: "g_" + crypto.randomUUID() + "_2",
    user_id: userId,
    goal_name: "Summer Trip Fund",
    target_amount: 8000,
    saved_amount: 5200,
    target_date: "2026-09-15",
    created_at: new Date().toISOString(),
  });

  // Notifications
  db.notifications.push({
    notification_id: "n_" + crypto.randomUUID() + "_1",
    user_id: userId,
    message: "Welcome to Masroufi! Sample data loaded successfully.",
    type: "success",
    is_read: false,
    created_at: new Date().toISOString(),
  });

  db.notifications.push({
    notification_id: "n_" + crypto.randomUUID() + "_2",
    user_id: userId,
    message: "You have used 57% of your monthly budget. Keep it up!",
    type: "info",
    is_read: false,
    created_at: new Date().toISOString(),
  });

  db.notifications.push({
    notification_id: "n_" + crypto.randomUUID() + "_3",
    user_id: userId,
    message: "Savings Goal 'New Laptop for Coding' reached 65% progress!",
    type: "success",
    is_read: false,
    created_at: new Date().toISOString(),
  });

  saveDB(db);
}

function ensureDemoUserExists(): User {
  const db = loadDB();
  const demoEmail = "etudiant@masroufi.tn";
  let demoUser = db.users.find((u) => u.email.toLowerCase() === demoEmail.toLowerCase());

  if (!demoUser) {
    const salt = bcrypt.genSaltSync(10);
    const password_hash = bcrypt.hashSync("password123", salt);
    const userId = "user_demo_alex";

    demoUser = {
      user_id: userId,
      name: "Étudiant Tunisien",
      email: demoEmail.toLowerCase(),
      password_hash,
      created_at: new Date().toISOString(),
      currency: "TND",
      default_category: "Food",
      theme: "dark",
      budget_rollover_enabled: true,
    };

    db.users.push(demoUser);
    saveDB(db);
    generateDemoDataForUser(userId);
    console.log("Demo user initialized: etudiant@masroufi.tn");
    return demoUser;
  } else {
    // Ensure password123 is valid
    const isPasswordValid = bcrypt.compareSync("password123", demoUser.password_hash);
    if (!isPasswordValid) {
      demoUser.password_hash = bcrypt.hashSync("password123", bcrypt.genSaltSync(10));
      saveDB(db);
    }
    return demoUser;
  }
}

// API Routes

// Exchange Rate Service Cache & Fallbacks
let cachedRates: { rates: Record<string, number>; timestamp: number } | null = null;
const FALLBACK_INR_RATES: Record<string, number> = {
  INR: 1.0,
  TND: 0.0307,
  USD: 0.01042,
  EUR: 0.00904,
  GBP: 0.00774,
  CAD: 0.01451,
  AUD: 0.01462,
  JPY: 1.6171,
  SGD: 0.01327,
  CHF: 0.00854,
  AED: 0.03826,
  CNY: 0.07021,
  NZD: 0.01809,
};

// Lightweight health check (does not touch the database, so it never wakes it up)
app.get("/api/health", (_req, res) => res.json({ ok: true }));

// ---------- Authentication: every /api route except the public ones ----------
const PUBLIC_API = new Set(["/exchange-rates", "/auth/register", "/auth/login", "/health"]);
app.use("/api", (req, res, next) => {
  if (PUBLIC_API.has(req.path)) return next();
  const header = String(req.headers.authorization || "");
  const uid = header.startsWith("Bearer ") ? verifyToken(header.slice(7)) : null;
  if (!uid || !loadDB().users.some((u) => u.user_id === uid)) {
    return res.status(401).json({ error: "Session expired. Please log in again." });
  }
  (req as any).uid = uid;
  // The caller can only act as themselves
  if (req.body && typeof req.body === "object" && "user_id" in req.body) req.body.user_id = uid;
  next();
});
app.param("userId", (req, res, next, val) => {
  if (val !== (req as any).uid) return res.status(403).json({ error: "Forbidden" });
  next();
});
const OWNED: Record<string, [string, string]> = {
  expenseId: ["expenses", "expense_id"],
  limitId: ["category_limits", "limit_id"],
  recurringId: ["recurring_expenses", "recurring_id"],
  goalId: ["savings_goals", "goal_id"],
};
for (const [param, [col, key]] of Object.entries(OWNED)) {
  app.param(param, (req, res, next, val) => {
    const rec = ((loadDB() as any)[col] as any[]).find((r) => r[key] === val);
    if (rec && rec.user_id !== (req as any).uid) return res.status(403).json({ error: "Forbidden" });
    next();
  });
}
app.use("/api/ai", (req, res, next) => {
  if (limited("ai:" + (req as any).uid, 30, 60000)) return res.status(429).json({ error: "Too many requests. Please wait a moment." });
  next();
});

app.get("/api/exchange-rates", async (_req, res) => {
  const ONE_HOUR = 60 * 60 * 1000;
  const now = Date.now();

  if (cachedRates && now - cachedRates.timestamp < ONE_HOUR) {
    return res.json({
      base: "INR",
      rates: cachedRates.rates,
      source: "cached",
      timestamp: cachedRates.timestamp,
    });
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const apiRes = await fetch("https://open.er-api.com/v6/latest/INR", {
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (apiRes.ok) {
      const data = (await apiRes.json()) as any;
      if (data && data.rates) {
        const rates: Record<string, number> = { ...FALLBACK_INR_RATES, ...data.rates };
        cachedRates = { rates, timestamp: now };
        return res.json({
          base: "INR",
          rates,
          source: "live",
          timestamp: now,
        });
      }
    }
  } catch (err) {
    console.warn("Exchange rate external fetch failed, returning fallback rates:", err);
  }

  if (cachedRates) {
    return res.json({ base: "INR", rates: cachedRates.rates, source: "cached", timestamp: cachedRates.timestamp });
  }
  return res.json({
    base: "INR",
    rates: FALLBACK_INR_RATES,
    source: "fallback",
    timestamp: now,
  });
});

// Register
app.post("/api/auth/register", async (req, res) => {
  if (limited("reg:" + req.ip, 20, 3600000)) return res.status(429).json({ error: "Too many attempts. Try again later." });
  const name = String(req.body?.name || "").trim().slice(0, 80);
  const email = String(req.body?.email || "").trim().toLowerCase().slice(0, 120);
  const password = String(req.body?.password || "");
  if (!name || !email || !password) {
    return res.status(400).json({ error: "All fields are required" });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Please enter a valid email address" });
  }
  if (password.length < 8 || password.length > 100) {
    return res.status(400).json({ error: "Password must be at least 8 characters" });
  }
  if (!/[A-Za-z\u0600-\u06FF]/.test(password) || !/\d/.test(password)) {
    return res.status(400).json({ error: "Password must contain letters and numbers" });
  }
  if (name.length < 2) {
    return res.status(400).json({ error: "Please enter your full name (at least 2 characters)" });
  }

  const db = loadDB();
  const existing = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (existing) {
    return res.status(400).json({ error: "An account with this email already exists" });
  }

  const salt = await bcrypt.genSalt(10);
  const password_hash = await bcrypt.hash(password, salt);
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    return res.status(400).json({ error: "An account with this email already exists" });
  }
  const userId = "user_" + crypto.randomUUID();

  const newUser: User = {
    user_id: userId,
    name,
    email: email.toLowerCase(),
    password_hash,
    created_at: new Date().toISOString(),
    currency: "TND",
    default_category: "Food",
    theme: "dark",
    budget_rollover_enabled: true,
  };

  db.users.push(newUser);
  saveDB(db);

  const { password_hash: _, ...safeUser } = newUser;
  res.json({ user: safeUser, token: signToken(userId) });
});

// Login
app.post("/api/auth/login", async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }
  if (limited("login:" + req.ip + ":" + email, 10, 15 * 60000)) {
    return res.status(429).json({ error: "Too many attempts. Try again in a few minutes." });
  }

  const db = loadDB();
  const user = db.users.find((u) => u.email.toLowerCase() === email);

  if (!user) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  const isMatch = await bcrypt.compare(password, user.password_hash);
  if (!isMatch) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  const { password_hash: _, ...safeUser } = user;
  res.json({ user: safeUser, token: signToken(user.user_id) });
});

// Get User Profile & Full App Data
app.get("/api/user/:userId/data", (req, res) => {
  const { userId } = req.params;
  const db = loadDB();
  const user = db.users.find((u) => u.user_id === userId);

  if (!user) {
    return res.status(404).json({ error: "User not found" });
  }

  const userExpenses = db.expenses.filter((e) => e.user_id === user.user_id);
  const userBudgets = db.budgets.filter((b) => b.user_id === user.user_id);
  const userCategoryLimits = db.category_limits.filter((c) => c.user_id === user.user_id);
  const userRecurringExpenses = db.recurring_expenses.filter((r) => r.user_id === user.user_id);
  const userGoals = db.savings_goals.filter((g) => g.user_id === user.user_id);
  const userNotifications = db.notifications.filter((n) => n.user_id === user.user_id);

  const { password_hash: _, ...safeUser } = user;

  res.json({
    user: safeUser,
    expenses: userExpenses,
    budgets: userBudgets,
    category_limits: userCategoryLimits,
    recurring_expenses: userRecurringExpenses,
    savings_goals: userGoals,
    notifications: userNotifications,
  });
});

// Add Expense
app.post("/api/expenses", (req, res) => {
  const { user_id, amount, category, date, description, payment_method } = req.body;

  if (!user_id || !cleanAmount(amount) || !category || !DATE_RE.test(String(date))) {
    return res.status(400).json({ error: "Invalid expense fields. Amount must be > 0." });
  }

  const db = loadDB();
  const newExpense: Expense = {
    expense_id: "exp_" + crypto.randomUUID(),
    user_id,
    amount: Number(amount),
    category: cleanText(category, 40),
    date: String(date).slice(0, 10),
    description: cleanText(description, 200),
    payment_method: cleanText(payment_method, 30) || "D17",
    created_at: new Date().toISOString(),
  };

  db.expenses.unshift(newExpense);

  // Check budget warnings
  const monthStr = date.substring(0, 7); // YYYY-MM
  const budget = db.budgets.find((b) => b.user_id === user_id && b.month === monthStr);
  
  if (budget) {
    const monthExpenses = db.expenses.filter((e) => e.user_id === user_id && e.date.startsWith(monthStr));
    const totalSpent = monthExpenses.reduce((sum, e) => sum + e.amount, 0);
    const usagePercent = (totalSpent / budget.amount) * 100;

    if (usagePercent >= 100) {
      db.notifications.unshift({
        notification_id: "notif_" + crypto.randomUUID(),
        user_id,
        message: `🚨 ALERT: You have exceeded your ${monthStr} budget!`,
        type: "alert",
        is_read: false,
        created_at: new Date().toISOString(),
      });
    } else if (usagePercent >= 80) {
      db.notifications.unshift({
        notification_id: "notif_" + crypto.randomUUID(),
        user_id,
        message: `⚠️ WARNING: You have used ${usagePercent.toFixed(1)}% of your monthly budget.`,
        type: "warning",
        is_read: false,
        created_at: new Date().toISOString(),
      });
    }
  }

  saveDB(db);
  res.json({ expense: newExpense });
});

// Update Expense
app.put("/api/expenses/:expenseId", (req, res) => {
  const { expenseId } = req.params;
  const { amount, category, date, description, payment_method } = req.body;

  if (!cleanAmount(amount) || !category || !DATE_RE.test(String(date))) {
    return res.status(400).json({ error: "Invalid expense fields. Amount must be > 0." });
  }
  const db = loadDB();
  const index = db.expenses.findIndex((e) => e.expense_id === expenseId);
  if (index === -1) {
    return res.status(404).json({ error: "Expense not found" });
  }

  db.expenses[index] = {
    ...db.expenses[index],
    amount: Number(amount),
    category: cleanText(category, 40),
    date: String(date).slice(0, 10),
    description: cleanText(description, 200),
    payment_method: cleanText(payment_method, 30) || db.expenses[index].payment_method,
  };

  saveDB(db);
  res.json({ expense: db.expenses[index] });
});

// Delete Expense
app.delete("/api/expenses/:expenseId", (req, res) => {
  const { expenseId } = req.params;
  const db = loadDB();
  db.expenses = db.expenses.filter((e) => e.expense_id !== expenseId);
  saveDB(db);
  res.json({ success: true });
});

// Save / Update Budget
app.post("/api/budgets", (req, res) => {
  const { user_id, month, amount } = req.body;
  if (!user_id || !/^\d{4}-\d{2}$/.test(String(month)) || !cleanAmount(amount)) {
    return res.status(400).json({ error: "Valid user_id, month, and amount (> 0) required." });
  }

  const db = loadDB();
  const existingIdx = db.budgets.findIndex((b) => b.user_id === user_id && b.month === month);
  let savedBudget: Budget;

  if (existingIdx !== -1) {
    db.budgets[existingIdx].amount = Number(amount);
    savedBudget = db.budgets[existingIdx];
  } else {
    savedBudget = {
      budget_id: "b_" + crypto.randomUUID(),
      user_id,
      month,
      amount: Number(amount),
      created_at: new Date().toISOString(),
    };
    db.budgets.push(savedBudget);
  }

  saveDB(db);
  res.json({ success: true, budget: savedBudget });
});

// Category Limits CRUD
app.post("/api/category-limits", (req, res) => {
  const { user_id, category, limit_amount } = req.body;
  if (!user_id || !category || !cleanAmount(limit_amount)) {
    return res.status(400).json({ error: "Valid category and positive limit amount required." });
  }

  const db = loadDB();
  const existingIdx = db.category_limits.findIndex((c) => c.user_id === user_id && c.category === category);
  
  if (existingIdx !== -1) {
    db.category_limits[existingIdx].limit_amount = Number(limit_amount);
  } else {
    db.category_limits.push({
      limit_id: "cl_" + crypto.randomUUID(),
      user_id,
      category,
      limit_amount: Number(limit_amount),
      created_at: new Date().toISOString(),
    });
  }

  saveDB(db);
  const userLimits = db.category_limits.filter((c) => c.user_id === user_id);
  res.json({ success: true, category_limits: userLimits });
});

app.delete("/api/category-limits/:limitId", (req, res) => {
  const { limitId } = req.params;
  const db = loadDB();
  db.category_limits = db.category_limits.filter((c) => c.limit_id !== limitId);
  saveDB(db);
  res.json({ success: true });
});

// Recurring Expenses CRUD
app.post("/api/recurring-expenses", (req, res) => {
  const { user_id, name, amount, category, frequency, start_date, payment_method } = req.body;
  if (!user_id || !name || !cleanAmount(amount) || !category) {
    return res.status(400).json({ error: "Name, category, and positive amount required." });
  }

  const db = loadDB();
  const newRec: RecurringExpense = {
    recurring_id: "rec_" + crypto.randomUUID(),
    user_id,
    name: cleanText(name, 80),
    amount: Number(amount),
    category: cleanText(category, 40),
    frequency: ["daily", "weekly", "monthly"].includes(frequency) ? frequency : "monthly",
    start_date: start_date || new Date().toISOString().split("T")[0],
    payment_method: payment_method || "D17",
    created_at: new Date().toISOString(),
  };

  db.recurring_expenses.push(newRec);
  saveDB(db);
  res.json({ success: true, recurring: newRec });
});

app.put("/api/recurring-expenses/:recurringId", (req, res) => {
  const { recurringId } = req.params;
  const { name, amount, category, frequency, start_date, payment_method } = req.body;

  const db = loadDB();
  const idx = db.recurring_expenses.findIndex((r) => r.recurring_id === recurringId);
  if (idx === -1) {
    return res.status(404).json({ error: "Recurring expense not found" });
  }

  db.recurring_expenses[idx] = {
    ...db.recurring_expenses[idx],
    name: name ?? db.recurring_expenses[idx].name,
    amount: amount !== undefined ? Number(amount) : db.recurring_expenses[idx].amount,
    category: category ?? db.recurring_expenses[idx].category,
    frequency: frequency ?? db.recurring_expenses[idx].frequency,
    start_date: start_date ?? db.recurring_expenses[idx].start_date,
    payment_method: payment_method ?? db.recurring_expenses[idx].payment_method,
  };

  saveDB(db);
  res.json({ success: true, recurring: db.recurring_expenses[idx] });
});

app.delete("/api/recurring-expenses/:recurringId", (req, res) => {
  const { recurringId } = req.params;
  const db = loadDB();
  db.recurring_expenses = db.recurring_expenses.filter((r) => r.recurring_id !== recurringId);
  saveDB(db);
  res.json({ success: true });
});

// Savings Goals CRUD
app.post("/api/savings-goals", (req, res) => {
  const { user_id, goal_name, target_amount, saved_amount, target_date } = req.body;
  if (!user_id || !goal_name || !cleanAmount(target_amount)) {
    return res.status(400).json({ error: "Goal name and positive target amount required." });
  }

  const db = loadDB();
  const newGoal: SavingsGoal = {
    goal_id: "goal_" + crypto.randomUUID(),
    user_id,
    goal_name: cleanText(goal_name, 80),
    target_amount: Number(target_amount),
    saved_amount: Math.max(0, Number(saved_amount) || 0),
    target_date: cleanText(target_date, 20),
    created_at: new Date().toISOString(),
  };

  db.savings_goals.push(newGoal);
  saveDB(db);
  res.json({ goal: newGoal });
});

app.put("/api/savings-goals/:goalId", (req, res) => {
  const { goalId } = req.params;
  const { goal_name, target_amount, saved_amount, target_date } = req.body;

  const db = loadDB();
  const idx = db.savings_goals.findIndex((g) => g.goal_id === goalId);
  if (idx === -1) {
    return res.status(404).json({ error: "Goal not found" });
  }

  db.savings_goals[idx] = {
    ...db.savings_goals[idx],
    goal_name: goal_name !== undefined ? cleanText(goal_name, 80) || db.savings_goals[idx].goal_name : db.savings_goals[idx].goal_name,
    target_amount: cleanAmount(target_amount) ?? db.savings_goals[idx].target_amount,
    saved_amount:
      Number.isFinite(Number(saved_amount)) && saved_amount !== null && saved_amount !== "" && Number(saved_amount) >= 0
        ? Number(saved_amount)
        : db.savings_goals[idx].saved_amount,
    target_date: target_date !== undefined ? cleanText(target_date, 20) : db.savings_goals[idx].target_date,
  };

  saveDB(db);
  res.json({ goal: db.savings_goals[idx] });
});

app.delete("/api/savings-goals/:goalId", (req, res) => {
  const { goalId } = req.params;
  const db = loadDB();
  db.savings_goals = db.savings_goals.filter((g) => g.goal_id !== goalId);
  saveDB(db);
  res.json({ success: true });
});

// Read Notification / Mark All Read
app.put("/api/notifications/read", (req, res) => {
  const { user_id, notification_id } = req.body;
  const db = loadDB();

  if (notification_id) {
    const idx = db.notifications.findIndex((n) => n.notification_id === notification_id);
    if (idx !== -1 && db.notifications[idx].user_id === (req as any).uid) db.notifications[idx].is_read = true;
  } else if (user_id) {
    db.notifications.forEach((n) => {
      if (n.user_id === user_id) n.is_read = true;
    });
  }

  saveDB(db);
  res.json({ success: true });
});

// Update Profile & Settings
app.put("/api/user/:userId/settings", async (req, res) => {
  const { userId } = req.params;
  const { name, email, currency, default_category, theme, budget_rollover_enabled, new_password } = req.body;

  const db = loadDB();
  const user = db.users.find((u) => u.user_id === userId);
  if (!user) {
    return res.status(404).json({ error: "User not found" });
  }

  // 1) validate everything first, 2) then apply (data is shared in memory: never half-apply a change)
  let newEmail: string | undefined;
  if (email) {
    newEmail = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) return res.status(400).json({ error: "Please enter a valid email address" });
    if (db.users.some((u) => u.user_id !== userId && u.email.toLowerCase() === newEmail)) {
      return res.status(400).json({ error: "An account with this email already exists" });
    }
  }
  let newHash: string | undefined;
  if (new_password && String(new_password).trim().length > 0) {
    const pw = String(new_password);
    if (pw.length < 8 || pw.length > 100) return res.status(400).json({ error: "Password must be at least 8 characters" });
    if (!/[A-Za-z\u0600-\u06FF]/.test(pw) || !/\d/.test(pw)) return res.status(400).json({ error: "Password must contain letters and numbers" });
    newHash = await bcrypt.hash(pw, await bcrypt.genSalt(10));
  }
  if (newEmail && db.users.some((u) => u.user_id !== userId && u.email.toLowerCase() === newEmail)) {
    return res.status(400).json({ error: "An account with this email already exists" });
  }
  if (newEmail) user.email = newEmail;
  if (name) user.name = cleanText(name, 80) || user.name;
  if (currency) user.currency = cleanText(currency, 10);
  if (default_category) user.default_category = cleanText(default_category, 40);
  if (theme === "dark" || theme === "light") user.theme = theme;
  if (budget_rollover_enabled !== undefined) user.budget_rollover_enabled = !!budget_rollover_enabled;
  if (newHash) user.password_hash = newHash;

  saveDB(db);
  const { password_hash: _, ...safeUser } = user;
  res.json({ user: safeUser });
});

// Populate Demo Data
app.post("/api/user/:userId/demo-data", (req, res) => {
  const { userId } = req.params;
  generateDemoDataForUser(userId);
  res.json({ success: true });
});

// Reset User Expenses
app.post("/api/user/:userId/reset", (req, res) => {
  const { userId } = req.params;
  const db = loadDB();

  db.expenses = db.expenses.filter((e) => e.user_id !== userId);
  db.budgets = db.budgets.filter((b) => b.user_id !== userId);
  db.category_limits = db.category_limits.filter((c) => c.user_id !== userId);
  db.recurring_expenses = db.recurring_expenses.filter((r) => r.user_id !== userId);
  db.savings_goals = db.savings_goals.filter((g) => g.user_id !== userId);
  db.notifications = db.notifications.filter((n) => n.user_id !== userId);

  saveDB(db);
  res.json({ success: true });
});

// Delete User Account
app.delete("/api/user/:userId", (req, res) => {
  const { userId } = req.params;
  const db = loadDB();

  db.users = db.users.filter((u) => u.user_id !== userId);
  db.expenses = db.expenses.filter((e) => e.user_id !== userId);
  db.budgets = db.budgets.filter((b) => b.user_id !== userId);
  db.category_limits = db.category_limits.filter((c) => c.user_id !== userId);
  db.recurring_expenses = db.recurring_expenses.filter((r) => r.user_id !== userId);
  db.savings_goals = db.savings_goals.filter((g) => g.user_id !== userId);
  db.notifications = db.notifications.filter((n) => n.user_id !== userId);

  saveDB(db);
  res.json({ success: true });
});

// Heuristic fallback for category suggestion
function ruleBasedCategorySuggestion(text: string): { category: string; confidence: number; reason: string } {
  const lower = text.toLowerCase();

  // Food
  if (/\b(food|lunch|dinner|breakfast|snack|snacks|canteen|mess|cafe|coffee|tea|chai|pizza|burger|swiggy|zomato|starbucks|mcdonald|kfc|subway|domino|bakery|grocer|groceries|restaurant|dosa|biryani|eat|meal|supermarket|ice cream|shawarma|chole)\b/i.test(lower)) {
    return { category: "Food", confidence: 0.9, reason: "Matched dining, mess, cafe, or food keywords" };
  }

  // Transportation
  if (/\b(uber|ola|rapido|metro|bus|train|irctc|cab|taxi|auto|rickshaw|flight|indigo|air|petrol|diesel|fuel|gas|fare|ticket|transit|commute|toll|parking|scooter|bike)\b/i.test(lower)) {
    return { category: "Transportation", confidence: 0.9, reason: "Matched transit, ride-share, or commute keywords" };
  }

  // Education
  if (/\b(book|books|textbook|course|courses|udemy|coursera|tuition|exam|exams|college|university|school|stationery|pen|pencil|notebook|paper|library|lab|xerox|photocopy|print|printing|edx|class|fee|fees|semester)\b/i.test(lower)) {
    return { category: "Education", confidence: 0.9, reason: "Matched academic, tuition, or study materials" };
  }

  // Entertainment
  if (/\b(movie|movies|cinema|film|pvr|inox|theatre|netflix|spotify|disney|prime video|youtube|game|gaming|steam|playstation|xbox|concert|club|party|bowling|arcade|show)\b/i.test(lower)) {
    return { category: "Entertainment", confidence: 0.9, reason: "Matched movies, games, or entertainment" };
  }

  // Mobile/Internet
  if (/\b(recharge|jio|airtel|vi|vodafone|bsnl|broadband|wifi|internet|data|mobile data|cellular|fiber|telecom|phone bill)\b/i.test(lower)) {
    return { category: "Mobile/Internet", confidence: 0.9, reason: "Matched cellular, data, or internet recharge" };
  }

  // Shopping
  if (/\b(amazon|flipkart|myntra|zara|h&m|clothes|clothing|shirt|t-shirt|pants|jeans|shoes|sneakers|electronics|gadget|gadgets|mall|store|buy|purchase|dress|jacket|hoodie|watch)\b/i.test(lower)) {
    return { category: "Shopping", confidence: 0.85, reason: "Matched retail, electronics, or shopping" };
  }

  // Personal
  if (/\b(haircut|salon|barber|grooming|pharmacy|medicine|medicines|doctor|clinic|hospital|apollo|gym|fitness|rent|hostel|room|laundry|dry clean|soap|shampoo|skincare|dentist)\b/i.test(lower)) {
    return { category: "Personal", confidence: 0.85, reason: "Matched personal care, hostel rent, or health" };
  }

  return { category: "Other", confidence: 0.5, reason: "General transaction expense" };
}

// Fallback rule engine for Financial Health Insight
function ruleBasedFinancialHealth(data: any) {
  const {
    monthlyBudget = 15000,
    totalSpent = 0,
    remainingBudget = 15000,
    daysPassedInMonth = 15,
    daysInMonth = 30,
    topCategory,
    currency = "₹",
  } = data || {};

  const budgetPct = monthlyBudget > 0 ? (totalSpent / monthlyBudget) * 100 : 50;
  const timeProgressPct = daysInMonth > 0 ? (daysPassedInMonth / daysInMonth) * 100 : 50;
  const projectedMonthEnd = daysPassedInMonth > 0 ? (totalSpent / daysPassedInMonth) * daysInMonth : totalSpent;

  let status = "Healthy";
  let score = 88;
  let title = "Comfortable Spending Pace";
  let summary = `You have utilized ${budgetPct.toFixed(1)}% of your monthly budget across the first ${daysPassedInMonth} days of the month. Your daily expenditure pacing is well-calibrated.`;
  const keyObservations = [
    `Daily run-rate is ${currency}${Math.round(totalSpent / Math.max(1, daysPassedInMonth))}/day with ${currency}${Math.round(remainingBudget)} remaining.`,
  ];
  if (topCategory && topCategory.category) {
    keyObservations.push(`${topCategory.category} is your highest spending bucket (${topCategory.percentage?.toFixed(0) || 30}% of total outflows).`);
  } else {
    keyObservations.push("Expenses are evenly distributed across categories.");
  }
  const recommendations = [
    "Maintain your current daily pacing to safeguard a healthy surplus for savings goals.",
    "Review recurring subscriptions or daily food delivery to preserve flexible cash flow.",
  ];

  if (budgetPct >= 95 || remainingBudget <= 0) {
    status = "Critical";
    score = 35;
    title = "Budget Limit Exceeded";
    summary = `You have utilized almost all or more of your allocated budget for this month (${budgetPct.toFixed(1)}% spent). Tightening discretionary purchases is strongly advised.`;
    recommendations[0] = "Cap non-essential entertainment and retail purchases for the remainder of the month.";
  } else if (budgetPct > timeProgressPct + 15) {
    status = "Caution";
    score = 62;
    title = "Higher Than Projected Burn Rate";
    summary = `Your spending velocity (${budgetPct.toFixed(1)}%) is outpacing the calendar progression (${timeProgressPct.toFixed(0)}% through the month). Pacing at this rate projects a month-end total of ${currency}${Math.round(projectedMonthEnd)}.`;
    recommendations[0] = "Slow discretionary expenses over the next week to bring your pacing back to target.";
  } else if (budgetPct < timeProgressPct - 10) {
    status = "Healthy";
    score = 92;
    title = "Strong Financial Discipline";
    summary = `Outstanding pace! You've only spent ${budgetPct.toFixed(1)}% of your budget while ${timeProgressPct.toFixed(0)}% of the month has passed. You are projected to finish with a solid buffer.`;
    recommendations[0] = "Consider allocating part of your expected surplus into an emergency fund or savings goal.";
  } else {
    status = "Good";
    score = 78;
    title = "Balanced Budget Trajectory";
    summary = `Your spending tracks closely with your monthly plan (${budgetPct.toFixed(1)}% used, ${timeProgressPct.toFixed(0)}% elapsed). Keep your current rhythm.`;
  }

  return {
    status,
    score,
    title,
    summary,
    keyObservations,
    recommendations,
    source: "rule_fallback",
    generatedAt: new Date().toISOString(),
  };
}

// Resilient AI generation with multi-model fallback for transient 503 high demand or capacity limits
const CANDIDATE_GEMINI_MODELS = ["gemini-3.8-flash", "gemini-flash-latest", "gemini-3.1-flash-lite"];

async function generateGeminiContentWithFallback(
  ai: any,
  options: {
    prompt: string;
    responseSchema?: any;
    temperature?: number;
  }
): Promise<string | null> {
  for (const model of CANDIDATE_GEMINI_MODELS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: options.prompt,
          config: {
            responseMimeType: "application/json",
            responseSchema: options.responseSchema,
            temperature: options.temperature ?? 0.2,
          },
        });
        if (response && response.text) {
          return response.text;
        }
      } catch (err: any) {
        const msg = String(err?.message || err || "");
        const isTransient =
          msg.includes("503") ||
          msg.includes("429") ||
          msg.includes("high demand") ||
          msg.includes("UNAVAILABLE") ||
          msg.includes("RESOURCE_EXHAUSTED") ||
          msg.includes("overloaded");

        if (isTransient && attempt === 1) {
          // Brief pause for temporary spike to clear
          await new Promise((r) => setTimeout(r, 600));
          continue;
        }
        // Move on to next candidate model
        break;
      }
    }
  }
  return null;
}

// AI Category Suggestion using Gemini API
app.post("/api/ai/suggest-category", async (req, res) => {
  const { text, merchant, description } = req.body;
  const langName = ({ ar: "Arabic", fr: "French", en: "English" } as Record<string, string>)[String(req.body?.lang)] || "English";
  const inputStr = [merchant, description, text].filter(Boolean).join(" - ").trim();

  if (!inputStr) {
    return res.json({
      category: "Food",
      confidence: 0,
      reason: "No merchant or description provided",
      source: "rule_fallback",
    });
  }

  const ai = getGeminiClient();
  if (ai) {
    try {
      const prompt = `You are an expense categorization assistant for a personal expense tracker.
Categorize this transaction into ONE of these exact categories:
- Food: restaurants, university restaurant, cafe, bakery, coffee, sandwiches, lablabi, groceries, Glovo, Jumia Food, Monoprix, Carrefour, Starbucks, McDonald's, KFC
- Transportation: bus, louage, light metro, SNCFT train, taxi, Bolt, Yassir, fuel, flight
- Education: tuition, college fees, books, textbooks, stationery, online courses (Udemy, Coursera), exams, lab equipment
- Shopping: clothing, shoes, fashion, electronics, gadgets, Jumia, Tunisianet, Mytek, Zara, accessories
- Entertainment: movies, cinema, concerts, Netflix, Spotify, streaming, gaming, outings, party
- Personal: university residence or shared flat rent, haircut, grooming, gym, pharmacy, medical, laundry, personal care
- Mobile/Internet: phone recharge, cellular data, WiFi, broadband, Ooredoo, Orange, Tunisie Telecom
- Other: miscellaneous expenses not fitting the above

Merchant / Transaction: "${inputStr}"

Output JSON with:
- category: strictly one of ["Food", "Transportation", "Education", "Shopping", "Entertainment", "Personal", "Mobile/Internet", "Other"]
- confidence: number between 0.0 and 1.0
- reason: concise explanation (under 10 words) why this category fits, written in ${langName}`;

      const responseText = await generateGeminiContentWithFallback(ai, {
        prompt,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            category: {
              type: Type.STRING,
              enum: [
                "Food",
                "Transportation",
                "Education",
                "Shopping",
                "Entertainment",
                "Personal",
                "Mobile/Internet",
                "Other",
              ],
              description: "The most fitting category",
            },
            confidence: {
              type: Type.NUMBER,
              description: "Confidence from 0 to 1",
            },
            reason: {
              type: Type.STRING,
              description: "Short reason for category",
            },
          },
          required: ["category", "confidence", "reason"],
        },
      });

      if (responseText) {
        const parsed = JSON.parse(responseText.trim());
        if (parsed && parsed.category) {
          return res.json({
            category: parsed.category,
            confidence: parsed.confidence ?? 0.95,
            reason: parsed.reason ?? "Identified by Gemini AI",
            source: "gemini",
          });
        }
      }
    } catch {
      // Graceful fallback to rule heuristic on any parse or unexpected failure
    }
  }

  // Fallback heuristic if Gemini API key is unset or unavailable
  const fallback = ruleBasedCategorySuggestion(inputStr);
  return res.json({
    ...fallback,
    source: "rule_fallback",
  });
});

// AI Financial Health Insight using Gemini API
app.post("/api/ai/financial-health-insight", async (req, res) => {
  const data = req.body || {};
  const langName = ({ ar: "Arabic", fr: "French", en: "English" } as Record<string, string>)[String(data.lang)] || "English";
  const {
    currency = "₹",
    month = new Date().toISOString().substring(0, 7),
    totalSpent = 0,
    monthlyBudget = 15000,
    remainingBudget = 15000,
    budgetUtilizationPct = 0,
    daysPassedInMonth = 15,
    daysInMonth = 30,
    dailyRunRate = 0,
    projectedMonthEndSpent = 0,
    categoryBreakdown = [],
    topCategory = null,
    previousMonthSpent,
    transactionCount = 0,
  } = data;

  const ai = getGeminiClient();
  if (ai) {
    try {
      const topCategoryStr = topCategory
        ? `${topCategory.category} (${currency}${topCategory.amount}, ${topCategory.percentage?.toFixed(0) || 0}%)`
        : "None";

      const breakdownStr = Array.isArray(categoryBreakdown) && categoryBreakdown.length > 0
        ? categoryBreakdown
            .map((c: any) => `${c.category}: ${currency}${c.amount} (${c.percentage?.toFixed(0) || 0}%)`)
            .join(", ")
        : "No category transactions yet";

      const prompt = `You are a supportive, insightful personal finance coach.
Analyze this person's monthly spending patterns and budget status:
- Currency: ${currency}
- Current Month: ${month}
- Total Spent So Far: ${currency}${totalSpent}
- Total Monthly Budget: ${currency}${monthlyBudget}
- Remaining Budget: ${currency}${remainingBudget} (${budgetUtilizationPct.toFixed(1)}% of budget used)
- Days Elapsed in Month: ${daysPassedInMonth} out of ${daysInMonth} days (${((daysPassedInMonth / Math.max(1, daysInMonth)) * 100).toFixed(0)}% through the month)
- Daily Run Rate: ${currency}${dailyRunRate}/day
- Projected Month-End Total: ${currency}${projectedMonthEndSpent}
- Top Spending Category: ${topCategoryStr}
- Category Breakdown: ${breakdownStr}
- Previous Month Spent: ${previousMonthSpent != null ? `${currency}${previousMonthSpent}` : "No previous month data"}
- Total Transactions: ${transactionCount}

Generate a concise, motivating "Financial Health Insight" tailored for a person managing a personal budget.
Rules:
- status: strictly one of ["Healthy", "Good", "Caution", "Critical"]
- score: integer 0-100 indicating financial health this month
- title: punchy 3-5 word headline (e.g., "Pacing Under Budget", "High Weekend Dining", "On Track for Monthly Savings")
- summary: concise 2-sentence assessment of their current spending pattern and pacing
- keyObservations: exactly 2 concise, specific bullet points highlighting noteworthy patterns (e.g. food proportion, run rate vs target)
- recommendations: exactly 2 realistic, practical money-saving tips for everyday life in Tunisia (e.g. cooking at home, public transport passes, subscription audits)
- Write title, summary, keyObservations and recommendations in ${langName}; keep status in English exactly as specified.`;

      const responseText = await generateGeminiContentWithFallback(ai, {
        prompt,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            status: {
              type: Type.STRING,
              enum: ["Healthy", "Good", "Caution", "Critical"],
              description: "Financial health status level",
            },
            score: {
              type: Type.INTEGER,
              description: "Health score from 0 to 100",
            },
            title: {
              type: Type.STRING,
              description: "Punchy 3-5 word headline",
            },
            summary: {
              type: Type.STRING,
              description: "Concise 2-sentence assessment of monthly spending",
            },
            keyObservations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "2 key pattern observations",
            },
            recommendations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "2 actionable money tips",
            },
          },
          required: [
            "status",
            "score",
            "title",
            "summary",
            "keyObservations",
            "recommendations",
          ],
        },
      });

      if (responseText) {
        const parsed = JSON.parse(responseText.trim());
        if (parsed && parsed.status && parsed.title && parsed.summary) {
          return res.json({
            status: parsed.status,
            score: typeof parsed.score === "number" ? parsed.score : 80,
            title: parsed.title,
            summary: parsed.summary,
            keyObservations: Array.isArray(parsed.keyObservations) ? parsed.keyObservations : [],
            recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
            source: "gemini",
            generatedAt: new Date().toISOString(),
          });
        }
      }
    } catch {
      // Graceful fallback to rule heuristic on any unexpected failure
    }
  }

  // Fallback heuristic if Gemini API key is missing or model is temporarily unavailable
  const fallback = ruleBasedFinancialHealth(data);
  return res.json(fallback);
});

// Start server function
async function startServer() {
  const isProd = process.env.NODE_ENV === "production" || /\.cjs$/.test(process.argv[1] || "");
  await initStorage();

  // Save pending changes before the server stops (deploys / restarts)
  const shutdown = (signal: string) => {
    console.log(`[server] ${signal} received, saving data…`);
    flushNow()
      .catch((e) => console.error("[storage] final save failed:", e))
      .finally(() => process.exit(0));
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  // Vite middleware for dev
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));
    // Hashed build files never change: cache them for a year. index.html is always re-checked.
    app.use("/assets", express.static(path.join(distPath, "assets"), { maxAge: "365d", immutable: true }));
    app.use(express.static(distPath, { maxAge: "1h", index: false }));
    app.get("*", (_req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Masroufi running on http://localhost:${PORT} (${isProd ? "production" : "development"})`);
  });
}

startServer().catch((e) => {
  console.error("[server] failed to start:", e);
  process.exit(1);
});
