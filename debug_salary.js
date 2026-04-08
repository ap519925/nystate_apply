const axios = require('axios');
const cheerio = require('cheerio');
async function run() {
  const r = await axios.get('https://www.statejobsny.com/public/vacancyDetailsView.cfm?id=213415');
  const $ = cheerio.load(r.data);
  $('tr').each((i, row) => {
    const td1 = $(row).find('th, td').first().text().trim();
    const td2 = $(row).find('td').last().text().trim().replace(/\s+/g, ' ');
    if (td1.toLowerCase().includes('salary')) {
       console.log('Found row td:', td1, '=>', td2);
    }
  });

  // What if it is not in a table? Let's check all elements with Salary text
  $('*').each((i, el) => {
    const text = $(el).text().trim();
    if (text.toLowerCase().startsWith('salary range')) {
       console.log('Found Salary Range Element:', el.tagName, text.substring(0, 100));
    }
  });
}
run();
