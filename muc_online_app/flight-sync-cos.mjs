// 航班计划自动同步（一期：定时轮询对象存储）。
// 内网取数工具把当天的航班计划快照上传到 COS 的 inbound/<机场>/<日期>/ 目录；这里定时查看该目录，
// 把没处理过的快照取回来，交给既有的「航班计划导入」逻辑建立或更新维修机会。
// 每份快照都是完整的一天计划：同一机场同一日期只应用最新一份，其余记为「已被取代」。
// 轮询同时承担监控职责——过了设定时间当天还没有快照、快照被拒绝导入、连不上存储，都会在 status() 里报出来。
import crypto from "node:crypto";

export const FLIGHT_SYNC_SCHEMA = `create table if not exists maintenance_flight_sync_inbox(
  object_key text primary key,
  flight_date text not null,
  airport text not null,
  status text not null,
  attempts integer not null default 1,
  created_count integer not null default 0,
  updated_count integer not null default 0,
  content_sha256 text,
  error text,
  processed_at text not null
)`;

const TABLE = "maintenance_flight_sync_inbox";
const MAX_BYTES = 2 * 1024 * 1024;   // 一份快照约 30KB，超过说明传错了东西
const MAX_ROWS = 600;                // 青岛一天约 60~70 条维修机会
const MAX_LIST_PAGES = 50;
const RETRY_REJECTED_AFTER_MS = 24 * 60 * 60 * 1000;   // 被拒绝的快照隔一天再试
const RETRY_REJECTED_MAX = 5;
const KINDS = new Set(["短停", "航后", "航前"]);
const FLIGHT_NUMBER = /^(?:MU|FM|KN|CES|CSH|CUA)\d{1,4}[#&]{0,3}$/;
const TAIL_NUMBER = /^(?:未定机号|[A-Z0-9-]{2,12})$/;
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?\+08:00$/;
const BJ_OFFSET_MS = 8 * 60 * 60 * 1000;

const rejection = message => Object.assign(new Error(message), { flightSyncRejection: true });
const brief = error => String(error?.message || error || "未知错误").replace(/\s+/g, " ").slice(0, 300);

// 航班日期是北京时间，服务器时区不可靠，统一按东八区算。
export function beijingDateKey(date = new Date()) {
  return new Date(date.getTime() + BJ_OFFSET_MS).toISOString().slice(0, 10);
}
function beijingMinute(date) {
  return new Date(date.getTime() + BJ_OFFSET_MS).toISOString().slice(11, 16);
}
function shiftDateKey(key, days) {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// 与取数工具（Python json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False)）一致的规范化序列化，用来复核 contentSha256。
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function validateOpportunity(item, index) {
  const bad = why => rejection(`第 ${index + 1} 条${why}`);
  const text = (value, max) => typeof value === "string" && value.length <= max;
  if (!item || typeof item !== "object") throw bad("不是对象");
  if (!KINDS.has(item.kind)) throw bad("的维修机会类别不对");
  if (!TAIL_NUMBER.test(item.tail || "")) throw bad("的机号不对");
  const arrivalOk = item.arrFlightNo === "" || FLIGHT_NUMBER.test(item.arrFlightNo);
  const departureOk = item.depFlightNo === "" || FLIGHT_NUMBER.test(item.depFlightNo);
  if (!arrivalOk || !departureOk) throw bad("的航班号不对");
  if (item.kind === "航前" ? !item.depFlightNo : item.kind === "航后" ? !item.arrFlightNo : !(item.arrFlightNo && item.depFlightNo)) throw bad("缺少应有的航班号");
  if (!text(item.acType, 10) || !/^[A-Z0-9-]*$/.test(item.acType)) throw bad("的机型不对");
  for (const field of ["standIn", "standOut"]) if (!text(item[field], 10) || !/^[A-Za-z0-9-]*$/.test(item[field])) throw bad("的机位不对");
  for (const field of ["sta", "eta", "ata", "std", "etd", "atd"]) if (item[field] !== null && !STAMP.test(item[field] || "")) throw bad("的时刻不对");
}

// 快照来自内网，中途任何人都能往桶里放文件：结构、字段、内容哈希逐项核对，不对就整份拒绝。
export function parseFlightSnapshot(body, { airport, date }) {
  if (body.length > MAX_BYTES) throw rejection("快照超过大小上限");
  let snapshot;
  try { snapshot = JSON.parse(body.toString("utf8")); } catch { throw rejection("快照不是合法的 JSON"); }
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) throw rejection("快照内容不是对象");
  if (snapshot.schema !== 1) throw rejection(`不认识的快照版本（schema=${String(snapshot.schema)}）`);
  if (snapshot.airport !== airport || snapshot.flightDate !== date) throw rejection("快照里的机场或日期与文件名不一致");
  const items = snapshot.opportunities;
  if (!Array.isArray(items) || !items.length || items.length > MAX_ROWS) throw rejection("快照里的维修机会条数异常");
  if (snapshot.opportunityCount !== items.length) throw rejection("快照条数与 opportunityCount 对不上");
  const sha = crypto.createHash("sha256").update(canonicalJson(items)).digest("hex");
  if (snapshot.contentSha256 !== sha) throw rejection("快照内容与 contentSha256 对不上（文件损坏或被改动）");
  items.forEach(validateOpportunity);
  return snapshot;
}

// 与导入文件（航班计划导入_日期.xlsx）逐列一致：航班号用 FOIS 原样写法，时刻是 HHMM 文本、次日带 +，
// 机位取进港机位、航前取出港机位。
export function toImportRows(snapshot) {
  const hm = stamp => {
    const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(String(stamp || ""));
    return match ? `${match[2]}${match[3]}${match[1] > snapshot.flightDate ? "+" : ""}` : "";
  };
  return snapshot.opportunities.map((item, index) => ({
    rowNumber: index + 1,
    date: snapshot.flightDate,
    flightNo: item.arrFlightNo,
    departureFlightNo: item.depFlightNo,
    aircraftNo: item.tail,
    aircraftType: item.acType,
    stand: item.standIn || item.standOut,
    plannedArrival: hm(item.sta),
    plannedDeparture: hm(item.std),
    workKind: item.kind
  }));
}

const callCos = (client, method, params) => new Promise((resolve, reject) => client[method](params, (error, data) => (error ? reject(error) : resolve(data))));

// 列目录和取对象都走腾讯云 SDK。getClient 延迟取客户端，同步功能没启用时不会初始化 SDK。
export function createCosFlightStore(getClient, { bucket, region }) {
  async function list(prefix) {
    const objects = [];
    let marker = "";
    for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
      const data = await callCos(getClient(), "getBucket", { Bucket: bucket, Region: region, Prefix: prefix, MaxKeys: 1000, ...(marker ? { Marker: marker } : {}) });
      for (const item of data.Contents || []) if (item?.Key) objects.push({ key: String(item.Key), size: Number(item.Size) || 0 });
      const truncated = data.IsTruncated ?? data.ListBucketResult?.IsTruncated;
      if (truncated !== true && truncated !== "true") return objects;
      if (!data.NextMarker) throw new Error("对象列表不完整（没有下一页标记）");
      marker = String(data.NextMarker);
    }
    throw new Error(`对象数量超过 ${MAX_LIST_PAGES * 1000}，无法完整列出`);
  }
  async function read(key) {
    // 带上读取范围，桶里即使被放了很大的文件也只取前 2MB。
    const data = await callCos(getClient(), "getObject", { Bucket: bucket, Region: region, Key: key, Range: `bytes=0-${MAX_BYTES}` });
    const total = Number(String(data.headers?.["content-range"] || "").split("/")[1]);
    if (Number.isFinite(total) && total > MAX_BYTES + 1) throw rejection("快照超过大小上限");
    return Buffer.isBuffer(data.Body) ? data.Body : Buffer.from(data.Body ?? "");
  }
  return { list, read };
}

