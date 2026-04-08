const axios = require('axios');
const cheerio = require('cheerio');
async function test() {
  const url1 = 'https://www.statejobsny.com/public/vacancyTable.cfm?searchResults=Yes&Keywords=&cat7=7&JurisClassID=Competitive+Class';
  const url2 = 'https://www.statejobsny.com/public/vacancyTable.cfm?searchResults=Yes&Keywords=&cat7=7';
  
  console.log('Testing with JurisClassID=Competitive Class');
  const r1 = await axios.get(url1);
  console.log('Rows url1:', cheerio.load(r1.data)('table tr').length);

  console.log('Testing without JurisClassID');
  const r2 = await axios.get(url2);
  console.log('Rows url2:', cheerio.load(r2.data)('table tr').length);
}
test();
