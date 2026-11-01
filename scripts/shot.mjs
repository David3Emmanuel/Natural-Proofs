/**
 * A small headless-browser driver for checking the app's rendered states.
 *
 * Chrome is started with a debugging port and driven over the DevTools
 * protocol, so no browser automation dependency is needed. Run it with:
 *   node scripts/shot.mjs <scenario> <out.png> [width] [height] [theme]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const APP = 'http://localhost:5173/';
const PORT = 9333;

const [, , scenario = 'default', out = 'screenshots/shot.png', widthArg = '1440', heightArg = '1100', theme = 'light'] =
  process.argv;
const width = Number(widthArg);
const height = Number(heightArg);

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function getJson(path) {
  const response = await fetch(`http://127.0.0.1:${PORT}${path}`);
  return response.json();
}

const profileDir = resolve(process.env.TEMP ?? '/tmp', `np-shot-${Date.now()}`);
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--disable-extensions',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ],
  { stdio: 'ignore', detached: false },
);

let socket;
let nextId = 1;
const pending = new Map();

function send(method, params = {}) {
  const id = nextId++;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((done, fail) => {
    pending.set(id, { done, fail });
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        fail(new Error(`timed out: ${method}`));
      }
    }, 20000);
  });
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result?.value;
}

async function clickText(text) {  const js = `(() => {
    const target = [...document.querySelectorAll('button, summary, a, option')]
      .find((node) => node.textContent.trim().toLowerCase().includes(${JSON.stringify(text.toLowerCase())}));
    if (!target) return 'missing: ${text}';
    target.click();
    return 'clicked: ${text}';
  })()`;
  return evaluate(js);
}

async function fillSlots() {
  return evaluate(`(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    const selects = [...document.querySelectorAll('.slots select')];
    selects.forEach((select, index) => {
      const options = [...select.options].filter((o) => o.value);
      const option = options[index] ?? options[0];
      if (!option) return;
      setter.call(select, option.value);
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    return 'filled';
  })()`);
}

async function main() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      await getJson('/json/version');
      break;
    } catch {
      await sleep(250);
    }
  }

  const targets = await getJson('/json/list');
  const page = targets.find((target) => target.type === 'page');
  if (!page) throw new Error('no page target');

  socket = new WebSocket(page.webSocketDebuggerUrl);
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { done, fail } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) fail(new Error(message.error.message));
      else done(message.result);
    }
  });
  await new Promise((done, fail) => {
    socket.addEventListener('open', done, { once: true });
    socket.addEventListener('error', fail, { once: true });
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 600,
  });
  await send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: theme }],
  });

  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__errors = [];
window.addEventListener('error', (event) => window.__errors.push(String(event.message)));
window.addEventListener('unhandledrejection', (event) => window.__errors.push(String(event.reason)));`,
  });
  await send('Page.navigate', { url: APP });
  await sleep(2500);

  if (scenario === 'gap' || scenario === 'invalid' || scenario === 'syllogism' || scenario === 'morning') {
    const id = { gap: 'socrates-gap', invalid: 'socrates-gap', syllogism: 'syllogism', morning: 'morning-star' }[scenario];
    await evaluate(`(() => {
      const select = document.querySelector('.toolbar__examples');
      select.value = '${id}';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return 'example set';
    })()`);
    await sleep(1200);
  }

  if (scenario === 'composer') {
    await clickText('Add a sentence');
    await sleep(500);
    await evaluate(`document.querySelectorAll('.composer__shapes .pill')[0].click()`);
    await sleep(400);
    await fillSlots();
    await sleep(600);
    await evaluate(`document.querySelectorAll('.wording')[0].click()`);
    await sleep(600);
  }

  if (scenario === 'words') {
    await clickText('Words');
    await sleep(600);
  }

  if (scenario === 'patterns') {
    await clickText('Words');
    await sleep(600);
    await evaluate(`document.querySelector('.sheet__body').scrollTop = 2000`);
    await sleep(400);
  }

  if (scenario === 'help') {
    await clickText('How it works');
    await sleep(500);
  }

  if (scenario === 'wording') {
    await clickText('say it another way');
    await sleep(400);
  }

  if (scenario === 'wording-list') {
    await clickText('Add a sentence');
    await sleep(500);
    await evaluate(`document.querySelectorAll('.composer__shapes .pill')[0].click()`);
    await sleep(500);
    await fillSlots();
    await sleep(600);
  }

  if (scenario === 'state') {
    await clickText('Add a sentence');
    await sleep(500);
    const report = await evaluate(`JSON.stringify({
      tabs: [...document.querySelectorAll('[role=tab]')].map((t) => t.textContent.slice(0, 24) + ':' + t.getAttribute('aria-selected')),
      selectedPills: [...document.querySelectorAll('.pill--on')].map((p) => p.textContent),
      selectedWordings: [...document.querySelectorAll('.wording--on')].map((p) => p.textContent),
      focused: document.activeElement ? document.activeElement.textContent.slice(0, 30) : null
    })`);
    console.log(`composer: ${report}`);
    await sleep(300);
  }

  if (scenario === 'compound') {
    await clickText('Add a sentence');
    await sleep(500);
    await clickText('Two sentences joined');
    await sleep(300);
    await clickText('If one sentence then another');
    await sleep(500);
    await evaluate(`(() => {
      for (const part of document.querySelectorAll('.slot-sentence')) {
        const tab = [...part.querySelectorAll('[role=tab]')].find((t) => t.textContent.includes('About one thing'));
        if (tab) tab.click();
      }
      return 'grouped';
    })()`);
    await sleep(300);
    await evaluate(`(() => {
      for (const part of document.querySelectorAll('.slot-sentence')) {
        const pill = [...part.querySelectorAll('.pill')].find((p) => p.textContent.includes('One thing is a certain way'));
        if (pill) pill.click();
      }
      return 'shaped';
    })()`);
    await sleep(400);
    await evaluate(`(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      const parts = [...document.querySelectorAll('.slot-sentence')];
      parts.forEach((part, index) => {
        const selects = part.querySelectorAll('.slots select');
        if (selects[0]) {
          setter.call(selects[0], 'socrates');
          selects[0].dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (selects[1]) {
          setter.call(selects[1], index === 0 ? 'Man' : 'Mortal');
          selects[1].dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
      return 'worded';
    })()`);
    await sleep(500);
    await evaluate(`(() => {
      for (const part of document.querySelectorAll('.slot-sentence')) {
        const wording = part.querySelector('.wording');
        if (wording) wording.click();
      }
      return 'wording';
    })()`);
    await sleep(600);
  }

  if (scenario === 'rename') {
    await clickText('Words');
    await sleep(600);
    await evaluate(`(() => {
      const input = document.querySelector('.word__label');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'backstage pass holder');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return 'renamed';
    })()`);
    await sleep(500);
    await evaluate(`document.querySelector('.sheet__head .icon-button').click()`);
    await sleep(500);
  }

  const diagnostics = await evaluate(
    `JSON.stringify({ errors: window.__errors, text: (document.querySelector('#root')?.textContent ?? '').slice(0, 80) })`,
  );
  console.log(`page: ${diagnostics}`);

  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(resolve(out), Buffer.from(shot.data, 'base64'));
  return `wrote ${out}`;
}

try {
  const message = await main();
  console.log(message);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  try {
    socket?.close();
  } catch {
    // ignore
  }
  chrome.kill();
}
