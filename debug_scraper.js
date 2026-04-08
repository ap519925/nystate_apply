const axios = require('axios');
const cheerio = require('cheerio');

async function test() {
  // 1. Try GET with the params used before
  const params = new URLSearchParams({
    searchResults: 'Yes',
    Keywords: '',
    JobCategory: '7',
    GovernmentBranch: '',
    Agency: '',
    Location: '',
    Grade: '',
    SalaryMin: '',
    SalaryMax: '',
    SalaryType: 'Annual',
    JobType: '1',
    DatePosted: '',
    Submit: 'Search',
  });

  const url = 'https://www.statejobsny.com/public/vacancyTable.cfm?' + params.toString();
  console.log('Fetching:', url);

  const r = await axios.get(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    timeout: 30000,
  });

  const $ = cheerio.load(r.data);
  console.log('HTTP Status:', r.status);
  console.log('Page title:', $('title').text().trim());
  console.log('Total <table> tags:', $('table').length);
  console.log('Total <tr> tags:', $('tr').length);
  console.log('Total <a> with vacancyDetails:', $('a[href*="vacancyDetails"]').length);
  console.log('Total <a> with vacancy:', $('a[href*="vacancy"]').length);

  // Print first few vacancy links
  $('a[href*="vacancy"]').slice(0, 5).each(function(i, el) {
    console.log('  Link:', $(el).attr('href'), '|', $(el).text().trim().substring(0, 60));
  });

  // Check body text for hints
  const bodyText = $('body').text().replace(/\s+/g, ' ').trim();
  console.log('\nBody snippet (first 800 chars):');
  console.log(bodyText.substring(0, 800));

  // 2. Dump all table structures briefly
  console.log('\n--- Table row samples ---');
  $('table').each(function(ti, table) {
    const rows = $(table).find('tr');
    if (rows.length > 1) {
      console.log(`Table ${ti}: ${rows.length} rows`);
      rows.slice(0, 3).each(function(ri, row) {
        const cells = $(row).find('td, th');
        const texts = [];
        cells.each(function(ci, cell) { texts.push($(cell).text().trim().substring(0, 30)); });
        console.log(`  Row ${ri}: [${texts.join(' | ')}]`);
      });
    }
  });

  // Also try with JobType=2 (non-competitive/other)
  console.log('\n--- Testing without JobType filter ---');
  const params2 = new URLSearchParams({
    searchResults: 'Yes',
    Keywords: 'information technology',
    JobCategory: '',
    GovernmentBranch: '',
    Agency: '',
    Location: '',
    Grade: '',
    SalaryMin: '',
    SalaryMax: '',
    SalaryType: 'Annual',
    JobType: '',
    DatePosted: '',
    Submit: 'Search',
  });
  const url2 = 'https://www.statejobsny.com/public/vacancyTable.cfm?' + params2.toString();
  const r2 = await axios.get(url2, {
    headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'text/html' },
    timeout: 30000,
  });
  const $2 = cheerio.load(r2.data);
  console.log('Status:', r2.status, '| Title:', $2('title').text().trim());
  console.log('vacancy links:', $2('a[href*="vacancy"]').length);
  $2('a[href*="vacancy"]').slice(0, 3).each(function(i, el) {
    console.log('  Link:', $2(el).attr('href'), '|', $2(el).text().trim().substring(0, 60));
  });
}

test().catch(function(e) { console.error('ERROR:', e.message); });
