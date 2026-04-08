const axios = require('axios');
const cheerio = require('cheerio');
async function test() {
  const r = await axios.get('https://www.statejobsny.com/public/search.cfm');
  const $ = cheerio.load(r.data);
  $('select').each((i, el) => {
    console.log('Select:', $(el).attr('name'));
    if ($(el).attr('name').toLowerCase().includes('cat')) {
      $(el).find('option').each((j, opt) => console.log('  ', $(opt).attr('value'), $(opt).text().trim()));
    }
  });
}
test();
