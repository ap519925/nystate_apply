const axios = require('axios');
const cheerio = require('cheerio');
async function test() {
  const url = 'https://www.statejobsny.com/public/vacancyTable.cfm?searchResults=Yes&JobCategory=7&JobType=1';
  const r = await axios.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 20000 });
  const $ = cheerio.load(r.data);
  const rows = $('table').first().find('tr');
  const firstDataRow = rows.eq(1);
  console.log('Cells count:', firstDataRow.find('td').length);
  firstDataRow.find('td').each((i, el) => {
    console.log('Cell', i, ':', $(el).text().trim().substring(0, 30));
    console.log('  Links:', $(el).find('a').length);
    if ($(el).find('a').length > 0) {
       console.log('  Href:', $(el).find('a').attr('href'));
       console.log('  Link Text:', $(el).find('a').text().trim());
    }
  });
}
test();
