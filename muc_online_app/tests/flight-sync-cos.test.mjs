// 航班计划自动同步（COS 轮询）的单元测试：不起整个服务，用内存数据库、假的对象存储和假的导入逻辑验证编排；
// 另外用真实 SDK 指向本机的假对象存储，验证列目录（含分页）和带读取范围取对象。
// 快照的结构照真实数据，内容是编的；不把真实航班计划放进仓库。
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import COS from "cos-nodejs-sdk-v5";
import { fakeCosServer } from "./fixtures/fake-cos.mjs";
import { FLIGHT_SYNC_SCHEMA, beijingDateKey, canonicalJson, createCosFlightStore, createFlightSync, parseFlightSnapshot, toImportRows } from "../flight-sync-cos.mjs";

const DATE = "2026-12-14";
const PREFIX = `inbound/TAO/${DATE}/`;
const sha = value => createHash("sha256").update(canonicalJson(value)).digest("hex");
const body = value => Buffer.from(JSON.stringify(value));

function item(day, over = {}) {
  return { kind: "短停", tail: "B1001", acType: "A321", arrLegId: "9001", depLegId: "9002", arrFlightNo: "MU1001&", arrFlightNoNorm: "MU1001",
    depFlightNo: "MU1002&", depFlightNoNorm: "MU1002", arrStatus: "OP", depStatus: "OP", standIn: "113", standOut: "113", note: "",
    sta: `${day}T08:05+08:00`, eta: null, ata: null, std: `${day}T09:30+08:00`, etd: null, atd: null, ...over };
}
const second = day => item(day, { tail: "B1002", arrFlightNo: "MU1003&", depFlightNo: "MU1004&" });
function snapshot(day, items) {
  return { schema: 1, airport: "TAO", flightDate: day, generatedAt: `${day}T08:00:00+08:00`, source: "FOIS selectFlightLegs",
    legCount: { arr: items.length, dep: items.length }, opportunityCount: items.length, contentSha256: sha(items), opportunities: items };
}

function harness({ config = {}, now = () => new Date("2026-12-14T01:00:00Z"), actor = { user: { id: "actor-1", name: "航班同步" } }, store, followUps = null, reconcile = defaultReconcile } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(FLIGHT_SYNC_SCHEMA);
  const files = new Map();
  const calls = { list: 0, read: [], prepared: [], committed: [], reconciled: [], bumped: 0 };
  const world = new Map();
  const fakeStore = store || {
    async list(prefix) { calls.list += 1; return [...files.keys()].filter(key => key.startsWith(prefix)).sort().map(key => ({ key, size: files.get(key).length })); },
    async read(key) { calls.read.push(key); if (!files.has(key)) throw new Error("NoSuchKey"); return files.get(key); }
  };
  // 假的导入逻辑：按「日期 + 航班号」记账，返回新建和更新的条数；机号写成 BAD 时模拟既有的校验错误（rules.refuse 置为 false 相当于规则放开了），
  // 机号写成 MANUAL 的行模拟「对上了人工录入的机会」：既有的导入逻辑会把它挑出来跳过；
  // 写成 LOCKED 的行模拟「已有报工、这次不动」：同步时挂起（其余照常），并算作退回未派工之外的另一类跟进事项。
  const keyOf = row => `${row.date}|${row.flightNo || row.departureFlightNo}`;
  const rules = { refuse: true };
  const manualRows = rows => rows.filter(row => row.aircraftNo === "MANUAL").map(row => ({ rowNumber: row.rowNumber, flightNo: row.flightNo || row.departureFlightNo }));
  const prepareImport = (rows, who, options) => {
    calls.prepared.push({ rows, who, options });
    const errors = rules.refuse ? rows.filter(row => row.aircraftNo === "BAD").map(row => ({ rowNumber: row.rowNumber, field: "匹配", detail: "同日同地点匹配到多个同航班号的维修机会，请人工核对" })) : [];
    const manualSkipped = manualRows(rows), suspended = rows.filter(row => row.aircraftNo === "LOCKED").map(row => ({ id: `lock-${row.rowNumber}`, rowNumber: row.rowNumber, flightNo: row.flightNo || row.departureFlightNo }));
    const live = rows.filter(row => !["MANUAL", "LOCKED"].includes(row.aircraftNo));
    let created = 0, updated = 0;
    for (const row of live) {
      const existing = world.get(keyOf(row));
      if (!existing) created += 1; else if (JSON.stringify(existing) !== JSON.stringify(row)) updated += 1;
    }
    return { errors, manualSkipped, suspended, summary: { created, updated, manualSkipped: manualSkipped.length, suspended: suspended.length }, previewToken: `token-${calls.prepared.length}` };
  };
  const commitImport = (rows, who, token, options) => {
    calls.committed.push({ rows, who: who.id, token, options });
    const live = rows.filter(row => !["MANUAL", "LOCKED"].includes(row.aircraftNo));
    let created = 0;
    for (const row of live) if (!world.has(keyOf(row))) created += 1;
    for (const row of live) world.set(keyOf(row), row);
    return { created, subCreated: 0, skipped: rows.filter(row => row.aircraftNo === "MANUAL").length, redispatched: 0, suspended: rows.filter(row => row.aircraftNo === "LOCKED").length };
  };
  const service = createFlightSync({ db, store: fakeStore, resolveActor: () => actor, prepareImport, commitImport,
    afterApply: () => { calls.bumped += 1; }, readFollowUps: followUps, reconcile: (rows, who) => reconcile(rows, who, world, calls), now, config: { enabled: true, bucket: "flight-sync-1", region: "ap-beijing", intervalMs: 60000, ...config } });
  return {
    db, calls, world, service, files, rules,
    put(key, value) { files.set(key, Buffer.isBuffer(value) ? value : body(value)); },
    inbox: () => db.prepare("select object_key,flight_date,status,attempts,created_count,updated_count,error from maintenance_flight_sync_inbox order by object_key").all()
  };
}
const only = key => ({ async list() { return [{ key, size: 10 }]; } });
// 假的对账：台账里不在这次计划中的行当作计划里已经没有了，直接清掉
const defaultReconcile = (rows, who, world, calls) => {
  calls.reconciled.push({ count: rows.length, who: who.id });
  const stale = [...world.keys()].filter(key => !rows.some(row => `${row.date}|${row.flightNo || row.departureFlightNo}` === key));
  for (const key of stale) world.delete(key);
  return { deleted: stale.length, vanished: [] };
};

