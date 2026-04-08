require('dotenv').config();

const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const { fetchJobs, fetchJobDetail } = require('./scraper');
const { createTransporter, sendApplication, verifyConnection } = require('./mailer');
const { extractTextFromFile, generateCoverLetter } = require('./ai');

const app = express();
const PORT = process.env.PORT || 3000;

// ── Data directory for persistent config + uploads ──────────────────────────
const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const LOG_FILE = path.join(DATA_DIR, 'sent_log.json');

[DATA_DIR, UPLOADS_DIR].forEach((d) => {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
});

// ── Multer – file uploads ────────────────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, safe);
  },
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── Helpers ──────────────────────────────────────────────────────────────────
function loadConfig() {
  if (!fs.existsSync(CONFIG_FILE)) return {};
  try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); }
  catch { return {}; }
}

function saveConfig(cfg) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2));
}

function loadLog() {
  if (!fs.existsSync(LOG_FILE)) return [];
  try { return JSON.parse(fs.readFileSync(LOG_FILE, 'utf8')); }
  catch { return []; }
}

function appendLog(entry) {
  const log = loadLog();
  log.unshift({ ...entry, sentAt: new Date().toISOString() });
  fs.writeFileSync(LOG_FILE, JSON.stringify(log, null, 2));
}

// Boot: re-init transporter if config already saved
(function initFromSavedConfig() {
  const cfg = loadConfig();
  if (cfg.gmailUser && cfg.gmailAppPassword) {
    createTransporter(cfg.gmailUser, cfg.gmailAppPassword);
  }
})();

// ─────────────────────────────────────────────────────────────────────────────
// ROUTES
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/config – return current config (mask password)
app.get('/api/config', (req, res) => {
  const cfg = loadConfig();
  res.json({
    gmailUser: cfg.gmailUser || '',
    senderName: cfg.senderName || '',
    hasPassword: !!cfg.gmailAppPassword,
    resumePath: cfg.resumePath || '',
    resumeName: cfg.resumeName || '',
    coverLetterPath: cfg.coverLetterPath || '',
    coverLetterName: cfg.coverLetterName || '',
    defaultBody: cfg.defaultBody || DEFAULT_BODY,
    geminiKey: cfg.geminiKey || '',
  });
});

// POST /api/config – save email credentials + sender name
app.post('/api/config', (req, res) => {
  const { gmailUser, gmailAppPassword, senderName, defaultBody, geminiKey } = req.body;
  const cfg = loadConfig();

  if (gmailUser) cfg.gmailUser = gmailUser.trim();
  if (gmailAppPassword) cfg.gmailAppPassword = gmailAppPassword.trim();
  if (senderName) cfg.senderName = senderName.trim();
  if (defaultBody !== undefined) cfg.defaultBody = defaultBody;
  if (geminiKey !== undefined) cfg.geminiKey = geminiKey.trim();

  saveConfig(cfg);

  if (cfg.gmailUser && cfg.gmailAppPassword) {
    createTransporter(cfg.gmailUser, cfg.gmailAppPassword);
  }

  res.json({ ok: true });
});

// POST /api/config/verify – test transporter
app.post('/api/config/verify', async (req, res) => {
  try {
    await verifyConnection();
    res.json({ ok: true, message: 'Connection verified ✓' });
  } catch (err) {
    res.status(400).json({ ok: false, message: err.message });
  }
});

// POST /api/upload/resume
app.post('/api/upload/resume', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const cfg = loadConfig();
  cfg.resumePath = req.file.path;
  cfg.resumeName = req.file.originalname;
  saveConfig(cfg);
  res.json({ ok: true, name: req.file.originalname, path: req.file.path });
});

// POST /api/upload/coverletter
app.post('/api/upload/coverletter', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const cfg = loadConfig();
  cfg.coverLetterPath = req.file.path;
  cfg.coverLetterName = req.file.originalname;
  saveConfig(cfg);
  res.json({ ok: true, name: req.file.originalname, path: req.file.path });
});

