// 航班计划自动同步的端到端测试：真的把服务拉起来（独立进程、临时数据库、独立端口），对象存储用本机的假服务，
// 走真实的登录、权限校验和「航班计划导入」逻辑，最后落到数据库里。快照的结构照真实数据，内容是编的。
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { beijingDateKey, canonicalJson } from "../flight-sync-cos.mjs";
import { fakeCosServer } from "./fixtures/fake-cos.mjs";

const appRoot = fileURLToPath(new URL("../", import.meta.url));
const DAY = beijingDateKey(new Date());                // 取数工具当天上传的是当天的计划
const BUCKET = "flight-sync-test-1250000000";
// 子进程只带最基本的系统环境变量：同一个进程里别的测试会改 process.env（数据库位置、不监听端口等），不能带过去。
const systemEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(path|home|tmpdir|lang|lc_[a-z]+|user|shell|systemroot|windir|pathext|appdata|localappdata)$/i.test(key)));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const freePort = () => new Promise((resolve, reject) => {
  const probe = net.createServer();
  probe.once("error", reject);
  probe.listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
});

function startApp(env) {
  const child = spawn(process.execPath, ["server.mjs"], { cwd: appRoot, env: { ...systemEnv, NODE_ENV: "test", ...env }, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout.on("data", chunk => { output += chunk; });
  child.stderr.on("data", chunk => { output += chunk; });
  const exited = new Promise(resolve => child.once("close", resolve));
  return { child, exited, output: () => output };
}
async function stop(run) {
  if (run.child.exitCode === null) run.child.kill("SIGKILL");
  await run.exited;
}

function call(port, urlPath, { method = "GET", body, cookie = "", headers = {} } = {}) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path: urlPath, headers: {
      ...(payload ? { "content-type": "application/json", "content-length": payload.length } : {}),
      ...(cookie ? { cookie } : {}),
      ...(method === "POST" ? { origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" } : {}),   // 浏览器发出的写请求带的原点信息
      ...headers } }, res => {
      const chunks = [];
      res.on("data", chunk => chunks.push(chunk));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve({ status: res.statusCode, payload: /json/.test(res.headers["content-type"] || "") && text ? JSON.parse(text) : null,
          cookies: [].concat(res.headers["set-cookie"] || []).map(line => line.split(";")[0]).join("; ") });
      });
    });
    req.on("error", reject);
    req.end(payload || undefined);
  });
}

async function waitUntilListening(port, run) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (run.child.exitCode !== null) throw new Error(`服务启动后就退出了：\n${run.output().slice(-2000)}`);
    try { await call(port, "/"); return; } catch { await sleep(100); }
  }
  throw new Error(`服务没有按时启动：\n${run.output().slice(-2000)}`);
}

async function login(port) {
  const res = await call(port, "/api/login", { method: "POST", body: { username: "54002010", password: "muc2026" } });
  assert.equal(res.status, 200, JSON.stringify(res.payload));
  assert.ok(res.cookies, "登录后应该下发会话 cookie");
  return res.cookies;
}

// 同步功能已启用、桶和执行账号都已配好的一份环境；extra 用来覆盖其中某一项。
const appEnv = (directory, extra = {}) => ({
  HOST: "127.0.0.1", DB_PATH: path.join(directory, "app.sqlite"), UPLOAD_DIR: path.join(directory, "uploads"),
  COS_SECRET_ID: "AKIDtest", COS_SECRET_KEY: "flight-sync-test-secret", COS_BUCKET: "unused-1250000000", COS_REGION: "ap-beijing",
  FLIGHT_SYNC_ENABLED: "1", FLIGHT_SYNC_COS_BUCKET: BUCKET, FLIGHT_SYNC_ACTOR_USER_ID: "54002010",
  FLIGHT_SYNC_INTERVAL_MS: "3600000", FLIGHT_SYNC_ALERT_AFTER: "00:00",       // 一过零点就提醒「今天还没同步」，方便断言
  FLIGHT_SYNC_CLEANUP: "1",                                                    // 打开对账：计划里没有了的机会要清
  ...extra
});
const query = (file, sql) => { const db = new DatabaseSync(file); try { return db.prepare(sql).all().map(row => ({ ...row })); } finally { db.close(); } };