test("snapshot parsing matches the Python tool's canonical hash and import rows match the import file", () => {
  // 期望哈希由取数工具的 json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False) 算出。
  const sample = [
    { kind: "短停", tail: "未定机号", acType: "73V", arrLegId: "1", depLegId: "2", arrFlightNo: "MU1&", arrFlightNoNorm: "MU1", depFlightNo: "CES2#", depFlightNoNorm: "MU2", arrStatus: "OP", depStatus: "OP", standIn: "", standOut: "113", note: '进出港机位不同 "引号" 反斜杠\\ 换行\n', sta: "2026-12-14T01:05+08:00", eta: null, ata: null, std: null, etd: null, atd: null },
    { kind: "航后", tail: "B-11AA", acType: "A321", arrLegId: "360189737", depLegId: "", arrFlightNo: "MU6166&", arrFlightNoNorm: "MU6166", depFlightNo: "", depFlightNoNorm: "", arrStatus: "OP", depStatus: "", standIn: "120", standOut: "", note: "", sta: "2026-12-13T19:05+08:00", eta: "2026-12-13T18:43+08:00", ata: "2026-12-13T18:53+08:00", std: null, etd: null, atd: null }
  ];
  assert.equal(sha(sample), "bc41c4495901b20fa61d9073b56f5183dc4e12690bb17cade9af23ad4c14ba69");
  const snap = snapshot(DATE, [
    item(DATE, { sta: `${DATE}T23:50+08:00`, std: "2026-12-15T01:20+08:00", standIn: "", standOut: "114" }),
    item(DATE, { kind: "航后", depFlightNo: "", depLegId: "", std: null, standIn: "149" }),
    item(DATE, { kind: "航前", arrFlightNo: "", arrLegId: "", sta: null, standIn: "", standOut: "117" })
  ]);
  const parsed = parseFlightSnapshot(body(snap), { airport: "TAO", date: DATE });
  assert.deepEqual(toImportRows(parsed), [
    { rowNumber: 1, date: DATE, flightNo: "MU1001&", departureFlightNo: "MU1002&", aircraftNo: "B1001", aircraftType: "A321", stand: "114", plannedArrival: "2350", plannedDeparture: "0120+", workKind: "短停" },
    { rowNumber: 2, date: DATE, flightNo: "MU1001&", departureFlightNo: "", aircraftNo: "B1001", aircraftType: "A321", stand: "149", plannedArrival: "0805", plannedDeparture: "", workKind: "航后" },
    { rowNumber: 3, date: DATE, flightNo: "", departureFlightNo: "MU1002&", aircraftNo: "B1001", aircraftType: "A321", stand: "117", plannedArrival: "", plannedDeparture: "0930", workKind: "航前" }
  ]);
  assert.equal(beijingDateKey(new Date("2026-12-13T17:30:00Z")), "2026-12-14");
});

