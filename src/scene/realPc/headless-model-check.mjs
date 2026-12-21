// Isolated, headless rendering test. No shared server or browser profile is used.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const out = path.join(root, 'docs/evidence/atx-motherboard-blender/integration');
await mkdir(out, { recursive: true });
const executable = [
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google/Chrome/Application/chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'),
].filter(Boolean).find(existsSync);
if (!executable) throw Error('Chrome or Edge is required for the existing headless test workflow.');
const profile = await mkdtemp(path.join(os.tmpdir(), 'pcworld-model-check-'));
const browser = spawn(executable, ['--headless=new', '--disable-background-networking', '--no-first-run',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--remote-debugging-port=0',
  `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let socket;
try {
  let port;
  for (let i=0; i<300; i++) {
    try { port = Number((await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break; }
    catch { await sleep(100); }
  }
  if (!port) throw Error('Browser debugging port did not start.');
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject) => { socket.once('open',resolve); socket.once('error',reject); });
  let seq=0;
  const pending=new Map(), errors=[];
  socket.on('message', raw => {
    const msg=JSON.parse(raw.toString());
    if (msg.method==='Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails?.exception?.description ?? 'runtime error');
    if (msg.method==='Runtime.consoleAPICalled' && msg.params.type==='error') errors.push(msg.params.args.map(a=>a.value??a.description).join(' '));
    if (!pending.has(msg.id)) return;
    const {resolve,reject}=pending.get(msg.id); pending.delete(msg.id);
    if (msg.error) reject(Error(msg.error.message)); else resolve(msg.result);
  });
  const send = (method,params={}) => new Promise((resolve,reject) => {
    const id=++seq;
    const timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timed out'));},60000);
    pending.set(id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});
    socket.send(JSON.stringify({id,method,params}));
  });
  await send('Runtime.enable'); await send('Page.enable');
  for (const [revision,view] of [
    ['blender','open'],['blender','assembled'],['blender','board'],['blender','rear'],
    ['v2','open'],['v2','assembled'],
  ]) {
    const url=`http://127.0.0.1:5201/src/scene/realPc/board-check.html?revision=${revision}&view=${view}`;
    await send('Page.navigate',{url});
    const deadline=Date.now()+120000;
    let title='';
    while(Date.now()<deadline) {
      const result=await send('Runtime.evaluate',{expression:'document.title',returnByValue:true});
      title=result.result?.value ?? '';
      if(title==='ATX check saved' || title==='ATX check failed') break;
      if(errors.length) break;
      await sleep(500);
    }
    if(title!=='ATX check saved') throw Error(`${revision}-${view}: ${title}; ${errors.slice(-4).join(' | ')}`);
    console.log('Captured',revision,view);
  }
} finally {
  socket?.close();
  browser.kill();
  // The uniquely created temporary profile is left for OS cleanup.
}
