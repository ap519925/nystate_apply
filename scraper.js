/**
 * scraper.js
 * Fetches IT job listings and job details from statejobsny.com
 */

const axios = require('axios');
const cheerio = require('cheerio');

const BASE_URL = 'https://www.statejobsny.com';
// Category 7 = I.T. Engineering, Sciences
const IT_JOBS_URL = `${BASE_URL}/public/vacancyTable.cfm`;

/**
 * Fetch a list of open IT job listings.
 */
async function fetchJobs(keywords = '', category = '7', jobType = '1') {
  const params = new URLSearchParams({
    searchResults: 'Yes',
    Keywords: keywords,
  });

  if (category) {
    params.append(`cat${category}`, category);
  }

  const response = await axios.get(`${IT_JOBS_URL}?${params.toString()}`, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
    timeout: 20000,
  });

  const $ = cheerio.load(response.data);
  const jobs = [];

  // The results table has class "vacancy-table" or similar — parse all rows
  $('table').find('tr').each((i, row) => {
    if (i === 0) return; // skip header row
    const cells = $(row).find('td');
    if (cells.length < 6) return;

    const vacancyId = cells.eq(0).text().trim();
    const titleCell = cells.eq(1);
    const link = titleCell.find('a');
    const href = link.attr('href');
    if (!href) return;

    // Build full URL
    const fullUrl = href.startsWith('http') ? href : `${BASE_URL}/public/${href}`;

    const gradeStr = cells.eq(2).text().trim();

    jobs.push({
      title: link.text().trim(),
      url: fullUrl,
      vacancyId,
      agency: cells.eq(5).text().trim(),
      location: cells.eq(6).text().trim(),
      salary: '', // Populated by details fetch
      grade: gradeStr,
      deadline: cells.eq(4).text().trim(),
      description: '', 
    });
  });

  // Fetch full details for all results so they instantly populate in the UI
  // Batch the requests to respect server rate limits
  const BATCH_SIZE = 20;
  for (let i = 0; i < jobs.length; i += BATCH_SIZE) {
    const batch = jobs.slice(i, i + BATCH_SIZE);
    await Promise.allSettled(
      batch.map(async (job) => {
        try {
          const d = await fetchJobDetail(job.url);
          job.description = d.description || '';
          job.briefDescription = d.briefDescription || '';
          job.salary = d.salary || '';
          job.detail = d; // Cache the full detail object
        } catch (err) {}
      })
    );
  }

  return jobs;
}

/**
 * Fetch detailed info for a single job posting (especially the "How to Apply" tab).
 */