test("snapshots that are malformed, tampered with or outside the expected shape are rejected", () => {
  const items = [item(DATE)];
  const accept = value => parseFlightSnapshot(body(value), { airport: "TAO", date: DATE });
  const reject = value => assert.throws(() => accept(value), error => error.flightSyncRejection === true);
  assert.equal(accept(snapshot(DATE, items)).opportunities.length, 1);
  reject({ ...snapshot(DATE, items), schema: 2 });
  reject({ ...snapshot(DATE, items), airport: "SHA" });
  reject({ ...snapshot(DATE, items), flightDate: "2026-12-13" });
  reject({ ...snapshot(DATE, items), opportunityCount: 5 });
  reject({ ...snapshot(DATE, items), contentSha256: "0".repeat(64) });
  const tampered = snapshot(DATE, items);
  tampered.opportunities[0].standIn = "999";           // 改了内容但没有重新算哈希
  reject(tampered);
  reject(snapshot(DATE, [item(DATE, { arrFlightNo: "XX1234" })]));
  reject(snapshot(DATE, [item(DATE, { depFlightNo: "MU1002'; drop" })]));
  reject(snapshot(DATE, [item(DATE, { kind: "热备机" })]));
  reject(snapshot(DATE, [item(DATE, { tail: "<script>" })]));
  reject(snapshot(DATE, [item(DATE, { sta: "2026-12-14T08:05Z" })]));       // 时刻必须带 +08:00 时区
  reject(snapshot(DATE, [item(DATE, { depFlightNo: "" })]));                // 短停必须有进、出港两个航班号
  reject(snapshot(DATE, []));
  assert.throws(() => parseFlightSnapshot(Buffer.from("not json"), { airport: "TAO", date: DATE }), /JSON/);
});

test("the first snapshot creates opportunities and later polls do not process it again", async () => {
  const h = harness();
  h.put(`${PREFIX}0800_11111111.json`, snapshot(DATE, [item(DATE), second(DATE)]));
  const first = await h.service.tick();
  assert.equal(first.applied, 1);
  assert.equal(first.created, 2);
  assert.equal(h.calls.committed.length, 1);
  assert.equal(h.calls.committed[0].token, "token-1");          // 提交带回预览令牌，与手工导入同一条路径
  assert.equal(h.calls.committed[0].who, "actor-1");
  assert.deepEqual(h.calls.prepared[0].options, { sync: true });          // 以自动同步的身份走导入：来源记「航班同步」，不碰人工录入的机会
  assert.deepEqual(h.calls.committed[0].options, { sync: true });
  assert.equal(h.calls.bumped, 1);                              // 入库后刷新页面
  assert.equal(h.world.size, 2);
  const again = await h.service.tick();
  assert.equal(again.applied, 0);
  assert.equal(h.calls.committed.length, 1);
  assert.equal(h.calls.prepared.length, 1);                     // 已处理过的快照连导入校验都不再跑
  assert.deepEqual(h.inbox().map(row => [row.object_key, row.status, row.created_count]), [[`${PREFIX}0800_11111111.json`, "applied", 2]]);
});

test("rows that match an opportunity someone entered by hand are skipped, counted and never committed", async () => {
  const h = harness();
  const manual = item(DATE, { tail: "MANUAL", arrFlightNo: "MU1003&", depFlightNo: "MU1004&" });
  h.put(`${PREFIX}0800_11111111.json`, snapshot(DATE, [item(DATE), manual]));
  const result = await h.service.tick();
  assert.deepEqual([result.applied, result.created, result.manual], [1, 1, 1]);
  assert.equal(h.world.has(`${DATE}|MU1003&`), false);                       // 人工录入的那一行不进库
  assert.deepEqual(h.inbox().map(row => [row.status, row.created_count]), [["applied", 1]]);
  h.put(`${PREFIX}0900_22222222.json`, snapshot(DATE, [item(DATE, { standIn: "115" }), manual]));   // 快照更新后，人工录入的机会照旧不动
  const update = await h.service.tick();
  assert.deepEqual([update.created, update.updated, update.manual], [0, 1, 1]);
  assert.equal(h.world.has(`${DATE}|MU1003&`), false);
});

