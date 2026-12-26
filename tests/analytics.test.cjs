const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'analytics.js'), 'utf8');

const pageView = (address, referrer) => {
  const url = new URL(address);
  const window = {};
  const script = { remove() {} };
  const document = { title: 'Kixot', referrer, currentScript: { src: url.origin + '/js/analytics.js' }, createElement: () => script, head: { appendChild() {} } };
  vm.runInNewContext(source, { window, document, location: url, URL, URLSearchParams, Date, Object, encodeURIComponent });
  script.onload();
  const sent = window.dataLayer.map(item => [...item]);
  assert.equal(sent.filter(item => item[1] === 'page_view').length, 1);
  return sent.find(item => item[1] === 'page_view')[2];
};

test('page views keep campaign tags and the referring site, nothing else', () => {
  const view = pageView('http://localhost/dojo?utm_source=YouTube&utm_medium=video&utm_campaign=intro&name=someone#x', 'https://www.youtube.com/watch?v=private');
  assert.equal(view.page_location, 'http://localhost/dojo?utm_source=youtube&utm_medium=video&utm_campaign=intro');
  assert.equal(view.page_referrer, 'https://www.youtube.com/');
});

test('odd campaign values and internal referrers are dropped', () => {
  const view = pageView('http://localhost/?utm_source=a%40b.com&utm_campaign=' + 'x'.repeat(41), 'http://localhost/dojo');
  assert.equal(view.page_location, 'http://localhost/');
  assert.equal(view.page_referrer, '');
  assert.equal(pageView('http://localhost/', '').page_referrer, '');
});