function withDeadline(promise, ms) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error("检查超时"), { flightSyncTimeout: true })), ms);
    timer.unref?.();
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

// createFlightSync 不直接依赖 server.mjs：数据库、对象存储、导入逻辑、执行账号都由调用方注入，
// 定时器和一次性检查都在这里，将来云函数来「敲门」时复用同一个 tick()。
//   store         { list(prefix) -> [{key,size}], read(key) -> Buffer }
//   resolveActor  () -> { user } 或 { problem }，user 是既有的用户对象；它要有哪些权限和维修范围由调用方校验（server.mjs 的 flightSyncActor）
//   prepareImport / commitImport  既有的航班计划导入校验与提交；afterApply 在成功入库后刷新页面
//   readFollowUps  () -> { alert, ... }，由调用方从业务数据里读出「同步之后要人跟进的事」，并进页面提醒
//   reconcile      (rows, actor) -> { deleted, vanished }，快照入库之后对账：清掉计划里已经没有的机会（config.cleanup 打开时才调）
export function createFlightSync({ db, store, resolveActor, prepareImport, commitImport, afterApply = () => {}, readFollowUps = null, reconcile = null, now = () => new Date(), setTimer = setTimeout, clearTimer = clearTimeout, config = {} }) {
  const enabled = config.enabled === true;
  const bucket = String(config.bucket || "").trim();
  const region = String(config.region || "").trim();
  const prefix = String(config.prefix || "inbound/");
  const intervalMs = Math.min(3600000, Math.max(10000, Number(config.intervalMs) || 60000));
  // 一轮检查的最长用时：超过就作废，避免一次卡住的请求让后面每一轮都显示「忙」而静默停摆。
  const deadlineMs = Math.max(1000, Number(config.deadlineMs) || Math.max(90000, intervalMs + 30000));
  const maxAttempts = Math.min(10, Math.max(1, Number(config.maxAttempts) || 3));
  const alertAfter = String(config.alertAfter || "08:00");
  const cleanup = config.cleanup === true;
  const airports = new Set(Array.isArray(config.airports) && config.airports.length ? config.airports : ["TAO"]);
  const staticProblem = [
    config.problem,
    /^\d{2}:\d{2}$/.test(alertAfter) && alertAfter < "24:00" ? "" : "FLIGHT_SYNC_ALERT_AFTER 应为 HH:MM"
  ].filter(Boolean).join("；");
  const keyPattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([A-Z]{3})/(\\d{4}-\\d{2}-\\d{2})/\\d{4}_[0-9a-f]{8}\\.json$`);
  const state = { running: false, epoch: 0, actor: null, actorProblem: "", lastAttemptAt: "", lastOkAt: "", lastListedAt: "", lastAppliedAt: "", lastError: "", ignoredKeys: [], lastResult: null };
  let timer = null;

  function record(row) {
    db.prepare(`insert into ${TABLE}(object_key,flight_date,airport,status,attempts,created_count,updated_count,content_sha256,error,processed_at)
      values(?,?,?,?,?,?,?,?,?,?) on conflict(object_key) do update set status=excluded.status,attempts=${TABLE}.attempts+1,
      created_count=excluded.created_count,updated_count=excluded.updated_count,content_sha256=excluded.content_sha256,
      error=excluded.error,processed_at=excluded.processed_at`).run(
      row.object_key, row.flight_date, row.airport, row.status, row.attempts, row.created_count, row.updated_count, row.content_sha256, row.error, row.processed_at);
  }

  // 下载一份快照并入库。校验不过记「已拒绝」，隔天再试；网络、存储这类偶发失败记「失败」，到上限次数前下一轮再试。
  async function apply(item, actor, epoch) {
    const row = { object_key: item.key, flight_date: item.date, airport: item.airport, status: "failed", attempts: 1, created_count: 0, updated_count: 0, content_sha256: "", error: "", processed_at: now().toISOString() };
    try {
      const body = await store.read(item.key);
      if (epoch !== state.epoch) return null;      // 这一轮已经超时作废，晚到的结果不落库
      const snapshot = parseFlightSnapshot(body, item);
      row.content_sha256 = snapshot.contentSha256;
      const rows = toImportRows(snapshot);
      const checked = prepareImport(rows, actor, { sync: true });
      if (checked.errors.length) {
        throw rejection(`导入校验未通过：${checked.errors.slice(0, 3).map(error => `第 ${error.rowNumber} 行${error.field}，${error.detail}`).join("；")}`);
      }
      row.updated_count = checked.summary.updated;
      row.manual_count = checked.manualSkipped.length;
      row.suspended_count = checked.suspended.length;      // 已有报工、这次没动的，其余照常
      const changed = checked.summary.created || checked.summary.updated;
      // 没有字段变化也要走一遍提交的情况：有挂起的（要留痕，页面才会提醒）；对上了已有机会的（之前挂起的这次可能恢复了，要了结）
      const matched = (checked.prepared || []).some(item => item.group.existing);
      if (changed || checked.suspended.length || matched) {
        const committed = commitImport(rows, actor, checked.previewToken, { sync: true });
        row.created_count = committed.created;
        row.redispatched_count = committed.redispatched || 0;
        if (changed) afterApply();
      }
      // 对账放在提交之后：删除自带事务，套不进导入的事务。清不掉也不让这次同步算失败，留给页面提醒。
      if (cleanup && reconcile) {
        try {
          const cleaned = reconcile(rows, actor) || {};
          row.cleaned_count = cleaned.deleted || 0;
          row.vanished_count = (cleaned.vanished || []).length;
        } catch (error) { row.cleanup_problem = brief(error); }
      }
      row.status = "applied";
      state.lastAppliedAt = now().toISOString();
    } catch (error) {
      row.status = error?.flightSyncRejection ? "rejected" : "failed";
      row.error = brief(error);
    }
    record(row);
    return row;
  }

  async function run(epoch, mode, actor) {
    const result = { mode, listed: 0, applied: 0, created: 0, updated: 0, manual: 0, redispatched: 0, suspended: 0, cleaned: 0, vanished: 0, superseded: 0, stale: 0, rejected: 0, failed: 0, latest: "" };
    const objects = await store.list(prefix);
    if (epoch !== state.epoch) return result;
    state.lastListedAt = now().toISOString();
    state.lastError = "";
    result.listed = objects.length;
    if (mode === "check") { state.lastOkAt = state.lastListedAt; return result; }   // 只验证能不能连上、能不能列目录，不取快照也不写库
    // 已经处理过的不再碰。例外：偶发失败在到上限次数前每轮再试；被拒绝的（数据或导入规则的问题）隔天再试一次，
    // 规则修好或数据更正后不用人工干预也能补上。
    const at = now();
    const settled = row => row.status === "failed" ? Number(row.attempts) >= maxAttempts
      : row.status === "rejected" ? Number(row.attempts) >= RETRY_REJECTED_MAX || at.getTime() - Date.parse(row.processed_at) < RETRY_REJECTED_AFTER_MS
      : true;
    const history = db.prepare(`select object_key,status,attempts,processed_at from ${TABLE}`).all();
    const known = new Set(history.filter(settled).map(row => row.object_key));
    const latestApplied = new Map();      // 每个机场每个日期已经导入成功的最新一份
    for (const row of history) {
      if (row.status !== "applied") continue;
      const group = row.object_key.slice(0, row.object_key.lastIndexOf("/") + 1);
      if (!latestApplied.has(group) || latestApplied.get(group) < row.object_key) latestApplied.set(group, row.object_key);
    }
    const fresh = [], ignored = [];
    for (const object of objects) {
      const match = keyPattern.exec(object.key);
      if (!match || !airports.has(match[1])) { ignored.push(object.key); continue; }
      if (!known.has(object.key)) fresh.push({ key: object.key, airport: match[1], date: match[2] });
    }
    state.ignoredKeys = ignored.slice(-5);
    fresh.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));      // 文件名按日期、时间排，后面的更新
    const today = beijingDateKey(now());
    const earliest = shiftDateKey(today, -1), latest = shiftDateKey(today, 1);
    const newest = new Map();
    // 没有真正入库的快照（日期过旧、已被更新的快照取代）只记一笔，不重试。
    const skipped = (item, status, error) => ({ object_key: item.key, flight_date: item.date, airport: item.airport, status, attempts: 1, created_count: 0, updated_count: 0, content_sha256: "", error, processed_at: now().toISOString() });
    for (const item of fresh) {
      if (item.date < earliest || item.date > latest) {
        record(skipped(item, "stale", "快照日期不在同步范围内"));
        result.stale += 1;
        continue;
      }
      const group = item.key.slice(0, item.key.lastIndexOf("/") + 1), name = item.key.slice(group.length);
      if ((latestApplied.get(group) || "") > item.key) {      // 这份之前被拒绝过，但之后已有更新的快照导入成功，不用再补
        record(skipped(item, "superseded", `已被更新的快照取代：${latestApplied.get(group).slice(group.length)}`));
        result.superseded += 1;
        continue;
      }
      const previous = newest.get(group);
      if (previous) {
        record(skipped(previous, "superseded", `已被更新的快照取代：${name}`));
        result.superseded += 1;
      }
      newest.set(group, item);
    }
    for (const item of newest.values()) {
      const outcome = await apply(item, actor, epoch);
      if (!outcome) return result;
      result[outcome.status] += 1;
      if (outcome.status === "applied") {
        result.created += outcome.created_count; result.updated += outcome.updated_count; result.manual += outcome.manual_count || 0; result.latest = outcome.object_key;
        result.redispatched += outcome.redispatched_count || 0; result.suspended += outcome.suspended_count || 0;
        result.cleaned += outcome.cleaned_count || 0; result.vanished += outcome.vanished_count || 0;
      }
    }
    db.prepare(`delete from ${TABLE} where processed_at<?`).run(shiftDateKey(today, -90));
    state.lastOkAt = now().toISOString();
    return result;
  }

  // 一轮检查。mode="check" 只列目录；mode="apply" 处理新快照。返回值里 skipped 表示这一轮没做。
  async function tick({ mode = "apply" } = {}) {
    if (state.running) return { skipped: "busy" };
    if (staticProblem) return { skipped: "config", problem: staticProblem };
    const found = resolveActor();
    state.actorProblem = found.user ? "" : found.problem || "执行账号不可用";
    state.actor = found.user ? { id: found.user.id, name: found.user.name || "" } : null;
    if (state.actorProblem) return { skipped: "config", problem: state.actorProblem };
    state.running = true;
    const epoch = ++state.epoch;
    state.lastAttemptAt = now().toISOString();
    try {
      state.lastResult = await withDeadline(run(epoch, mode, found.user), deadlineMs);
      return state.lastResult;
    } catch (error) {
      state.epoch += 1;                      // 这一轮作废：它晚到的结果一律丢弃，不与新的一轮抢着写库
      state.lastError = error?.flightSyncTimeout ? "检查超时：对象存储没有响应" : brief(error);
      return { ...(state.lastResult || {}), error: state.lastError };
    } finally {
      state.running = false;
    }
  }

  // 给页面看的同步状态。alert 非空表示需要人处理或知悉。
  function status() {
    const at = now(), today = beijingDateKey(at);
    // 只看每个机场每个日期最新的一份：早先那份被拒绝、但之后已有更新的快照导入成功，就不必再报。
    const latest = new Map();
    for (const row of db.prepare(`select object_key,flight_date,status,attempts,error,processed_at from ${TABLE}
      where processed_at>=? and status in ('applied','rejected','failed') order by object_key`).all(shiftDateKey(today, -7))) {
      latest.set(row.object_key.slice(0, row.object_key.lastIndexOf("/") + 1), row);
    }
    const failures = [...latest.values()]
      .filter(row => row.status === "rejected" || Number(row.attempts) >= maxAttempts).sort((a, b) => (a.object_key < b.object_key ? 1 : -1));
    const todayAppliedAt = db.prepare(`select max(processed_at) as processed_at from ${TABLE} where flight_date=? and status='applied'`).get(today)?.processed_at || "";
    const problem = staticProblem || state.actorProblem;
    const rejected = failures.filter(row => row.status === "rejected").length, failed = failures.length - rejected;
    // 上一次整轮成功之后的偶发失败先观察 10 分钟再报，免得网络抖一下提醒条就闪出来；启动后一次都没成功过则立刻报。
    // 按「整轮成功」而不是「列目录成功」计时：列目录正常而取快照一直卡住，同样要报出来。
    const lastOkAge = state.lastOkAt ? (at.getTime() - Date.parse(state.lastOkAt)) / 60000 : Infinity;
    let alert = "";
    if (enabled) {
      if (problem) alert = `航班自动同步没有生效：${problem}`;
      else if (state.lastError && lastOkAge >= 10) alert = `航班自动同步连不上云存储：${state.lastError}`;
      else if (failures.length) {
        const first = failures[0];      // 带上原因和是哪天的，看到提醒的人不用查库就知道发生了什么
        alert = `有 ${failures.length} 份航班快照没能导入，请人工核对${first.error ? `（${first.flight_date.slice(5)}：${first.error}）` : ""}`;
      } else if (state.lastAttemptAt && beijingMinute(at) >= alertAfter && !todayAppliedAt) alert = `今天（${today}）的航班计划还没有同步到系统`;
    }
    // 同步之后要人跟进的事（类别变化退回未派工、已有报工没更新）由调用方从业务数据里读，接在后面一起提醒
    const followUps = readFollowUps?.() || null;
    if (followUps?.alert) alert = alert ? `${alert}；${followUps.alert}` : followUps.alert;
    return {
      enabled, running: state.running, bucket, region, prefix, intervalMs, alertAfter, cleanup, today, alert,
      problem, actor: state.actor, lastAttemptAt: state.lastAttemptAt, lastOkAt: state.lastOkAt, lastListedAt: state.lastListedAt,
      lastAppliedAt: state.lastAppliedAt, todayAppliedAt, lastError: state.lastError,
      attention: { rejected, failed, redispatched: followUps?.redispatched?.length || 0, suspended: followUps?.suspended?.length || 0, vanished: followUps?.vanished?.length || 0 }, failures: failures.slice(0, 3).map(row => ({ key: row.object_key, status: row.status, attempts: Number(row.attempts), error: row.error || "", processedAt: row.processed_at })),
      followUps, ignoredKeys: state.ignoredKeys, lastResult: state.lastResult
    };
  }

  // 定时轮询：每一轮开始时先把下一轮排上。某一轮出错、超时都不影响后面的轮次，循环只靠 stop() 停。
  // （线上曾经只排了头两轮就停住，启动后的前两次检查之后再也没查过，页面提醒条也报不出来。）
  function start({ delayMs = 10000 } = {}) {
    if (!enabled || timer) return;
    const kick = () => {
      if (!timer) return;                                                  // stop() 之后被调到就不再往下排
      timer = setTimer(kick, intervalMs);
      tick().catch(() => {});
    };
    timer = setTimer(kick, delayMs);
    timer.unref?.();
  }
  function stop() {
    clearTimer(timer);
    timer = null;
  }
  return { tick, status, start, stop, get intervalMs() { return intervalMs; } };
}