test("only the newest snapshot of a day is applied; a later snapshot updates what changed", async () => {
  const h = harness();
  const morning = snapshot(DATE, [item(DATE), second(DATE)]);
  const cancelled = item(DATE, { tail: "B1003", arrFlightNo: "MU1005&", depFlightNo: "MU1006&" });
  const earlyItems = [...morning.opportunities, cancelled];
  h.put(`${PREFIX}0800_aaaaaaaa.json`, { ...morning, opportunities: earlyItems, opportunityCount: earlyItems.length, contentSha256: sha(earlyItems) });
  h.put(`${PREFIX}1730_bbbbbbbb.json`, morning);               // 最新的一份里 B1003 那班已经取消
  const result = await h.service.tick();
  assert.deepEqual([result.listed, result.superseded, result.applied, result.created, result.latest], [2, 1, 1, 2, `${PREFIX}1730_bbbbbbbb.json`]);
  assert.equal(h.world.has(`${DATE}|MU1005&`), false);          // 早先那份里后来消失的班次不会被建出来
  assert.deepEqual(h.inbox().map(row => [row.object_key, row.status, row.error]), [
    [`${PREFIX}0800_aaaaaaaa.json`, "superseded", "已被更新的快照取代：1730_bbbbbbbb.json"],
    [`${PREFIX}1730_bbbbbbbb.json`, "applied", ""]
  ]);
  h.put(`${PREFIX}1800_cccccccc.json`, snapshot(DATE, [item(DATE, { standIn: "115" }), second(DATE)]));
  const update = await h.service.tick();
  assert.deepEqual([update.applied, update.created, update.updated], [1, 0, 1]);
  assert.equal(h.world.get(`${DATE}|MU1001&`).stand, "115");
  assert.equal(h.calls.bumped, 2);
  h.put(`${PREFIX}1830_dddddddd.json`, snapshot(DATE, [item(DATE, { standIn: "115" }), second(DATE)]));
  const unchanged = await h.service.tick();
  assert.deepEqual([unchanged.applied, unchanged.created + unchanged.updated], [1, 0]);     // 没有变化就不写库
  assert.equal(h.calls.committed.length, 2);
});

test("snapshots older than yesterday are skipped; yesterday and tomorrow are in range", async () => {
  const h = harness();
  for (const day of ["2026-12-10", "2026-12-13", "2026-12-15", "2026-12-14"]) h.put(`inbound/TAO/${day}/0800_11111111.json`, snapshot(day, [item(day)]));
  const result = await h.service.tick();
  assert.deepEqual([result.stale, result.applied, result.created], [1, 3, 3]);
  assert.deepEqual(h.inbox().map(row => [row.flight_date, row.status]), [["2026-12-10", "stale"], ["2026-12-13", "applied"], ["2026-12-14", "applied"], ["2026-12-15", "applied"]]);
});

test("files that are not snapshots are ignored without touching the inbox", async () => {
  const h = harness();
  h.put(`${PREFIX}0800_11111111.json`, snapshot(DATE, [item(DATE)]));
  h.put("inbound/TAO/notes.txt", "not a snapshot");
  h.put("inbound/SHA/2026-12-14/0800_11111111.json", { schema: 1 });        // 其他机场暂不同步
  h.put(`${PREFIX}0800_11111111.csv`, "date,flightNo");                    // 文件名格式也不对的
  const result = await h.service.tick();
  assert.equal(result.listed, 4);
  assert.equal(result.applied, 1);
  assert.equal(h.inbox().length, 1);
  assert.deepEqual([...h.service.status().ignoredKeys].sort(), ["inbound/SHA/2026-12-14/0800_11111111.json", `${PREFIX}0800_11111111.csv`, "inbound/TAO/notes.txt"]);
});

