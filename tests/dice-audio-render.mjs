import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after, before } from 'node:test';
import { chromium } from 'playwright';

const moduleText = readFileSync(new URL('../dice-audio.js', import.meta.url), 'utf8');
const origin = 'http://audio.test';
let browser;
let page;

before(async () => {
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  page = await browser.newPage();
  await page.route(origin + '/**', route => route.request().url().endsWith('/dice-audio.js') ?
    route.fulfill({ contentType: 'text/javascript', body: moduleText }) :
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Dice audio render</title>' }));
  await page.route('**/round-audio.js',route=>route.fulfill({contentType:'text/javascript',body:readFileSync(new URL('../round-audio.js', import.meta.url))}));
  await page.route('**/dice-bounce.mp3', route => route.fulfill({contentType:'audio/mpeg', body:readFileSync(new URL('../dice-bounce.mp3', import.meta.url))}));
  await page.goto(origin);
});

after(async () => { await browser?.close(); });

test('score, upper bonus and Yahtzee play distinct short cues only after unlock and while unmuted', async () => {
  const shapes = await page.evaluate(async () => {
    const {createDiceAudio} = await import('/dice-audio.js');
    async function envelope(cue, enabled, unlock) {
      const rate = 16000, ctx = new OfflineAudioContext(1,rate,rate);
      const engine = {state:'running',sampleRate:rate,destination:ctx.destination,currentTime:0};
      for (const name of ['createGain','createBuffer','createOscillator']) engine[name] = ctx[name].bind(ctx);
      const sound = createDiceAudio({audioFactory:() => engine,hidden:() => false});
      sound.set({enabled});
      if (unlock) await sound.unlock();
      sound.play(cue);
      const data = (await ctx.startRendering()).getChannelData(0);
      return data.findLastIndex(sample => Math.abs(sample) > .0002) / rate;
    }
    return Promise.all([envelope('score',true,true),envelope('upper-bonus',true,true),
      envelope('yahtzee-scored',true,true),envelope('upper-bonus',false,true),envelope('score',true,false)]);
  });
  assert.ok(shapes[0] > 0 && shapes[1] > shapes[0] && shapes[2] > shapes[1] && shapes[2] < .7, JSON.stringify(shapes));
  assert.ok(shapes[3] < 0 && shapes[4] < 0);
});

test('a ten-second roll plays only the original clip at landing, including when it loads mid-roll', async () => {
  const result = await page.evaluate(async () => {
    const {createDiceAudio} = await import('/dice-audio.js');
    const rate = 24000;
    const offline = new OfflineAudioContext(1, 11 * rate, rate);
    let now = 0;
    let decoded;
    const ready = new Promise(resolve => { decoded = resolve; });
    const ctx = {
      state:'running', sampleRate:rate, get currentTime() { return now; }, destination:offline.destination,
      async decodeAudioData(bytes) {
        const buffer = await offline.decodeAudioData(bytes);
        setTimeout(decoded, 0);
        return buffer;
      },
    };
    for (const name of ['createGain','createBuffer','createBufferSource','createBiquadFilter','createOscillator'])
      ctx[name] = offline[name].bind(offline);
    const audio = createDiceAudio({audioFactory:()=>ctx,hidden:()=>false});
    audio.set({enabled:true,volume:1});
    await audio.unlock();
    audio.play('throw');
    audio.startRoll(10000);
    await ready;
    now = 3;
    audio.play('impact',1,'wood');
    now = 9.9;
    audio.play('landing');
    const samples = (await offline.startRendering()).getChannelData(0);
    const audible = (a,b) => samples.subarray(a*rate,b*rate).some(v=>Math.abs(v)>0.0001);
    return [audible(0,8.9), audible(8.9,10), audible(10,11)];
  });
  assert.deepEqual(result, [false,true,false]);
});