// GET /api/jobs – scrape job listings
app.get('/api/jobs', async (req, res) => {
  const { keywords, category, jobType } = req.query;
  try {
    const jobs = await fetchJobs(keywords || '', category || '7', jobType || '1');
    res.json({ ok: true, jobs });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// GET /api/jobs/detail?url= – fetch individual job detail
app.get('/api/jobs/detail', async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).json({ error: 'url param required' });
  try {
    const detail = await fetchJobDetail(url);
    res.json({ ok: true, detail });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// POST /api/generate-cover-letter
app.post('/api/generate-cover-letter', async (req, res) => {
  const { jobDescription, jobTitle, agency } = req.body;
  const cfg = loadConfig();
  const geminiKey = cfg.geminiKey || process.env.GEMINI_API_KEY;

  if (!geminiKey) {
    return res.status(400).json({ error: 'Gemini API Key is not configured in Settings or .env.' });
  }
  if (!cfg.resumePath || !fs.existsSync(cfg.resumePath)) {
    return res.status(400).json({ error: 'Resume not found. Please upload it in Settings.' });
  }

  try {
    const resumeText = await extractTextFromFile(cfg.resumePath);
    const letter = await generateCoverLetter(geminiKey, jobDescription, resumeText, jobTitle, agency);
    res.json({ ok: true, text: letter });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// POST /api/send – send an application email
app.post('/api/send', async (req, res) => {
  const { to, subject, body, vacancyId, jobTitle, includeCoverLetter, coverLetterText, salary, grade, description } = req.body;

  if (!to) return res.status(400).json({ error: 'Recipient email is required' });
  if (!subject) return res.status(400).json({ error: 'Subject is required' });

  const cfg = loadConfig();
  if (!cfg.gmailUser || !cfg.gmailAppPassword) {
    return res.status(400).json({ error: 'Gmail credentials not configured. Go to Settings first.' });
  }
  if (!cfg.resumePath || !fs.existsSync(cfg.resumePath)) {
    return res.status(400).json({ error: 'Resume not uploaded yet. Go to Settings to upload your resume.' });
  }

  let finalCoverLetterPath = includeCoverLetter && cfg.coverLetterPath ? cfg.coverLetterPath : null;

  // If a generated cover letter text is provided, generate a PDF on the fly
  if (coverLetterText && coverLetterText.trim().length > 0) {
    try {
      const PDFDocument = require('pdfkit');
      const tempPath = path.join(__dirname, 'uploads', `Generated_Cover_Letter_${Date.now()}.pdf`);
      
      await new Promise((resolve, reject) => {
        const doc = new PDFDocument({ margin: 50 });
        const stream = fs.createWriteStream(tempPath);
        doc.pipe(stream);
        doc.font('Helvetica').fontSize(11).text(coverLetterText, { align: 'left' });
        doc.end();
        stream.on('finish', resolve);
        stream.on('error', reject);
      });
      
      finalCoverLetterPath = tempPath;
    } catch (err) {
      console.error('Failed to generate PDF:', err);
      return res.status(500).json({ error: 'Failed to generate PDF cover letter: ' + err.message });
    }
  }

  try {
    const info = await sendApplication({
      from: cfg.gmailUser,
      senderName: cfg.senderName || cfg.gmailUser,
      to,
      subject,
      body: body || DEFAULT_BODY,
      resumePath: cfg.resumePath,
      coverLetterPath: finalCoverLetterPath,
    });

    // Cleanup generated PDF if it was made on the fly
    if (coverLetterText && finalCoverLetterPath) {
      try { fs.unlinkSync(finalCoverLetterPath); } catch (e) { console.error('Failed to rm temp PDF:', e); }
    }

    appendLog({
      vacancyId,
      jobTitle,
      to,
      subject,
      salary,
      grade,
      description,
      messageId: info.messageId,
    });

    res.json({ ok: true, messageId: info.messageId });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// GET /api/log – sent applications log
app.get('/api/log', (req, res) => {
  res.json({ ok: true, log: loadLog() });
});

// DELETE /api/log/:index – remove a log entry
app.delete('/api/log/:index', (req, res) => {
  const log = loadLog();
  const idx = parseInt(req.params.index, 10);
  if (isNaN(idx) || idx < 0 || idx >= log.length) {
    return res.status(400).json({ error: 'Invalid index' });
  }
  log.splice(idx, 1);
  fs.writeFileSync(LOG_FILE, JSON.stringify(log, null, 2));
  res.json({ ok: true });
});

// ─────────────────────────────────────────────────────────────────────────────
const DEFAULT_BODY = `Please find my resume attached for your consideration.

I am very interested in this position and believe my skills and experience make me a strong candidate.

Thank you for your time, and I look forward to hearing from you.`;

// ─────────────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n✅  StateJobs Emailer running at http://localhost:${PORT}\n`);
});