test("a snapshot the import rules refuse is recorded, raises an alert with the reason and is retried the next day", async () => {
  let clock = new Date("2026-12-14T01:00:00Z");
  const h = harness({ now: () => clock });
  h.put(`${PREFIX}0800_11111111.json`, snapshot(DATE, [item(DATE), item(DATE, { tail: "BAD" })]));
  const result = await h.service.tick();
  assert.equal(result.rejected, 1);
  assert.equal(h.calls.committed.length, 0);                               // 校验不过整份不导入
  const reason = "导入校验未通过：第 2 行匹配，同日同地点匹配到多个同航班号的维修机会，请人工核对";
  assert.deepEqual(h.inbox().map(row => [row.status, row.attempts, row.error]), [["rejected", 1, reason]]);
  assert.equal(h.service.status().alert, `有 1 份航班快照没能导入，请人工核对（12-14：${reason}）`);
  assert.equal(h.service.status().failures[0].key, `${PREFIX}0800_11111111.json`);
  await h.service.tick();
  assert.equal(h.calls.prepared.length, 1);                                // 当天不再重跑
  clock = new Date("2026-12-15T01:01:00Z");                                // 隔天再试一次，这时导入规则已经修好
  h.rules.refuse = false;
  const retry = await h.service.tick();
  assert.deepEqual([retry.applied, retry.created], [1, 2]);
  assert.equal(h.calls.prepared.length, 2);
  assert.deepEqual(h.inbox().map(row => [row.status, row.attempts]), [["applied", 2]]);
  assert.equal(h.service.status().alert, "今天（2026-12-15）的航班计划还没有同步到系统");
});

test("rows the import logic suspends are counted while the rest of the snapshot is still applied", async () => {
  const h = harness();
  const locked2 = () => item(DATE, { tail: "LOCKED", arrFlightNo: "MU1003&", depFlightNo: "MU1005&" });
  const locked = item(DATE, { tail: "LOCKED", arrFlightNo: "MU1003&", depFlightNo: "MU1004&" });
  h.put(`${PREFIX}0800_11111111.json`, snapshot(DATE, [item(DATE), locked]));
  const result = await h.service.tick();
  assert.deepEqual([result.applied, result.created, result.redispatched, result.suspended], [1, 1, 0, 1]);
  assert.equal(h.world.has(`${DATE}|MU1003&`), false);                        // 挂起的那一行没有入库
  assert.deepEqual(h.inbox().map(row => [row.object_key, row.status]), [[`${PREFIX}0800_11111111.json`, "applied"]]);   // 整份快照算导入成功
  // 一份新快照里只有已提报的那条变了：没有别的改动也要走一遍提交，挂起才留得下痕；页面不用刷新
  h.put(`${PREFIX}0900_22222222.json`, snapshot(DATE, [item(DATE), item(DATE, { tail: "LOCKED", arrFlightNo: "MU1003&", depFlightNo: "MU1005&" })]));
  const only = await h.service.tick();
  assert.deepEqual([only.applied, only.created, only.updated, only.suspended], [1, 0, 0, 1]);
  assert.equal(h.calls.committed.length, 2);
  assert.equal(h.calls.bumped, 1);
  h.put(`${PREFIX}1000_33333333.json`, snapshot(DATE, [item(DATE), locked2()]));   // 与上一份完全一样：仍然走一遍提交（之前挂起的可能恢复了，要了结），页面不刷新
  const same = await h.service.tick();
  assert.deepEqual([same.applied, same.created, same.updated, same.suspended], [1, 0, 0, 1]);
  assert.equal(h.calls.committed.length, 3);
  assert.equal(h.calls.bumped, 1);
});

test("follow-ups read from the business data join the page alert and stand on their own", async () => {
  const notice = "有 1 条维修机会已有报工，没能按最新航班计划更新，请人工核对（MU1003&）";
  const h = harness({ followUps: () => ({ alert: notice, redispatched: [], suspended: [{ id: "f1" }] }), config: { alertAfter: "00:00" } });
  await h.service.tick();                                                     // 还没有当天的快照：两条提醒接在一起
  assert.equal(h.service.status().alert, `今天（${DATE}）的航班计划还没有同步到系统；${notice}`);
  assert.deepEqual(h.service.status().attention, { rejected: 0, failed: 0, redispatched: 0, suspended: 1, vanished: 0 });
  h.put(`${PREFIX}0800_11111111.json`, snapshot(DATE, [item(DATE)]));
  await h.service.tick();
  assert.equal(h.service.status().alert, notice);                             // 没有别的告警时它自己就是那条提醒
  const plain = harness();
  assert.equal(plain.service.status().followUps, null);
  assert.deepEqual(plain.service.status().attention, { rejected: 0, failed: 0, redispatched: 0, suspended: 0, vanished: 0 });
});

