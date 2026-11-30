import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, hasWakeWord, stripWakeWord, isYes, isNo, isAck } from '../public/js/parser.js';

test('romanised Hinglish reading', () => {
  const r = parse('bed teen, Sunita, chhe centimetre, dhadkan 140, teen contraction das minute mein, chalis second');
  assert.equal(r.intent, 'reading');
  assert.equal(r.bed, 3);
  assert.equal(r.name, 'Sunita');
  assert.deepEqual(r.fields, { dilatation: 6, fhr: 140, contractions: 3, contractionSec: 40 });
});

test('Devanagari output from a hi-IN recogniser', () => {
  const r = parse('बेड 3 सुनीता छह सेंटीमीटर धड़कन 140 तीन कॉन्ट्रैक्शन 10 मिनट में 40 सेकंड');
  assert.equal(r.bed, 3);
  assert.equal(r.name, 'सुनीता');
  assert.deepEqual(r.fields, { dilatation: 6, fhr: 140, contractions: 3, contractionSec: 40 });
});

test('Hindi number words: ek sau chalis and digit-by-digit', () => {
  assert.equal(parse('bed do dhadkan ek sau chalis').fields.fhr, 140);
  assert.equal(parse('बेड दो धड़कन एक सौ बीस').fields.fhr, 120);
  assert.equal(parse('bed 2 dhadkan ek chaar shunya').fields.fhr, 140);
});

test('English the way nurses say it', () => {
  const r = parse('Bed three, six centimetre, FHR one forty, pulse ninety two, BP one hundred twenty by eighty');
  assert.equal(r.bed, 3);
  assert.equal(r.fields.dilatation, 6);
  assert.equal(r.fields.fhr, 140);
  assert.equal(r.fields.pulse, 92);
  assert.equal(r.fields.bpSys, 120);
  assert.equal(r.fields.bpDia, 80);
});

test('saat (7) and saath (60) stay distinct', () => {
  assert.equal(parse('bed 1 saat centimetre').fields.dilatation, 7);
  assert.equal(parse('bed 1 pulse saath').fields.pulse, 60);
});

test('BP with slash and Fahrenheit temperature', () => {
  const r = parse('bed 4 bp 150/96 temperature 100.4');
  assert.equal(r.fields.bpSys, 150);
  assert.equal(r.fields.bpDia, 96);
  assert.equal(r.fields.tempC, 38);
});

test('bed number with the word number in between', () => {
  assert.equal(parse('बेड नंबर तीन धड़कन 150').bed, 3);
});

test('intents', () => {
  assert.equal(parse('naya patient bed 5 Rekha pehla bachcha chaar centimetre').intent, 'admit');
  assert.equal(parse('naya patient bed 5 Rekha pehla bachcha chaar centimetre').primi, true);
  assert.equal(parse('naya patient bed 5 Rekha pehla bachcha chaar centimetre').name, 'Rekha');
  assert.equal(parse('bed teen refer karo').intent, 'refer');
  assert.equal(parse('bed teen ka status').intent, 'status');
  assert.equal(parse('bed teen delivery ho gayi ladka').intent, 'deliver');
  assert.equal(parse('bed teen pichhla galat dhadkan 150').intent, 'correct');
  assert.equal(parse('sun liya').intent, 'ack');
  assert.equal(parse('meconium hai bed 2').fields.liquor, 'M');
});

test('wake word and yes/no', () => {
  assert.ok(hasWakeWord('Vaani, bed teen'));
  assert.ok(hasWakeWord('वाणी बेड तीन'));
  assert.equal(stripWakeWord('Vaani, bed teen status'), 'bed teen status');
  assert.ok(isYes('haan sahi hai'));
  assert.ok(isYes('हाँ'));
  assert.ok(!isYes('nahi'));
  assert.ok(isNo('नहीं गलत है'));
  assert.ok(isAck('Vaani sun liya'));
});
