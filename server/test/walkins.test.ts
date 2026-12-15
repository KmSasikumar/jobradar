import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cityFromText, extractCity, extractRole, getISTDateString, isRoundupTitle,
  parseExplicitDate, parseRssItems, stripCdata, tagText, IT_ROLE_RE, OUT_RE, WALKIN_RE,
} from '../src/walkins';

test('stripCdata unwraps CDATA and decodes entities', () => {
  assert.equal(stripCdata('<![CDATA[Acme &amp; Co]]>'), 'Acme & Co');
  assert.equal(stripCdata('a &#65; &#x42; &lt;tag&gt;'), 'a A B <tag>');
});

test('tagText extracts and decodes a tag body', () => {
  assert.equal(tagText('<item><title><![CDATA[SDE &amp; QA]]></title></item>', 'title'), 'SDE & QA');
  assert.equal(tagText('<item></item>', 'title'), '');
});

test('parseRssItems keeps only items with title and link', () => {
  const xml = `<rss><channel>
    <item><title>Walk-in SDE</title><link>https://example.com/1</link><pubDate>Mon</pubDate><description>d1</description></item>
    <item><title>No link</title></item>
    <item><link>https://example.com/2</link></item>
  </channel></rss>`;
  const items = parseRssItems(xml);
  assert.equal(items.length, 1);
  assert.deepEqual(items[0], { title: 'Walk-in SDE', link: 'https://example.com/1', pubDate: 'Mon', desc: 'd1' });
});

test('extractCity normalizes aliases', () => {
  assert.equal(extractCity('Drive in Bangalore this week'), 'Bengaluru');
  assert.equal(extractCity('Kochi / Cochin hiring'), 'Kochi');
  assert.equal(extractCity('Gurgaon office'), 'Gurugram');
  assert.equal(extractCity('no place mentioned'), '');
  assert.equal(cityFromText('fully remote role'), 'Remote');
  assert.equal(cityFromText('Chennai remote'), 'Chennai');
});

test('parseExplicitDate handles single, range and month-first dates', () => {
  assert.equal(parseExplicitDate('Walk-in on 20 December 2026', '2026-12-15'), '2026-12-20');
  assert.equal(parseExplicitDate('Drive 18-20 December 2026', '2026-12-15'), '2026-12-20');
  assert.equal(parseExplicitDate('December 20, 2026', '2026-12-15'), '2026-12-20');
  assert.equal(parseExplicitDate('31 February 2026', '2026-12-15'), null);
  assert.equal(parseExplicitDate('no date here', '2026-12-15'), null);
});

test('parseExplicitDate year-less January drive posted in December rolls to next year', () => {
  assert.equal(parseExplicitDate('Walk-in 10 January', '2026-12-15'), '2027-01-10');
  assert.equal(parseExplicitDate('Walk-in 20 December', '2026-12-15'), '2026-12-20');
});

test('getISTDateString uses Asia/Kolkata calendar day', () => {
  // 2026-12-15T20:00Z is already 2026-12-16 01:30 IST
  assert.equal(getISTDateString(0, new Date('2026-12-15T20:00:00Z')), '2026-12-16');
  assert.equal(getISTDateString(1, new Date('2026-12-15T20:00:00Z')), '2026-12-15');
  assert.equal(getISTDateString(0, new Date('2026-12-15T10:00:00Z')), '2026-12-15');
});

test('extractRole finds known role keywords', () => {
  assert.equal(extractRole('Hiring a Full Stack Developer for our team'), 'Full Stack Developer');
  assert.equal(extractRole('Python Developer walk-in'), 'Python Developer');
  assert.equal(extractRole('Accountant wanted'), '');
});

test('isRoundupTitle flags aggregator roundups, not single drives', () => {
  assert.equal(isRoundupTitle('Top 10 walk-in drives this week'), true);
  assert.equal(isRoundupTitle('Walk-in jobs in Chennai'), true);
  assert.equal(isRoundupTitle('Acme walk-in drive for Software Engineer'), false);
});

test('role regexes classify IT vs out-of-scope', () => {
  assert.equal(WALKIN_RE.test('Walk-In Drive'), true);
  assert.equal(IT_ROLE_RE.test('React developer'), true);
  assert.equal(OUT_RE.test('voice process executive'), true);
  assert.equal(OUT_RE.test('software developer'), false);
});