test("cleanup runs once the snapshot is in, only when switched on", async () => {
  const off = harness();
  off.put(`${PREFIX}0800_11111111.json`, snapshot(DATE, [item(DATE), second(DATE)]));
  await off.service.tick();
  off.put(`${PREFIX}0900_22222222.json`, snapshot(DATE, [item(DATE)]));
  const untouched = await off.service.tick();
  assert.deepEqual([untouched.cleaned, off.world.size, off.calls.reconciled.length], [0, 2, 0]);    // 开关没开：计划里少了的那条留着
  assert.equal(off.service.status().cleanup, false);

  const on = harness({ config: { cleanup: true } });
  on.put(`${PREFIX}0800_11111111.json`, snapshot(DATE, [item(DATE), second(DATE)]));
  const first = await on.service.tick();
  assert.deepEqual([first.cleaned, on.calls.reconciled.length, on.calls.bumped], [0, 1, 1]);        // 入库之后对账，这次没有多余的
  on.put(`${PREFIX}0900_22222222.json`, snapshot(DATE, [item(DATE)]));
  const later = await on.service.tick();
  assert.deepEqual([later.applied, later.created, later.updated, later.cleaned, on.world.size], [1, 0, 0, 1, 1]);   // 没有字段变化也要对账：少了的那条清掉
  assert.deepEqual(on.calls.reconciled.at(-1), { count: 1, who: "actor-1" });
  assert.equal(on.service.status().cleanup, true);

  const broken = harness({ config: { cleanup: true }, reconcile: () => { throw new Error("delete refused"); } });
  broken.put(`${PREFIX}0800_11111111.json`, snapshot(DATE, [item(DATE)]));
  const result = await broken.service.tick();
  assert.deepEqual([result.applied, result.rejected, result.failed], [1, 0, 0]);                    // 对账出错不算同步失败
});

test("a rejected snapshot does not come back once a newer one has been applied, and its alert clears", async () => {
  let clock = new Date("2026-12-14T01:00:00Z");
  const h = harness({ now: () => clock });
  h.put(`${PREFIX}0800_11111111.json`, snapshot(DATE, [item(DATE), item(DATE, { tail: "BAD" })]));
  await h.service.tick();
  assert.match(h.service.status().alert, /^有 1 份/);
  h.put(`${PREFIX}0900_22222222.json`, snapshot(DATE, [item(DATE, { standIn: "301" })]));   // 内网重新上传了更正后的快照
  await h.service.tick();
  assert.equal(h.service.status().alert, "");                              // 更正后的导入成功，之前那条告警随即消失
  clock = new Date("2026-12-15T01:01:00Z");
  const nextDay = await h.service.tick();
  assert.deepEqual([nextDay.superseded, nextDay.applied], [1, 0]);        // 隔天重试时不会拿旧的覆盖已经导入的新数据
  assert.equal(h.calls.read.filter(key => key.endsWith("0800_11111111.json")).length, 1);   // 连取都不再取
  assert.equal(h.world.get(`${DATE}|MU1001&`).stand, "301");
  assert.equal(h.inbox().find(row => row.object_key.endsWith("0800_11111111.json")).status, "superseded");
});

test("a transient read failure is retried on later polls and stops after the attempt limit", async () => {
  let fail = true, reads = 0;
  const key = `${PREFIX}0800_11111111.json`;
  const h = harness({ store: { ...only(key), async read() { reads += 1; if (fail) throw new Error("socket hang up"); return body(snapshot(DATE, [item(DATE)])); } } });
  await h.service.tick();
  assert.deepEqual(h.inbox().map(row => [row.status, row.attempts, row.error]), [["failed", 1, "socket hang up"]]);
  fail = false;
  const retry = await h.service.tick();
  assert.equal(retry.applied, 1);
  assert.deepEqual(h.inbox().map(row => [row.status, row.attempts]), [["applied", 2]]);
  assert.equal(h.service.status().alert, "");

  let stuckReads = 0;
  const stuck = harness({ config: { maxAttempts: 2 }, store: { ...only(key), async read() { stuckReads += 1; throw new Error("AccessDenied"); } } });
  await stuck.service.tick();
  await stuck.service.tick();
  assert.deepEqual(stuck.inbox().map(row => [row.status, row.attempts]), [["failed", 2]]);
  await stuck.service.tick();
  assert.equal(stuckReads, 2);                                             // 到上限后不再重试，等人工处理
  assert.equal(stuck.service.status().alert, "有 1 份航班快照没能导入，请人工核对（12-14：AccessDenied）");
  assert.deepEqual(stuck.service.status().attention, { rejected: 0, failed: 1, redispatched: 0, suspended: 0, vanished: 0 });
});