// 照真实快照的字段形态编的三条：短停有进有出、航后只有进港、航前只有出港。
function plan(over = {}) {
  const at = time => `${DAY}T${time}+08:00`;
  return [
    { kind: "短停", tail: "B1001", acType: "320", arrLegId: "9101", depLegId: "9102", arrFlightNo: "MU9101&", arrFlightNoNorm: "MU9101", depFlightNo: "MU9102#", depFlightNoNorm: "MU9102", arrStatus: "OP", depStatus: "OP", standIn: "113", standOut: "113", note: "",
      sta: at("08:05"), eta: at("08:01"), ata: null, std: at("09:30"), etd: at("09:30"), atd: null, ...over },
    { kind: "航后", tail: "B1002", acType: "321", arrLegId: "9103", depLegId: "", arrFlightNo: "MU9103&", arrFlightNoNorm: "MU9103", depFlightNo: "", depFlightNoNorm: "", arrStatus: "OP", depStatus: "", standIn: "120", standOut: "", note: "",
      sta: at("19:05"), eta: null, ata: null, std: null, etd: null, atd: null },
    { kind: "航前", tail: "B1003", acType: "321", arrLegId: "", depLegId: "9104", arrFlightNo: "", arrFlightNoNorm: "", depFlightNo: "MU9104#", depFlightNoNorm: "MU9104", arrStatus: "", depStatus: "OP", standIn: "", standOut: "117", note: "",
      sta: null, eta: null, ata: null, std: at("07:20"), etd: null, atd: null }
  ];
}
const snapshot = items => ({ schema: 1, airport: "TAO", flightDate: DAY, generatedAt: `${DAY}T17:30:00+08:00`, source: "FOIS selectFlightLegs",
  legCount: { arr: items.length, dep: items.length }, opportunityCount: items.length,
  contentSha256: createHash("sha256").update(canonicalJson(items)).digest("hex"), opportunities: items });
const object = (time, tag) => `inbound/TAO/${DAY}/${time}_${tag}.json`;
const upload = (files, key, value) => files.set(key, Buffer.from(JSON.stringify(value)));

async function session(port, cookie) {
  // 服务启动 10 秒后会自己查第一轮；手动触发如果撞上它正在查，等它查完再来。
  const poll = async (options = {}) => {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const res = await call(port, "/api/maintenance/flight-sync/run", { method: "POST", body: {}, cookie, ...options });
      if (res.payload?.result?.skipped !== "busy") return res;
      await sleep(100);
    }
    throw new Error("同步一直处于「忙」状态");
  };
  return {
    poll,
    status: async () => (await call(port, "/api/maintenance/flight-sync/status", { cookie })).payload
  };
}

