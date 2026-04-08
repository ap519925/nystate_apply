const axios = require('axios');
const cheerio = require('cheerio');
async function test() {
  const r = await axios.get('https://www.statejobsny.com/public/vacancyTable.cfm');
  const $ = cheerio.load(r.data);
  $('form select').each((i, el) => {
    console.log('Select:', $(el).attr('name'));
    if ($(el).attr('name').toLowerCase().includes('cat')) {
      $(el).find('option').each((j, opt) => console.log('  ', $(opt).attr('value'), $(opt).text().trim()));
    }
  });
  console.log('Inputs:');
  $('form input').each((i, el) => {
    console.log('Input:', $(el).attr('name'), 'type:', $(el).attr('type'));
  });
}
test();