test("status raises the stale-snapshot alert after the cutoff and clears once a snapshot lands", async () => {
  const files = new Map();
  const morning = harness({ store: { async list() { return [...files.keys()].map(key => ({ key, size: 10 })); }, async read(key) { return files.get(key); } } });
  assert.equal(morning.service.status().alert, "");                        // 还没做过第一次检查，不先喊
  await morning.service.tick();
  assert.equal(morning.service.status().alert, `今天（${DATE}）的航班计划还没有同步到系统`);
  assert.equal(morning.service.status().todayAppliedAt, "");
  files.set(`${PREFIX}0800_11111111.json`, body(snapshot(DATE, [item(DATE)])));
  await morning.service.tick();
  assert.equal(morning.service.status().alert, "");
  assert.match(morning.service.status().todayAppliedAt, /^2026-12-14T01:00:0/);

  const early = harness({ now: () => new Date("2026-12-13T23:30:00Z") });   // 北京时间 07:30，还没到 08:00
  await early.service.tick();
  assert.equal(early.service.status().alert, "");
  const sooner = harness({ now: () => new Date("2026-12-13T23:30:00Z"), config: { alertAfter: "07:00" } });
  await sooner.service.tick();
  assert.equal(sooner.service.status().alert, `今天（${DATE}）的航班计划还没有同步到系统`);
});

test("storage problems alert at once when nothing has ever worked and after ten minutes otherwise", async () => {
  let fail = true;
  const flaky = { async list() { if (fail) throw new Error("403 AccessDenied"); return []; }, async read() { throw new Error("unused"); } };
  const h = harness({ store: flaky, config: { alertAfter: "23:59" } });  // 把「过点未同步」提醒关掉，只看存储故障这一条
  const failed = await h.service.tick();
  assert.equal(failed.error, "403 AccessDenied");
  assert.equal(h.service.status().alert, "航班自动同步连不上云存储：403 AccessDenied");
  fail = false;
  await h.service.tick();
  fail = true;
  await h.service.tick();
  assert.equal(h.service.status().lastError, "403 AccessDenied");
  assert.equal(h.service.status().alert, "");                               // 刚成功过，先观察

  let clock = new Date("2026-12-14T01:00:00Z");
  const aging = harness({ now: () => clock, config: { alertAfter: "23:59" }, store: { async list() { if (fail) throw new Error("timeout"); return []; }, async read() { throw new Error("unused"); } } });
  fail = false;
  await aging.service.tick();
  fail = true;
  await aging.service.tick();
  clock = new Date("2026-12-14T01:11:00Z");
  assert.match(aging.service.status().alert, /连不上云存储：timeout/);
});

test("nothing is processed while configuration or the acting account is missing", async () => {
  const missing = "没有配置中转桶（FLIGHT_SYNC_COS_BUCKET）";
  const h = harness({ config: { problem: missing } });
  h.put(`${PREFIX}0800_11111111.json`, snapshot(DATE, [item(DATE)]));
  assert.deepEqual(await h.service.tick(), { skipped: "config", problem: missing });
  assert.equal(h.calls.list, 0);
  assert.equal(h.service.status().alert, `航班自动同步没有生效：${missing}`);

  const reason = "执行账号 54002010（某人）没有导入维修机会的权限";
  const noActor = harness({ actor: { problem: reason } });
  await noActor.service.tick();
  assert.equal(noActor.calls.list, 0);
  assert.equal(noActor.service.status().alert, `航班自动同步没有生效：${reason}`);
  assert.equal(harness({ config: { alertAfter: "tomorrow" } }).service.status().problem, "FLIGHT_SYNC_ALERT_AFTER 应为 HH:MM");

  const off = harness({ config: { enabled: false, problem: missing } });
  await off.service.tick();
  assert.equal(off.service.status().enabled, false);
  assert.equal(off.service.status().alert, "");                             // 功能没启用就不打扰任何人
});