test("a running server turns snapshots in the bucket into opportunities through the real import logic", async t => {
  const files = new Map();
  const cos = await fakeCosServer(files);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "ceairm-flight-sync-"));
  const port = await freePort();
  const run = startApp(appEnv(directory, { PORT: String(port), FLIGHT_SYNC_COS_ENDPOINT: `http://127.0.0.1:${cos.port}` }));
  t.after(async () => { await stop(run); cos.server.close(); await fs.rm(directory, { recursive: true, force: true }); });
  await waitUntilListening(port, run);
  const cookie = await login(port);
  const { poll } = await session(port, cookie);
  const database = path.join(directory, "app.sqlite");

  cos.setDeny(403);                                                  // 密钥没配对或权限被收回：还从没成功过，立刻报出来
  const denied = await poll();
  assert.match(String(denied.payload.result.error), /Access Denied/);
  assert.equal(denied.payload.status.alert, "航班自动同步连不上云存储：Access Denied.");
  cos.setDeny(0);
  const empty = await poll();                                        // 恢复后不用人工干预
  assert.equal(empty.payload.result.error, undefined, JSON.stringify(empty.payload));
  assert.equal(empty.payload.result.applied, 0);
  assert.equal(empty.payload.status.alert, `今天（${DAY}）的航班计划还没有同步到系统`);
  assert.equal(empty.payload.status.bucket, BUCKET);

  // 有人在页面上手工录了计划里的那班航后（停到别的机位）：自动同步认出它，不修改、不另建。
  const manualRow = { date: DAY, flightNo: "MU9103&", aircraftNo: "B1002", aircraftType: "321", workKind: "航后", stand: "777", plannedArrival: "1905" };
  const manual = await call(port, "/api/maintenance/flights", { method: "POST", cookie, body: manualRow });
  assert.equal(manual.status, 201, JSON.stringify(manual.payload));

  upload(files, object("0800", "aaaaaaaa"), snapshot(plan()));
  const first = await poll();
  assert.deepEqual([first.payload.result.applied, first.payload.result.created, first.payload.result.manual], [1, 2, 1],
    JSON.stringify({ ...first.payload, inbox: query(database, "select status, error from maintenance_flight_sync_inbox") }));
  assert.equal(first.payload.status.alert, "");
  assert.deepEqual(first.payload.status.followUps, { redispatched: [], suspended: [], vanished: [], alert: "" });   // 真服务里从业务留痕读出来，目前没有要跟进的
  assert.match(first.payload.status.todayAppliedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual(query(database, "select aircraft_no as tail, aircraft_type as type, stand, planned_arrival as arrival, planned_departure as departure, work_kind as kind, status, source, created_by as actor from maintenance_flights order by tail"), [
    { tail: "B1001", type: "320", stand: "113", arrival: "0805", departure: "0930", kind: "短停", status: "未派工", source: "航班同步", actor: "54002010" },
    { tail: "B1002", type: "321", stand: "777", arrival: "1905", departure: "", kind: "航后", status: "未派工", source: "手工录入", actor: "54002010" },
    { tail: "B1003", type: "321", stand: "117", arrival: "", departure: "0720", kind: "航前", status: "未派工", source: "航班同步", actor: "54002010" }
  ]);
  assert.deepEqual(query(database, "select detail from audit_logs where action='maintenance_import' order by created_at"), [
    { detail: "维修机会新增 2 条，更新 0 条，非例行 0 条，人工录入 1 条未改动" }
  ]);
  assert.equal((await poll()).payload.result.applied, 0);            // 处理过的快照不会再碰

  const moved = plan().map(row => ({ ...row, standIn: "301", standOut: "301" }));   // 三条的机位都换了
  upload(files, object("1730", "bbbbbbbb"), snapshot(moved));
  const update = await poll();
  assert.deepEqual([update.payload.result.applied, update.payload.result.created, update.payload.result.updated, update.payload.result.manual], [1, 0, 2, 1], JSON.stringify(update.payload));
  assert.deepEqual(query(database, "select aircraft_no as tail, stand, source from maintenance_flights order by tail"), [   // 两条跟着新快照走，人工录的那条原样
    { tail: "B1001", stand: "301", source: "航班同步" }, { tail: "B1002", stand: "777", source: "手工录入" }, { tail: "B1003", stand: "301", source: "航班同步" }
  ]);

  upload(files, object("1800", "cccccccc"), snapshot(moved));
  cos.setDeny(403);                                                  // 刚成功过，这类抖动先观察十分钟，不马上打扰
  assert.match(String((await poll()).payload.result.error), /Access Denied/);
  cos.setDeny(0);
  const recovered = await poll();                                    // 恢复后漏掉的这份照常处理
  assert.deepEqual([recovered.payload.result.applied, recovered.payload.result.created, recovered.payload.result.updated, recovered.payload.result.manual], [1, 0, 0, 1], JSON.stringify(recovered.payload));
  assert.equal(recovered.payload.status.alert, "");

  // 新一份计划里少了航后和航前：航前是同步建的、没人动过，对账时清掉；航后是人工录入的，不在计划里也不碰
  const cancelled = snapshot([moved[0]]);
  upload(files, object("1810", "dddddddd"), cancelled);
  const cleaned = await poll();
  assert.deepEqual([cleaned.payload.result.applied, cleaned.payload.result.cleaned, cleaned.payload.result.vanished], [1, 1, 0], JSON.stringify(cleaned.payload));
  assert.deepEqual(query(database, "select aircraft_no as tail, source from maintenance_flights order by tail"), [{ tail: "B1001", source: "航班同步" }, { tail: "B1002", source: "手工录入" }]);
  assert.deepEqual(query(database, "select detail from audit_logs where action='maintenance_import_cleanup'"), [{ detail: "航班计划对账：清理 1 条，待人工确认 0 条" }]);
  assert.equal(cleaned.payload.status.alert, "");
  upload(files, object("1820", "eeeeeeee"), snapshot(moved));         // 航前又回来了：重新建一条
  const back = await poll();
  assert.equal(back.payload.result.created, 1, JSON.stringify({ ...back.payload, flights: query(database, "select aircraft_no, work_kind, source from maintenance_flights"), inbox: query(database, "select object_key, status, error, created_count from maintenance_flight_sync_inbox order by object_key") }));

  const tampered = snapshot(moved);
  tampered.opportunities[0].standIn = "999";                         // 改了内容但没有重算哈希
  upload(files, object("1830", "ffffffff"), tampered);
  const refused = await poll();
  assert.equal(refused.payload.result.rejected, 1);
  assert.match(refused.payload.status.alert, /^有 1 份航班快照没能导入，请人工核对（\d\d-\d\d：快照内容与 contentSha256 对不上/);
  assert.equal(query(database, "select stand from maintenance_flights where work_kind='短停'")[0].stand, "301");   // 被拒绝的快照不改动已有数据
  assert.deepEqual(query(database, "select status, created_count as created, updated_count as updated from maintenance_flight_sync_inbox order by object_key"), [
    { status: "applied", created: 2, updated: 0 }, { status: "applied", created: 0, updated: 2 },
    { status: "applied", created: 0, updated: 0 }, { status: "applied", created: 0, updated: 0 }, { status: "applied", created: 1, updated: 0 },
    { status: "rejected", created: 0, updated: 0 }
  ]);

  assert.equal((await call(port, "/api/maintenance/flight-sync/status")).status, 401);       // 没登录
  assert.equal((await poll({ cookie: "" })).status, 401);
  assert.equal((await poll({ headers: { origin: "https://evil.example" } })).status, 403);   // 别的网站不能触发
  assert.equal((await poll({ headers: { origin: "", "sec-fetch-site": "" } })).status, 403);  // 说不清来路的请求也不行
});

