const axios = require('axios');
const cheerio = require('cheerio');
async function run() {
  const r = await axios.get('https://www.statejobsny.com/public/vacancyDetailsView.cfm?id=213062', { headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 20000 });
  const $ = cheerio.load(r.data);
  $('table th').each((i, el) => {
    const td = $(el).next('td');
    console.log($(el).text().trim(), '==>', td.text().trim().substring(0, 50));
  });
}
run();
