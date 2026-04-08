/* ───────────────────────────────────────────────────────────────────────────
   StateJobs IT Emailer – app.js  (frontend logic)
   ─────────────────────────────────────────────────────────────────────────── */

'use strict';

// ── State ─────────────────────────────────────────────────────────────────
let allJobs       = [];        // raw list from API
let selectedJob   = null;      // job list entry clicked
let config        = {};        // cfg from server
let appliedVacancies = new Set(); // vacancyIds from log

// ── Helpers ────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);

function showToast(msg, type = 'ok', duration = 3500) {
  const t = $('toast');
  t.textContent = msg;
  t.className = `toast show ${type}`;
  setTimeout(() => { t.className = 'toast'; }, duration);
}

function showStatus(elId, msg, type) {
  const el = $(elId);
  el.textContent = msg;
  el.className = `status-msg ${type}`;
  el.style.display = 'block';
}

function hideStatus(elId) { $(elId).style.display = 'none'; }

async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  return res.json();
}

// ── Navigation ─────────────────────────────────────────────────────────────
function navigate(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  $(`page-${page}`).classList.add('active');
  $(`nav-${page}`).classList.add('active');

  if (page === 'log') loadLog();
  if (page === 'settings') loadSettings();
}

document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', e => {
    e.preventDefault();
    navigate(item.dataset.page);
  });
});

// ── Sidebar Status ─────────────────────────────────────────────────────────
async function refreshSidebarStatus() {
  const cfg = await api('/api/config');
  const dot = $('status-dot');
  const text = $('status-text');
  if (cfg.gmailUser && cfg.hasPassword) {
    dot.className = 'status-dot ok';
    text.textContent = cfg.gmailUser.split('@')[0];
  } else {
    dot.className = 'status-dot err';
    text.textContent = 'Not configured';
  }
}

// ── Jobs Page ──────────────────────────────────────────────────────────────
$('btn-fetch-jobs').addEventListener('click', fetchJobs);
$('job-search').addEventListener('input', renderJobs);

async function fetchJobs() {
  const btn = $('btn-fetch-jobs');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner" style="border-width:2px;width:14px;height:14px"></span> Fetching…';

  $('jobs-status').style.display = 'block';
  $('jobs-status').textContent = 'Connecting to StateJobsNY…';

  $('jobs-empty').style.display = 'none';

  const kw = $('job-search').value.trim();
  const cat = $('job-category').value;

  try {
    const data = await api(`/api/jobs?keywords=${encodeURIComponent(kw)}&category=${encodeURIComponent(cat)}`);
    if (!data.ok) throw new Error(data.error || 'Unknown error');

    allJobs = data.jobs;
    $('jobs-status').textContent = `✓ ${allJobs.length} IT job${allJobs.length !== 1 ? 's' : ''} loaded`;
    renderJobs();
  } catch (err) {
    $('jobs-status').textContent = `❌ Failed: ${err.message}`;
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<span class="btn-icon">🔄</span> Fetch Listings';
  }
}