test("a server with the sync switched on but not configured says so instead of staying quiet", async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "ceairm-flight-sync-"));
  const port = await freePort();
  const run = startApp(appEnv(directory, { PORT: String(port), FLIGHT_SYNC_COS_BUCKET: "" }));   // 密钥有了，桶名没配
  t.after(async () => { await stop(run); await fs.rm(directory, { recursive: true, force: true }); });
  await waitUntilListening(port, run);
  const { poll, status } = await session(port, await login(port));
  const report = await status();
  assert.equal(report.enabled, true);
  assert.match(report.problem, /没有配置中转桶/);
  assert.equal(report.alert, `航班自动同步没有生效：${report.problem}`);
  const manual = await poll();
  assert.deepEqual(manual.payload.result, { skipped: "config", problem: report.problem });
});

test("the self-check commands print the status, write nothing in check mode and exit with 1 when attention is needed", async t => {
  const files = new Map();
  upload(files, object("0800", "aaaaaaaa"), snapshot(plan()));
  const cos = await fakeCosServer(files);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "ceairm-flight-sync-"));
  t.after(async () => { cos.server.close(); await fs.rm(directory, { recursive: true, force: true }); });
  const database = path.join(directory, "app.sqlite");
  const selfCheck = async flag => {
    const run = startApp(appEnv(directory, { MUC_NO_LISTEN: "1", [flag]: "1", FLIGHT_SYNC_COS_ENDPOINT: `http://127.0.0.1:${cos.port}` }));
    const timer = setTimeout(() => run.child.kill("SIGKILL"), 30000);   // 自检命令应当做完就退出，卡住就结束它
    const code = await run.exited;
    clearTimeout(timer);
    const output = run.output(), start = output.lastIndexOf("\n{");
    return { code, report: JSON.parse(output.slice(start < 0 ? 0 : start + 1)), output };
  };

  const check = await selfCheck("FLIGHT_SYNC_CHECK_ONLY");
  assert.equal(check.code, 1, check.output);                          // 今天的计划还没同步，需要有人知道
  assert.deepEqual([check.report.lastResult.mode, check.report.lastResult.listed, check.report.lastResult.applied], ["check", 1, 0]);
  assert.match(check.report.alert, /还没有同步到系统/);
  assert.deepEqual(query(database, "select count(*) as n from maintenance_flights"), [{ n: 0 }]);   // 巡检不写业务数据

  const apply = await selfCheck("FLIGHT_SYNC_RUN_ONCE");
  assert.equal(apply.code, 0, apply.output);
  assert.equal(apply.report.alert, "");
  assert.equal(query(database, "select count(*) as n from maintenance_flights")[0].n, 3);
});
