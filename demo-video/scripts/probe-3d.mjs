import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1600,1200'] });
const p = await b.newPage();
p.on('console', (m) => m.type() === 'error' && console.log('PAGE ERR', m.text()));
p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await p.setViewport({ width: 1600, height: 1200 });
await p.goto('http://127.0.0.1:4180/index.html#hardware-3d', { waitUntil: 'networkidle0', timeout: 90000 });
await p.waitForFunction(() => window.__pod3d, { timeout: 90000 });
const info = await p.evaluate(() => {
  const a = window.__pod3d; let root = a.byId[a.parts[0]].group; while (root.parent) root = root.parent;
  const kids = root.children.map((c) => `${c.type}:${c.name}:${c.children.length}`);
  return { parts: a.parts, kids, fov: a.camera.fov, labels: a.parts.map((id) => a.byId[id].label || a.byId[id].info?.name) };
});
console.log(JSON.stringify(info, null, 1));
await b.close();