function renderJobs() {
  const query = $('job-search').value.toLowerCase();
  const grid = $('jobs-grid');

  // Remove existing cards (keep empty state)
  grid.querySelectorAll('.job-card').forEach(c => c.remove());

  const filtered = allJobs.filter(j =>
    !query ||
    j.title.toLowerCase().includes(query) ||
    j.agency.toLowerCase().includes(query) ||
    j.location.toLowerCase().includes(query)
  );

  $('jobs-empty').style.display = filtered.length === 0 && allJobs.length > 0
    ? 'none' : (allJobs.length === 0 ? 'block' : 'none');

  if (filtered.length === 0 && allJobs.length > 0) {
    const noRes = document.createElement('div');
    noRes.className = 'empty-state';
    noRes.id = 'no-results';
    noRes.innerHTML = '<div class="empty-icon">🔍</div><h3>No matches</h3><p>Try a different search term.</p>';
    grid.appendChild(noRes);
    return;
  }

  filtered.forEach(job => {
    const card = document.createElement('div');
    card.className = 'job-card';
    card.innerHTML = `
      <div class="job-card-title">${escHtml(job.title)}</div>
      <div class="job-card-meta">
        ${job.agency ? `<span class="meta-chip">🏛️ ${escHtml(job.agency)}</span>` : ''}
        ${job.location ? `<span class="meta-chip">📍 ${escHtml(job.location)}</span>` : ''}
        ${job.salary ? `<span class="meta-chip">💰 ${escHtml(job.salary)}</span>` : ''}
        ${job.grade ? `<span class="meta-chip">Grade ${escHtml(job.grade)}</span>` : ''}
        ${job.vacancyId && appliedVacancies.has(job.vacancyId) ? `<span class="meta-chip tooltip" title="You've already applied for this vacancy" style="background-color: var(--success); color: #fff; border-color: var(--success);">✅ Applied</span>` : ''}
      </div>
      ${job.briefDescription ? `<div style="font-size:12px; color:var(--text2); margin-top:6px;">${escHtml(job.briefDescription)}</div>` : ''}
      <div class="job-card-footer">
        <span class="vacancy-id">${job.vacancyId ? `Vacancy #${escHtml(job.vacancyId)}` : ''}</span>
        ${job.deadline ? `<span class="meta-chip" style="font-size:11px">📅 ${escHtml(job.deadline)}</span>` : ''}
        <button class="btn-apply">Apply →</button>
      </div>`;

    card.querySelector('.btn-apply').addEventListener('click', (e) => {
      e.stopPropagation();
      openCompose(job);
    });
    card.addEventListener('click', () => openCompose(job));

    grid.appendChild(card);
  });
}

// ── Compose Page ───────────────────────────────────────────────────────────
function openCompose(job) {
  selectedJob = job;
  navigate('compose');

  // Reset fields
  $('email-to').value = '';
  $('email-subject').value = job.vacancyId ? `Vacancy ID #${job.vacancyId}` : '';
  $('email-body').value = config.defaultBody || '';
  $('cover-letter-body').value = '';
  $('notes-block').style.display = 'none';
  $('compose-status').style.display = 'none';
  $('btn-send').disabled = false;

  if ($('btn-generate-ai')) {
    $('btn-generate-ai').style.display = 'none';
  }

  // Show loading spinner
  $('compose-job-details').innerHTML = `
    <div class="detail-loading">
      <div class="spinner"></div>
      <span>Loading job details from StateJobsNY…</span>
    </div>`;


  // Update attachment chips
  updateAttachmentChips();

  // Fetch detail
  fetchAndPopulateDetail(job);
}

async function fetchAndPopulateDetail(job) {
  try {
    const data = await api(`/api/jobs/detail?url=${encodeURIComponent(job.url)}`);
    if (!data.ok) throw new Error(data.error || 'Failed to load job detail');

    const d = data.detail;
    // Merge scraped data back into job for display
    job.detail = d;

    // Vendor vacancy ID from detail wins
    const vacId = d.vacancyId || job.vacancyId || '';

    // Populate details panel
    $('compose-job-details').innerHTML = `
      <div class="detail-row">
        <span class="detail-label">Title</span>
        <span class="detail-value">${escHtml(d.title || job.title)}</span>
      </div>
      <div class="detail-row">
        <span class="detail-label">Vacancy ID</span>
        <span class="detail-value">#${escHtml(vacId)}</span>
      </div>
      <div class="detail-row">
        <span class="detail-label">Agency</span>
        <span class="detail-value">${escHtml(d.agency || job.agency)}</span>
      </div>
      <div class="detail-row">
        <span class="detail-label">Location</span>
        <span class="detail-value">${escHtml(d.location || job.location)}</span>
      </div>
      ${d.salary || job.salary ? `
      <div class="detail-row">
        <span class="detail-label">Salary</span>
        <span class="detail-value">${escHtml(d.salary || job.salary)}</span>
      </div>` : ''}
      ${d.deadline || job.deadline ? `
      <div class="detail-row">
        <span class="detail-label">Deadline</span>
        <span class="detail-value">${escHtml(d.deadline || job.deadline)}</span>
      </div>` : ''}
      <div class="detail-row">
        <span class="detail-label">Send To</span>
        <span class="detail-value email">${d.email ? escHtml(d.email) : '<em style="color:var(--text3)">Not found — enter manually</em>'}</span>
      </div>
      ${d.description ? `
      <div class="detail-row" style="margin-top: 8px;">
        <span class="detail-label">Duties Description</span>
        <span class="detail-value" style="font-size: 12px; max-height: 140px; overflow-y: auto; display: block; border-left: 2px solid var(--border); padding-left: 10px; margin-top: 4px;">${escHtml(d.description)}</span>
      </div>` : ''}
      ${d.additionalInfo ? `
      <div class="detail-row" style="margin-top: 8px;">
        <span class="detail-label">Additional Comments</span>
        <span class="detail-value" style="font-size: 12px; max-height: 100px; overflow-y: auto; display: block; border-left: 2px solid var(--border); padding-left: 10px; margin-top: 4px;">${escHtml(d.additionalInfo)}</span>
      </div>` : ''}
      <div style="margin-top:12px">
        <a href="${escHtml(job.url)}" target="_blank" class="link" style="font-size:12px">
          View full posting →
        </a>
      </div>`;

    // Auto-fill email fields
    if (d.email) $('email-to').value = d.email;

    // Use smart subject from agency notes, or fallback to standard vacancy subject
    const smartSubject = d.subjectTemplate || `Vacancy ID #${vacId}`;
    $('email-subject').value = smartSubject;

    // Show application notes
    if (d.notes) {
      $('notes-text').textContent = d.notes;
      $('notes-block').style.display = 'block';
    } else {
      $('notes-block').style.display = 'none';
    }

    // Auto-check cover letter box if required
    if (d.requiresCoverLetter) {
      $('include-cover-letter').checked = true;
    }

    // Show Generate AI Cover Letter button if cover letter is required or requested
    if (d.requiresCoverLetter && $('btn-generate-ai')) {
      $('btn-generate-ai').style.display = 'inline-flex';
    } else if ($('btn-generate-ai')) {
      $('btn-generate-ai').style.display = 'inline-flex'; // Always an option!
    }

  } catch (err) {
    $('compose-job-details').innerHTML = `
      <div class="status-msg err" style="margin:0">
        ❌ ${escHtml(err.message)}<br>
        <small>Fill in the email details manually below.</small>
      </div>`;
    // Still pre-fill vacancy ID from listing data
    if (job.vacancyId) {
      $('email-subject').value = `Application – Vacancy #${job.vacancyId}`;
    }
  }
}

$('btn-back-to-jobs').addEventListener('click', () => navigate('jobs'));

// ── Send email ──────────────────────────────────────────────────────────────
$('btn-send').addEventListener('click', async () => {
  const to = $('email-to').value.trim();
  const subject = $('email-subject').value.trim();
  const body = $('email-body').value.trim();
  const includeCV = $('include-cover-letter').checked;

  if (!to) { showStatus('compose-status', '❌ Please enter a recipient email.', 'err'); return; }
  if (!subject) { showStatus('compose-status', '❌ Subject line is required.', 'err'); return; }

  $('btn-send').disabled = true;
  $('btn-send').innerHTML = '<div class="spinner" style="border-width:2px;width:16px;height:16px"></div> Sending…';
  hideStatus('compose-status');

  try {
    const resp = await api('/api/send', {
      method: 'POST',
      body: JSON.stringify({
        to, subject, body,
        vacancyId: selectedJob?.detail?.vacancyId || selectedJob?.vacancyId || '',
        jobTitle: selectedJob?.detail?.title || selectedJob?.title || '',
        salary: selectedJob?.detail?.salary || selectedJob?.salary || '',
        grade: selectedJob?.detail?.grade || selectedJob?.grade || '',
        description: selectedJob?.detail?.description || selectedJob?.description || '',
        includeCoverLetter: includeCV,
        coverLetterText: $('cover-letter-body').value.trim()
      }),
    });

    if (!resp.ok) throw new Error(resp.error || 'Send failed');

    showStatus('compose-status', '✅ Application sent successfully!', 'ok');
    showToast('✅ Email sent!', 'ok');

    // Update log badge
    loadLogCount();
  } catch (err) {
    showStatus('compose-status', `❌ ${err.message}`, 'err');
    showToast('❌ Send failed', 'err');
  } finally {
    $('btn-send').disabled = false;
    $('btn-send').innerHTML = '<span>Send Application</span><span class="btn-icon">🚀</span>';
  }
});

// ── AI Generate Cover Letter ────────────────────────────────────────────────
if ($('btn-generate-ai')) {
  $('btn-generate-ai').addEventListener('click', async () => {
    if (!selectedJob) return;

    $('btn-generate-ai').disabled = true;
    $('btn-generate-ai').innerHTML = '🪄 Generating...';
    hideStatus('compose-status');

    try {
      const resp = await api('/api/generate-cover-letter', {
        method: 'POST',
        body: JSON.stringify({
          jobDescription: selectedJob?.detail?.description || selectedJob?.description || '',
          jobTitle: selectedJob?.detail?.title || selectedJob?.title || '',
          agency: selectedJob?.detail?.agency || selectedJob?.agency || ''
        }),
      });

      if (!resp.ok) throw new Error(resp.error || 'AI generation failed');

      $('cover-letter-body').value = resp.text;
      showStatus('compose-status', '✨ AI Cover Letter generated! It will be attached as a PDF.', 'ok');
    } catch (err) {
      showStatus('compose-status', `❌ ${err.message}`, 'err');
    } finally {
      $('btn-generate-ai').disabled = false;
      $('btn-generate-ai').innerHTML = '🪄 Generate Cover Letter';
    }
  });
}

// ── Sent Log ───────────────────────────────────────────────────────────────
$('btn-refresh-log').addEventListener('click', loadLog);

async function loadLog() {
  const data = await api('/api/log');
  const list = $('log-list');

  // Only remove previously rendered cards, keep the empty state intact
  list.querySelectorAll('.log-card').forEach(c => c.remove());

  const log = data.log || [];

  $('log-empty').style.display = log.length === 0 ? 'block' : 'none';

  log.forEach((entry, i) => {
    const card = document.createElement('div');
    card.className = 'log-card';
    const date = new Date(entry.sentAt);
    const dateStr = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const timeStr = date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

    card.innerHTML = `
      <div>
        <div class="log-title">${escHtml(entry.jobTitle || 'Unknown Position')}</div>
        <div class="log-meta">
          <span>📬 ${escHtml(entry.to)}</span>
          <span>🔖 Vacancy #${escHtml(entry.vacancyId || 'N/A')}</span>
          ${entry.grade ? `<span>🏷️ Grade ${escHtml(entry.grade)}</span>` : ''}
          ${entry.salary ? `<span>💰 ${escHtml(entry.salary)}</span>` : ''}
        </div>
        ${entry.description ? `<div style="font-size:12px; color:var(--text3); margin-top:8px;">${escHtml(entry.description.substring(0, 200))}...</div>` : ''}
      </div>
      <div>
        <div class="log-time">${dateStr}<br>${timeStr}</div>
        <button class="btn-remove" data-index="${i}" title="Remove from log" style="margin-top:8px;display:block;margin-left:auto">🗑</button>
      </div>`;

    card.querySelector('.btn-remove').addEventListener('click', async (e) => {
      e.stopPropagation();
      await api(`/api/log/${i}`, { method: 'DELETE' });
      loadLog();
    });

    list.appendChild(card);
  });

  // Update badge
  $('log-badge').textContent = log.length;
  $('log-badge').style.display = log.length > 0 ? 'inline-block' : 'none';
}

async function loadLogCount() {
  const data = await api('/api/log');
  const log = data.log || [];
  const n = log.length;
  $('log-badge').textContent = n;
  $('log-badge').style.display = n > 0 ? 'inline-block' : 'none';

  appliedVacancies.clear();
  log.forEach(entry => {
    if (entry.vacancyId) appliedVacancies.add(entry.vacancyId);
  });
  
  if ($('page-jobs').classList.contains('active') && allJobs.length > 0) {
     renderJobs(); // trigger a re-render if we are on the jobs tab
  }
}

// ── Settings Page ──────────────────────────────────────────────────────────
async function loadSettings() {
  const cfg = await api('/api/config');
  config = cfg;

  $('cfg-sender-name').value = cfg.senderName || '';
  $('cfg-gmail').value = cfg.gmailUser || '';
  $('cfg-password').value = '';   // never pre-fill password

  if ($('cfg-gemini-key')) {
    $('cfg-gemini-key').value = cfg.geminiKey || '';
  }

  $('cfg-default-body').value = cfg.defaultBody || '';

  // Resume / cover letter
  if (cfg.resumeName) {
    $('resume-name-display').textContent = cfg.resumeName;
    $('resume-uploaded').style.display = 'flex';
    $('drop-resume').style.display = 'none';
  } else {
    $('resume-uploaded').style.display = 'none';
    $('drop-resume').style.display = 'flex';
  }

  if (cfg.coverLetterName) {
    $('cover-name-display').textContent = cfg.coverLetterName;
    $('cover-uploaded').style.display = 'flex';
    $('drop-cover').style.display = 'none';
  } else {
    $('cover-uploaded').style.display = 'none';
    $('drop-cover').style.display = 'flex';
  }

  updateAttachmentChips();
}

// Save credentials
$('btn-save-config').addEventListener('click', async () => {
  hideStatus('settings-status');
  const body = {
    senderName: $('cfg-sender-name').value.trim(),
    gmailUser: $('cfg-gmail').value.trim(),
  };
  const pw = $('cfg-password').value.trim();
  if (pw) body.gmailAppPassword = pw;

  if ($('cfg-gemini-key')) {
    body.geminiKey = $('cfg-gemini-key').value.trim();
  }

  const resp = await api('/api/config', { method: 'POST', body: JSON.stringify(body) });
  if (resp.ok) {
    showStatus('settings-status', '✅ Credentials saved.', 'ok');
    refreshSidebarStatus();
  } else {
    showStatus('settings-status', `❌ ${resp.error}`, 'err');
  }
});

// Test connection
$('btn-verify').addEventListener('click', async () => {
  $('btn-verify').disabled = true;
  $('btn-verify').textContent = 'Testing…';
  const resp = await api('/api/config/verify', { method: 'POST' });
  showStatus('settings-status', resp.ok ? `✅ ${resp.message}` : `❌ ${resp.message}`, resp.ok ? 'ok' : 'err');
  $('btn-verify').disabled = false;
  $('btn-verify').textContent = 'Test Connection';
});

// Toggle password visibility
$('btn-toggle-pw').addEventListener('click', () => {
  const inp = $('cfg-password');
  inp.type = inp.type === 'password' ? 'text' : 'password';
});

// Save default body
$('btn-save-body').addEventListener('click', async () => {
  const resp = await api('/api/config', {
    method: 'POST',
    body: JSON.stringify({ defaultBody: $('cfg-default-body').value }),
  });
  if (resp.ok) {
    config.defaultBody = $('cfg-default-body').value;
    showStatus('body-status', '✅ Default body saved.', 'ok');
  }
});

// ── File uploads ────────────────────────────────────────────────────────────
function setupDropZone(dropId, inputId, uploadPath, nameDisplayId, uploadedId, dropZoneId, type) {
  const dz = $(dropId);
  const inp = $(inputId);
  const upl = $(uploadedId);

  dz.addEventListener('click', () => inp.click());

  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('drag-over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('drag-over'));
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.classList.remove('drag-over');
    if (e.dataTransfer.files[0]) upload(e.dataTransfer.files[0], uploadPath, nameDisplayId, uploadedId, dropZoneId, type);
  });

  inp.addEventListener('change', () => {
    if (inp.files[0]) upload(inp.files[0], uploadPath, nameDisplayId, uploadedId, dropZoneId, type);
  });
}

async function upload(file, endpoint, nameDisplayId, uploadedId, dropZoneId, type) {
  const fd = new FormData();
  fd.append('file', file);

  try {
    const res = await fetch(endpoint, { method: 'POST', body: fd });
    const data = await res.json();

    if (!data.ok) throw new Error(data.error || 'Upload failed');

    $(nameDisplayId).textContent = data.name;
    $(uploadedId).style.display = 'flex';
    $(dropZoneId).style.display = 'none';

    showToast(`✅ ${type === 'resume' ? 'Resume' : 'Cover letter'} uploaded!`);
    updateAttachmentChips();
    await refreshConfig();
  } catch (err) {
    showToast(`❌ Upload failed: ${err.message}`, 'err');
  }
}

async function refreshConfig() {
  config = await api('/api/config');
}

function updateAttachmentChips() {
  const rName = config.resumeName || null;
  const cName = config.coverLetterName || null;

  $('chip-resume-name').textContent = rName || 'No resume uploaded';
  if (!rName) $('chip-resume').querySelector('.chip-icon').textContent = '⚠️';
  else $('chip-resume').querySelector('.chip-icon').textContent = '📄';

  if (cName) {
    $('chip-cover-name').textContent = cName;
    $('chip-cover').classList.remove('hidden');
  } else {
    $('chip-cover').classList.add('hidden');
  }
}

// Remove resume
$('btn-remove-resume').addEventListener('click', async () => {
  await api('/api/config', { method: 'POST', body: JSON.stringify({ resumePath: '', resumeName: '' }) });
  $('resume-uploaded').style.display = 'none';
  $('drop-resume').style.display = 'flex';
  $('input-resume').value = '';
  config.resumeName = '';
  config.resumePath = '';
  updateAttachmentChips();
});

// Remove cover
$('btn-remove-cover').addEventListener('click', async () => {
  await api('/api/config', { method: 'POST', body: JSON.stringify({ coverLetterPath: '', coverLetterName: '' }) });
  $('cover-uploaded').style.display = 'none';
  $('drop-cover').style.display = 'flex';
  $('input-cover').value = '';
  config.coverLetterName = '';
  config.coverLetterPath = '';
  updateAttachmentChips();
});

setupDropZone('drop-resume', 'input-resume', '/api/upload/resume', 'resume-name-display', 'resume-uploaded', 'drop-resume', 'resume');
setupDropZone('drop-cover', 'input-cover', '/api/upload/coverletter', 'cover-name-display', 'cover-uploaded', 'drop-cover', 'cover');

// ── HTML escape ────────────────────────────────────────────────────────────
function escHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── Init ───────────────────────────────────────────────────────────────────
(async function init() {
  config = await api('/api/config');
  refreshSidebarStatus();
  loadLogCount();
  updateAttachmentChips();
})();
