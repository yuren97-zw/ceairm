// 页面提醒条（public/flight-sync-status.js）的测试：在沙箱里跑脚本，配假的页面和假的定时器。
// 验证只在同步功能启用且有告警时出现、文字按纯文本插入、可以收起、状态读取失败时保持现状、加载后自动开始只读查询。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";

const source = await fs.readFile(new URL("../public/flight-sync-status.js", import.meta.url), "utf8");
const STATUS_URL = "/api/maintenance/flight-sync/status";
const STALE = "今天（2026-12-14）的航班计划还没有同步到系统";
const OFFLINE = "航班自动同步连不上云存储：403 AccessDenied";

function fakeElement() {
  const attach = function (...children) { for (const child of children) { child.parent = this; this.children.push(child); } };
  return {
    style: {}, children: [], attributes: {}, listeners: {}, textContent: "", parent: null,
    append: attach, appendChild: attach,
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, handler) { this.listeners[name] = handler; }
  };
}

// status、fail 可以是值，也可以是每次读取时求值的函数。browser=true 模拟页面环境（有 document 和 fetch），脚本会自行启动。
function harness({ status, fail = false, browser = false } = {}) {
  const made = [], timers = [], requests = [], root = fakeElement();
  const value = current => typeof current === "function" ? current() : current;
  const read = async () => { if (value(fail)) throw new Error("offline"); return value(status); };
  const document = { body: root, createElement() { const node = fakeElement(); made.push(node); return node; } };
  root.ownerDocument = document;
  const context = vm.createContext({
    document,
    setTimeout(fn, ms) { timers.push({ fn, ms, done: false }); return timers.length; },
    clearTimeout() {},
    ...(browser ? { fetch: async (url, options) => { requests.push({ url, options }); return { ok: true, status: 200, json: read }; } } : {})
  });
  vm.runInContext(source, context);
  const fire = async ms => {
    const timer = timers.find(item => !item.done && item.ms === ms);
    assert.ok(timer, `应该有一个 ${ms} 毫秒后触发的定时器`);
    timer.done = true;
    await timer.fn();
    await new Promise(resolve => setImmediate(resolve));       // 等 refresh() 里的 await 走完
  };
  return {
    context, root, made, timers, requests, fire, api: context.flightSyncNotice,
    notice: (extra = {}) => context.flightSyncNotice.createNotice({ fetchStatus: read, root, ...extra })
  };
}

test("alert text is only produced when the sync is enabled and has something to say", () => {
  const { describe } = harness().api;
  assert.equal(describe(null), "");
  assert.equal(describe({ enabled: false, alert: STALE }), "");
  assert.equal(describe({ enabled: true }), "");
  assert.equal(describe({ enabled: true, alert: "   " }), "");
  assert.equal(describe({ enabled: true, alert: `  ${STALE}\n` }), STALE);
});