async function fetchJobDetail(jobUrl) {
  let response;
  try {
    response = await axios.get(jobUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      timeout: 20000,
    });
  } catch (err) {
    throw new Error(`Failed to load job page: ${err.message}`);
  }

  const $ = cheerio.load(response.data);
  const detail = {
    vacancyId: '',
    title: '',
    agency: '',
    location: '',
    salary: '',
    grade: '',
    deadline: '',
    email: '',
    notes: '',
    description: '',
    briefDescription: '',
    additionalInfo: '',
    requiresCoverLetter: false,
    requiresResume: true,
    subjectTemplate: '',
    rawHtml: '',
  };

  // --- Extract Vacancy ID ---
  // Usually in a <td> after a label "Vacancy ID"
  $('td, th, dt, dd, li, p, div, span').each((_, el) => {
    const text = $(el).text();
    const vacMatch = text.match(/Vacancy\s*(?:ID|#|No\.?)[:\s#]*([0-9]{5,7})/i);
    if (vacMatch && !detail.vacancyId) {
      detail.vacancyId = vacMatch[1].trim();
    }
  });

  // Also check page title
  const titleText = $('title').text();
  const titleVacMatch = titleText.match(/([0-9]{5,7})/);
  if (titleVacMatch && !detail.vacancyId) detail.vacancyId = titleVacMatch[1];

  // --- Extract job title ---
  const h1Title = $('h1').first().text().trim();
  const h2Title = $('h2').first().text().trim();
  detail.title = h1Title || h2Title || '';
  if (/review\s*vacancy/i.test(detail.title) || /statejobsny/i.test(detail.title)) {
    detail.title = ''; // Fallback to list-level title
  }

  // --- Walk through all label/value pairs to extract key fields ---
  // The site uses a table layout: left cell = label, right cell = value
  $('table tr').each((_, row) => {
    const cells = $(row).find('td, th');
    if (cells.length < 2) return;
    const label = cells.eq(0).text().trim().toLowerCase();
    const value = cells.eq(1).text().trim();

    if (/vacancy\s*id/i.test(label) && value) detail.vacancyId = value;
    if (/title/i.test(label) && value && !detail.title) detail.title = value;
    if (/agency/i.test(label) && value) detail.agency = value;
    if (/location/i.test(label) && value) detail.location = value;
    if (/salary/i.test(label) && value) detail.salary = value;
    if (/grade/i.test(label) && value) detail.grade = value;
    if (/deadline|filing date/i.test(label) && value) detail.deadline = value;

    // Email
    if (/email\s*address/i.test(label) && value) {
      detail.email = value.trim();
    }

    // Description and comments
    if (/duties\s*description/i.test(label) && value) {
      detail.description = value;
      let cleanText = value.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
      detail.briefDescription = cleanText.substring(0, 150) + (cleanText.length > 150 ? '...' : '');
    }
    if (/additional\s*comments/i.test(label) && value) {
      detail.additionalInfo = value;
    }

    // Notes on Applying
    if (/notes?\s*on\s*applying/i.test(label) && value) {
      detail.notes = value.trim();
    }
  });

  // Fallback: extract Salary if missing (StateJobs uses <p>Salary RangeFrom $X to $Y</p> on some jobs)
  if (!detail.salary) {
    const bodyText = $('body').text().replace(/\s+/g, ' ');
    const salaryMatch = bodyText.match(/Salary\s*Range(?:From)?\s*(\$[0-9,]+\s*(?:to|-)\s*\$[0-9,]+(?:\s*Annually|\s*Hourly)?)/i);
    if (salaryMatch) {
      detail.salary = salaryMatch[1];
    } else {
      const altMatch = bodyText.match(/Salary\s*:?\s*(?:From)?\s*(\$[0-9,]+)/i);
      if (altMatch) detail.salary = altMatch[1];
    }
  }

  // Fallback: scan for email addresses in the entire page
  if (!detail.email) {
    const emailRegex = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;
    const bodyText = $('body').text();
    const emails = bodyText.match(emailRegex) || [];
    // Filter out common non-HR emails
    const hrEmails = emails.filter(
      (e) =>
        !e.includes('webmaster') &&
        !e.includes('example') &&
        !e.includes('noreply')
    );
    if (hrEmails.length > 0) detail.email = hrEmails[0];
  }

  // --- Derive subject template from notes ---
  detail.subjectTemplate = deriveSubjectTemplate(detail.notes, detail.vacancyId, detail.title);

  // --- Check if cover letter required ---
  if (/cover\s*letter|letter\s*of\s*interest/i.test(detail.notes)) {
    detail.requiresCoverLetter = true;
  }

  return detail;
}

/**
 * Build a smart default subject line from the Notes on Applying text.
 */
function deriveSubjectTemplate(notes, vacancyId, jobTitle) {
  if (!notes) return `Vacancy #${vacancyId}`;

  const notesLower = notes.toLowerCase();

  // Does it ask for title in subject?
  const wantsTitle = /(?:job\s*title|position\s*title|title.*subject|subject.*title)/i.test(notes);

  // Does it ask for vacancy ID in subject?
  const wantsVacancyId = /(?:vacancy\s*(id|#|no)|reference.*vacancy|subject.*vacancy|include.*vacancy)/i.test(
    notes
  );

  let parts = [];
  if (wantsVacancyId || !wantsTitle) parts.push(`Vacancy ID #${vacancyId}`);
  if (wantsTitle) parts.push(jobTitle);

  return parts.length > 0 ? parts.join(' – ') : `Vacancy ID #${vacancyId}`;
}

module.exports = { fetchJobs, fetchJobDetail, deriveSubjectTemplate };