test("check mode only verifies listing; a hung check times out without blocking later polls", async () => {
  const h = harness();
  h.put(`${PREFIX}0800_11111111.json`, snapshot(DATE, [item(DATE)]));
  const check = await h.service.tick({ mode: "check" });
  assert.deepEqual([check.mode, check.listed, check.applied], ["check", 1, 0]);
  assert.equal(h.calls.read.length, 0);
  assert.equal(h.inbox().length, 0);

  let release;
  const key = `${PREFIX}0800_11111111.json`;
  const hung = harness({ config: { deadlineMs: 50 }, store: { ...only(key), read() { return new Promise(resolve => { release = resolve; }); } } });
  assert.match((await hung.service.tick()).error, /检查超时/);
  assert.equal(hung.service.status().running, false);
  assert.equal(hung.inbox().length, 0);
  release(body(snapshot(DATE, [item(DATE)])));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(hung.inbox().length, 0);                                    // 作废那一轮晚到的结果不落库
  assert.equal(h.calls.committed.length, 0);
  assert.match((await hung.service.tick()).error, /检查超时/);             // 下一轮照常开始，不会一直显示「忙」
  assert.equal(hung.service.status().alert, "航班自动同步连不上云存储：检查超时：对象存储没有响应");
});

test("polling starts only when enabled, keeps repeating at the interval and can be stopped", async () => {
  const timers = [], cleared = [];
  const fakeTimers = { setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimer(id) { cleared.push(id); } };
  const db = new DatabaseSync(":memory:");
  db.exec(FLIGHT_SYNC_SCHEMA);
  let fired = 0, failNext = false;
  const build = config => createFlightSync({ db, store: { list: async () => { fired += 1; if (failNext) { failNext = false; throw new Error("连不上对象存储"); } return []; }, read: async () => Buffer.alloc(0) },
    resolveActor: () => ({ user: { id: "a", name: "执行账号" } }), prepareImport: () => ({ errors: [], summary: { created: 0, updated: 0 } }), commitImport: () => ({ created: 0 }), ...fakeTimers, config });
  const service = build({ enabled: true, bucket: "b", region: "ap-beijing", intervalMs: 1000 });
  const settle = () => new Promise(resolve => setTimeout(resolve, 10));
  service.start({ delayMs: 5 });
  service.start();                                                         // 重复启动不会多开
  assert.equal(service.intervalMs, 10000);                                 // 间隔有下限
  assert.deepEqual(timers.map(timer => timer.ms), [5]);
  // 一个定时器接一个定时器地触发，像真实运行那样：每一轮开始时下一轮必须已经排好，中间有一轮出错也一样。
  // 线上曾经在这里断掉——只排了头两轮，之后的快照再也没人取。
  for (const expected of [1, 2, 3, 4, 5]) {
    timers[timers.length - 1].fn();
    assert.deepEqual(timers.map(timer => timer.ms), [5, ...Array(expected).fill(10000)]);
    failNext = expected === 3;
    await settle();
    assert.equal(fired, expected);
  }
  service.stop();
  assert.deepEqual(cleared, [timers.length]);                              // 停的时候把排好的那一轮撤掉
  timers[timers.length - 1].fn();                                          // 已经撤掉的这一轮即使被调到，也不会再往下排
  await settle();
  assert.equal(timers.length, 6);
  assert.equal(fired, 5);
  build({ enabled: false, bucket: "b", region: "ap-beijing" }).start();
  await settle();
  assert.equal(timers.length, 6);
  assert.equal(fired, 5);
});

test("object storage adapter: the real SDK lists across pages and reads with a byte range", async t => {
  const files = new Map(Array.from({ length: 1005 }, (_, index) => [`${PREFIX}${String(index).padStart(4, "0")}_000000aa.json`, Buffer.from(`{"n":${index}}`)]));
  const big = `${PREFIX}big_000000bb.json`;
  files.set(big, Buffer.alloc(10));
  const { server, port, seen } = await fakeCosServer(files, { totalOverride: { [big]: 5_000_000 } });
  t.after(() => server.close());
  const store = createCosFlightStore(() => new COS({ SecretId: "AKIDtest", SecretKey: "secret", Timeout: 10000, Domain: `http://127.0.0.1:${port}` }), { bucket: "flight-sync-1", region: "ap-beijing" });
  const objects = await store.list(PREFIX);
  assert.equal(objects.length, 1006);
  assert.equal(objects[0].key, `${PREFIX}0000_000000aa.json`);
  assert.deepEqual(seen.filter(entry => entry.prefix).map(entry => [entry.prefix, entry.marker, entry.max]), [[PREFIX, "", 1000], [PREFIX, `${PREFIX}0999_000000aa.json`, 1000]]);
  assert.equal((await store.read(`${PREFIX}0000_000000aa.json`)).toString(), '{"n":0}');
  assert.match(seen.at(-1).range, /^bytes=0-\d+$/);
  await assert.rejects(store.read(big), /快照超过大小上限/);
  await assert.rejects(store.read(`${PREFIX}none.json`), error => error.statusCode === 404);
});