test("the notice is plain text, updates in place, stays dismissed until the text changes and leaves when the alert clears", async () => {
  let status = { enabled: true, alert: "<b>bold</b> 今天还没有同步" };
  const h = harness({ status: () => status });
  const notice = h.notice();
  assert.deepEqual(h.root.children, []);                           // 加载后不马上出现，等第一次定时检查
  assert.deepEqual(h.timers.map(timer => timer.ms), [3000]);
  assert.equal(await notice.refresh(), status.alert);
  const [bar] = h.root.children;
  assert.equal(bar.id, "flightSyncNotice");
  assert.equal(bar.attributes.role, "alert");
  assert.match(bar.style.cssText, /^position:fixed;/);              // 固定在页面底部，滚动时不跟着走
  assert.match(bar.style.cssText, /z-index:2147483000/);           // 盖在所有页面元素之上
  const [text, button] = bar.children;
  assert.equal(text.textContent, status.alert);                   // 按纯文本插入，告警里的尖括号不会被当成网页
  assert.ok(!("innerHTML" in bar) && !("innerHTML" in text));
  assert.equal(button.textContent, "知道了");
  const created = h.made.length;                                   // 到此只建了提醒条、文字、按钮三个元素

  status = { enabled: true, alert: OFFLINE };
  assert.equal(await notice.refresh(), OFFLINE);
  assert.deepEqual(h.root.children, [bar]);                       // 文字变了原地更新，不重建
  assert.equal(h.made.length, created);
  assert.equal(text.textContent, OFFLINE);

  button.listeners.click();
  assert.deepEqual(h.root.children, []);
  await notice.refresh();
  assert.deepEqual(h.root.children, []);                          // 收起后同一条提醒不再出现
  status = { enabled: true, alert: "有 1 份航班快照没能导入，请人工核对" };
  await notice.refresh();
  assert.equal(h.root.children.length, 1);                       // 换了一条提醒才再次出现
  assert.equal(h.root.children[0].children[0].textContent, status.alert);
  status = { enabled: true, alert: "" };
  assert.equal(await notice.refresh(), "");
  assert.deepEqual(h.root.children, []);                          // 告警消失，提醒条随之消失
  status = { enabled: false, alert: STALE };
  assert.equal(await notice.refresh(), "");                       // 功能没启用就不打扰
});

test("a failed status read leaves whatever is on screen alone", async () => {
  let status = { enabled: true, alert: STALE }, fail = false;
  const h = harness({ status: () => status, fail: () => fail });
  const notice = h.notice();
  await notice.refresh();
  fail = true;
  assert.equal(await notice.refresh(), "");
  assert.equal(h.root.children[0]?.children[0].textContent, STALE);   // 读不到状态时保留原样
  status = { enabled: true, alert: "" };
  fail = false;
  await notice.refresh();
  fail = true;
  assert.equal(await notice.refresh(), "");
  assert.deepEqual(h.root.children, []);                          // 没有提醒时失败也不会凭空弹出
});

test("stop cancels pending checks", async () => {
  const h = harness({ status: { enabled: true, alert: STALE } });
  const timers = new Map(), cleared = [];
  const notice = h.api.createNotice({ fetchStatus: async () => ({ enabled: true, alert: STALE }), root: h.root,
    setTimer(fn, ms) { timers.set(timers.size + 1, { fn, ms }); return timers.size; }, clearTimer(id) { if (id) cleared.push(id); } });
  assert.deepEqual([...timers.values()].map(timer => timer.ms), [3000]);
  notice.stop();
  assert.deepEqual(cleared, [1]);
  assert.equal(await notice.refresh(), "");
  assert.deepEqual(h.root.children, []);
});

test("on the page the script starts itself and only ever reads the status", async () => {
  let status = { enabled: true, alert: STALE };
  const h = harness({ browser: true, status: () => status });
  assert.deepEqual(h.timers.map(timer => timer.ms), [3000]);
  assert.equal(h.requests.length, 0);
  await h.fire(3000);
  const shape = request => [request.url, request.options.credentials, request.options.headers.Accept, request.options.method, request.options.body];
  assert.deepEqual(h.requests.map(shape), [[STATUS_URL, "same-origin", "application/json", undefined, undefined]]);
  assert.equal(h.root.children[0]?.children[0].textContent, STALE);
  assert.deepEqual(h.timers.map(timer => timer.ms), [3000, 60000]);
  status = { enabled: true, alert: "" };
  await h.fire(60000);
  assert.equal(h.requests.length, 2);
  assert.deepEqual(h.root.children, []);
  assert.ok(h.requests.every(request => shape(request)[0] === STATUS_URL && shape(request)[3] === undefined && shape(request)[4] === undefined));
});

test("the page loads the notice script right after config", async () => {
  const html = await fs.readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /<script src="config\.js"><\/script>\s*<script src="flight-sync-status\.js\?v=[\w-]+"><\/script>/);
});
