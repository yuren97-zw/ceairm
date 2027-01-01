let maintenanceAllocationCategories;
const nonroutineCategoryLabel=value=>maintenanceAllocationCategories?.nonroutineCategoryLabel(value)??value;
const nonroutineRolesForCategory=(...args)=>maintenanceAllocationCategories.nonroutineRolesForCategory(...args);
let pendingHomeDayTarget=null;
let offsetUiImport=null;
const offsetUi=()=>offsetUiImport||(offsetUiImport=import('./attendance-offset-ui.mjs'));
const openActionTasks=(...args)=>offsetUi().then(module=>module.openActionTasks(...args));
const openPersonalAttendance=(...args)=>offsetUi().then(module=>module.openPersonalAttendance(...args));
let actionTaskRealtimeController=null,actionTaskRealtimeImport=null,actionTaskRealtimeEpoch=0;
async function startActionTaskRealtime(){
 const generation=actionTaskRealtimeEpoch;
 if(!isLoggedIn()||document.hidden){actionTaskRealtimeController?.stop();return;}
 try{
  const module=await (actionTaskRealtimeImport ||= import('./action-task-realtime.mjs'));
  if(generation!==actionTaskRealtimeEpoch||!isLoggedIn()||document.hidden)return;
  actionTaskRealtimeController ||= module.createActionTaskRealtimeClient({url:`${API_BASE_URL}/action-tasks/events`,getIdentity:()=>isLoggedIn()?state.user.id:null,refresh:async valid=>{const ok=await loadHomeActionTasks();if(!valid())return;let listsOk=true;if(offsetUiImport){const ui=await offsetUiImport;if(valid())listsOk=await ui.refreshActionTaskLists();}return ok&&listsOk;},onAccessRevoked:()=>handleAuthExpired('登录状态已变化，请重新登录。')});
  actionTaskRealtimeController.start();
 }catch{ /* Existing home polling remains available if the module cannot load. */ }
}
function stopActionTaskRealtime(){actionTaskRealtimeEpoch++;actionTaskRealtimeController?.stop();}
let attendanceModule = null, attendanceImport = null;
const $ = selector => document.querySelector(selector);
const $$ = selector => Array.from(document.querySelectorAll(selector));

const pageSizes = Array.from({ length: 9 }, (_, index) => 10 + index * 5);
const ataOptions = Array.from({ length: 100 }, (_, index) => String(index).padStart(2, "0"));
const receiverStatusFilters = ["全部", "未读", "超期", "收藏"];
const publisherStatusFilters = ["全部", "未读", "超期", "收藏", "我发布"];
const adminStatusFilters = ["全部", "未读", "超期", "收藏", "我发布", "作废"];
const LOGIN_STORAGE_KEY = "muc_saved_login_v1";
const MAINTENANCE_RULE_GROUPS_STORAGE_KEY = "muc_maintenance_rule_groups_open_v1";
const SUPER_ACCOUNT_ID = "54002010";
const scopeModuleLabels={personnel:"人员与能力",accounts:"登录账户管理",info:"信息传达",maintenance:"维修管控",hours:"工时统计",attendance:"考勤管理"};
const authorizationCategoryLabels={release:"放行",test_run:"试车",maintenance:"维修",special:"专项",third_party:"三方",other:"其他"};
const statusLabels = { active: "启用", disabled: "停用" };
const defaultPersonnelFunctionCategories = ["维修", "放行"];

const defaultSettings = {
  categories: ["质量问题", "规定要求", "周例会", "日例会", "其他"],
  personnelFunctionCategories: ["维修", "放行"],
  reminderDays: 1,
  overdueDays: 3,
  people: [],
  securityNotes: "由后端认证、数据库权限校验、附件访问鉴权和操作日志保障。"
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function loadMaintenanceRuleGroupsOpen() {
  try {
    const saved = JSON.parse(localStorage.getItem(MAINTENANCE_RULE_GROUPS_STORAGE_KEY) || "[]");
    const validKeys = new Set(["workType", "routineRatio", "nonroutineRatio", "towHours"]);
    const keys = Array.isArray(saved) ? saved.filter(key => validKeys.has(key) || String(key).startsWith("routine:") || String(key).startsWith("nonroutine:")) : [];
    return new Set(keys.length ? keys : ["workType"]);
  } catch {
    return new Set(["workType"]);
  }
}


const state = {
  user: { id: "", username: "", name: "", rbacRoles: [], rbacPermissions: [], dataScopes: [] },
  records: [],
  receipts: [],
  fixedProjects: [],
  users: [],
  personnel: [],
  personnelDirectory: [],
  infoPeople: [], maintenancePeople: [], organizations: [], orgSearch: "",
  personnelMeta: { total: 0, page: 1, pageSize: 20, facets: {} },
  personnelImportBatches: [],
  rbacCatalog: { roles: [], permissions: [], scopeResources: [] },
  settingsTab: "accounts",
  personnelTab: "list",
  personnelAuthorizationOverview: { items: [], total: 0, page: 1, pageSize: 20, facets: { teams: [], statuses: [] }, loaded: false, loading: false, error: "", q: "", team: "", category: "", status: "有效", openPersonId: "", openCategory: "", detail: null, detailLoading: false, detailError: "", detailPage: 1, showAll: false, searchTimer: null, requestSequence: 0 },
  authorizationProjects: { items: [], total: 0, page: 1, pageSize: 20 },
  authorizationProjectSearch: "",
  authorizationProjectCategory: "",
  selectedAuthorizationProjectIds: new Set(),
  authorizationProjectError: "",
  authorizationProjectImportResult: "",
  personnelSearch: "",
  personnelFilters: { department: "", homeTeam: "", employmentStatus: "", accountStatus: "" },
  personnelPage: 1,
  personnelPageSize: 20,
  personnelSort: "employeeNo",
  personnelOrder: "asc",
  activePersonnelDetail: null,
  personnelDetailTab: "basic",
  expandedAuthorizationCategory: "",
  expandedThirdPartyCompany: "",
  personnelQualifications: { type: "", items: [], total: 0, page: 1, pageSize: 20, facets: {}, q: "", category: "", status: "", loading: false, error: "" },
  selectedUserIds: new Set(),
  userAvailabilityTimer: null,
  userAvailabilitySequence: 0,
  userAvailability: { checking: false, available: false },
  userRoleFilter: "全部",
  userSearch: "",
  settings: clone(defaultSettings),
  favorites: {},
  recordFiles: [],
  fixedFiles: [],
  selectedRecipientIds: new Set(),
  allRecipientsInScope: false,
  activePage: "homePage",
  activeSubpage: "infoListSubpage",
  homeMaintenanceExpanded: false,
  homeMaintenanceGroups: [],
  homeMaintenanceFlights: [],
  homeMaintenanceNextCursor: "",
  homeMaintenanceState: "",
  homeMaintenanceError: "",
  homeAttendance: null,
  homeAttendanceState: "",
  homeAttendanceError: "",
  homeScrollY: 0,
  selectedCategories: new Set(),
  deferFilterRecordIds: new Set(),
  deferFilterTimers: new Map(),
  statusFilter: "全部",
  statsSearch: "",
  statsTeam: "全部",
  statsStartDate: "",
  statsEndDate: "",
  statsSearchTimer: null,
  statsSearchComposing: false,
  activeMonth: "全部",
  page: 1,
  pageSize: 15,
  maintenanceTab: "dispatch",
  maintenanceLeftStatuses: new Set(["未派工"]),
  maintenanceRightStatuses: new Set(["已派工"]),
  maintenanceRightStatusUser: "",
  maintenanceTaskListRequest: 0,
  maintenanceTaskListApplied: 0,
  maintenanceTaskListBase: 0,
  maintenanceTaskListBasePending: 0,
  maintenanceTaskListSession: 0,
  maintenanceSyncRetry: null,
  maintenanceTabRefreshSequence: 0,
  maintenanceLocations: [],
  maintenanceLocationFormBackup: null,
  maintenanceLeftLocations: new Set(),
  maintenanceRightLocations: new Set(),
  maintenanceExecuteLocation: "maintenance-location-qingdao",
  maintenanceReportLocations: new Set(),
  maintenanceLeftSort: "plannedArrival:asc",
  maintenanceRightSort: "plannedArrival:asc",
  maintenanceStartDate: new Date().toISOString().slice(0, 10),
  maintenanceEndDate: new Date().toISOString().slice(0, 10),
  maintenanceOpportunityFilters: new Set(["航前", "航后", "航后/航前", "短停", "热备机", "停场", "附加", "其他", "三方短停", "三方航后", "三方航前"]),
  maintenanceDispatchCounts: null,
  maintenanceFlightSearch: "",
  maintenanceFlightSearchTimer: null,
  maintenanceFlightSearchComposing: false,
  maintenanceFlights: [],
  maintenanceNextCursor: "",
  maintenanceRules: [],
  maintenanceRuleVersion: null,
  maintenanceRulesDirty:false,
  maintenanceRulesSaving:false,
  maintenanceAircraftHours: { version: 0, groups: [] },
  maintenanceAircraftHoursDraft: null,
  maintenanceStats: null,
  maintenanceRuleGroupsOpen: loadMaintenanceRuleGroupsOpen(),
  maintenancePersonalStats: null,
  maintenanceDataView: "personal",
  managementDashboard: {seq:0,identity:"",data:null,error:"",loading:false,team:"",department:"",location:"",sort:"name",order:"asc",search:"",role:"",page:1,detailSeq:0},
  maintenanceDataRange: "half",
  maintenanceCompositionPeriod: "day",
  maintenanceDataChartView: "composition",
  maintenanceReport: null,
  maintenanceReportLoading: false,
  maintenanceReportError: "",
  maintenanceReportRequestVersion: 0,
  maintenanceReportPersonRequestVersion: 0,
  maintenanceReportOptions: { people: [], teams: [] },
  maintenanceReportView: "dashboard",
  maintenanceReportDateFrom: `${maintenanceLocalDateValue().slice(0, 7)}-01`,
  maintenanceReportDateTo: maintenanceLocalDateValue(),
  maintenanceReportTeam: "",
  maintenanceReportUserId: "",
  maintenanceReportOpportunity: "",
  maintenanceReportNonroutineCategory: "",
  maintenanceReportWorkType: "all",
  maintenanceReportStatus: "已确认",
  maintenanceReportSignature: "all",
  maintenanceReportSearch: "",
  maintenanceReportSearchTimer: null,
  maintenanceReportSearchComposing: false,
  maintenanceReportPage: 1,
  maintenanceReportPageSize: 20,
  maintenanceReportSort: "",
  maintenanceReportOpenNonroutineIds: new Set(),
  maintenanceReportNonroutineDetails: new Map(),
  maintenanceReportOpenOpportunityIds: new Set(),
  maintenanceReportOpportunityDetails: new Map(),
  maintenanceSearch: "",
  maintenanceMonth: new Date().toISOString().slice(0, 7),
  maintenanceDispatchDraft: null,
  maintenanceReviewDraft: null,
  maintenanceArchiveDeleteDraft: null,
  maintenanceWorkReportDraft: null,
  maintenanceSyncVersion: 0,
  maintenanceSyncTimer: null,
  maintenanceEventSource: null,
  maintenanceReconnectTimer: null,
  maintenanceSseConnected: false,
  maintenanceRefreshPending: false,
  maintenanceReleaseConfirmAssignmentId: "",
  maintenanceReleaseConfirmFlightId: "",
  maintenanceReleaseConfirmVersion: null,
  maintenanceReleaseConfirmSubmitting: false,
  maintenanceDispatchOpenFlightId: "",
  maintenanceDispatchOpenNonroutineIds: new Set(),
  maintenanceDispatchClickTimer: null,
  maintenanceExecuteOpenFlightId: "",
  maintenanceExecuteOpenDate: "",
  maintenanceExecuteTimeSort: "desc",
  maintenanceFeedbackOpenId: "",
  maintenanceFeedbackDrafts: {},
  loadedData: new Set()
};

const LOCAL_APP_URL = "http://127.0.0.1:8787/";
const API_BASE_URL = window.MUC_API_BASE_URL || (location.protocol === "file:" ? `${LOCAL_APP_URL}api` : `${location.origin}/api`);
const ROUTES = {
  login: "/login",
  dashboard: "/dashboard"
};

function emptyUser() {
  return { id: "", personId: "", employeeNo: "", username: "", name: "", position: "", actualGrade: "", rbacRoles: [], rbacPermissions: [], dataScopes: [] };
}

function isLoggedIn() {
  return !!state.user?.id;
}

function savedLogin() {
  try {
    const saved=JSON.parse(localStorage.getItem(LOGIN_STORAGE_KEY)||'{}');
    const safe={username:typeof saved?.username==='string'?saved.username:'',rememberAccount:!!(saved?.rememberAccount||saved?.rememberPassword)};
    if(saved?.password!==undefined||saved?.autoLogin!==undefined||saved?.rememberPassword!==undefined)localStorage.setItem(LOGIN_STORAGE_KEY,JSON.stringify(safe));
    return safe;
  } catch {
    return {};
  }
}

function persistLoginPreference(username, rememberAccount) {
  if (!rememberAccount) {
    localStorage.removeItem(LOGIN_STORAGE_KEY);
    return;
  }
  localStorage.setItem(LOGIN_STORAGE_KEY, JSON.stringify({
    username,
    rememberAccount: true
  }));
}

function fillLoginForm() {
  const saved = savedLogin();
  $("#loginUser").value = saved.username || "";
  $("#loginPass").value = '';
  $("#rememberPassword").checked = !!saved.rememberAccount;
}

function currentRoute() {
  return location.pathname === ROUTES.dashboard ? ROUTES.dashboard : ROUTES.login;
}

function setRoute(path, replace = false) {
  if (location.pathname === path) return;
  const method = replace ? "replaceState" : "pushState";
  history[method](null, "", path);
}

function setAppMode(mode) {
  document.body.classList.remove("app-booting", "app-locked", "app-ready");
  if (mode === "ready") {
    document.body.classList.add("app-ready");
  } else if (mode === "locked") {
    document.body.classList.add("app-locked");
  } else {
    document.body.classList.add("app-booting");
  }
}

function showLoginRoute(message = "", replace = false) {
  setRoute(ROUTES.login, replace);
  showLoginPage(message);
}

async function showDashboardRoute(replace = false) {
  window.__t&&window.__t.push('showDashboardRoute @'+new Error().stack.split('\n')[2]);
  setRoute(ROUTES.dashboard, replace);
  state.activePage = "homePage";
  state.activeSubpage = "infoListSubpage";
  await renderAll();
  window.scrollTo({ top: 0, left: 0 });
}

async function ensureAuthenticated() {
  if (isLoggedIn()) return true;
  try {
    state.user = await authService.current();
    return isLoggedIn();
  } catch (error) {
    if (isAuthExpired(error)) return false;
    throw error;
  }
}

async function guardRoute(message = "") {
  window.__t&&window.__t.push('guardRoute @'+new Error().stack.split('\n')[2]);
  const route = currentRoute();
  if (route === ROUTES.dashboard) {
    const ok = await ensureAuthenticated();
    if (!ok) {
      showLoginRoute(message, true);
      return false;
    }
    await showDashboardRoute(true);
    return true;
  }
  if (isLoggedIn()) {
    await showDashboardRoute(true);
    return true;
  }
  showLoginRoute(message, true);
  return false;
}

async function navigate(path, options = {}) {
  window.__t&&window.__t.push('navigate('+path+') @'+new Error().stack.split('\n')[2]);
  const target = path === ROUTES.dashboard ? ROUTES.dashboard : ROUTES.login;
  setRoute(target, !!options.replace);
  return guardRoute(options.message || "");
}

function showLoginPage(message = "") {
  mgmtInvalidate(true);
  $("#maintenanceWorkNotice")?.remove();
  clearMaintenanceReportAccessState('',false,false);
  clearTimeout(state.maintenanceReportSearchTimer);state.maintenanceReportSearch='';state.maintenanceReportTeam='';state.maintenanceReportUserId='';state.maintenanceReportSearchComposing=false;
  state.maintenanceReportOpenNonroutineIds.clear();state.maintenanceReportOpenOpportunityIds.clear();
  state.maintenanceRuleHistoryController?.destroy();state.maintenanceRuleHistoryController=null;state.maintenanceRuleVersion=null;state.maintenanceRulesDirty=false;state.maintenanceRulesSaving=false;
  state.maintenanceReviewController?.destroy();state.maintenanceReviewController=null;state.maintenanceReviewControllerUser=null;state.maintenanceReviewControllerPurpose=null;
  document.querySelector('[data-review-workbench]')?.remove();
  state.maintenanceWorkflowController?.destroy();state.maintenanceWorkflowController=null;state.maintenanceWorkflowControllerUser=null;
  document.querySelector('[data-workflow-workbench]')?.remove();
  state.maintenanceCorrectionController?.destroy();state.maintenanceCorrectionController=null;state.maintenanceCorrectionControllerUser=null;
  document.querySelector('[data-correction-workbench]')?.remove();
  resetHomeAttendanceSession();
  invalidateMaintenanceList();
  state.user = emptyUser();
  setAppMode("locked");
  $("#loginPage").hidden = false;
  $("#pager").hidden = true;
  $("#openEntryBtn").hidden = true;
  $("#openFixedBtn").hidden = true;
  $("#loginBtn").hidden = true;
  $("#accountPasswordBtn").hidden = true;
  $("#logoutBtn").hidden = true;
  fillLoginForm();
  const loginMessage = $("#loginMessage");
  if (loginMessage) {
    loginMessage.hidden = !message;
    loginMessage.textContent = message;
  }
  setTimeout(() => ($("#loginUser").value ? $("#loginPass") : $("#loginUser"))?.focus(), 0);
}

function hideLoginPage() {
  setAppMode("ready");
  $("#loginPage").hidden = true;
  $("#loginBtn").hidden = true;
  const loginMessage = $("#loginMessage");
  if (loginMessage) {
    loginMessage.hidden = true;
    loginMessage.textContent = "";
  }
}

function setLoginBusy(isBusy, message = "") {
  const button = $("#loginSubmit");
  const loginMessage = $("#loginMessage");
  if (button) {
    button.disabled = isBusy;
    button.textContent = isBusy ? "正在登录..." : "登录";
  }
  if (loginMessage) {
    loginMessage.hidden = !message;
    loginMessage.textContent = message;
  }
}

function openChangePasswordDialog() {
  if (!state.user.id) return;
  $("#changePasswordForm").reset();
  setChangePasswordBusy(false, "");
  $("#changePasswordDialog").showModal();
  setTimeout(() => $("#changePasswordOld")?.focus(), 0);
}

function setChangePasswordBusy(isBusy, message = "") {
  const button = $("#changePasswordSubmit");
  const messageBox = $("#changePasswordMessage");
  if (button) {
    button.disabled = isBusy;
    button.textContent = isBusy ? "正在修改..." : "确认修改";
  }
  if (messageBox) {
    messageBox.hidden = !message;
    messageBox.textContent = message;
  }
}

async function submitChangePassword() {
  if ($("#changePasswordSubmit")?.disabled) return;
  const oldPassword = $("#changePasswordOld").value;
  const newPassword = $("#changePasswordNew").value;
  const confirmPassword = $("#changePasswordConfirm").value;
  if (!oldPassword || !newPassword || !confirmPassword) {
    setChangePasswordBusy(false, "请完整填写旧密码和新密码。");
    return;
  }
  if (newPassword.length < 6) {
    setChangePasswordBusy(false, "新密码至少需要6位。");
    return;
  }
  if (newPassword !== confirmPassword) {
    setChangePasswordBusy(false, "两次输入的新密码不一致。");
    return;
  }
  setChangePasswordBusy(true, "正在修改密码...");
  try {
    await authService.changePassword(state.user.username, oldPassword, newPassword);
    const saved = savedLogin();
    if (saved.username === state.user.username) localStorage.removeItem(LOGIN_STORAGE_KEY);
    $("#changePasswordDialog").close();
    invalidateMaintenanceList();
  state.user = emptyUser();
    showLoginPage("密码已修改，请使用新密码重新登录。");
    $("#rememberPassword").checked = false;
    setLoginBusy(false, "密码已修改，请使用新密码登录。");
  } catch (error) {
    setChangePasswordBusy(false, error.message || "修改失败，请稍后再试。");
  } finally {
    const button = $("#changePasswordSubmit");
    if (button) {
      button.disabled = false;
      button.textContent = "确认修改";
    }
  }
}

async function performLogin() {
  if ($("#loginSubmit")?.disabled) return;
  const username = $("#loginUser").value.trim();
  const password = $("#loginPass").value;
  if (!username || !password) {
    setLoginBusy(false, "请输入账号和密码。");
    return;
  }
  const rememberPassword = $("#rememberPassword").checked;
  setLoginBusy(true, "正在登录...");
  try {
    const user = await authService.login(username, password);
    state.user = user;
    state.selectedUserIds.clear();
    state.loadedData = new Set();
    persistLoginPreference(username, rememberPassword);
    if (user.mustChangePassword) {
      setLoginBusy(false, "首次登录或密码重置后，请先修改密码。");
      openChangePasswordDialog();
      return;
    }
    setLoginBusy(true, "登录成功，正在进入系统...");
    prefetchAttendanceModules();
    await navigate(ROUTES.dashboard);
  } catch (error) {
    invalidateMaintenanceList();
  state.user = emptyUser();
    setAppMode("locked");
    $("#loginPage").hidden = false;
    $("#pager").hidden = true;
    setLoginBusy(false, `登录失败：${error.message}`);
  } finally {
    const button = $("#loginSubmit");
    if (button) {
      button.disabled = false;
      button.textContent = "登录";
    }
  }
}

function apiUrl(path = "") {
  const value=String(path||'').trim();
  if(/^(blob:|data:|https?:)/i.test(value))return value;
  if(value.startsWith('/api/'))return `${API_BASE_URL}${value.slice(4)}`;
  return '';
}

async function apiRequest(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  const init = { credentials: "include", ...options, headers };
  if (options.body && !(options.body instanceof FormData)) {
    init.body = JSON.stringify(options.body);
    headers["Content-Type"] = "application/json";
  }
  const maintenanceWrite=path.startsWith("/maintenance/")&&!["GET","HEAD"].includes(String(init.method||"GET").toUpperCase());
  if(maintenanceWrite)markMaintenanceReadDirty();
  const response = await fetch(`${API_BASE_URL}${path}`, init);
  if(maintenanceWrite)markMaintenanceReadDirty();
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : await response.blob();
  if (!response.ok) {
    const error = new Error(data?.error || "接口请求失败");
    error.status = response.status;
    error.code = data?.code || "";
    error.details = data?.errors || data?.issues || [];
    error.summary = data?.summary || null;
    error.blockers = data?.blockers || [];
    throw error;
  }
  return data;
}

function isAuthExpired(error) {
  return error?.status === 401 || /请先登录|登录/.test(error?.message || "");
}

function closeOpenMenus(exceptWrap = null) {
  $$(".more-wrap.open").forEach(item => {
    if (item === exceptWrap) return;
    item.classList.remove("open");
    item.querySelector(".more-menu")?.classList.remove("drop-up", "align-left");
    item.closest(".card")?.classList.remove("menu-open");
  });
}

function positionOpenMenu(wrap) {
  const menu = wrap?.querySelector(".more-menu");
  if (!menu) return;
  menu.classList.remove("drop-up", "align-left");
  menu.style.maxWidth = "";
  const bottomGuard = 76;
  let rect = menu.getBoundingClientRect();
  if (rect.bottom > window.innerHeight - bottomGuard) {
    menu.classList.add("drop-up");
    rect = menu.getBoundingClientRect();
  }
  if (rect.right > window.innerWidth - 10) {
    menu.classList.add("align-left");
    rect = menu.getBoundingClientRect();
  }
  if (rect.left < 10 || rect.right > window.innerWidth - 10) {
    menu.style.maxWidth = "calc(100vw - 24px)";
  }
}

async function handleAuthExpired(message = "登录状态已失效，请重新登录。") {
  mgmtInvalidate(true);
  clearMaintenanceReportAccessState('',false,false);
  invalidateMaintenanceList();
  state.user = emptyUser();
  state.loadedData = new Set();
  state.activeSubpage = "infoListSubpage";
  closeOpenMenus();
  ["entryDialog", "fixedDialog", "userDialog", "roleDialog", "personnelDialog", "personnelDeleteDialog", "authorizationProjectDialog", "feedbackDialog", "changePasswordDialog"].forEach(id => {
    const dialog = $("#" + id);
    if (dialog?.open) dialog.close();
  });
  await navigate(ROUTES.login, { replace: true, message });
}

function showReadNote(article, text) {
  const note = article?.querySelector(".read-note");
  if (!note) return;
  note.hidden = false;
  note.textContent = text;
}

async function markRecordReadFromCard(article, record) {
  try {
    const before = readState(record);
    const marked = await receiptService.markRead(record);
    if (marked) {
      const deferred = state.statusFilter === "未读" && ["未读", "即将超期", "已超期"].includes(before) && deferUnreadReclassify(record.id);
      showReadNote(article, deferred ? "已自动记录阅读回执，5分钟后更新筛选归类。" : "已自动记录阅读回执。");
      refreshRecordCard(article, record);
      renderStats();
    } else if (receiptService.get(record.id)?.readAt) {
      showReadNote(article, "该信息已记录阅读回执。");
    }
  } catch (error) {
    if (isAuthExpired(error)) {
      await handleAuthExpired("登录状态已失效，请重新登录。");
      return;
    }
    throw error;
  }
}

function scopeHasAll(module) {
  return state.user.id===SUPER_ACCOUNT_ID || (state.user.dataScopes || []).some(s=>s.module===module && s.scopeType==="all" && (!s.validFrom || Date.parse(s.validFrom)<=Date.now()) && (!s.validTo || Date.parse(s.validTo)>=Date.now()));
}

async function loadPersonnelDirectories(purposes = ["info", "maintenance_dispatch", "accounts", "organizations"]) {
  const actor = state.user.id;
  const load=async purpose=>{
    const items=[];let page=1,total=1;
    while(items.length<total){const data=await apiRequest(`/personnel/directory?purpose=${purpose}&page=${page++}&pageSize=200`);total=data.total;items.push(...data.items);if(!data.items.length)break;}
    return items.map(p=>({...p,id:purpose==="info"?p.accountId:p.personId,team:p.currentWorkingTeamName||p.administrativeTeamName||"未设置"}));
  };
  const specs = [
    ["info", "infoPeople", ["info.create","info.update.own","info.update.any"]],
    ["maintenance_dispatch", "maintenancePeople", ["maintenance.dispatch.view","maintenance.assignment.manage","maintenance.review.view","maintenance.execute.view","maintenance.execute.submit","maintenance.hours.confirm"]],
    ["accounts", "personnelDirectory", ["accounts.read","accounts.create","accounts.bulk_open"]]
  ];
  await Promise.all(specs.filter(([purpose])=>purposes.includes(purpose)).map(async ([purpose,field,permissions])=>{
    const items = permissions.some(hasRbac) ? await load(purpose) : [];
    if (state.user?.id === actor) state[field] = items;
  }));
  if (purposes.includes("organizations")) {
    const result = await apiRequest("/personnel/organizations");
    if (state.user?.id === actor) state.organizations = result.organizations || [];
  }
}

function organizationSelects(prefix,person={}) {
  const labels={department:"部门",personnel_group:"人员分组",administrative_team:"行政班组"};
  const fields={department:"Department",personnel_group:"PersonnelGroup",administrative_team:"AdministrativeTeam"};
  return Object.keys(fields).map(type=>{
    const field=fields[type],selected=person[field[0].toLowerCase()+field.slice(1)+"Id"]||"";
    return `<label>${labels[type]}<select id="${prefix}${field}Id" data-org-person-select="${prefix}"><option value="">未分配</option>${state.organizations.filter(o=>o.type===type).map(o=>`<option value="${escapeHtml(o.id)}" ${o.id===selected?"selected":""}>${escapeHtml(organizationLabel(o))}</option>`).join("")}</select></label>`;
  }).join("");
}

function organizationLabel(org) {
  const names=[org.name];let row=org;
  for(let i=0;i<2 && row?.parentId;i++){row=state.organizations.find(o=>o.id===row.parentId);if(row)names.unshift(row.name);}
  return names.join(" / ");
}

function organizationSelection(prefix) {
  return {departmentId:$("#"+prefix+"DepartmentId")?.value||"",personnelGroupId:$("#"+prefix+"PersonnelGroupId")?.value||"",administrativeTeamId:$("#"+prefix+"AdministrativeTeamId")?.value||""};
}

function scopeDateInput(value) { return value ? new Date(Date.parse(value)+8*3600000).toISOString().slice(0,10) : ""; }
function moduleScopeRow(module,scope={scopeType:"self"}) {
  const type=scope.scopeType || "self";
  const orgType={specified_teams:"administrative_team",specified_groups:"personnel_group"}[type];
  const resources=(state.rbacCatalog.scopeResources||[]).filter(item=>item.module===module),resource=scope.resource||"";
  const resourceField=resources.length?`<label>资源类别<select data-scope-resource><option value="">模块级（全部资源）</option>${resources.map(item=>`<option value="${escapeHtml(item.resource)}" ${resource===item.resource?"selected":""}>${escapeHtml(item.label||item.resource)}</option>`).join("")}</select></label>`:"";
  return `<div class="entry-grid module-scope-row" data-scope-row="${module}">${resourceField}<label>范围<select data-scope-type>${Object.entries(scopeLabels).map(([key,name])=>`<option value="${key}" ${type===key?"selected":""}>${name}</option>`).join("")}</select></label><label>指定组织<select data-scope-org ${orgType?"":"disabled"}><option value="">请选择</option>${state.organizations.filter(o=>o.type===orgType).map(o=>`<option value="${escapeHtml(o.id)}" ${scope.scopeId===o.id?"selected":""}>${escapeHtml(organizationLabel(o))}</option>`).join("")}</select></label><label>生效日期（北京时间）<input type="date" data-scope-from value="${scopeDateInput(scope.validFrom)}"></label><label>截止日期（含当天）<input type="date" data-scope-to value="${scopeDateInput(scope.validTo)}"></label><label>授权原因（审计留痕）<input type="text" data-scope-reason maxlength="500" placeholder="如：跨班支援、临时授权" value="${escapeHtml(scope.grantReason||"")}"></label><button type="button" class="link-btn" data-scope-remove>移除范围</button></div>`;
}
function renderModuleScopes(scopes) {
  return `<section class="data-panel"><strong>分模块数据范围</strong><p>各模块独立授权；同模块多项范围取并集。资源类别为空=该模块全部资源，指定资源=仅该资源的动作生效（资源之间不互相借用）。日期为空表示不限制，未配置模块默认本人。</p>${Object.entries(scopeModuleLabels).map(([module,label])=>`<fieldset><legend>${label}</legend><div data-module-scopes="${module}">${(scopes.filter(s=>s.module===module).length?scopes.filter(s=>s.module===module):[{scopeType:"self"}]).map(s=>moduleScopeRow(module,s)).join("")}</div><button type="button" class="link-btn" data-scope-add="${module}">增加范围</button></fieldset>`).join("")}</section>`;
}
function readModuleScopes() {
  return $$("[data-scope-row]").map(row=>({module:row.dataset.scopeRow,resource:row.querySelector("[data-scope-resource]")?.value||"",scopeType:row.querySelector("[data-scope-type]").value,scopeId:row.querySelector("[data-scope-org]").disabled?"":row.querySelector("[data-scope-org]").value,validFrom:row.querySelector("[data-scope-from]").value,validTo:row.querySelector("[data-scope-to]").value,grantReason:row.querySelector("[data-scope-reason]")?.value||""}));
}

function renderOrganizationSettings() {
  if(!hasRbac("personnel.organization.manage"))return "";
  const canManage=scopeHasAll("personnel"),query=(state.orgSearch || "").toLowerCase();
  const rows=state.organizations.filter(o=>[organizationLabel(o)].some(v=>v.toLowerCase().includes(query)));
  const pages=Math.max(1,Math.ceil(rows.length/20));state.orgPage=Math.min(state.orgPage || 1,pages);
  return `<section class="data-panel"><h2>正式组织目录</h2><p>部门下建立人员分组；人员分组可选下设行政班组。“未分配”是空归属状态，不是组织节点。</p><form id="organizationSearchForm"><label>搜索组织名称或完整路径<input name="q" value="${escapeHtml(state.orgSearch || "")}"></label><button class="btn secondary">搜索</button></form>${canManage?'<button class="btn" type="button" data-org-create>新增组织</button>':'<p>全局组织维护需要人员模块全部范围。</p>'}<div class="authorization-project-table"><table><thead><tr><th>名称与归属</th><th>类型</th><th>能力调配</th><th>引用数</th><th>来源</th><th>操作</th></tr></thead><tbody>${rows.slice((state.orgPage-1)*20,state.orgPage*20).map(o=>`<tr><td>${escapeHtml(organizationLabel(o))}</td><td>${{department:"部门",personnel_group:"人员分组",administrative_team:"行政班组"}[o.type]}</td><td>${o.type==="personnel_group"?(o.maintenanceEligible?"参与":"不参与"):"—"}</td><td>${o.referenceCount ?? "—"}</td><td>${o.fixed?"预置":"自建"}</td><td>${canManage?`<button class="link-btn" type="button" data-org-edit="${escapeHtml(o.id)}">修改</button>${!o.fixed?`<button class="link-btn danger-text" type="button" data-org-delete="${escapeHtml(o.id)}">删除</button>`:""}`:"只读"}</td></tr>`).join("")}</tbody></table></div><p>共 ${rows.length} 项 · 第 ${state.orgPage}/${pages} 页 <button type="button" class="link-btn" data-org-page="${state.orgPage-1}" ${state.orgPage<=1?"disabled":""}>上一页</button><button type="button" class="link-btn" data-org-page="${state.orgPage+1}" ${state.orgPage>=pages?"disabled":""}>下一页</button></p></section>`;
}
function openOrganizationDialog(org=null) {
  if(!hasRbac("personnel.organization.manage") || !scopeHasAll("personnel"))return;
  $("#personnelDialogBody").innerHTML=`<div class="dialog-head"><h2>${org?"修改组织":"新增组织"}</h2><button class="icon-btn" data-close="personnelDialog" type="button">×</button></div><form id="organizationForm" class="entry-grid" data-org-id="${escapeHtml(org?.id || "")}"><label>组织名称<input name="name" required value="${escapeHtml(org?.name || "")}"></label><label>类型<select name="type" ${org?"disabled":""}>${Object.entries({department:"部门",personnel_group:"人员分组",administrative_team:"行政班组"}).map(([key,label])=>`<option value="${key}" ${org?.type===key?"selected":""}>${label}</option>`).join("")}</select></label><label>父级（部门无需选择）<select name="parentId" ${org?"disabled":""}><option value="">无</option>${state.organizations.filter(o=>["department","personnel_group"].includes(o.type)).map(o=>`<option value="${escapeHtml(o.id)}" ${org?.parentId===o.id?"selected":""}>${escapeHtml(organizationLabel(o))}</option>`).join("")}</select></label><label class="login-check" data-maintenance-toggle ${org?.type==="personnel_group"?"":"hidden"}><input name="maintenanceEligible" type="checkbox" ${org?.maintenanceEligible?"checked":""} ${org?.capabilityEligibilityLocked?'data-capability-locked disabled':""}>参与能力调配${org?.capabilityEligibilityLocked?" · 干部可派工，不参与能力统计":""}</label><label>原因<textarea name="reason" ${org?"required":""}></textarea></label><button class="btn" type="submit">保存</button></form>`;
  $("#personnelDialog").showModal();
  refreshOrganizationParentOptions($("#organizationForm"));
}

function refreshOrganizationParentOptions(form){
  if(!form)return;
  const toggle=form.querySelector("[data-maintenance-toggle]");
  toggle.hidden=form.elements.type.value!=="personnel_group";
  toggle.style.display=toggle.hidden?"none":"";
  toggle.querySelector("input").disabled=toggle.hidden||toggle.querySelector("input").hasAttribute("data-capability-locked");
  if(form.dataset.orgId)return;
  const type=form.elements.type.value,parent=form.elements.parentId,current=parent.value;
  const allowed=type==="administrative_team"?["personnel_group"]:type==="personnel_group"?["department"]:[];
  parent.disabled=!allowed.length;
  parent.innerHTML='<option value="">无</option>'+state.organizations.filter(o=>allowed.includes(o.type)).map(o=>`<option value="${escapeHtml(o.id)}" ${o.id===current?"selected":""}>${escapeHtml(organizationLabel(o))}</option>`).join("");
}

document.addEventListener("change",event=>{
  if(event.target.matches('#organizationForm select[name="type"]'))refreshOrganizationParentOptions(event.target.form);
  if(event.target.matches("[data-scope-type]")){
    const row=event.target.closest("[data-scope-row]"),select=row.querySelector("[data-scope-org]"),type=event.target.value;
    const orgType={specified_teams:"administrative_team",specified_groups:"personnel_group"}[type];
    select.disabled=!orgType;
    select.innerHTML='<option value="">请选择</option>'+state.organizations.filter(o=>o.type===orgType).map(o=>`<option value="${escapeHtml(o.id)}">${escapeHtml(organizationLabel(o))}</option>`).join("");
  }
  if(event.target.matches("[data-org-person-select]")){
    const prefix=event.target.dataset.orgPersonSelect;
    const selected=state.organizations.find(o=>o.id===event.target.value);
    if(event.target.id.endsWith("AdministrativeTeamId")&&selected){const parent=state.organizations.find(o=>o.id===selected.parentId);$("#"+prefix+"PersonnelGroupId").value=parent?.id||"";$("#"+prefix+"DepartmentId").value=parent?.parentId||"";}
    if(event.target.id.endsWith("PersonnelGroupId")){$("#"+prefix+"AdministrativeTeamId").value="";if(selected)$("#"+prefix+"DepartmentId").value=selected.parentId;}
    if(event.target.id.endsWith("DepartmentId")){$("#"+prefix+"PersonnelGroupId").value="";$("#"+prefix+"AdministrativeTeamId").value="";}
  }
});
document.addEventListener("click",async event=>{
  const add=event.target.closest("[data-scope-add]");if(add)document.querySelector(`[data-module-scopes="${add.dataset.scopeAdd}"]`).insertAdjacentHTML("beforeend",moduleScopeRow(add.dataset.scopeAdd));
  event.target.closest("[data-scope-remove]")?.closest("[data-scope-row]")?.remove();
  if(event.target.closest("[data-org-create]"))openOrganizationDialog();
  const edit=event.target.closest("[data-org-edit]");if(edit)openOrganizationDialog(state.organizations.find(o=>o.id===edit.dataset.orgEdit));
  const page=event.target.closest("[data-org-page]");if(page){state.orgPage=Number(page.dataset.orgPage);renderPersonnelPage();}
  const remove=event.target.closest("[data-org-delete]");if(remove){
    const org=state.organizations.find(o=>o.id===remove.dataset.orgDelete);
    if(!confirm(`确认删除 ${organizationLabel(org)}？已引用的组织不能删除。`))return;
    const reason=await inputDialogPrompt("请填写删除原因");if(!reason?.trim())return;
    try{await apiRequest(`/personnel/organizations/${encodeURIComponent(org.id)}`,{method:"DELETE",body:{reason}});await renderAll();}catch(e){alert(e.message);}
  }
});
document.addEventListener("submit",async event=>{
  if(event.target.id==="organizationSearchForm"){event.preventDefault();state.orgSearch=new FormData(event.target).get("q");state.orgPage=1;renderPersonnelPage();}
  if(event.target.id!=="organizationForm")return;
  event.preventDefault();const id=event.target.dataset.orgId,body=Object.fromEntries(new FormData(event.target));body.maintenanceEligible=event.target.elements.maintenanceEligible.checked;
  try{await apiRequest(`/personnel/organizations${id?"/"+encodeURIComponent(id):""}`,{method:id?"PUT":"POST",body});$("#personnelDialog").close();await renderAll();}catch(e){alert(e.message);}
});

const settingsService = {
  async get() {
    const data = await apiRequest("/settings");
    const settings = data.settings || clone(defaultSettings);
    return { ...settings, people: normalizePeople(settings.people || []) };
  },
  async save(settings) {
    const data = await apiRequest("/settings", { method: "PUT", body: settings });
    return data.settings;
  }
};

const authService = {
  async current() {
    const data = await apiRequest("/me");
    if (!data.user) return null;
    return this.withSettings(data.user);
  },
  withSettings(user) {
    return { ...emptyUser(), ...user };
  },
  async login(username, password) {
    const data = await apiRequest("/login", { method: "POST", body: { username, password } });
    return this.withSettings(data.user);
  },
  async changePassword(username, oldPassword, newPassword) {
    return await apiRequest("/change-password", { method: "POST", body: { oldPassword, newPassword } });
  },
  async logout() {
    await apiRequest("/logout", { method: "POST" });
  }
};

function normalizeRecipients(recipients) {
  const available = new Map(state.infoPeople.map(person => [person.id, person]));
  return (recipients || []).map(item => available.get(typeof item === "object" ? item.id : item)).filter(Boolean);
}

function legacyWorkNo(id, index = 0) {
  const legacyMap = {
    "u-receiver": "00000001",
    "p-001": "10000001",
    "p-002": "10000002",
    "p-003": "10000003",
    "p-004": "10000004",
    "p-005": "10000005"
  };
  if (/^\d{8}$/.test(String(id || ""))) return String(id);
  if (legacyMap[id]) return legacyMap[id];
  return String(id || 90000000 + index).slice(0, 64);
}

function normalizePerson(person) {
 if(!person?.id)return null;
 return {...person,id:String(person.id),personId:person.personId || "",accountId:person.accountId || null,
 username:person.username || "",name:person.name || "",department:person.department || "未设置",team:person.team || person.homeTeam || "未设置",functionCategory:person.functionCategory || "维修"};
}

function normalizePeople(people) {
  const seen = new Set();
  return (people || []).map(normalizePerson).filter(person => {
    if (!person || seen.has(person.id)) return false;
    seen.add(person.id);
    return true;
  });
}

function isCadrePerson(person) {
  return person?.personnelGroupCode === "GROUP-LINE-CADRE";
}

function personnelSelectionLabel(person) {
  return isCadrePerson(person) ? "干部" : person.currentWorkingTeamName || person.administrativeTeamName || person.team || "未设置";
}

function personnelSelectionOptions(people) {
  const teams = [...new Set(people.filter(person => !isCadrePerson(person)).map(personnelSelectionLabel))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  return [{ value: "", label: "全部人员" }, ...teams.map(team => ({ value: `team:${team}`, label: team })), ...(people.some(isCadrePerson) ? [{ value: "group:GROUP-LINE-CADRE", label: "干部" }] : [])];
}

function personnelSelectionMatches(person, selected) {
  if (!selected) return true;
  if (selected === "group:GROUP-LINE-CADRE") return isCadrePerson(person);
  return !isCadrePerson(person) && selected === `team:${personnelSelectionLabel(person)}`;
}

function personnelSelectionOptionsHtml(people, selected = "", allLabel = "全部人员") {
  return personnelSelectionOptions(people).map(item => `<option value="${escapeHtml(item.value)}" ${selected === item.value ? "selected" : ""}>${escapeHtml(item.value === "" ? allLabel : item.label)}</option>`).join("");
}

function personnelCadreBadgeHtml(person) {
  return isCadrePerson(person) ? '<span class="personnel-cadre-badge">干部</span>' : "";
}

// 身份分类徽标（V1.1 §3.1）：来源是人员主数据职位 position_code，与上方按人员分组的干部判定相互独立。
// B6 有效权限预览面板（V1.1 S5）：显示账户的角色来源、权限明细、范围与身份。
async function showEffectivePermissions(userId, username) {
  try {
    const data = await userService.effectivePermissions(userId);
    const sections = [];
    const moduleNames = { info: "信息传达", maintenance: "维修管控", personnel: "人员管理", accounts: "账号角色", attendance: "考勤假期", capability: "能力看板", handover: "班组交接", settings: "系统配置", performance: "绩效管理" };
    // 身份
    if (data.identity?.label) {
      sections.push(`<div class="perm-section"><h4>身份分类</h4><p>${escapeHtml(data.identity.label)}（来源：${escapeHtml(data.identity.source || "职位")}）${data.identity.quality !== "matched" ? `<span class="perm-warning">职位值异常（${escapeHtml(data.identity.quality)}）</span>` : ""}</p></div>`);
    }
    // 角色
    if (data.roles?.length) {
      sections.push(`<div class="perm-section"><h4>角色（${data.roles.length} 个）</h4>${data.roles.map(r => `<span class="perm-role${["worker","dispatcher","team_leader","manager"].includes(r.code) ? " perm-role-base" : ""}">${escapeHtml(r.name)}（${r.permissionCount} 项权限）</span>`).join("")}</div>`);
    }
    if (data.isSuperAccount) sections.push(`<div class="perm-section"><h4>超级账户</h4><p>拥有全部权限与全部数据范围，业务身份限制（自审禁止、班组长资格）不豁免。</p></div>`);
    // 权限按模块分组
    if (data.effectivePermissions?.length) {
      const byModule = {};
      for (const perm of data.effectivePermissions) {
        if (!byModule[perm.module]) byModule[perm.module] = [];
        byModule[perm.module].push(perm);
      }
      sections.push(`<div class="perm-section"><h4>有效权限（${data.permissionCount} 项）</h4>${Object.entries(byModule).map(([mod, perms]) => `<details><summary>${escapeHtml(moduleNames[mod] || mod)}（${perms.length} 项）</summary>${perms.map(p => `<div class="perm-item">${escapeHtml(p.name)} <small>← ${escapeHtml(p.roles.join(", "))}</small></div>`).join("")}</details>`).join("")}</div>`);
    }
    // 数据范围
    if (data.scopesByModule && Object.keys(data.scopesByModule).length) {
      const scopeLabels = { all: "全部", self: "本人", administrative_team: "行政班组", personnel_group: "人员分组", department: "部门", specified_teams: "指定班组", specified_groups: "指定分组" };
      sections.push(`<div class="perm-section"><h4>数据范围</h4>${Object.entries(data.scopesByModule).map(([mod, scopes]) => `<p><b>${escapeHtml(moduleNames[mod] || mod)}</b>：${scopes.map(sc => `<span class="perm-scope${sc.status === "expired" ? " perm-scope-expired" : sc.status === "pending" ? " perm-scope-pending" : ""}">${escapeHtml(scopeLabels[sc.scopeType] || sc.scopeType)}${sc.validTo ? `（至 ${escapeHtml(sc.validTo.slice(0, 10))}）` : ""}${sc.status === "expired" ? " ⚠已过期" : sc.status === "pending" ? " ⏳未生效" : ""}${sc.grantReason ? ` · ${escapeHtml(sc.grantReason.slice(0, 30))}` : ""}</span>`).join("、")}</p>`).join("")}</div>`);
    }
    // 基础角色校验
    if (data.baseRoleIssues?.length) sections.push(`<div class="perm-section perm-warning"><h4>⚠ 配置异常</h4>${data.baseRoleIssues.map(i => `<p>${escapeHtml(i)}</p>`).join("")}</div>`);
    $("#userDialogBody").innerHTML = `<div class="dialog-head"><h2>有效权限：${escapeHtml(username || data.account?.username || "")}</h2><button class="icon-btn" type="button" data-close="userDialog" aria-label="关闭">×</button></div>${sections.join("") || "<p>暂无权限数据。</p>"}<div class="form-actions"><button class="btn secondary" type="button" data-close="userDialog">关闭</button></div>`;
    $("#userDialog").showModal();
  } catch (error) { alert("获取权限信息失败：" + error.message); }
}

function personnelIdentityBadgeHtml(person) {
  if (!person?.identityClass) return "";
  const unknown = person.identityQuality === "unknown_value" || person.identityQuality === "empty";
  const title = `身份按职位「${person.position || "（空）"}」判定（来源：人员主数据职位）${unknown ? "；该职位为未知/空值，按规则归普通员工，建议核对主数据" : ""}`;
  return `<span class="personnel-identity-badge identity-${escapeHtml(person.identityClass)}${unknown ? " identity-unknown" : ""}" title="${escapeHtml(title)}">${escapeHtml(person.identityLabel || person.identityClass)}${unknown ? "·未知值" : ""}</span>`;
}

function parsePeopleLines(text) {
  let skipped = 0;
  const people = String(text || "").split(/\n+/).map(line => line.trim()).filter(Boolean).map(line => {
    const parts = line.split(/[,，\t]/).map(part => part.trim());
    if (parts.length >= 4 && !/^\d{8}$/.test(parts[0]) && /^\d{8}$/.test(parts[1])) parts.shift();
    const [id, name, team] = parts;
    if (!/^\d{8}$/.test(id || "") || !name || !team) {
      skipped++;
      return null;
    }
    return { id, name, department: "未设置", team };
  }).filter(Boolean);
  return { people: normalizePeople(people), skipped };
}

function hasAttachments(record) {
  return Array.isArray(record.attachments) && record.attachments.length > 0;
}

function demoAttachment(ownerId) {
  return { id: "demo-att-001", name: "安全生产月宣贯材料.txt", type: "text/plain", size: 180, storage: "demo", url: "data:text/plain;charset=utf-8,%E5%AE%89%E5%85%A8%E7%94%9F%E4%BA%A7%E6%9C%88%E5%AE%A3%E8%B4%AF%E6%9D%90%E6%96%99", ownerType: "record", ownerId };
}

function enrichRecord(record, index = 0) {
  const now = new Date();
  const baseDate = parseDate(record.date) || now;
  const overdueDays = Number(state.settings?.overdueDays || 3);
  const deadline = record.deadline || new Date(baseDate.getTime() + 1000 * 60 * 60 * 24 * Math.max(1, overdueDays)).toISOString().slice(0, 16);
  const publisherId = record.publisherId || "u-publisher";
  return {
    id: record.id || `rec-${Date.now()}-${index}`,
    date: record.date || formatDisplayDate(now),
    category: record.category || "规定要求",
    title: record.title || "未命名信息",
    original: record.original || "",
    publisher: record.publisher || "发布者",
    sourceSet: record.sourceSet || "",
    attachments: Array.isArray(record.attachments) ? record.attachments : [],
    favorite: record.favorite === true,
    importedRead: record.importedRead === true || record.importedReadComplete === true,
    recipients: Array.isArray(record.recipients) ? record.recipients.map((item, itemIndex) => typeof item === "object" ? { id: item.id, personId:item.personId,accountId:item.accountId, name: item.name, department: item.department || "未设置", team: item.team || "未设置" } : normalizeRecipients([item])[0]).filter(Boolean) : normalizeRecipients([]),
    feedbackSummary: record.feedbackSummary,
    serverVisible: record.serverVisible === true,
    deadline,
    priority: record.priority || (index % 7 === 0 ? "重要" : "普通"),
    publishStatus: record.publishStatus || "已发布",
    publisherId,
    pinned: false,
    remindEnabled: record.remindEnabled !== false,
    allowWithdraw: record.allowWithdraw !== false,
    allowEdit: record.allowEdit !== false,
    createdBy: record.createdBy || publisherId,
    updatedBy: record.updatedBy || publisherId,
    createdAt: record.createdAt || baseDate.toISOString(),
    updatedAt: record.updatedAt || baseDate.toISOString()
  };
}

const recordService = {
  async list() {
    infoRealtime.epoch++;
    const data = await apiRequest(state.activeSubpage==='statsSubpage'?'/records':'/records?summary=1');
    infoRealtime.cursor = data.cursor || '';
    if (data.settings) state.settings = data.settings;
    state.receipts = data.receipts || [];
    return (data.records || []).map(enrichRecord);
  },
  async create(payload) {
    const data = await apiRequest("/records", { method: "POST", body: payload });
    return enrichRecord(data.record);
  },
  async update(id, payload) {
    const data = await apiRequest(`/records/${encodeURIComponent(id)}`, { method: "PUT", body: {...payload,expectedUpdatedAt:$('#entryDialog')?.dataset.expectedUpdatedAt || state.records.find(r=>r.id===id)?.updatedAt || ''} });
    return enrichRecord(data.record);
  },
  async remove(id) {
    await apiRequest(`/records/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  async void(id) {
    const data = await apiRequest(`/records/${encodeURIComponent(id)}/void`, { method: "POST" });
    return data.record ? enrichRecord(data.record) : null;
  },
  async restore(id) {
    const data = await apiRequest(`/records/${encodeURIComponent(id)}/restore`, { method: "POST" });
    return data.record ? enrichRecord(data.record) : null;
  },
  async importRows(rows) {
    return await apiRequest("/records/import", { method: "POST", body: { rows } });
  },
};

const infoRealtime={cursor:'',source:null,timer:null,retry:null,pending:false,busy:false,epoch:0,delay:3000,newIds:new Set(),status:'',deferred:false};
function infoSyncStatus(text='') {
  infoRealtime.status=text;
  const normal=['','实时同步','自动同步','连接中'].includes(text);
  let bar=$('#infoSyncBar');
  if(!bar&&normal&&!infoRealtime.newIds.size)return;
  if(!bar){bar=document.createElement('div');bar.id='infoSyncBar';bar.style.cssText='font-size:12px;color:#64748b;display:flex;gap:8px;align-items:center;padding:4px 0';$('#infoFilters')?.after(bar);}
  bar.replaceChildren();
  if(!normal)bar.append(document.createTextNode(text));
  bar.hidden=state.activePage!=='infoPage' || state.activeSubpage!=='infoListSubpage' || (normal&&!infoRealtime.newIds.size);
  bar.style.display=bar.hidden?'none':'flex';
  if(infoRealtime.newIds.size){const button=document.createElement('button');button.type='button';button.className='link-btn';button.textContent=`有 ${infoRealtime.newIds.size} 条新信息`;button.onclick=()=>{infoRealtime.newIds.clear();renderRecords();infoSyncStatus(infoRealtime.status);};bar.append(button);}
}
function stopInfoSync() {
  infoRealtime.epoch++;infoRealtime.source?.close();infoRealtime.source=null;
  clearInterval(infoRealtime.timer);clearTimeout(infoRealtime.retry);infoRealtime.timer=null;infoRealtime.retry=null;
}
function infoSyncBlocked(){return ['entryDialog','viewerDialog','feedbackDialog'].some(id=>$(`#${id}`)?.open);}
async function syncInformation(checkPermissions=false) {
  if(!isLoggedIn() || !['homePage','infoPage'].includes(state.activePage) || document.hidden)return;
  if(infoSyncBlocked() && !checkPermissions){infoRealtime.deferred=true;return;}
  if(infoRealtime.busy){infoRealtime.pending=true;infoRealtime.pendingPermissions ||= checkPermissions;return;}
  infoRealtime.busy=true;infoRealtime.pending=false;
  const epoch=infoRealtime.epoch,account=state.user.id;
  try{
    const delta=await apiRequest('/info/sync',{method:'POST',body:{cursor:infoRealtime.cursor,knownIds:state.records.map(r=>r.id),details:state.activeSubpage==='statsSubpage'}});
    if(epoch!==infoRealtime.epoch || account!==state.user.id)return;
    if(infoSyncBlocked()){
      infoRealtime.deferred=true;
      if(checkPermissions && delta.removed.length){
        const removed=new Set(delta.removed);state.records=state.records.filter(r=>!removed.has(r.id));state.receipts=state.receipts.filter(r=>!removed.has(r.recordId));
        for(const id of removed)document.querySelector(`#cards article[data-record-id="${CSS.escape(id)}"]`)?.remove();
        if(removed.has($('#feedbackDialog')?.dataset.recordId))$('#feedbackDialog')?.close();
        if($('#viewerDialog')?.open)$('#viewerDialog').close();
        if(removed.has($('#entryId')?.value))infoSyncStatus('该信息已不可访问，当前草稿保留；保存时将重新校验权限');
      }
      return;
    }
    const changed=new Set([...delta.records.map(r=>r.id),...delta.removed]);
    for(const id of delta.removed)infoRealtime.newIds.delete(id);
    const originalIds=new Set(state.records.map(r=>r.id));
    const hold=window.scrollY>150 || !!$('#cards .original-panel:not([hidden])');
    for(const record of delta.records){if(!originalIds.has(record.id) && hold)infoRealtime.newIds.add(record.id);}
    if(delta.reset)state.records=delta.records.map(enrichRecord);
    else state.records=[...state.records.filter(r=>!changed.has(r.id)),...delta.records.map(enrichRecord)];
    state.receipts=state.receipts.filter(r=>!changed.has(r.recordId));state.receipts.push(...delta.receipts);
    for(const update of delta.updates){
      const record=state.records.find(r=>r.id===update.id);if(!record)continue;
      record.feedbackSummary=update.feedbackSummary;
      state.receipts=state.receipts.filter(r=>r.recordId!==update.id || r.userId!==account);
      state.receipts.push(...update.ownReceipts);
    }
    infoRealtime.cursor=delta.cursor;infoRealtime.deferred=false;
    if(changed.size || delta.reset || delta.updates.length){
      const opened=new Map([...document.querySelectorAll('#cards article[data-record-id]')].filter(a=>!a.querySelector('.original-panel')?.hidden).map(a=>[a.dataset.recordId,a.querySelector('.read-note')?.textContent||'']));
      const x=window.scrollX,y=window.scrollY;
      state.records.sort((a,b)=>String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt)));
      renderRecords();renderHome();if(state.activeSubpage==='statsSubpage')renderStats();
      for(const [id,note] of opened){const article=document.querySelector(`#cards article[data-record-id="${CSS.escape(id)}"]`);if(!article)continue;article.querySelector('.original-panel').hidden=false;article.querySelector('[data-toggle-panel]').textContent='收起原文';const m=article.querySelector('.metrics-row');if(m)m.hidden=false;const n=article.querySelector('.read-note');if(n&&note){n.textContent=note;n.hidden=false;}}
      window.scrollTo(x,y);
    }
    infoSyncStatus(infoRealtime.source?'实时同步':'自动同步');
  }catch(error){
    infoSyncStatus('同步暂不可用，稍后重试');
    if(isAuthExpired(error) || error.status===403){stopInfoSync();await handleAuthExpired('信息访问权限或登录状态已变化，请重新登录。');}
  }finally{infoRealtime.busy=false;if(infoRealtime.pending){infoRealtime.pending=false;const permissions=infoRealtime.pendingPermissions;infoRealtime.pendingPermissions=false;queueMicrotask(()=>syncInformation(permissions));}}
}
function startInfoSync(){
  if(!isLoggedIn() || !hasRbac('info.read') || !['homePage','infoPage'].includes(state.activePage) || document.hidden){stopInfoSync();return;}
  if(!infoRealtime.timer)infoRealtime.timer=setInterval(()=>syncInformation(true),30000);
  infoSyncStatus(infoRealtime.source?'实时同步':'连接中');
  if(infoRealtime.source || typeof EventSource==='undefined')return;
  const source=new EventSource(`${API_BASE_URL}/info/events`);infoRealtime.source=source;
  source.onopen=()=>{infoRealtime.delay=3000;infoSyncStatus('实时同步');};
  let coalesce=null,coalesceKind='';
  source.addEventListener('info',event=>{
    let kind='content';try{kind=JSON.parse(event.data).kind;}catch{}
    // New content must not wait behind a pending 2s receipt update.
    if(coalesce && coalesceKind==='receipt' && kind!=='receipt'){clearTimeout(coalesce);coalesce=null;}
    if(!coalesce){coalesceKind=kind;coalesce=setTimeout(()=>{coalesce=null;syncInformation(coalesceKind!=='receipt');},kind==='receipt'?2000:50);}
  });
  source.addEventListener('access-revoked',()=>{stopInfoSync();state.records=[];state.receipts=[];renderRecords();handleAuthExpired('信息访问权限或登录状态已变化。');});
  source.onerror=()=>{
    source.close();clearTimeout(coalesce);if(infoRealtime.source===source)infoRealtime.source=null;
    infoSyncStatus('连接中断，自动重试');clearTimeout(infoRealtime.retry);
    infoRealtime.retry=setTimeout(()=>{infoRealtime.retry=null;startInfoSync();syncInformation(true);},infoRealtime.delay+Math.random()*2000);
    infoRealtime.delay=Math.min(infoRealtime.delay*2,60000);
  };
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopInfoSync();else{startInfoSync();syncInformation(true);}});
window.addEventListener('online',()=>{startInfoSync();syncInformation(true);});
document.addEventListener('close',()=>{if(infoRealtime.deferred)syncInformation();},true);

const receiptService = {
  list() {
    return state.receipts || [];
  },
  saveAll(receipts) {
    state.receipts = receipts;
  },
  get(recordId, userId = state.user.id) {
    return this.list().find(item => item.recordId === recordId && item.userId === userId);
  },
  async markRead(record) {
    if (!state.user.id) return false;
    const found = this.get(record.id);
    if (found?.readAt) return false;
    const data = await apiRequest(`/records/${encodeURIComponent(record.id)}/read`, { method: "POST" });
    if (!data.receipt) return false;
    state.receipts = state.receipts.filter(item => !(item.recordId === record.id && item.userId === state.user.id));
    state.receipts.push(data.receipt);
    return true;
  },
  remind(record, userIds) {
    return apiRequest(`/records/${encodeURIComponent(record.id)}/remind`, { method: "POST", body: { userIds } }).catch(() => null);
  },
  async updateStatus(recordId, userId, status) {
    const data = await apiRequest(`/records/${encodeURIComponent(recordId)}/receipts/${encodeURIComponent(userId)}`, { method: "PUT", body: { status } });
    state.receipts = state.receipts.filter(item => item.recordId !== recordId).concat(data.receipts || []);
    return data.receipts || [];
  },
  async updateStatusBatch(recordId, userIds, status) {
    const data = await apiRequest(`/records/${encodeURIComponent(recordId)}/receipts`, { method: "PUT", body: { userIds, status } });
    state.receipts = state.receipts.filter(item => item.recordId !== recordId).concat(data.receipts || []);
    return data.receipts || [];
  },
  removeRecord(recordId) {
    state.receipts = this.list().filter(item => item.recordId !== recordId);
  }
};

const fixedProjectService = {
  async list() {
    try {
      const data = await apiRequest("/fixed-projects");
      return data.projects || [];
    } catch {
      return [];
    }
  },
  async create(payload) {
    const data = await apiRequest("/fixed-projects", { method: "POST", body: payload });
    return data.project;
  },
  async update(id, payload) {
    const data = await apiRequest(`/fixed-projects/${encodeURIComponent(id)}`, { method: "PUT", body: payload });
    return data.project;
  },
  async remove(id) {
    await apiRequest(`/fixed-projects/${encodeURIComponent(id)}`, { method: "DELETE" });
  }
};

const favoriteService = {
  isFavorite(recordId) {
    return !!state.records.find(record => record.id === recordId)?.favorite;
  },
  async toggle(recordId) {
    const current = this.isFavorite(recordId);
    const data = await apiRequest(`/records/${encodeURIComponent(recordId)}/favorite`, { method: current ? "DELETE" : "POST" });
    const record = state.records.find(item => item.id === recordId);
    if (record) record.favorite = !!data.favorite;
  }
};

const auditService = {
  add() {}
};

const userService = {
  async list() {
    if (!hasRbac("accounts.read")) return [];
    const data = await apiRequest("/admin/accounts");
    return data.accounts || [];
  },
  async create(payload) {
    const data = await apiRequest("/admin/accounts", { method: "POST", body: payload });
    return data.account;
  },
  async availability(personId, username) {
    const query = new URLSearchParams({ personId, username });
    return await apiRequest(`/admin/accounts/availability?${query}`);
  },
  async update(id, payload) {
    const data = await apiRequest(`/admin/accounts/${encodeURIComponent(id)}`, { method: "PUT", body: payload });
    return data.account;
  },
  async resetPassword(id, password) {
    return await apiRequest(`/admin/accounts/${encodeURIComponent(id)}/reset-password`, { method: "POST", body: { password } });
  },
  async remove(id) {
    return await apiRequest(`/admin/accounts/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  async importRows(rows) {
    return await apiRequest("/admin/accounts/bulk-open", { method: "POST", body: { rows } });
  },
  async effectivePermissions(userId) {
    return await apiRequest(`/admin/accounts/effective-permissions?userId=${encodeURIComponent(userId)}`);
  },
  async effectivePermissions(userId) {
    return await apiRequest(`/admin/accounts/effective-permissions?userId=${encodeURIComponent(userId)}`);
  }
};

const personnelService = {
  async list(options = {}) {
    const query = new URLSearchParams();
    Object.entries(options).forEach(([key, value]) => {
      if (value !== "" && value !== undefined && value !== null) query.set(key, value);
    });
    const data = await apiRequest(`/personnel${query.size ? `?${query}` : ""}`);
    return { items: data.items || data.personnel || [], total: Number(data.total ?? data.personnel?.length ?? 0), page: Number(data.page || 1), pageSize: Number(data.pageSize || 20), facets: data.facets || {} };
  },
  async detail(id) {
    return await apiRequest(`/personnel/${encodeURIComponent(id)}`);
  },
  async qualifications(id, options = {}) {
    const query = new URLSearchParams();
    Object.entries(options).forEach(([key, value]) => { if (value !== "" && value !== undefined && value !== null) query.set(key, value); });
    return await apiRequest(`/personnel/${encodeURIComponent(id)}/qualifications?${query}`);
  },
  async authorizationOverview(options = {}) {
    const query = new URLSearchParams();
    Object.entries(options).forEach(([key, value]) => { if (value !== "" && value !== undefined && value !== null) query.set(key, value); });
    return await apiRequest(`/personnel/authorizations/overview?${query}`);
  },
  async create(payload) {
    const data = await apiRequest("/personnel", { method: "POST", body: payload });
    return data.person;
  },
  async update(id, payload) {
    const data = await apiRequest(`/personnel/${encodeURIComponent(id)}`, { method: "PUT", body: payload });
    return data.person;
  },
  async changes(id) {
    const data = await apiRequest(`/personnel/${encodeURIComponent(id)}/changes`);
    return data.changes || [];
  },
  async updateQualification(personId, kind, recordId, payload) {
    return await apiRequest(`/personnel/${encodeURIComponent(personId)}/qualifications/${encodeURIComponent(kind)}/${encodeURIComponent(recordId)}`, { method: "PUT", body: payload });
  },
  async voidQualification(personId, kind, recordId, reason) {
    return await apiRequest(`/personnel/${encodeURIComponent(personId)}/qualifications/${encodeURIComponent(kind)}/${encodeURIComponent(recordId)}`, { method: "DELETE", body: { reason } });
  },
  async stageImport(type, fileName, rows) {
    const data = await apiRequest("/personnel/imports", { method: "POST", body: { type, fileName, rows, rowNumbers: rows.map(row => row.sourceRowNumber || null) } });
    return data.batch;
  },
  async confirmImport(id, confirmReplacement=false, workspaceRevision) {
    return await apiRequest(`/personnel/imports/${encodeURIComponent(id)}/confirm`, { method: "POST", body:{confirmReplacement,workspaceRevision} });
  },
  async cancelImport(id) {
    return await apiRequest(`/personnel/imports/${encodeURIComponent(id)}/cancel`, { method: "POST" });
  },
  async imports(page = state.personnelImportPage || 1) {
    const actor = state.user.id;
    const data = await apiRequest(`/personnel/imports?page=${page}&pageSize=50`);
    if (state.user?.id !== actor) return [];
    state.personnelImportMeta = data;
    state.personnelImportPage = data.page;
    return data.batches || [];
  }
};

const rbacService = {
  async catalog() {
    return await apiRequest("/admin/rbac");
  },
  async createRole(payload) {
    return await apiRequest("/admin/roles", { method: "POST", body: payload });
  },
  async updateRole(id, payload) {
    return await apiRequest(`/admin/roles/${encodeURIComponent(id)}`, { method: "PUT", body: payload });
  },
  async removeRole(id) {
    return await apiRequest(`/admin/roles/${encodeURIComponent(id)}`, { method: "DELETE" });
  }
};

function maintenanceDispatchLoadLocations() {
  const left=state.maintenanceLeftLocations, right=state.maintenanceRightLocations;
  return !left.size || !right.size ? [] : [...new Set([...left,...right])];
}

function maintenanceCapabilityIdentity(){
  const u=state.user||{};
  return JSON.stringify([u.id,state.maintenanceTaskListSession,u.credentialVersion,u.rbacPermissions,u.rbacRoles,u.dataScopes,u.status,u.personId]);
}
function clearMaintenancePublicationCapability(){
  state.maintenancePublicationEnabled=false;
  state.maintenancePublicationCapsUser='';
  state.maintenancePublicationController?.destroy();
  state.maintenancePublicationController=null;
  state.maintenancePublicationControllerUser=null;
}
async function loadMaintenancePublicationCapability(){
  const key=maintenanceCapabilityIdentity();
  if(!state.user?.id)return false;
  if(state.maintenancePublicationCapsUser===key)return true;
  clearMaintenancePublicationCapability();
  // An explicit absence can skip the query; positive/unknown permission
  // still requires the server's independent role/person/scope check.
  if(Array.isArray(state.user.rbacPermissions)&&!hasRbac('maintenance.standard.publish')){
    state.maintenancePublicationCapsUser=key;return true;
  }
  try{
    const result=await apiRequest('/maintenance/standard-publication-capabilities');
    if(key!==maintenanceCapabilityIdentity())return false;
    state.maintenancePublicationEnabled=result.enabled===true;
    state.maintenancePublicationCapsUser=key;
  }catch(error){
    if(key!==maintenanceCapabilityIdentity())return false;
    if(error.status===401){await handleAuthExpired(error.message);return false;}
    if(error.status===403)state.maintenancePublicationCapsUser=key;
    // A transient error is not a conclusive permission decision. Retry next load.
  }
  return true;
}

// In-flight reads only: no persistent result cache or sharing across authorization epochs.
function maintenanceRead(path){
  const key=JSON.stringify([maintenanceCapabilityIdentity(),state.maintenanceReadGeneration||0,state.maintenanceSyncVersion||0,path]);
  const pending=state.maintenanceReadPending||(state.maintenanceReadPending=new Map());
  if(pending.has(key))return pending.get(key);
  const task=apiRequest(path).finally(()=>{if(pending.get(key)===task)pending.delete(key);});
  pending.set(key,task);return task;
}
function markMaintenanceReadDirty(){
  state.maintenanceReadGeneration=(state.maintenanceReadGeneration||0)+1;
}
async function loadMaintenanceCapabilities(){
  const key=maintenanceCapabilityIdentity(),current=()=>key===maintenanceCapabilityIdentity()&&!!state.user?.id;
  if(state.maintenanceCapabilityBatch?.key===key)return state.maintenanceCapabilityBatch.promise;
  const batch={key,promise:null};
  const jobs=[
    ['maintenanceReviewCapsUser','/maintenance/nonroutine-review-capabilities',hasRbac('maintenance.nonroutine.review.view'),{maintenanceReviewEnabled:false,maintenanceLibraryEnabled:false},v=>({maintenanceReviewEnabled:v.enabled===true,maintenanceLibraryEnabled:v.enabled===true&&v.libraryEnabled===true&&hasRbac('maintenance.nonroutine.review.finalize')})],
    ['maintenancePeriodCapsUser','/maintenance/hour-period-capabilities',hasRbac('maintenance.hours.period.view'),{maintenancePeriodsEnabled:false,performanceAvailable:false},v=>({maintenancePeriodsEnabled:v.enabled===true,performanceAvailable:v.performance===true})],
    ['maintenanceStandardCapsUser','/maintenance/standard-management-capabilities',['maintenance.standard.manage','maintenance.standard.approved_import'].some(hasRbac),{maintenanceStandardManagementEnabled:false,maintenanceStandardImportEnabled:false,maintenanceApprovedImportEnabled:false,maintenanceUnifiedReview:false,maintenanceStandardAircraftEnabled:false},v=>({maintenanceStandardManagementEnabled:v.enabled===true,maintenanceUnifiedReview:v.unifiedReview===true,maintenanceStandardAircraftEnabled:v.aircraftEnabled!==false,maintenanceStandardImportEnabled:v.importEnabled===true,maintenanceApprovedImportEnabled:v.approvedImportEnabled===true})],
    ['maintenanceStandardReviewCapsUser','/maintenance/standard-review-capabilities',true,{maintenanceStandardReviewEnabled:false,maintenanceStandardNotificationsEnabled:false},v=>({maintenanceStandardReviewEnabled:v.enabled===true,maintenanceStandardNotificationsEnabled:v.notificationsEnabled===true})],
    ['maintenanceCorrectionCapsUser','/maintenance/nonroutine-correction-capabilities',true,{maintenanceCorrectionsEnabled:false},v=>({maintenanceCorrectionsEnabled:v.enabled===true&&(v.approve===true||v.authorizePeriod===true)})],
    ['maintenanceWorkflowCapsUser','/maintenance/workflow-capabilities',hasRbac('maintenance.workflow.view'),{maintenanceWorkflowEnabled:false},v=>({maintenanceWorkflowEnabled:v.enabled===true&&v.simulationEnabled===true&&v.view===true}),true]
  ];
  let expired=null;
  const tasks=jobs.map(([field,path,allowed,defaults,apply,always])=>async()=>{
    if(!current()||(!always&&state[field]===key))return;
    Object.assign(state,defaults);state[field]='';
    if(!allowed){state[field]=key;return;}
    try{
      const v=await apiRequest(path);
      if(current()){Object.assign(state,apply(v));state[field]=key;}
    }catch(error){
      if(!current())return;
      if(error.status===401)expired=error;
      else if(error.status===403)state[field]=key;
    }
  });
  tasks.splice(4,0,()=>loadMaintenancePublicationCapability());
  batch.promise=(async()=>{
    try{
      for(let i=0;i<tasks.length&&current()&&!expired;i+=3)await Promise.allSettled(tasks.slice(i,i+3).map(run=>run()));
      if(expired&&current()){await handleAuthExpired(expired.message);return false;}
      return current();
    }finally{if(state.maintenanceCapabilityBatch===batch)state.maintenanceCapabilityBatch=null;}
  })();
  state.maintenanceCapabilityBatch=batch;return batch.promise;
}

function invalidateMaintenanceList() {
  clearMaintenancePublicationCapability();
  markMaintenanceReadDirty();
  if(state.managementDashboard)mgmtInvalidate();
  state.maintenanceTaskListSession++;
  state.maintenanceTaskListApplied = ++state.maintenanceTaskListRequest;
  state.maintenanceTaskListBase = state.maintenanceTaskListApplied;
  state.maintenanceTaskListBasePending = 0;
  state.maintenanceSyncVersion = 0;
  state.maintenanceRightStatusUser = "";
  clearTimeout(state.maintenanceSyncRetry);
  state.maintenanceSyncRetry = null;
}
function ensureMaintenanceDispatchStatusDefaults() {
  const userId = state.user?.id || "";
  if (state.maintenanceRightStatusUser === userId) return;
  state.maintenanceRightStatusUser = userId;
  state.maintenanceRightStatuses = new Set(["已派工"]);
  if (userId && hasRbac("maintenance.review.view")) state.maintenanceRightStatuses.add("待复核");
}
function maintenanceAcceptTaskList(request, userId, query, currentQuery, responseVersion) {
  if (state.user?.id !== userId || query !== currentQuery || request < state.maintenanceTaskListApplied) return false;
  const version = Number(responseVersion || 0);
  if (version && version < Number(state.maintenanceSyncVersion || 0)) return false;
  state.maintenanceTaskListApplied = request;
  if (version) state.maintenanceSyncVersion = version;
  return true;
}

const maintenanceService = {
  taskListQuery(cursor = "") {
    const scope = state.maintenanceTab === "execute" ? "execute" : "dispatch";
    const query = new URLSearchParams({ scope, view: "summary", limit: "100" });
    if (cursor) query.set("cursor", cursor);
    if (scope === "execute") {
      if (state.maintenanceExecuteLocation) query.append("locationId", state.maintenanceExecuteLocation);
    } else for (const id of maintenanceDispatchLoadLocations()) query.append("locationId", id);
    if (scope !== "execute") {
      query.set("includeCounts", "1");
      if (state.maintenanceStartDate) query.set("dateFrom", state.maintenanceStartDate);
      if (state.maintenanceEndDate) query.set("dateTo", state.maintenanceEndDate);
      if (state.maintenanceFlightSearch.trim()) query.set("search", state.maintenanceFlightSearch.trim());
      for (const opportunity of state.maintenanceOpportunityFilters || []) query.append("opportunity", opportunity);
    }
    return query;
  },
  async load() {
    if (!canView("maintenancePage")) {
      state.maintenanceFlights = [];
      state.maintenanceNextCursor = "";
      state.maintenanceRules = [];state.maintenanceRuleVersion=null;
      state.maintenanceStats = null;
      return;
    }
    state.maintenanceStats = null;
    const identity=maintenanceCapabilityIdentity(),requestedTab=state.maintenanceTab;
    if(!await loadMaintenanceCapabilities()||identity!==maintenanceCapabilityIdentity()||requestedTab!==state.maintenanceTab)return;
    // The already-existing visible-tab fallback must run before the API query,
    // otherwise a worker initially reads dispatch data and then renders execute.
    const allowed=maintenanceAllowedTabs();
    if(!allowed.some(([key])=>key===state.maintenanceTab))state.maintenanceTab=allowed[0]?.[0]||'data';
    if(['reviews','standardReviews','periods','standards','publications','corrections','workflows'].includes(state.maintenanceTab))return;
    const activeTab=state.maintenanceTab,locations=await maintenanceRead("/maintenance/locations");
    if(identity!==maintenanceCapabilityIdentity()||activeTab!==state.maintenanceTab)return;
    state.maintenanceLocations=locations.locations||[];
    if (state.maintenanceTab === "hours") {
      state.maintenanceFlights = [];
      state.maintenanceNextCursor = "";
      state.maintenancePersonalStats = null;
      const rulesData = await apiRequest("/maintenance/rules");
      state.maintenanceCategoryStrategies=rulesData.categoryStrategies||null;
      state.maintenanceRules = rulesData.rules || [];state.maintenanceRuleVersion=rulesData.ruleVersion||null;
      state.maintenanceAircraftHours = rulesData.aircraftHours || { version: 0, groups: [] };
      state.maintenanceAircraftHoursDraft = null;state.maintenanceRulesDirty=false;
      return;
    }
    if (state.maintenanceTab === "data") {
      state.maintenanceFlights = [];
      state.maintenanceRules = [];state.maintenanceRuleVersion=null;
      normalizeManagementView();
      if(state.maintenanceDataView!=="personal"){await loadManagementDashboard();return;}
      const personalQuery = new URLSearchParams({
        month: state.maintenanceMonth || "",
        range: state.maintenanceDataRange || "half"
      }).toString();
      state.maintenancePersonalStats = await apiRequest(`/maintenance/stats/personal?${personalQuery}`);
      return;
    }
    if (state.maintenanceTab === "report") {
      state.maintenanceFlights = [];
      state.maintenanceNextCursor = "";
      state.maintenanceRules = [];state.maintenanceRuleVersion=null;
      state.maintenancePersonalStats = null;
      await loadMaintenanceReportFresh();
      return;
    }
    const query = this.taskListQuery().toString();
    const request = ++state.maintenanceTaskListRequest;
    state.maintenanceTaskListBasePending = request;
    const tab = state.maintenanceTab;
    const userId = state.user.id;
    try {
      const tasksData = await maintenanceRead(`/maintenance/flights?${query}`);
      if (identity!==maintenanceCapabilityIdentity()||state.maintenanceTab !== tab || !maintenanceAcceptTaskList(request, userId, query, this.taskListQuery().toString(), tasksData.version)) return;
      state.maintenanceTaskListBase = request;
      state.maintenanceDispatchCounts = tasksData.opportunityCounts || null;
      state.maintenanceFlights = tasksData.flights || [];
      state.maintenanceNextCursor = tasksData.nextCursor || "";
      state.maintenanceRules = [];state.maintenanceRuleVersion=null;
    } finally {
      if (state.maintenanceTaskListBasePending === request) state.maintenanceTaskListBasePending = 0;
    }
  },
  async loadMore() {
    if (state.maintenanceTaskListBasePending || !state.maintenanceNextCursor || !["dispatch", "execute"].includes(state.maintenanceTab)) return;
    const base = state.maintenanceTaskListBase;
    const query = this.taskListQuery(state.maintenanceNextCursor).toString();
    const request = ++state.maintenanceTaskListRequest;
    const tab = state.maintenanceTab;
    const userId = state.user.id;
    const tasksData = await apiRequest(`/maintenance/flights?${query}`);
    if (state.maintenanceTaskListBasePending || state.maintenanceTab !== tab || base !== state.maintenanceTaskListBase || !maintenanceAcceptTaskList(request, userId, query, this.taskListQuery(state.maintenanceNextCursor).toString(), tasksData.version)) return;
    state.maintenanceDispatchCounts = tasksData.opportunityCounts || null;
    const existing = new Set(state.maintenanceFlights.map(item => item.id));
    state.maintenanceFlights.push(...(tasksData.flights || []).filter(item => !existing.has(item.id)));
    state.maintenanceNextCursor = tasksData.nextCursor || "";
  },
  async importRows(rows) {
    return await apiRequest("/maintenance/flights/import", { method: "POST", body: { rows } });
  },
  async importSubtasks(rows) {
    return await apiRequest("/maintenance/subtasks/import", { method: "POST", body: { rows } });
  },
  async createFlight(payload) {
    return await apiRequest("/maintenance/flights", { method: "POST", body: payload });
  },
  async updateFlight(id, payload) {
    return await apiRequest(`/maintenance/flights/${encodeURIComponent(id)}`, { method: "PUT", body: payload });
  },
  async getFlight(id, scope = "dispatch") {
    const data = await apiRequest(`/maintenance/flights/${encodeURIComponent(id)}?scope=${encodeURIComponent(scope)}`);
    return data.flight || null;
  },
  async removeFlight(id, reason = "") {
    return await apiRequest(`/maintenance/flights/${encodeURIComponent(id)}`, { method: "DELETE", body: { reason } });
  },
  async createSubtask(flightId, payload) {
    return await apiRequest(`/maintenance/flights/${encodeURIComponent(flightId)}/subtasks`, { method: "POST", body: payload });
  },
  async updateSubtask(id, payload) {
    return await apiRequest(`/maintenance/subtasks/${encodeURIComponent(id)}`, { method: "PUT", body: payload });
  },
  async removeSubtask(id, reason = "") {
    return await apiRequest(`/maintenance/subtasks/${encodeURIComponent(id)}`, { method: "DELETE", body: { reason } });
  },
  async dispatch(ownerType, ownerId, assignments, expectedUpdatedAt, removedAssignmentIds) {
    const path = ownerType === "flight" ? "flights" : "subtasks";
    return await apiRequest(`/maintenance/${path}/${encodeURIComponent(ownerId)}/dispatch`, { method: "POST", body: { assignments, expectedUpdatedAt, removedAssignmentIds } });
  },
  async getReview(flightId) {
    return await apiRequest(`/maintenance/flights/${encodeURIComponent(flightId)}/review`);
  },
  async saveReview(flightId, mode, tasks, reason = "", newSubtasks = [], signatures = {}) {
    return await apiRequest(`/maintenance/flights/${encodeURIComponent(flightId)}/review`, { method: "PUT", body: { mode, tasks, reason, newSubtasks, ...signatures, expectedUpdatedAt: state.maintenanceReviewDraft?.review?.flight?.updatedAt } });
  },
  async getReports(flightId) {
    return await apiRequest(`/maintenance/flights/${encodeURIComponent(flightId)}/reports`);
  },
  async getPersonalDetails(params = {}) {
    return await apiRequest(`/maintenance/stats/personal/details?${new URLSearchParams(params).toString()}`);
  },
  async getNonroutineAudit(id) {
    return await apiRequest(`/maintenance/subtasks/${encodeURIComponent(id)}/hour-audit`);
  },
  async getOpportunityAudit(id) {
    return await apiRequest(`/maintenance/flights/${encodeURIComponent(id)}/report-detail`);
  },
  reportParams(overrides = {}) {
    return {
      view: state.maintenanceReportView || "dashboard",
      dateFrom: state.maintenanceReportDateFrom || "",
      dateTo: state.maintenanceReportDateTo || "",
      team: state.maintenanceReportTeam || "",
      userId: state.maintenanceReportUserId || "",
      opportunity: state.maintenanceReportOpportunity || "",
      nonroutineCategory: state.maintenanceReportNonroutineCategory || "",
      workType: state.maintenanceReportWorkType || "all",
      status: state.maintenanceReportStatus || "已确认",
      locationIds: [...state.maintenanceReportLocations].join(","),
      signature: state.maintenanceReportSignature || "all",
      search: state.maintenanceReportSearch || "",
      page: String(state.maintenanceReportPage || 1),
      pageSize: String(state.maintenanceReportPageSize || 20),
      sort: state.maintenanceReportSort || "",
      ...overrides
    };
  },
  async getReport(overrides = {}) {
    return await apiRequest(`/maintenance/report?${new URLSearchParams(this.reportParams(overrides)).toString()}`);
  },
  async getReportOptions() {
    const params = new URLSearchParams({ dateFrom: state.maintenanceReportDateFrom || "", dateTo: state.maintenanceReportDateTo || "" });
    return await apiRequest(`/maintenance/report/options?${params.toString()}`);
  },
  reportExportUrl(sections = []) {
    const params = this.reportParams({ view: "dashboard", page: "1", sections: sections.join(",") });
    return `${API_BASE_URL}/maintenance/report/export.xlsx?${new URLSearchParams(params).toString()}`;
  },
  async submitReport(flightId, type, payload = {}) {
    if (["release", "routine"].includes(type)) {
      const report = state.maintenanceWorkReportDraft?.report;
      const flight = report?.flight?.id === flightId ? report.flight : state.maintenanceFlights.find(item => item.id === flightId);
      const reportRevision = type === "routine" ? report?.routine?.reportRevision : report?.releaseReportRevision;
      payload = { expectedUpdatedAt: flight?.updatedAt, reportRevision, ...payload };
    }
    return await apiRequest(`/maintenance/flights/${encodeURIComponent(flightId)}/reports/${encodeURIComponent(type)}`, { method: "PUT", body: payload });
  },
  async saveNonroutineDraft(flightId, payload = {}) {
    return await apiRequest(`/maintenance/flights/${encodeURIComponent(flightId)}/reports/nonroutine/draft`, { method: "PUT", body: payload });
  },
  async deleteNonroutineDraft(flightId, version) {
    return await apiRequest(`/maintenance/flights/${encodeURIComponent(flightId)}/reports/nonroutine/draft`, { method: "DELETE", body: { version } });
  },
  async saveRoutineDraft(flightId, payload = {}) {
    return await apiRequest(`/maintenance/flights/${encodeURIComponent(flightId)}/reports/routine/draft`, { method: "PUT", body: payload });
  },
  async finalizeReports(flightId, payload = {}) {
    return await apiRequest(`/maintenance/flights/${encodeURIComponent(flightId)}/report-confirmation`, { method: "POST", body: payload });
  },
  async saveReportConfirmation(flightId, payload = {}) {
    return await apiRequest(`/maintenance/flights/${encodeURIComponent(flightId)}/report-confirmation`, { method: "POST", body: { ...payload, mode: "save" } });
  },
  async version() {
    return await apiRequest("/maintenance/version");
  },
  async assignmentAction(id, action, payload = {}) {
    if (action === "complete") {
      const flight = state.maintenanceFlights.find(item => (item.assignments || []).some(assignment => assignment.id === id));
      payload = { expectedUpdatedAt: flight?.updatedAt, reportRevision: flight?.releaseReportRevision, ...payload };
    }
    return await apiRequest(`/maintenance/assignments/${encodeURIComponent(id)}/${action}`, { method: "POST", body: payload });
  },
  async saveRules(rules, aircraft = {}) {
    return await apiRequest("/maintenance/rules", { method: "PUT", body: { rules, ...aircraft } });
  },
  async adjustHour(id, adjustedHours) {
    return await apiRequest(`/maintenance/hours/${encodeURIComponent(id)}`, { method: "PUT", body: { adjustedHours } });
  },
  async confirmHour(id) {
    return await apiRequest(`/maintenance/hours/${encodeURIComponent(id)}/confirm`, { method: "POST" });
  },
  async confirmSortie(id) {
    return await apiRequest(`/maintenance/sorties/${encodeURIComponent(id)}/confirm`, { method: "POST" });
  },
  exportUrl() {
    const query = new URLSearchParams({ month: state.maintenanceMonth || "", search: state.maintenanceSearch || "" }).toString();
    return `${API_BASE_URL}/maintenance/export.xlsx?${query}`;
  }
};

async function hydrateMaintenanceFlight(flightId, requestedScope = "") {
  const scope = requestedScope || (state.maintenanceTab === "execute" || state.maintenanceTab === "data" ? "execute" : "dispatch");
  const flight = await maintenanceService.getFlight(flightId, scope);
  if (!flight) return null;
  const index = state.maintenanceFlights.findIndex(item => item.id === flightId);
  if (index >= 0) state.maintenanceFlights.splice(index, 1, flight);
  else state.maintenanceFlights.push(flight);
  return flight;
}

const statsService = {
  rows(records, receipts) {
    return records.flatMap(record => (record.recipients || []).map(person => {
      const receipt = receipts.find(item => item.recordId === record.id && item.userId === person.id);
      const status = this.rowStatus(record, receipt);
      return { record, person, receipt, status };
    }));
  },
  rowStatus(record, receipt) {
    if (receipt?.readAt) return receipt.isOverdue ? "超期已读" : "已读";
    return isPast(record.deadline) ? "超期未读" : "未读";
  },
  blankStat(base = {}) {
    return { ...base, total: 0, read: 0, unread: 0, overdueUnread: 0, overdueRead: 0, totalUnread: 0, readRate: 0, overdueRate: 0 };
  },
  fillStat(stat, row) {
    stat.total++;
    if (row.status === "已读") stat.read++;
    if (row.status === "未读") stat.unread++;
    if (row.status === "超期未读") stat.overdueUnread++;
    if (row.status === "超期已读") stat.overdueRead++;
    return stat;
  },
  finalize(stat) {
    stat.totalUnread = stat.unread + stat.overdueUnread + stat.overdueRead;
    stat.readRate = stat.total ? Math.round((stat.read + stat.overdueRead) / stat.total * 100) : 0;
    stat.overdueRate = stat.total ? Math.round((stat.overdueUnread + stat.overdueRead) / stat.total * 100) : 0;
    return stat;
  },
  statsFromRows(rows, base = {}) {
    return this.finalize(rows.reduce((acc, row) => this.fillStat(acc, row), this.blankStat(base)));
  },
  overviewStats(records, receipts) {
    return this.statsFromRows(this.rows(records, receipts), { publishCount: records.length });
  },
  personStats(records, receipts) {
    const map = new Map();
    this.rows(records, receipts).forEach(row => {
      const key = row.person.id || row.person.name;
      if (!map.has(key)) map.set(key, this.blankStat({ id: row.person.id || "", name: row.person.name || "未知", team: row.person.team || "未设置" }));
      this.fillStat(map.get(key), row);
    });
    return Array.from(map.values()).map(stat => this.finalize(stat)).sort(compareAssessmentStats);
  },
  teamStats(records, receipts, people = []) {
    const map = new Map();
    this.rows(records, receipts).forEach(row => {
      const team = row.person.team || "未设置";
      if (!map.has(team)) map.set(team, this.blankStat({ team, people: new Set() }));
      const stat = map.get(team);
      stat.people.add(row.person.id || row.person.name);
      this.fillStat(stat, row);
    });
    return Array.from(map.values()).map(stat => {
      const knownPeople = people.filter(person => (person.team || "未设置") === stat.team).length;
      return this.finalize({ ...stat, peopleCount: Math.max(stat.people.size, knownPeople), people: undefined });
    }).sort(compareAssessmentStats);
  },
  recordsInDateRange(records, options = {}) {
    const start = options.startDate ? parseDate(options.startDate) : null;
    const endBase = options.endDate ? parseDate(options.endDate) : null;
    const end = endBase ? new Date(endBase.getFullYear(), endBase.getMonth(), endBase.getDate(), 23, 59, 59, 999) : null;
    return records.filter(record => {
      if (record.publishStatus === "作废") return false;
      const date = parseDate(record.date);
      if (!date) return false;
      return (!start || date >= start) && (!end || date <= end);
    });
  },
  filtered(records, receipts, options = {}) {
    const search = String(options.search || "").trim().toLowerCase();
    const team = options.team || "全部";
    const scopedRecords = this.recordsInDateRange(records, options);
    const allRows = this.rows(scopedRecords, receipts);
    const filteredRows = allRows.filter(row => {
      const text = [row.person.id, row.person.name, row.person.team].join(" ").toLowerCase();
      return (team === "全部" || row.person.team === team) && (!search || text.includes(search));
    });
    const filteredRecordIds = new Set(filteredRows.map(row => row.record.id));
    const personStats = this.personStats(scopedRecords, receipts).filter(row => {
      const text = [row.id, row.name, row.team].join(" ").toLowerCase();
      return (team === "全部" || row.team === team) && (!search || text.includes(search));
    });
    const teamMap = new Map();
    filteredRows.forEach(row => {
      const teamName = row.person.team || "未设置";
      if (!teamMap.has(teamName)) teamMap.set(teamName, this.blankStat({ team: teamName, people: new Set() }));
      const stat = teamMap.get(teamName);
      stat.people.add(row.person.id || row.person.name);
      this.fillStat(stat, row);
    });
    const teamStats = Array.from(teamMap.values()).map(stat => this.finalize({ ...stat, peopleCount: stat.people.size, people: undefined })).sort(compareAssessmentStats);
    return { overview: this.statsFromRows(filteredRows, { publishCount: filteredRecordIds.size }), teams: teamStats, people: personStats, records: scopedRecords };
  },
  exportStatsCsv(records, receipts, options = {}) {
    const data = this.filtered(records, receipts, options);
    const line = values => values.map(value => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",");
    const filterText = statsFilterText(options);
    const lines = [
      line(["筛选条件", filterText]),
      "",
      line(["整体概览"]),
      line(["发布数", "接收人次", "已读", "未读", "超期未读", "超期已读", "已读率", "超期率"]),
      line([data.overview.publishCount, data.overview.total, data.overview.read, data.overview.unread, data.overview.overdueUnread, data.overview.overdueRead, `${data.overview.readRate}%`, `${data.overview.overdueRate}%`]),
      "",
      line(["班组统计"]),
      line(["班组", "人数", "应读", "已读", "总未读", "未读", "超期未读", "超期已读", "已读率", "超期率"]),
      ...data.teams.map(row => line([row.team, row.peopleCount, row.total, row.read, row.totalUnread, row.unread, row.overdueUnread, row.overdueRead, `${row.readRate}%`, `${row.overdueRate}%`])),
      "",
      line(["个人统计"]),
      line(["姓名", "班组", "应读", "已读", "总未读", "未读", "超期未读", "超期已读", "已读率", "超期率"]),
      ...data.people.map(row => line([row.name, row.team, row.total, row.read, row.totalUnread, row.unread, row.overdueUnread, row.overdueRead, `${row.readRate}%`, `${row.overdueRate}%`]))
    ];
    return lines.join("\n");
  },
  exportTables(records, receipts, options = {}) {
    const data = this.filtered(records, receipts, options);
    const filterText = statsFilterText(options);
    return [
      {
        name: "整体概览",
        rows: [
          ["筛选条件", filterText],
          [],
          ["发布数", "接收人次", "已读", "未读", "超期未读", "超期已读", "已读率", "超期率"],
          [data.overview.publishCount, data.overview.total, data.overview.read, data.overview.unread, data.overview.overdueUnread, data.overview.overdueRead, `${data.overview.readRate}%`, `${data.overview.overdueRate}%`]
        ]
      },
      {
        name: "班组统计",
        rows: [
          ["筛选条件", filterText],
          [],
          ["班组", "人数", "应读", "已读", "总未读", "未读", "超期未读", "超期已读", "已读率", "超期率"],
          ...data.teams.map(row => [row.team, row.peopleCount, row.total, row.read, row.totalUnread, row.unread, row.overdueUnread, row.overdueRead, `${row.readRate}%`, `${row.overdueRate}%`])
        ]
      },
      {
        name: "个人统计",
        rows: [
          ["筛选条件", filterText],
          [],
          ["姓名", "班组", "应读", "已读", "总未读", "未读", "超期未读", "超期已读", "已读率", "超期率"],
          ...data.people.map(row => [row.name, row.team, row.total, row.read, row.totalUnread, row.unread, row.overdueUnread, row.overdueRead, `${row.readRate}%`, `${row.overdueRate}%`])
        ]
      }
    ];
  },
  summary(records, receipts) {
    const recipientRows = this.rows(records, receipts);
    const readCount = recipientRows.filter(row => row.status === "已读" || row.status === "超期已读").length;
    const overdueCount = recipientRows.filter(row => row.status === "超期未读").length;
    return {
      publishCount: records.length,
      recipientCount: recipientRows.length,
      readCount,
      unreadCount: recipientRows.length - readCount,
      overdueCount,
      readRate: recipientRows.length ? Math.round(readCount / recipientRows.length * 100) : 0,
      byDepartment: groupCount(recipientRows, row => row.person.department || "未设置"),
      byPublisher: groupCount(records, row => row.publisher || "未知"),
      byCategory: groupCount(records, row => row.category || "未分类")
    };
  }
};

function compareAssessmentStats(a, b) {
  const aRisk = (a.overdueUnread || 0) + (a.overdueRead || 0);
  const bRisk = (b.overdueUnread || 0) + (b.overdueRead || 0);
  return bRisk - aRisk || (b.total || 0) - (a.total || 0) || String(a.name || a.team).localeCompare(String(b.name || b.team), "zh-Hans-CN");
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

function sanitizeRichHtml(value) {
  const allowedTags = new Set(["P", "BR", "B", "STRONG", "I", "EM", "U", "UL", "OL", "LI", "SPAN", "A", "DIV"]);
  const allowedStyles = new Set(["color", "background-color"]);
  const template = document.createElement("template");
  template.innerHTML = String(value || "");
  const cleanNode = node => {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent || "");
    if (node.nodeType !== Node.ELEMENT_NODE) return document.createDocumentFragment();
    const tag = node.tagName.toUpperCase();
    const fragment = document.createDocumentFragment();
    if (!allowedTags.has(tag)) {
      Array.from(node.childNodes).forEach(child => fragment.appendChild(cleanNode(child)));
      return fragment;
    }
    const element = document.createElement(tag.toLowerCase());
    if (tag === "A") {
      const href = node.getAttribute("href") || "";
      if (/^(https?:|mailto:|\/(?!\/)|#)/i.test(href)) {
        element.setAttribute("href", href);
        element.setAttribute("target", "_blank");
        element.setAttribute("rel", "noopener noreferrer");
      }
    }
    const safeStyles = [];
    String(node.getAttribute("style") || "").split(";").forEach(rule => {
      const [name, rawValue] = rule.split(":").map(part => part?.trim());
      if (!allowedStyles.has(String(name || "").toLowerCase())) return;
      if (/^(#[0-9a-f]{3,8}|rgba?\([\d\s,.%]+\)|[a-z]+)$/i.test(rawValue || "")) safeStyles.push(`${name}:${rawValue}`);
    });
    if (safeStyles.length) element.setAttribute("style", safeStyles.join(";"));
    Array.from(node.childNodes).forEach(child => element.appendChild(cleanNode(child)));
    return element;
  };
  const output = document.createElement("div");
  Array.from(template.content.childNodes).forEach(child => output.appendChild(cleanNode(child)));
  return output.innerHTML;
}

function parseDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  const normalized = String(value).replace("T", " ").replace(/[年月/.]/g, "-").replace(/日/g, "").trim();
  const match = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{1,2}))?/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), match[4] === undefined ? 12 : Number(match[4]), Number(match[5] || 0));
}

function recordSortValue(record) {
  return parseDate(record?.date)?.getTime()
    || parseDate(record?.updatedAt)?.getTime()
    || parseDate(record?.createdAt)?.getTime()
    || 0;
}

function compareRecordsDesc(a, b) {
  const byDate = recordSortValue(b) - recordSortValue(a);
  if (byDate) return byDate;
  const byUpdated = (parseDate(b?.updatedAt)?.getTime() || 0) - (parseDate(a?.updatedAt)?.getTime() || 0);
  if (byUpdated) return byUpdated;
  return String(b?.id || "").localeCompare(String(a?.id || ""));
}

function calculateDeadline(value) {
  const start = parseDate(value) || new Date();
  const days = Number(state.settings?.overdueDays || 3);
  return new Date(start.getTime() + Math.max(1, days) * 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

function formatDisplayDate(value) {
  const date = parseDate(value) || new Date(value || Date.now());
  const pad = number => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDisplayDateOnly(value) {
  const date = parseDate(value) || new Date(value || Date.now());
  const pad = number => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function inputDateValue(value = new Date()) {
  const date = parseDate(value) || new Date(value || Date.now());
  const pad = number => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function maintenanceFlightMonthDay(value) {
  const match = String(value || "").trim().match(/^\d{4}[-/](\d{1,2})[-/](\d{1,2})$/);
  if (!match) return "";
  return `${match[1].padStart(2, "0")}.${match[2].padStart(2, "0")}`;
}

function monthLabel(value) {
  const date = parseDate(value);
  return date ? String(date.getMonth() + 1).padStart(2, "0") + "月" : "";
}

function isPast(value) {
  const date = parseDate(value);
  return !!date && date.getTime() < Date.now();
}

function isNearDeadline(record) {
  const deadline = parseDate(record.deadline);
  if (!deadline || isPast(deadline)) return false;
  const limit = Number(state.settings.reminderDays || 1) * 24 * 60 * 60 * 1000;
  return deadline.getTime() - Date.now() <= limit;
}

function inDateRange(value) {
  return state.activeMonth === "全部" || monthLabel(value) === state.activeMonth;
}

function hasRbac(permission) {
  return state.user.rbacPermissions?.includes(permission);
}

function isRecordOwner(record) {
 return !!record && !!state.user.id && (record.publisherId ? record.publisherId===state.user.id : record.createdBy===state.user.id);
}

function canEditRecord(record) {
  return canViewRecord(record) && (hasRbac("info.update.any") || (hasRbac("info.update.own") && isRecordOwner(record)));
}

function canDeleteRecord(record) {
  return canViewRecord(record) && (hasRbac("info.delete.any") || (hasRbac("info.delete.own") && isRecordOwner(record)));
}

function canVoidRecord(record) {
  if (!record || record.publishStatus === "作废") return false;
  return hasRbac("info.void.any") || (hasRbac("info.void.own") && isRecordOwner(record));
}

function canRestoreRecord(record) {
  return hasRbac("info.restore") && record?.publishStatus === "作废";
}

function canManageFeedbackRecord(record) {
  return hasRbac("info.receipt.manage") || hasRbac("info.stats.read") || hasRbac("info.remind.any") || ((hasRbac("info.remind.own") || hasRbac("info.update.own")) && isRecordOwner(record));
}

function canViewRecord(record) {
  if (!state.user.id) return false;
  if (!hasRbac("info.read")) return false;
  if (record?.publishStatus === "作废") return hasRbac("info.restore") || hasRbac("info.void.any");
  return record.serverVisible || isRecipient(record) || isRecordOwner(record) || scopeHasAll("info");
}

function canTrackPersonalRead(record) {
  return !!state.user.id && record?.publishStatus !== "作废" && isRecipient(record);
}

function canFilterReadState(record) {
  return canTrackPersonalRead(record);
}

function canView(tab) {
  if (!isLoggedIn()) return false;
  if (tab === "homePage") return true;
  return (state.user.visibleNavigation || []).includes(tab);
}

function canOpenSettings() {
  return ["accounts.read", "roles.read", "settings.manage", "audit.read"].some(hasRbac);
}

// 层①导航树查询（V1.1 §4.1）：优先从服务端下发的 navigationTree 查找，退化为 hasRbac。
function navigationTreeChildren(pageId) {
  const tree = state.user?.navigationTree;
  if (!Array.isArray(tree)) return null;
  const page = tree.find(node => node.id === pageId);
  return page?.children || [];
}
function canViewSubpage(subpage, parentPage) {
  if (!isLoggedIn()) return false;
  const children = navigationTreeChildren(parentPage || "infoPage");
  if (children.length) return children.some(child => child.id === subpage);
  // 退化路径（导航树未就绪时的兜底）
  if (subpage === "infoListSubpage") return true;
  if (subpage === "statsSubpage") return hasRbac("info.stats.read");
  if (subpage === "handoverSubpage") return hasRbac("handover.view");
  return false;
}

function groupCount(items, selector) {
  return items.reduce((acc, item) => {
    const key = selector(item);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

function highlight(value, term) {
  const safe = escapeHtml(value);
  const words = term.split(/\s+/).filter(Boolean).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return words.length ? safe.replace(new RegExp("(" + words.join("|") + ")", "gi"), "<mark>$1</mark>") : safe;
}

function isRecipient(record, userId = state.user.id) {
  return (record.recipients || []).some(person => person.id === userId);
}

function readState(record) {
  const receipt = receiptService.get(record.id);
  if (record.publishStatus === "作废") return "作废";
  if (record.publishStatus === "已撤回") return "已撤回";
  if (record.publishStatus === "已归档") return "已归档";
  if (record.publishStatus === "已完成") return "已完成";
  if (receipt?.readAt) return receipt.isOverdue ? "超期已读" : "已读";
  if (isPast(record.deadline)) return "已超期";
  if (isNearDeadline(record)) return "即将超期";
  return "未读";
}

function recordMetrics(record) {
  if(record.feedbackSummary)return {...record.feedbackSummary,overdue:isPast(record.deadline)?record.feedbackSummary.unread:0};
  const rows = (record.recipients || []).map(person => ({ person, receipt: receiptService.list().find(item => item.recordId === record.id && item.userId === person.id) }));
  const read = rows.filter(row => row.receipt?.readAt).length;
  const overdue = rows.filter(row => !row.receipt?.readAt && isPast(record.deadline)).length;
  return { total: rows.length, read, unread: rows.length - read, overdue, rate: rows.length ? Math.round(read / rows.length * 100) : 0 };
}

function statusTags(record) {
  const tags = [];
  if (canTrackPersonalRead(record)) tags.push(readState(record));
  if (record.publishStatus && !["已发布"].includes(record.publishStatus)) tags.push(record.publishStatus);
  return Array.from(new Set(tags)).map(tag => `<span class="status-tag ${tagClass(tag)}">${escapeHtml(tag)}</span>`).join("");
}

function tagClass(tag) {
  if (["未读"].includes(tag)) return "unread";
  if (["已超期", "超期已读", "已撤回", "作废"].includes(tag)) return "overdue";
  if (tag === "紧急") return "urgent";
  if (tag === "重要") return "important";
  if (["已读", "已完成", "已归档"].includes(tag)) return "done";
  return "";
}

function categoryTag(record) {
  const category = record.category || "未分类";
  return `<span class="tag cat-${escapeHtml(category.slice(0, 2))}">${escapeHtml(category)}</span>`;
}

function categoryColor(record) {
  const category = String(record.category || "其他").trim() || "其他";
  return categoryColorMap().get(category) || fallbackCategoryColor(category);
}

function categoryColorMap() {
  const fixed = new Map([
    ["质量问题", "#D97706"],
    ["规定要求", "#7C3AED"],
    ["周例会", "#2563EB"],
    ["日例会", "#059669"],
    ["其他", "#64748B"]
  ]);
  const palette = ["#0891B2", "#0F766E", "#4F46E5", "#9333EA", "#C2410C", "#BE123C", "#0E7490", "#15803D", "#A16207", "#B45309", "#6D28D9", "#0369A1"];
  const categories = Array.from(new Set((state.settings?.categories || []).map(item => String(item || "").trim()).filter(Boolean)));
  const used = new Set(fixed.values());
  const colors = new Map(fixed);
  let index = 0;
  for (const category of categories) {
    if (colors.has(category)) continue;
    while (index < palette.length && used.has(palette[index])) index++;
    const color = index < palette.length ? palette[index] : fallbackCategoryColor(category);
    colors.set(category, color);
    used.add(color);
    index++;
  }
  return colors;
}

function fallbackCategoryColor(category) {
  const palette = ["#0891B2", "#0F766E", "#4F46E5", "#9333EA", "#C2410C", "#BE123C", "#0E7490", "#15803D", "#A16207", "#B45309", "#6D28D9", "#0369A1"];
  let hash = 0;
  for (const char of category || "默认") hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return palette[hash % palette.length];
}

function priorityTag(record) {
  if (!["重要", "紧急"].includes(record.priority)) return "";
  return `<span class="status-tag ${tagClass(record.priority)} priority-title-tag">${escapeHtml(record.priority)}</span>`;
}

function titleMeta(record) {
  const parts = [];
  if (favoriteService.isFavorite(record.id)) parts.push('<span class="badge favorite-badge" title="已收藏">★</span>');
  if (hasAttachments(record)) parts.push('<span class="badge attachment-badge" title="含附件" aria-label="含附件">📎</span>');
  return parts.length ? `<span class="title-meta">${parts.join("")}</span>` : "";
}

function canManageAttachmentUi(owner, ownerType) {
  if (!isLoggedIn()) return false;
  if (ownerType === "record") {
    if (owner?.publishStatus === "作废") return hasRbac("info.restore") || hasRbac("info.void.any");
    return canEditRecord(owner) || (hasRbac("info.create") && isRecordOwner(owner));
  }
  if (ownerType === "fixedProject") return hasRbac("fixed.manage");
  return false;
}

function renderAttachments(owner, ownerType) {
  const files = Array.isArray(owner.attachments) ? owner.attachments.filter(Boolean) : [];
  if (!files.length) return "";
  const canRemove = canManageAttachmentUi(owner, ownerType);
  return `<div class="attachments"><strong>附件：</strong>${files.map((file, index) => {
    const id = file.id || file.attachmentId || `${owner.id}-attachment-${index}`;
    const name = file.name || `附件${index + 1}`;
    return `<a href="${escapeHtml(apiUrl(file.url || file.dataUrl || "#"))}" target="_blank" data-attachment="${escapeHtml(id)}" data-owner-type="${ownerType}" data-owner-id="${escapeHtml(owner.id)}" data-name="${escapeHtml(name)}">${escapeHtml(name)}</a>` +
      (canRemove ? `<button class="remove-attach" type="button" data-remove-attachment="${escapeHtml(id)}" data-owner-type="${ownerType}" data-owner-id="${escapeHtml(owner.id)}">移除</button>` : "");
  }).join("")}</div>`;
}

function renderExistingRecordAttachments(record) {
  const container = $("#recordExistingAttachments");
  if (!container) return;
  const files = Array.isArray(record?.attachments) ? record.attachments.filter(Boolean) : [];
  container.hidden = !files.length;
  container.innerHTML = files.length ? `<div class="existing-attachment-title">已上传附件</div>${renderAttachments(record, "record")}` : "";
}

function removeAttachmentFromState(attachmentId, ownerType, ownerId) {
  const list = ownerType === "fixedProject" ? state.fixedProjects : state.records;
  const owner = list.find(item => item.id === ownerId);
  if (!owner) return null;
  owner.attachments = (owner.attachments || []).filter(file => (file.id || file.attachmentId) !== attachmentId);
  return owner;
}

function renderShell() {
  if (attendanceModule && (!isLoggedIn() || state.activePage !== "attendancePage" || !hasRbac("attendance.read"))) attendanceModule.setActive(false);
  if (capabilityModule) capabilityModule.setActive(isLoggedIn() && state.activePage === "personnelPage" && personnelArea === "capability");
  if (!isLoggedIn()) {
    capabilityModule?.destroy(); capabilityModule = null; capabilityGeneration++; personnelArea = null;
    personnelLoadSequence++; personnelLoading = false; personnelLoadError = "";
    state.personnelImportMeta = null; state.personnelImportPage = 1;
    const oldHost = document.getElementById("capabilityHost"); if (oldHost?.shadowRoot) oldHost.replaceWith(Object.assign(document.createElement("div"), { id: "capabilityHost", hidden: true }));
    showLoginPage();
    $("#pager").hidden = true;
    const bottomNav = $("#bottomNav");
    if (bottomNav) bottomNav.hidden = true;
    closeBottomMoreSheet();
    return;
  }
  hideLoginPage();
  $("#loginBtn").hidden = true;
  $("#accountPasswordBtn").hidden = false;
  $("#logoutBtn").hidden = false;
  $("#openEntryBtn").hidden = !hasRbac("info.create");
  $("#openFixedBtn").hidden = !hasRbac("fixed.manage");
  if (!canView(state.activePage)) state.activePage = "homePage";
  $$(".subtab").forEach(tab => { tab.hidden = !canViewSubpage(tab.dataset.subpage); });
  $$(".top-tab").forEach(tab => {
    tab.hidden = !canView(tab.dataset.page);
    tab.classList.toggle("active", tab.dataset.page === state.activePage);
  });
  const bottomNav = $("#bottomNav");
  if (bottomNav) {
    bottomNav.hidden = false;
    $$("#bottomNav .bottom-nav-item").forEach(item => {
      const page = item.dataset.page;
      if (page === "__more__") {
        item.classList.toggle("active", !BOTTOM_NAV_PAGES.includes(state.activePage));
        return;
      }
      item.hidden = !canView(page);
      item.classList.toggle("active", state.activePage === page);
    });
    renderBottomMoreItems();
  }
  if (!canViewSubpage(state.activeSubpage)) state.activeSubpage = "infoListSubpage";
  $$(".subtab").forEach(tab => tab.classList.toggle("active", tab.dataset.subpage === state.activeSubpage));
  $$(".page").forEach(section => section.classList.toggle("active", section.id === state.activePage));
  $$(".subpage").forEach(section => section.classList.toggle("active", section.id === state.activeSubpage));
  $("#pager").hidden = state.activePage !== "infoPage" || state.activeSubpage !== "infoListSubpage";
  updateBottomReserve();
  $("#infoFilters").hidden = state.activeSubpage !== "infoListSubpage";
  closeSubpageMenu();
}

function closeSubpageMenu() {
  const menu = $("#subpageMenu");
  const button = $("#subpageMenuBtn");
  if (!menu || !button) return;
  menu.hidden = true;
  button.classList.remove("active");
  button.setAttribute("aria-expanded", "false");
}

function toggleSubpageMenu() {
  const menu = $("#subpageMenu");
  const button = $("#subpageMenuBtn");
  if (!menu || !button) return;
  const nextOpen = menu.hidden;
  menu.hidden = !nextOpen;
  button.classList.toggle("active", nextOpen);
  button.setAttribute("aria-expanded", String(nextOpen));
}

function renderDateControls() {
  const months = ["全部", ...Array.from(new Set(state.records.map(item => monthLabel(item.date)).filter(Boolean))).sort((a, b) => Number(b.slice(0, 2)) - Number(a.slice(0, 2)))];
  $("#monthSelect").innerHTML = months.map(month => `<option value="${month}" ${month === state.activeMonth ? "selected" : ""}>${month}</option>`).join("");
}

function renderCategoryControls() {
  const categories = ["全部", ...(state.settings.categories || [])];
  $("#categoryChips").innerHTML = categories.map(category => `<button class="chip ${((category === "全部" && !state.selectedCategories.size) || state.selectedCategories.has(category)) ? "active" : ""}" type="button" data-category="${category}">${escapeHtml(category)}</button>`).join("");
}

function renderStatusControls() {
  const filters = hasRbac("info.restore") || hasRbac("info.void.any") ? adminStatusFilters : hasRbac("info.create") ? publisherStatusFilters : receiverStatusFilters;
  if (!filters.includes(state.statusFilter)) state.statusFilter = "全部";
  $("#statusChips").innerHTML = filters.map(filter => {
    const active = state.statusFilter === filter && !(filter === "全部" && state.activeMonth !== "全部");
    return `<button class="chip ${active ? "active" : ""}" type="button" data-status="${filter}">${escapeHtml(filter)}</button>`;
  }).join("");
}

function visibleInfoRecords() {
  return state.records.filter(record => canViewRecord(record));
}

function personalReadRecords(records = visibleInfoRecords()) {
  return records.filter(record => canFilterReadState(record));
}

function formatHomeOvertime(seconds) {
  const total = Math.max(0, Math.round(Number(seconds || 0) / 60));
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return `${hours}:${String(minutes).padStart(2, "0")}`;
}

function cssEscapeValue(value) {
  return (window.CSS && CSS.escape) ? CSS.escape(value) : String(value).replace(/"/g, '\\"');
}

let appInputDialogResolve = null;
function inputDialogPrompt(message, defaultValue = "") {
  return new Promise(resolve => {
    let dlg = $("#appInputDialog");
    if (!dlg) {
      document.body.insertAdjacentHTML("beforeend", `<dialog id="appInputDialog"><div class="dialog-body"><div class="dialog-head"><h2>请输入</h2><button class="icon-btn" type="button" data-app-input-cancel aria-label="取消">×</button></div><form id="appInputDialogForm" class="entry-grid"><p id="appInputDialogMessage" class="status-line"></p><input id="appInputDialogValue" autocomplete="off"><div class="form-actions"><button class="btn secondary" type="button" data-app-input-cancel>取消</button><button class="btn" type="submit">确定</button></div></form></div></dialog>`);
      dlg = $("#appInputDialog");
      const finish = value => {
        if (!appInputDialogResolve) return;
        const done = appInputDialogResolve;
        appInputDialogResolve = null;
        if (dlg.open) dlg.close();
        done(value);
      };
      dlg.querySelector("#appInputDialogForm").addEventListener("submit", event => {
        event.preventDefault();
        finish($("#appInputDialogValue").value);
      });
      dlg.querySelectorAll("[data-app-input-cancel]").forEach(btn => btn.addEventListener("click", () => finish(null)));
      dlg.addEventListener("cancel", () => finish(null));
      dlg.addEventListener("close", () => { if (appInputDialogResolve) { const done = appInputDialogResolve; appInputDialogResolve = null; done(null); } });
    }
    appInputDialogResolve = resolve;
    $("#appInputDialogMessage").textContent = message || "";
    $("#appInputDialogValue").value = defaultValue ?? "";
    if (!dlg.open) dlg.showModal();
    $("#appInputDialogValue").focus();
    $("#appInputDialogValue").select();
  });
}

let appConfirmResolve = null;
function confirmDialog(message) {
  return new Promise(resolve => {
    let dlg = $("#appConfirmDialog");
    if (!dlg) {
      document.body.insertAdjacentHTML("beforeend", `<dialog id="appConfirmDialog"><div class="dialog-body"><p id="appConfirmMessage" style="white-space:pre-wrap;line-height:1.6;margin:0 0 12px;font-size:13px;color:var(--ink)"></p><div class="form-actions"><button class="btn secondary" type="button" data-app-confirm-cancel>取消</button><button class="btn" type="button" data-app-confirm-ok>确定</button></div></div></dialog>`);
      dlg = $("#appConfirmDialog");
      const finish = value => {
        if (!appConfirmResolve) return;
        const done = appConfirmResolve;
        appConfirmResolve = null;
        if (dlg.open) dlg.close();
        done(value);
      };
      dlg.querySelector("[data-app-confirm-ok]").addEventListener("click", () => finish(true));
      dlg.querySelector("[data-app-confirm-cancel]").addEventListener("click", () => finish(false));
      dlg.addEventListener("cancel", () => finish(false));
      dlg.addEventListener("close", () => { if (appConfirmResolve) { const done = appConfirmResolve; appConfirmResolve = null; done(false); } });
    }
    appConfirmResolve = resolve;
    $("#appConfirmMessage").textContent = message || "";
    if (!dlg.open) dlg.showModal();
  });
}

const homeDataService = {
  attendanceSeq: 0,
  attendanceUser: "",
  attendanceAt: 0,
  attendanceLoadingUser: "",
  maintenanceSeq: 0,
  maintenanceUser: "",
  maintenanceAt: 0,
  maintenanceVersion: 0,
  maintenanceLoadingUser: "",
  maintenanceReloadPending: false,
  async loadAttendance(force = false) {
    if (!isLoggedIn() || !canView("attendancePage")) {
      state.homeAttendance = null;
      state.homeAttendanceState = "";
      return true;
    }
    const identity = state.user.id;
    if (this.attendanceUser !== identity && this.attendanceLoadingUser !== identity) {
      state.homeAttendance = null;
      state.homeAttendanceState = "";
      state.homeAttendanceError = "";
    }
    const fresh = this.attendanceUser === state.user.id && Date.now() - this.attendanceAt < 60000;
    if ((state.homeAttendanceState === "loading" && this.attendanceLoadingUser === identity) || (fresh && !force)) return true;
    const seq = ++this.attendanceSeq;
    this.attendanceLoadingUser = identity;
    state.homeAttendanceState = "loading";
    renderHome();
    try {
      const month = maintenanceLocalDateValue().slice(0, 7);
      const summary = await apiRequest('/attendance/self/summary');
      if (seq !== this.attendanceSeq || state.user?.id !== identity) return true;
      if (summary.status !== 'ready') {
        state.homeAttendance = null;
        state.homeAttendanceState = summary.status === 'identity_unbound' ? 'unbound' : 'empty';
      } else {
        state.homeAttendance = {...summary, publicLeave:'—', childcareLeave:'—'};
        state.homeAttendanceState = 'ready';
        // Holiday failure does not erase a successful attendance summary.
        apiRequest('/attendance/self/leaves').then(leaveData => {
          if (seq !== this.attendanceSeq || state.user?.id !== identity) return;
          const cells = leaveData.people?.[0]?.cells || [];
          const text = group => {
            const cell = cells.find(c => c.group === group);
            if (!cell || cell.coverage !== 'complete' || !cell.units?.length || cell.issues?.some(message=>message.includes('数据冲突'))) return '—';
            return cell.units.map(v => `${Math.max(0, v.remaining - v.unavailable)}${v.unit}`).join('·');
          };
          const labels={'公休假':'公','山东省育儿假':'育','婚假':'婚','陪产假':'陪'};
          const available=cells.filter(c=>c.coverage==='complete'&&c.units?.length&&!c.issues?.some(message=>message.includes('数据冲突'))).flatMap(c=>c.units.filter(u=>u.remaining-u.unavailable>0).map(u=>`${labels[c.group]||c.group}${u.remaining-u.unavailable}${u.unit}`));
          const complete=cells.length===4&&cells.every(c=>c.coverage==='complete'&&c.units?.length&&!c.issues?.some(message=>message.includes('数据冲突')));
          const leaveSummary=available.length?available.slice(0,2).join('·')+(available.length>2?`+${available.length-2}`:'')+(complete?'':'·…'):complete?'无可用':'—';
          state.homeAttendance = {...state.homeAttendance, publicLeave:text('公休假'), childcareLeave:text('山东省育儿假'),leaveSummary};
          renderHome();
        }).catch(() => {});
      }
      this.attendanceUser = state.user.id;
      this.attendanceAt = Date.now();
      renderHome();
      return true;
    } catch (error) {
      if (seq !== this.attendanceSeq || state.user?.id !== identity) return true;
      if (isAuthExpired(error)) { await handleAuthExpired(error.message); return false; }
      state.homeAttendanceState = "error";
      state.homeAttendanceError = error.message || "考勤数据读取失败";
      renderHome();
      return false;
    }
  },
  async loadMaintenance(force = false) {
    if (!isLoggedIn() || !canView("maintenancePage") || !hasRbac("maintenance.execute.view")) {
      state.homeMaintenanceGroups = [];
      state.homeMaintenanceFlights = [];
      state.homeMaintenanceNextCursor = "";
      state.homeMaintenanceState = "";
      return true;
    }
    const identity = state.user.id;
    if (this.maintenanceUser !== identity && this.maintenanceLoadingUser !== identity) {
      state.homeMaintenanceFlights = [];
      state.homeMaintenanceGroups = [];
      state.homeMaintenanceNextCursor = "";
      this.maintenanceVersion = 0;
      this.maintenanceReloadPending = false;
    }
    if (this.maintenanceLoadingUser === identity) {
      if (force) this.maintenanceReloadPending = true;
      return true;
    }
    const fresh = this.maintenanceUser === identity && Date.now() - this.maintenanceAt < 60000;
    if (fresh && !force) return true;
    this.maintenanceLoadingUser = identity;
    const seq = ++this.maintenanceSeq;
    state.homeMaintenanceState = "loading";
    renderHome();
    try {
      const query = new URLSearchParams({ scope: "execute", view: "summary" });
      const data = await apiRequest(`/maintenance/flights?${query.toString()}`);
      if (seq !== this.maintenanceSeq || state.user?.id !== identity || !isLoggedIn()) return true;
      if (data.nextCursor) throw new Error("维修待办未完整返回，请刷新重试");
      const flights = new Map((data.flights || []).map(flight => [flight.id, flight]));
      state.homeMaintenanceFlights = [...flights.values()];
      state.homeMaintenanceNextCursor = "";
      state.homeMaintenanceGroups = maintenanceAssignmentsForMeFrom(state.homeMaintenanceFlights);
      state.homeMaintenanceState = "ready";
      this.maintenanceUser = identity;
      this.maintenanceAt = Date.now();
      this.maintenanceVersion = Number(data.version || 0);
      state.homeMaintenanceError = "";
      renderHome();
      return true;
    } catch (error) {
      if (seq !== this.maintenanceSeq || state.user?.id !== identity || !isLoggedIn()) return false;
      if (isAuthExpired(error)) { await handleAuthExpired(error.message); return false; }
      state.homeMaintenanceState = "error";
      state.homeMaintenanceError = error.message || "维修机会读取失败";
      renderHome();
      return false;
    } finally {
      if (seq === this.maintenanceSeq && state.user?.id === identity) {
        this.maintenanceLoadingUser = "";
        if (this.maintenanceReloadPending) {
          this.maintenanceReloadPending = false;
          void this.loadMaintenance(true);
        }
      }
    }
  }
};

let homeTaskSequence=0,homeRefreshTimer=null;
function resetHomeAttendanceSession(){
 resetPerformanceInbox();
 stopActionTaskRealtime();
 homeDataService.maintenanceSeq++;homeDataService.maintenanceUser='';homeDataService.maintenanceLoadingUser='';homeDataService.maintenanceAt=0;homeDataService.maintenanceVersion=0;homeDataService.maintenanceReloadPending=false;
 state.homeMaintenanceFlights=[];state.homeMaintenanceGroups=[];state.homeMaintenanceNextCursor='';state.homeMaintenanceState='';state.homeMaintenanceError='';
 homeDataService.attendanceSeq++;homeDataService.attendanceUser='';homeDataService.attendanceLoadingUser='';homeDataService.attendanceAt=0;
 state.homeAttendance=null;state.homeAttendanceState='';state.homeAttendanceError='';pendingHomeDayTarget=null;homeTaskSequence++;
 clearTimeout(homeRefreshTimer);homeRefreshTimer=null;const button=document.querySelector('#homeActionTasks');if(button)button.hidden=true;
 if(offsetUiImport)offsetUiImport.then(module=>module.closeOffsetSheets());
}

function scheduleHomeRefresh(){
 if(homeRefreshTimer||document.hidden||!isLoggedIn()||!document.querySelector('#homePage.active'))return;
 homeRefreshTimer=setTimeout(()=>{homeRefreshTimer=null;if(document.hidden||!isLoggedIn()||!document.querySelector('#homePage.active'))return;Promise.allSettled([...(actionTaskRealtimeController?[]:[loadHomeActionTasks()]),homeDataService.loadAttendance(true)]).finally(scheduleHomeRefresh);},30000);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(homeRefreshTimer);homeRefreshTimer=null;}else if(isLoggedIn()&&document.querySelector('#homePage.active')){loadHomeActionTasks();homeDataService.loadAttendance(true);homeDataService.loadMaintenance(true);scheduleHomeRefresh();}});
window.addEventListener('online',()=>{if(isLoggedIn()&&document.querySelector('#homePage.active')){loadHomeActionTasks();homeDataService.loadAttendance(true);homeDataService.loadMaintenance(true);}});

async function loadHomeActionTasks(){
 const seq=++homeTaskSequence,identity=state.user?.id;
 let button=document.querySelector('#homeActionTasks');
 if(!button){button=document.createElement('button');button.id='homeActionTasks';button.className='btn secondary';button.hidden=true;button.onclick=()=>openActionTasks(apiRequest,()=>{loadHomeActionTasks();homeDataService.loadAttendance(true);},item=>{if(item?.sourceModule==='handover')openHandoverTask(item.target?.id||item.sourceId);});document.querySelector('.home-user-actions')?.prepend(button);}
 if(!isLoggedIn()){button.hidden=true;return true;}
 try{const value=await apiRequest('/action-tasks/count');if(seq!==homeTaskSequence||identity!==state.user?.id)return true;button.hidden=value.count===0;button.textContent=`待处理 ${value.count} ›`;return true;}catch(error){if(seq!==homeTaskSequence||identity!==state.user?.id)return true;button.hidden=true;if(error.status===401){stopActionTaskRealtime();await handleAuthExpired(error.message);}return false;}
}
let performanceInboxSeq=0, performanceInboxAccount=null, performanceRetry=null, performanceInboxPending=null;
const performanceLabel='绩效管理 · 工时账期';
function resetPerformanceInbox(){
  ++performanceInboxSeq;
  performanceInboxPending=null;
  clearTimeout(performanceRetry);
  performanceInboxAccount=null;
  const button=document.querySelector('#homePerformance');
  if(button){
    button.hidden=true;
    button.onclick=null;
    button.textContent=performanceLabel;
  }
}
async function performanceHomeRequest(path){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),10000);
  try{return await apiRequest(path,{signal:controller.signal});}
  finally{clearTimeout(timeout);}
}
async function refreshPerformanceInbox(retry=0,passive=false){
  const button=document.querySelector('#homePerformance');
  if(!button)return;
  const account=state.user?.id, identity=maintenanceCapabilityIdentity();
  const allowed=()=>account && identity===maintenanceCapabilityIdentity() && hasRbac('maintenance.hours.period.view');
  if(!allowed())return resetPerformanceInbox();
  const key=JSON.stringify([identity,state.maintenanceReadGeneration||0,state.maintenanceSyncVersion||0]);
  // A passive home repaint can share only the currently pending authorized read.
  // SSE, an explicit action, and a retry still initiate their own fresh read.
  if(passive===true&&performanceInboxPending?.key===key)return performanceInboxPending.promise;
  if(performanceInboxAccount!==account)resetPerformanceInbox();
  clearTimeout(performanceRetry);
  const seq=++performanceInboxSeq;
  const current=()=>seq===performanceInboxSeq && allowed();
  const batch={key,promise:null};
  performanceInboxPending=batch;
  batch.promise=(async()=>{
    try{
      const caps=await performanceHomeRequest('/maintenance/hour-period-capabilities');
      if(!current())return;
      if(caps.performance!==true)return resetPerformanceInbox();
      performanceInboxAccount=account;
      button.onclick=async()=>{state.maintenanceTab='periods';await showPage('maintenancePage');renderMaintenance();};
      if(button.hidden)button.textContent=performanceLabel+' ›';
      button.hidden=false;
      const result=await performanceHomeRequest('/maintenance/performance/inbox');
      if(!current())return;
      const count=result.notices.length;
      button.textContent=performanceLabel+(count?'　'+count+' 条未读':'')+' ›';
    }catch(error){
      if(!current())return;
      if([401,403,404].includes(error.status))return resetPerformanceInbox();
      // Keep the authorized link on transient failures, without a stale unread count.
      if(!button.hidden)button.textContent=performanceLabel+' ›';
      if(retry<2)performanceRetry=setTimeout(()=>{
        if(current()&&!document.hidden&&document.querySelector('#homePage.active'))void refreshPerformanceInbox(retry+1);
      },retry===0?2000:5000);
    }finally{
      if(performanceInboxPending===batch)performanceInboxPending=null;
    }
  })();
  return batch.promise;
}
function renderHome() {
  void refreshPerformanceInbox(0,true);
  scheduleHomeRefresh();
  const userBar = $("#homeUserBar");
  if (!userBar) return;
  if (!isLoggedIn()) {
    userBar.hidden = true;
    return;
  }
  userBar.hidden = false;
  const user = state.user;
  $("#homeUserName").textContent = user.name || "姓名未关联";
  const employeeNo = $("#homeUserEmployeeNo");
  employeeNo.textContent = user.employeeNo || "";
  employeeNo.hidden = !user.employeeNo;
  const grade = $("#homeUserGrade");
  grade.textContent = user.actualGrade || "";
  grade.hidden = !user.actualGrade;
  $("#homeUserSep").hidden = !user.employeeNo;
  const unread = personalReadRecords(visibleInfoRecords()).filter(record => ["未读", "即将超期", "已超期"].includes(readState(record)));
  renderHomeInfoMetrics(unread);
  renderHomeAttendanceMetrics();
  renderHomeMaintenanceModule();
}

function renderHomeInfoMetrics(unread) {
  const box = $("#homeInfoMetrics");
  const module = $("#homeInfoModule");
  if (!box || !module) return;
  if (!canView("infoPage")) {
    module.hidden = true;
    box.innerHTML = "";
    return;
  }
  module.hidden = false;
  const visible = visibleInfoRecords();
  const personal = personalReadRecords(visible);
  const currentMonth = monthLabel(new Date());
  const currentMonthPersonal = personal.filter(record => monthLabel(record.date) === currentMonth);
  const overdue = currentMonthPersonal.filter(record => ["已超期", "超期已读"].includes(readState(record)));
  const favorites = visible.filter(record => favoriteService.isFavorite(record.id));
  const overdueRate = currentMonthPersonal.length ? Math.round(overdue.length / currentMonthPersonal.length * 100) : 0;
  const metrics = [
    { label: "未读", value: String(unread.length), warn: unread.length > 0, filter: "未读", hint: "查看未读信息" },
    { label: `${currentMonth}超期`, value: `${overdueRate}%`, warn: overdue.length > 0, filter: "超期", hint: "查看当月超期信息" },
    { label: "收藏", value: String(favorites.length), filter: "收藏", hint: "查看我的收藏" },
    { label: "预留位置", value: "—", hint: "预留位置", disabled: true }
  ];
  box.innerHTML = metrics.map(metric => `<button class="home-metric-item${metric.warn ? " warn" : ""}" type="button"${metric.filter ? ` data-home-info-filter="${escapeHtml(metric.filter)}"` : ""}${metric.disabled ? " disabled" : ""} title="${escapeHtml(metric.hint)}"><span class="home-metric-name">${escapeHtml(metric.label)}</span><strong class="home-metric-value">${escapeHtml(metric.value)}</strong></button>`).join("");
}

function renderHomeAttendanceMetrics() {
  const box = $("#homeAttendanceMetrics");
  const module = $("#homeAttendanceModule");
  if (!box || !module) return;
  if (!canView("attendancePage")) {
    module.hidden = true;
    box.innerHTML = "";
    return;
  }
  module.hidden = false;
  if (!state.homeAttendance) {
    const text = state.homeAttendanceState === "loading" ? "加载中…"
      : state.homeAttendanceState === "error" ? "读取失败"
      : state.homeAttendanceState === "unbound" ? "未关联人员" : state.homeAttendanceState === "empty" ? "暂无考勤数据" : "—";
    box.innerHTML = `<span class="home-metric-status${state.homeAttendanceState === "error" ? " error" : ""}">${escapeHtml(text)}</span>`;
    return;
  }
  const data = state.homeAttendance;
  const overtime = data.overtimeSeconds == null ? "—" : formatHomeOvertime(data.overtimeSeconds);
  const metrics = [
    { label: "排班", value: data.schedule || "—", action:"schedule", hint: "当前用户当日班次" },
    { label: "异常/抵消", value: `${data.issueCount??0}/${data.exceptionOffsetCount??0}`, warn: false, action: "issues", hint: "本月全部原始异常天数／有生效抵消的异常天数；点击查看全部异常及处理结果" },
    { label: "假期", value: data.leaveSummary||'—', action:"leaves", hint: "当前可休假期；点击查看完整额度与休假记录" },
    { label: "当月时间/次" }
  ];
  box.innerHTML = metrics.map((metric,index) => index===1?`<button class="home-metric-item" type="button" data-home-attendance-action="issues" title="${escapeHtml(metric.hint)}" aria-label="异常${data.issueCount??0}天，抵消${data.exceptionOffsetCount??0}天"><span class="home-metric-name">异常/抵消</span><strong class="home-metric-value"><span class="${data.issueCount>0?'home-exception-number':''}">${data.issueCount??0}</span><span>/</span><span class="${data.exceptionOffsetCount>0?'home-offset-number':''}">${data.exceptionOffsetCount??0}</span></strong></button>`:index===3?`<div class="home-metric-item"><span class="home-metric-name" title="本月累计／本月可用次数">${escapeHtml(metric.label)}</span><strong class="home-metric-value offset-credit-values"><button type="button" data-home-attendance-action="accumulation" aria-label="本月累计详情">${escapeHtml(overtime)}</button><span>/</span><button type="button" data-home-attendance-action="credits" class="${Number.isFinite(data.credits?.available)&&data.credits.available!==0?'home-credit-highlight':''}" aria-label="本月可用次数详情">${data.credits?.available??'—'}</button></strong></div>`:`<button class="home-metric-item${metric.warn ? " warn" : ""}" type="button" data-home-attendance-action="${metric.action}" title="${escapeHtml(metric.hint||metric.label)}" aria-label="${escapeHtml(metric.label+'：'+metric.value+'。'+(metric.hint||''))}"><span class="home-metric-name">${escapeHtml(metric.label)}</span><strong class="home-metric-value">${escapeHtml(metric.value)}</strong></button>`).join("");
}

function renderHomeMaintenanceModule() {
  const module = $("#homeMaintenanceModule");
  const list = $("#homeMaintenanceList");
  if (!module || !list) return;
  if (!canView("maintenancePage")) {
    module.hidden = true;
    list.hidden = true;
    return;
  }
  module.hidden = false;
  const executeAllowed = hasRbac("maintenance.execute.view");
  const toggle = $("#homeMaintenanceToggle");
  toggle.disabled = !executeAllowed;
  toggle.title = executeAllowed ? "展开或收起已接收派工的维修机会" : "当前账号无维修执行权限";
  const expanded = executeAllowed && state.homeMaintenanceExpanded && state.homeMaintenanceState !== "";
  const count = $("#homeMaintenanceCount");
  if (!executeAllowed) count.textContent = "—";
  else if (state.homeMaintenanceState === "loading" && !state.homeMaintenanceGroups.length) count.textContent = "…";
  else if (state.homeMaintenanceState === "error") count.textContent = "!";
  else if (["ready", "loading"].includes(state.homeMaintenanceState)) count.textContent = String(state.homeMaintenanceGroups.length);
  else count.textContent = "—";
  count.classList.toggle("error", state.homeMaintenanceState === "error");
  count.title = state.homeMaintenanceState === "error" ? state.homeMaintenanceError || "读取失败" : "";
  $("#homeMaintenanceArrow").textContent = expanded ? "⌃" : "⌄";
  toggle.setAttribute("aria-expanded", expanded ? "true" : "false");
  renderHomeMaintenanceList(expanded);
}

function renderHomeMaintenanceList(expanded) {
  const list = $("#homeMaintenanceList");
  if (!list) return;
  if (!expanded) {
    list.hidden = true;
    list.innerHTML = "";
    return;
  }
  list.hidden = false;
  if (state.homeMaintenanceState === "loading" && !state.homeMaintenanceGroups.length) {
    list.innerHTML = `<div class="status-line">正在读取维修机会…</div>`;
    return;
  }
  if (state.homeMaintenanceState === "error") {
    list.innerHTML = `<div class="status-line home-metric-error">维修机会读取失败：${escapeHtml(state.homeMaintenanceError || "未知错误")}<button class="link-btn" type="button" data-home-maint-retry>重试</button></div>`;
    return;
  }
  const groups = state.homeMaintenanceGroups;
  if (!groups.length) {
    list.innerHTML = `<div class="status-line">暂无派给你的维修任务。</div>`;
    return;
  }
  const items = groups.map(({ flight }) => `<article class="maintenance-card execute-flight-card collapsed">
    ${maintenanceExecuteHeaderHtml(flight, { home: true })}
  </article>`).join("");
  const moreNote = state.homeMaintenanceNextCursor
    ? `<div class="home-maint-more">已显示前 ${groups.length} 项，更多请进入维修管控执行页查看。</div>`
    : "";
  list.innerHTML = items + moreNote;
}

async function gotoMaintenanceFromHome(flightId, { recordHistory = true } = {}) {
  if (!canView("maintenancePage")) return;
  const group = maintenanceAssignmentsForMeFrom(state.homeMaintenanceFlights || []).find(item => item.flight.id === flightId);
  if (!group) {
    alert("该维修机会已不在你的派工范围内，可能已撤销、失效或被调整。");
    homeDataService.loadMaintenance(true).catch(() => {});
    return;
  }
  state.homeScrollY = window.scrollY;
  state.homeMaintenanceExpanded = true;
  let flight;
  try {
    flight = await maintenanceService.getFlight(flightId, "execute");
    if (!flight || flight.id !== flightId || !maintenanceAssignmentsForMeFrom([flight]).length) throw new Error("该机会的有效派工已调整，请刷新首页任务");
  } catch (error) {
    alert(error.message || "该维修机会当前不可访问");
    homeDataService.loadMaintenance(true).catch(() => {});
    return;
  }
  const locationChanged = Boolean(state.maintenanceExecuteLocation && state.maintenanceExecuteLocation !== flight.locationId);
  if (locationChanged) {
    state.maintenanceExecuteLocation = flight.locationId || "";
  }
  state.maintenanceTab = "execute";
  const loadedData = state.loadedData instanceof Set ? state.loadedData : (state.loadedData = new Set());
  try {
    if (locationChanged || !loadedData.has("maintenance:execute")) {
      await maintenanceService.load();
      loadedData.add("maintenance:execute");
    }
  } catch (error) {
    alert(`进入维修执行页面失败：${error.message}`);
    return;
  }
  const existing = state.maintenanceFlights.findIndex(item => item.id === flightId);
  if (existing >= 0) state.maintenanceFlights.splice(existing, 1, flight);
  else state.maintenanceFlights.push(flight);
  state.maintenanceExecuteOpenDate = flight.date || "__undated__";
  state.maintenanceExecuteOpenFlightId = flightId;
  state.homeScrollRestorePending=true;
  await showPage("maintenancePage");
  renderMaintenance();
  await new Promise(requestAnimationFrame);
  const target = document.querySelector(`[data-maint-execute-toggle="${cssEscapeValue(flightId)}"]`);
  if (!target) {
    alert("未能在执行页面定位到该维修机会，可能已撤销、失效或不在当前显示范围。你可正常浏览执行页面。");
    return;
  }
  if(recordHistory)rememberHomeMaintenanceNavigation(flightId);
  target.scrollIntoView({ block: "center" });
}

function rememberHomeMaintenanceNavigation(flightId) {
  if(!window.history||!state.user?.id)return;
  const shared={accountId:state.user.id,flightId,scrollY:state.homeScrollY};
  window.history.replaceState({mucHomeMaintenance:{...shared,kind:'home'}},'',window.location.href);
  window.history.pushState({mucHomeMaintenance:{...shared,kind:'execute'}},'',window.location.href);
}

async function restoreHomeMaintenanceHistory(event) {
  const entry=event.state?.mucHomeMaintenance;
  if(!entry||!isLoggedIn()||entry.accountId!==state.user.id||currentRoute()!==ROUTES.dashboard)return false;
  if(entry.kind==='home'){
    state.homeScrollY=Number.isFinite(entry.scrollY)?Math.max(0,entry.scrollY):0;state.homeScrollRestorePending=true;
    await showPage('homePage');
    if(state.activePage!=='homePage')window.history.pushState({mucHomeMaintenance:{...entry,kind:'execute'}},'',window.location.href);
    return true;
  }
  if(entry.kind==='execute'){
    await gotoMaintenanceFromHome(entry.flightId,{recordHistory:false});
    return true;
  }
  return false;
}

function statusPass(record) {
  const filter = state.statusFilter;
  if (record.publishStatus === "作废") return canViewRecord(record) && (filter === "全部" || filter === "作废");
  if (filter === "作废") return false;
  if (filter === "全部") return record.publishStatus !== "已撤回" || canManageFeedbackRecord(record);
  if (filter === "收藏") return favoriteService.isFavorite(record.id);
  if (filter === "未读" && canFilterReadState(record) && state.deferFilterRecordIds.has(record.id)) return true;
  if (filter === "未读") return canFilterReadState(record) && ["未读", "即将超期", "已超期"].includes(readState(record));
  if (filter === "已读") return canFilterReadState(record) && ["已读", "超期已读"].includes(readState(record));
  if (filter === "超期") return canFilterReadState(record) && ["已超期", "超期已读"].includes(readState(record));
  if (filter === "我发布") return isRecordOwner(record);
  return true;
}

function filteredRecords() {
  const term = $("#searchInput").value.trim().toLowerCase();
  const words = term.split(/\s+/).filter(Boolean);
  const visible = visibleInfoRecords();
  return visible.filter(record => {
    const haystack = [record.date, record.publisher, record.category, record.title, record.original, record.sourceSet, record.priority, record.publishStatus, (record.attachments || []).map(file => file.name).join(" ")].join(" ").toLowerCase();
    return (!state.selectedCategories.size || state.selectedCategories.has(record.category)) && inDateRange(record.date) && statusPass(record) && words.every(word => haystack.includes(word));
  }).sort(compareRecordsDesc);
}

function renderPager(total) {
  const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
  if (state.page > totalPages) state.page = totalPages;
  $("#pagerText").textContent = `第 ${state.page} / ${totalPages} 页`;
  $("#pagerCount").textContent = `共 ${total} 条`;
  $("#pageSizeSelect").innerHTML = pageSizes.map(size => `<option value="${size}" ${size === state.pageSize ? "selected" : ""}>${size} 条</option>`).join("");
  const isCompactPager = window.matchMedia("(max-width: 520px)").matches;
  const pages = isCompactPager ? [state.page] : Array.from(new Set([1, state.page - 1, state.page, state.page + 1, totalPages].filter(page => page >= 1 && page <= totalPages)));
  $("#pageButtons").innerHTML = `<button class="page-btn" data-page-action="prev" ${state.page <= 1 ? "disabled" : ""}>上一页</button>` + pages.map(page => `<button class="page-btn ${page === state.page ? "active" : ""}" data-page="${page}">${page}</button>`).join("") + `<button class="page-btn" data-page-action="next" ${state.page >= totalPages ? "disabled" : ""}>下一页</button>`;
}

function recordMetaLine(record, publisherLine = "") {
  const parts = [`<span>${escapeHtml(formatDisplayDateOnly(record.date))}</span>`];
  if (hasRbac("info.create") || hasRbac("info.stats.read")) {
    parts.push(`<span class="publisher">${escapeHtml(record.publisher || "未知")}</span>`);
  }
  if (publisherLine) parts.push(publisherLine);
  return parts.join("<span>·</span>");
}

function renderRecords() {
  renderDateControls();
  renderCategoryControls();
  renderStatusControls();
  const term = $("#searchInput").value.trim().toLowerCase();
  const filtered = filteredRecords().filter(record=>!infoRealtime.newIds.has(record.id));
  const pageItems = filtered.slice((state.page - 1) * state.pageSize, state.page * state.pageSize);
  $("#cards").innerHTML = pageItems.map(record => {
    const metrics = recordMetrics(record);
    const canManageFeedback = record.publishStatus !== "作废" && canManageFeedbackRecord(record);
    const metricsLine = hasRbac("info.stats.read") && canManageFeedback ? `<div class="metrics-row" hidden><span class="record-metrics">接收 ${metrics.total} · 已读 ${metrics.read} · 未读 ${metrics.unread} · 超期 ${metrics.overdue}</span></div>` : "";
    const menu = state.user.id ? `<div class="more-wrap"><button class="more-btn" type="button" data-more>⋯</button><div class="more-menu">
      <button class="item-btn" type="button" data-favorite="${escapeHtml(record.id)}">${favoriteService.isFavorite(record.id) ? "取消收藏" : "收藏"}</button>
      ${canEditRecord(record) ? `<button class="item-btn" type="button" data-edit-record="${escapeHtml(record.id)}">修改</button>` : ""}
      ${canVoidRecord(record) ? `<button class="item-btn delete" type="button" data-void-record="${escapeHtml(record.id)}">作废</button>` : ""}
      ${canRestoreRecord(record) ? `<button class="item-btn" type="button" data-restore-record="${escapeHtml(record.id)}">恢复发布</button>` : ""}
      ${canDeleteRecord(record) ? `<button class="item-btn delete" type="button" data-delete-record="${escapeHtml(record.id)}">删除</button>` : ""}
      ${canManageFeedback ? `<button class="item-btn" type="button" data-feedback-record="${escapeHtml(record.id)}">反馈明细</button><button class="item-btn" type="button" data-remind-record="${escapeHtml(record.id)}">催办未读</button><button class="item-btn" type="button" data-export-record="${escapeHtml(record.id)}">导出反馈</button>` : ""}
    </div></div>` : "";
    return `<article class="card" data-record-id="${escapeHtml(record.id)}" style="--category-color:${categoryColor(record)}">
      <div class="card-row"><h2 class="title"><span class="title-text">${highlight(record.title, term)}</span>${priorityTag(record)}${titleMeta(record)}</h2>${menu}</div>
      <div class="card-row secondary split"><div class="secondary-main"><span class="inline-status-tags">${statusTags(record)}</span>${recordMetaLine(record)}</div><button class="link-btn" type="button" data-toggle-panel>展开原文</button></div>
      ${metricsLine}
      <div class="original-panel" hidden><div class="original">${highlight(record.original, term)}</div><div class="read-note" hidden></div><div class="attachment-slot">${renderAttachments(record, "record")}</div></div>
    </article>`;
  }).join("");
  $("#empty").hidden = !!filtered.length;
  renderPager(filtered.length);
}

function refreshRecordCard(article, record) {
  state.receipts = receiptService.list();
  const tags = article.querySelector(".inline-status-tags");
  if (tags) tags.innerHTML = statusTags(record);
  const metricsNode = article.querySelector(".record-metrics");
  if (metricsNode) {
    const metrics = recordMetrics(record);
    metricsNode.textContent = `接收 ${metrics.total} · 已读 ${metrics.read} · 未读 ${metrics.unread} · 超期 ${metrics.overdue}`;
  }
  if (!state.deferFilterRecordIds.has(record.id) && !statusPass(record)) renderRecords();
}

function deferUnreadReclassify(recordId) {
  if (state.statusFilter !== "未读") return false;
  state.deferFilterRecordIds.add(recordId);
  const existingTimer = state.deferFilterTimers.get(recordId);
  if (existingTimer) clearTimeout(existingTimer);
  const timer = setTimeout(() => {
    state.deferFilterRecordIds.delete(recordId);
    state.deferFilterTimers.delete(recordId);
    if (state.statusFilter === "未读") renderRecords();
  }, 5 * 60 * 1000);
  state.deferFilterTimers.set(recordId, timer);
  return true;
}

function clearDeferredReclassify(recordId) {
  const timer = state.deferFilterTimers.get(recordId);
  if (timer) clearTimeout(timer);
  state.deferFilterTimers.delete(recordId);
  state.deferFilterRecordIds.delete(recordId);
}

function clearAllDeferredReclassify() {
  state.deferFilterTimers.forEach(timer => clearTimeout(timer));
  state.deferFilterTimers.clear();
  state.deferFilterRecordIds.clear();
}

function renderStats() {
  const teams = ["全部", ...Array.from(new Set(normalizePeople(state.infoPeople || []).map(person => person.team).filter(Boolean)))];
  if (!teams.includes(state.statsTeam)) state.statsTeam = "全部";
  const options = statsOptions();
  const data = statsService.filtered(state.records, state.receipts, options);
  const percent = value => `${Number(value || 0)}%`;
  const num = value => `<span class="stats-num">${escapeHtml(value)}</span>`;
  const risk = value => `<span class="stats-num ${Number(value) ? "stats-bad" : ""}">${escapeHtml(value)}</span>`;
  const riskRate = value => `<span class="stats-num ${Number(value) ? "stats-bad" : ""}">${percent(value)}</span>`;
  const rate = value => `<span class="stats-num ${Number(value) >= 90 ? "stats-good" : ""}">${percent(value)}</span>`;
  const teamRow = row => `<div class="stats-table-row stats-team-row"><span>${escapeHtml(row.team)}</span>${num(row.peopleCount)}${num(row.total)}${num(row.read)}${risk(row.totalUnread)}${num(row.unread)}${risk(row.overdueUnread)}${risk(row.overdueRead)}${rate(row.readRate)}${riskRate(row.overdueRate)}</div>`;
  const personRow = row => `<div class="stats-table-row stats-person-row"><span>${escapeHtml(row.name)}</span><span>${escapeHtml(row.team)}</span>${num(row.total)}${num(row.read)}${risk(row.totalUnread)}${num(row.unread)}${risk(row.overdueUnread)}${risk(row.overdueRead)}${rate(row.readRate)}${riskRate(row.overdueRate)}</div>`;
  $("#statsPanel").innerHTML = `<div class="module-head">
    <div><h1>统计分析</h1><p>按阅读回执统计个人和班组已读、未读、超期情况，用于考核核对。</p></div>
    <div class="stats-actions"><button id="exportStatsExcelBtn" class="btn" type="button">导出 Excel</button><button id="exportStatsCsvBtn" class="btn secondary" type="button">导出 CSV</button></div>
  </div>
  <section class="metric-grid">
    <div class="metric"><span>发布数</span><strong>${data.overview.publishCount}</strong></div>
    <div class="metric"><span>接收人次</span><strong>${data.overview.total}</strong></div>
    <div class="metric"><span>已读人次</span><strong>${data.overview.read + data.overview.overdueRead}</strong></div>
    <div class="metric"><span>整体已读率</span><strong>${percent(data.overview.readRate)}</strong></div>
    <div class="metric"><span>未读</span><strong>${data.overview.unread}</strong></div>
    <div class="metric warn"><span>超期未读</span><strong>${data.overview.overdueUnread}</strong></div>
    <div class="metric warn"><span>超期已读</span><strong>${data.overview.overdueRead}</strong></div>
    <div class="metric warn"><span>超期率</span><strong>${percent(data.overview.overdueRate)}</strong></div>
  </section>
  <section class="data-panel setting-list"><div class="stats-toolbar"><input id="statsSearch" class="search" type="search" placeholder="搜索姓名、班组、工号" value="${escapeHtml(state.statsSearch)}"><label class="select-pill">班组<select id="statsTeamSelect">${teams.map(team => `<option value="${escapeHtml(team)}" ${team === state.statsTeam ? "selected" : ""}>${escapeHtml(team)}</option>`).join("")}</select></label><label class="select-pill stats-date">开始<input id="statsStartDate" type="date" value="${escapeHtml(state.statsStartDate)}"></label><label class="select-pill stats-date">结束<input id="statsEndDate" type="date" value="${escapeHtml(state.statsEndDate)}"></label><button id="clearStatsDatesBtn" class="btn secondary" type="button">清除日期</button></div><div class="status-line">${escapeHtml(statsFilterText(options))} · 当前班组 ${data.teams.length} 个 · 当前个人 ${data.people.length} 人</div></section>
  <section class="stats-layout">
    <div class="data-panel"><div class="stats-section-title">班组统计</div><div class="stats-table"><div class="stats-table-row stats-team-row head"><span>班组</span><span class="stats-num">人数</span><span class="stats-num">应读</span><span class="stats-num">已读</span><span class="stats-num">总未读</span><span class="stats-num">未读</span><span class="stats-num">超期未读</span><span class="stats-num">超期已读</span><span class="stats-num">已读率</span><span class="stats-num">超期率</span></div>${data.teams.map(teamRow).join("") || '<div class="status-line" style="padding:12px">暂无班组统计。</div>'}</div></div>
    <div class="data-panel"><div class="stats-section-title">个人统计</div><div class="stats-table"><div class="stats-table-row stats-person-row head"><span>姓名</span><span>班组</span><span class="stats-num">应读</span><span class="stats-num">已读</span><span class="stats-num">总未读</span><span class="stats-num">未读</span><span class="stats-num">超期未读</span><span class="stats-num">超期已读</span><span class="stats-num">已读率</span><span class="stats-num">超期率</span></div>${data.people.map(personRow).join("") || '<div class="status-line" style="padding:12px">暂无个人统计。</div>'}</div></div>
  </section>`;
}

function renderStatsAndRestoreSearchFocus(selectionStart, selectionEnd) {
  renderStats();
  const input = $("#statsSearch");
  if (!input) return;
  input.focus({ preventScroll: true });
  const end = input.value.length;
  const startPos = Math.min(selectionStart ?? end, end);
  const endPos = Math.min(selectionEnd ?? startPos, end);
  if (typeof input.setSelectionRange === "function") {
    input.setSelectionRange(startPos, endPos);
  }
}

function scheduleStatsSearchRender(input) {
  const selectionStart = input.selectionStart;
  const selectionEnd = input.selectionEnd;
  if (state.statsSearchTimer) clearTimeout(state.statsSearchTimer);
  state.statsSearchTimer = setTimeout(() => {
    state.statsSearchTimer = null;
    renderStatsAndRestoreSearchFocus(selectionStart, selectionEnd);
  }, 300);
}

function scheduleMaintenanceFlightSearchRender() {
  clearTimeout(state.maintenanceFlightSearchTimer);
  const userId = state.user.id;
  const search = state.maintenanceFlightSearch;
  const current = () => state.user?.id === userId && state.activePage === "maintenancePage"
    && state.maintenanceTab === "dispatch" && !state.maintenanceFlightSearchComposing
    && state.maintenanceFlightSearch === search;
  state.maintenanceFlightSearchTimer = setTimeout(async () => {
    state.maintenanceFlightSearchTimer = null;
    if (!current()) return;
    try {
      await refreshMaintenance();
    } catch (error) {
      if (current()) alert(`搜索失败：${error.message}`);
    }
  }, 300);
}

const scopeLabels={self:"本人",administrative_team:"本行政班组",personnel_group:"所属人员分组",department:"所属部门",specified_teams:"指定行政班组",specified_groups:"指定人员分组",all:"全部数据"};

function checkedGroup(name, options, selected = []) {
  const set = new Set(selected);
  return `<div class="check-grid">${options.map(([value, label]) => `<label class="check-option"><input type="checkbox" name="${name}" value="${escapeHtml(value)}" ${set.has(value) ? "checked" : ""}><span>${escapeHtml(label)}</span></label>`).join("")}</div>`;
}

function selectedChecks(name) {
  return $$(`input[name="${name}"]:checked`).map(input => input.value);
}

function personnelFunctionCategories() {
  const configured = state.settings?.personnelFunctionCategories;
  return Array.isArray(configured) && configured.length ? configured : defaultPersonnelFunctionCategories;
}

function functionCategoryOptions(selected = "维修") {
  return personnelFunctionCategories().map(value => `<option value="${escapeHtml(value)}" ${value === selected ? "selected" : ""}>${escapeHtml(value)}</option>`).join("");
}

function filteredUserAccounts() {
  const query = (state.userSearch || "").trim().toLowerCase();
  return (state.users || []).filter(user => {
    const matchesRole = state.userRoleFilter === "全部" || (user.rbacRoles || []).some(role => role.code === state.userRoleFilter);
    const matchesSearch = !query || [user.name, user.employeeNo].some(value => String(value ?? "").toLowerCase().includes(query));
    return matchesRole && matchesSearch;
  });
}

function canBatchUserAccounts() {
  return hasRbac("accounts.update") && (hasRbac("accounts.roles.assign") || hasRbac("accounts.scopes.assign"));
}

function isSelectableUserAccount(user) {
  return user.id !== SUPER_ACCOUNT_ID && !user.personDeleted;
}

function renderUserAccountRows(rows, canBatch) {
  const selectable = canBatch ? rows.filter(isSelectableUserAccount) : [];
  const allChecked = selectable.length > 0 && selectable.every(user => state.selectedUserIds.has(user.id));
  return `<div class="user-row admin-user-row head"><span>${canBatch?`<input id="userSelectAll" type="checkbox" aria-label="全选当前筛选账号" ${allChecked?"checked":""} ${selectable.length?"":"disabled"}>`:""}</span><span>账号</span><span>人员</span><span>部门/班组</span><span>RBAC 角色</span><span>数据范围</span><span>状态</span><span>首次改密</span><span>操作</span></div>${rows.map(user => {
      const locked = user.id === SUPER_ACCOUNT_ID;
      const roles = (user.rbacRoles || []).map(role => role.name || role.code).join("、") || "未配置";
      const scopes = (user.dataScopes || []).map(scope => `${scopeModuleLabels[scope.module] || ""}：${scopeLabels[scope.scopeType]}${scope.scopeId ? " · "+(state.organizations.find(o=>o.id===scope.scopeId)?.name || "未配置组织") : ""}`).join("；") || "未配置";
      const actions = user.personDeleted ? '<span class="status-line">人员已删除 · 账户停用（保留历史）</span>' : locked ? '<span class="status-line">唯一超级账号（仅本人可改密码）</span>' : `<button class="link-btn" type="button" data-view-perms="${escapeHtml(user.id)}" data-view-perms-name="${escapeHtml(user.username)}">查看权限</button><button class="link-btn" type="button" data-edit-user="${escapeHtml(user.id)}">编辑</button><button class="link-btn" type="button" data-reset-user="${escapeHtml(user.id)}">重置密码</button><button class="link-btn danger-text" type="button" data-delete-user="${escapeHtml(user.id)}">停用</button>`;
      return `<div class="user-row admin-user-row"><span>${canBatch?`<input type="checkbox" data-user-select="${escapeHtml(user.id)}" aria-label="选择 ${escapeHtml(user.name)}" ${locked||user.personDeleted?"disabled":""} ${state.selectedUserIds.has(user.id)?"checked":""}>`:""}</span><span>${escapeHtml(user.username)}</span><span>${escapeHtml(user.name)}<small>${escapeHtml(user.employeeNo || "")}</small></span><span>${escapeHtml(user.department || "未设置")}<small>${escapeHtml(user.team || "未设置")}</small></span><span>${escapeHtml(roles)}</span><span>${escapeHtml(scopes)}</span><span>${escapeHtml(statusLabels[user.status] || user.status)}</span><span>${user.mustChangePassword ? "是" : "否"}</span><span class="user-actions">${actions}</span></div>`;
    }).join("") || '<div class="status-line">当前筛选下暂无账号。</div>'}`;
}

function refreshUserAccountRows() {
  const table = $("#userAccountTable");
  if (!table) return;
  const rows = filteredUserAccounts();
  table.innerHTML = renderUserAccountRows(rows, canBatchUserAccounts());
  table.scrollTop = 0;
  $("#userFilteredCount").textContent = rows.length;
  syncUserSelectionUi();
}

function renderUserManagement() {
  const roleFilterOptions = [["全部", "全部角色"], ...(state.rbacCatalog.roles || []).map(role => [role.code, role.name])];
  const rows = filteredUserAccounts();
  const canBatch = canBatchUserAccounts();
  const eligible = new Set(canBatch ? state.users.filter(isSelectableUserAccount).map(user => user.id) : []);
  state.selectedUserIds = new Set([...state.selectedUserIds].filter(id => eligible.has(id)));
  const selectedCount = state.selectedUserIds.size;
  const hiddenCount = selectedCount - rows.filter(user => state.selectedUserIds.has(user.id)).length;
  const canImport = hasRbac("accounts.bulk_open");
  const createButton = hasRbac("accounts.create") ? '<button id="openUserCreateBtn" class="btn secondary" type="button">新增账号</button>' : "";
  return `<div class="data-panel setting-list user-admin-card">
    ${canImport ? `<div class="import-box user-account-import">
      <div class="user-account-import-controls">
        <span class="user-account-import-title">批量开通</span>
        <label class="btn secondary user-account-file-picker"><input id="userImportFile" type="file" accept=".xlsx,.xls,.csv" aria-label="选择批量开通账户文件">选择文件</label>
        <span id="userImportFilename" class="status-line" aria-live="polite"></span>
        <button id="userImportBtn" class="btn secondary" type="button">校验并开通</button>
        ${createButton}
      </div>
      <div id="userImportResult" class="status-line" role="status"></div>
    </div>` : createButton ? `<div class="user-account-create">${createButton}</div>` : ""}
    <div class="user-batch-toolbar">
      <div class="user-toolbar-controls">
        <select id="userRoleFilter" aria-label="角色筛选">${roleFilterOptions.map(([value, label]) => `<option value="${escapeHtml(value)}" ${state.userRoleFilter === value ? "selected" : ""}>${escapeHtml(label)}</option>`).join("")}</select>
        <input id="userSearch" class="search" type="search" placeholder="搜索姓名或工号" aria-label="搜索姓名或工号" value="${escapeHtml(state.userSearch || "")}">
        ${canBatch ? `<button id="openUserBatchBtn" class="btn" type="button" ${selectedCount?"":"disabled"}>批量设置</button>` : ""}
      </div>
      <span class="status-line">共 ${state.users.length} 个账号 · 当前筛选 <span id="userFilteredCount">${rows.length}</span> 个 · <span id="userBatchCount">已选 ${selectedCount} 个${hiddenCount ? `（${hiddenCount} 个在筛选外）` : ""}</span></span>
    </div>
    <div id="userAccountTable" class="user-table admin-user-table">${renderUserAccountRows(rows, canBatch)}</div></div>`;
}

// B7-5 菜单预览：根据当前选中的角色实时计算可见页面
function updateUserMenuPreview() {
  const selected = new Set([...$$("input[name=userBaseRole]:checked"), ...$$("input[name=userRbacRoles]:checked")].map(i => i.value));
  const rolePerms = new Set();
  for (const role of state.rbacCatalog?.roles || []) if (selected.has(role.code)) for (const p of role.permissions || []) rolePerms.add(p);
  const nav = visibleNavigationFromPermissions(rolePerms);
  const el = $("#userMenuPreview");
  if (el) el.innerHTML = nav.length ? nav.map(page => `<span class="perm-role">✓ ${pageLabels[page] || page}</span>`).join(" ") : '<span class="perm-warning">暂无可见页面（请先选择角色）</span>';
}
function visibleNavigationFromPermissions(perms) {
  const NAV = [
    { id: "infoPage", label: "信息传达", anyOf: ["info.read"] },
    { id: "maintenancePage", label: "维修管控", anyOf: ["maintenance.view","maintenance.execute.view","maintenance.dispatch.view","maintenance.review.view","maintenance.stats.manage.view"] },
    { id: "fixedPage", label: "固化项目", anyOf: ["fixed.read"] },
    { id: "personnelPage", label: "人员与能力", anyOf: ["capability.overview.view","personnel.list.view"] },
    { id: "hoursPage", label: "绩效管理", anyOf: ["performance.view"] },
    { id: "attendancePage", label: "考勤管理", anyOf: ["attendance.read"] },
    { id: "settingsPage", label: "系统设置", anyOf: ["accounts.read","roles.read","settings.manage","audit.read"] }
  ];
  return NAV.filter(n => [...n.anyOf].some(p => perms.has(p))).map(n => n.label);
}
const pageLabels = { infoPage: "信息传达", maintenancePage: "维修管控", fixedPage: "固化项目", personnelPage: "人员与能力", hoursPage: "绩效管理", attendancePage: "考勤管理", settingsPage: "系统设置", homePage: "首页" };

function openUserDialog(user = null) {
  const isEdit = !!user;
  if (user?.id === SUPER_ACCOUNT_ID || user?.personDeleted) return;
  const directoryPersonnel = [...state.personnelDirectory];
  if(user && !directoryPersonnel.some(p=>p.personId===user.personId))directoryPersonnel.push({id:user.personId,personId:user.personId,employeeNo:user.employeeNo,name:user.name,department:user.department,team:user.team,accountId:user.id,accountStatus:user.status});
  const selectedRoleCodes = (user?.rbacRoles || []).map(role => role.code || role);
  const assignableRoles = (state.rbacCatalog.roles || []).filter(role => role.code !== "system_admin");
  const baseRoles = assignableRoles.filter(role => ["worker","dispatcher","team_leader","manager"].includes(role.code));
  const nonroutinePermissionSets = assignableRoles.filter(role => ["addon_nonroutine_reviewer", "addon_nonroutine_review_finalizer"].includes(role.code));
  const supplementalRoles = assignableRoles.filter(role => !baseRoles.includes(role) && !nonroutinePermissionSets.includes(role));
  const selectedScopeTypes = (user?.dataScopes || []).map(scope => scope.scopeType);
  $("#userDialogBody").innerHTML = `<div class="dialog-head"><h2>${isEdit ? "编辑账号" : "新增账号"}</h2><button class="icon-btn" data-close="userDialog" type="button">×</button></div><form id="userForm" class="entry-grid">
    <input id="userId" type="hidden" value="${escapeHtml(user?.id || "")}">
    <label>关联人员 *<select id="userPersonId" required ${isEdit ? "disabled" : ""}><option value="">请选择人员</option>${directoryPersonnel.map(person => {
      const linked = !!person.accountId && person.accountId !== user?.id;
      const personId = person.personId || person.id;
      const label = `${person.employeeNo} · ${person.name} · ${person.department || "未设置"} / ${person.team || person.administrativeTeamName || "未设置"}${linked ? " · 已关联账号，无法注册" : ""}`;
      return `<option value="${escapeHtml(personId)}" ${user?.personId === personId ? "selected" : ""} ${linked ? "disabled" : ""}>${escapeHtml(label)}</option>`;
    }).join("")}</select><small id="userPersonAvailability" class="status-line" aria-live="polite">${isEdit ? "关联人员不可修改" : "请先选择关联人员"}</small></label>
    <label>登录账号<input id="userUsername" value="${escapeHtml(user?.username || "")}" ${isEdit ? "disabled" : ""} required><small id="userUsernameAvailability" class="status-line" aria-live="polite">${isEdit ? "登录账号不可修改" : "选择人员后将自动带入工号"}</small></label>
    ${isEdit ? "" : '<label>初始密码<input id="userPassword" type="password" minlength="6" required></label>'}
    <label>状态<select id="userStatus"><option value="active">启用</option><option value="disabled">停用</option></select></label>
    <label class="login-check"><input id="userMustChangePassword" type="checkbox" ${!isEdit || user?.mustChangePassword ? "checked" : ""}>下次登录必须修改密码</label>
    <div class="user-dialog-tabs settings-tabs">
      <button type="button" class="chip active" data-user-tab="operation">操作权限</button>
      <button type="button" class="chip" data-user-tab="data">数据权限</button>
      <button type="button" class="chip" data-user-tab="menu">菜单预览</button>
    </div>
    <div data-user-panel="operation">
      <div><span class="status-line">基础角色（独立可选）</span><div class="check-grid">${baseRoles.map(role => `<label class="check-option"><input type="radio" name="userBaseRole" value="${escapeHtml(role.code)}" ${selectedRoleCodes.includes(role.code) ? "checked" : ""}><span>${escapeHtml(role.name)}</span></label>`).join("")}</div></div>
      ${nonroutinePermissionSets.length ? `<fieldset><legend>非例行业务权限</legend>${checkedGroup("userRbacRoles", nonroutinePermissionSets.map(role => [role.code, role.name]), selectedRoleCodes)}</fieldset>` : ""}
      <div><span class="status-line">附加角色（按需多选）</span>${checkedGroup("userRbacRoles", supplementalRoles.map(role => [role.code, role.name]), selectedRoleCodes)}</div>
    </div>
    <div data-user-panel="data" hidden>${renderModuleScopes(user?.dataScopes || [])}</div>
    <div data-user-panel="menu" hidden>
      <div class="data-panel"><strong>菜单可见性预览</strong><p>根据所选角色的权限自动推导，不可直接编辑。</p><div id="userMenuPreview" class="status-line">选择角色后自动更新。</div></div>
    </div>
    <div class="form-actions"><button class="btn secondary" type="button" data-close="userDialog">取消</button><button id="userSaveBtn" class="btn" type="submit" ${isEdit ? "" : "disabled"}>保存</button></div>
  </form>`;
  $("#userStatus").value = user?.status || "active";
  clearTimeout(state.userAvailabilityTimer);
  state.userAvailabilitySequence += 1;
  state.userAvailability = { checking: false, available: isEdit };
  $("#userDialog").showModal();
  // B7-5 三页签切换
  $$("#userDialogBody [data-user-tab]").forEach(btn => btn.addEventListener("click", () => {
    $$("#userDialogBody [data-user-tab]").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    $$("#userDialogBody [data-user-panel]").forEach(p => p.hidden = p.dataset.userPanel !== btn.dataset.userTab);
    if (btn.dataset.userTab === "menu") updateUserMenuPreview();
  }));
}

function setUserAvailabilityUi({ checking = false, available = false, usernameMessage = "", personMessage = "" } = {}) {
  state.userAvailability = { checking, available };
  const usernameStatus = $("#userUsernameAvailability");
  const personStatus = $("#userPersonAvailability");
  const save = $("#userSaveBtn");
  if (usernameStatus) {
    usernameStatus.textContent = usernameMessage;
    usernameStatus.className = `status-line account-availability ${checking ? "checking" : available ? "ok" : "error"}`;
  }
  if (personStatus && personMessage) {
    personStatus.textContent = personMessage;
    personStatus.className = `status-line account-availability ${checking ? "checking" : available ? "ok" : "error"}`;
  }
  if (save && !$("#userId")?.value) save.disabled = checking || !available;
}

async function checkUserAvailability() {
  if ($("#userId")?.value) return true;
  const personId = $("#userPersonId")?.value || "";
  const username = $("#userUsername")?.value.trim() || "";
  if (!personId) {
    setUserAvailabilityUi({ usernameMessage: "请先选择关联人员", personMessage: "请选择关联人员" });
    return false;
  }
  if (!username) {
    setUserAvailabilityUi({ usernameMessage: "登录账号不能为空", personMessage: "该人员可用" });
    return false;
  }
  const sequence = ++state.userAvailabilitySequence;
  setUserAvailabilityUi({ checking: true, usernameMessage: "正在检查账号状态", personMessage: "正在检查人员关联状态" });
  try {
    const result = await userService.availability(personId, username);
    if (sequence !== state.userAvailabilitySequence || !$("#userForm")) return false;
    const personMessage = result.personAvailable ? "该人员可注册" : (result.message || "该人员已关联登录账号，无法重复注册");
    const usernameMessage = result.usernameAvailable ? "登录账号可用" : (result.message || "登录账号已存在，无法注册");
    setUserAvailabilityUi({ available: !!result.available, usernameMessage, personMessage });
    return !!result.available;
  } catch (error) {
    if (sequence !== state.userAvailabilitySequence || !$("#userForm")) return false;
    setUserAvailabilityUi({ usernameMessage: error.message || "账号状态检查失败", personMessage: error.status === 404 ? "该人员不在可管理范围内" : "无法确认人员状态" });
    return false;
  }
}

function scheduleUserAvailabilityCheck() {
  clearTimeout(state.userAvailabilityTimer);
  state.userAvailabilitySequence += 1;
  setUserAvailabilityUi({ checking: true, usernameMessage: "正在检查账号状态", personMessage: "正在检查人员关联状态" });
  state.userAvailabilityTimer = setTimeout(() => checkUserAvailability(), 300);
}

function syncUserPersonSelection() {
  const personId = $("#userPersonId")?.value || "";
  const person = state.personnelDirectory.find(item => (item.personId || item.id) === personId);
  const username = $("#userUsername");
  if (username) username.value = person?.employeeNo || "";
  clearTimeout(state.userAvailabilityTimer);
  if (!personId) {
    state.userAvailabilitySequence += 1;
    setUserAvailabilityUi({ usernameMessage: "选择人员后将自动带入工号", personMessage: "请先选择关联人员" });
    return;
  }
  checkUserAvailability();
}

function userPayloadFromForm() {
  return {
    username: $("#userUsername")?.value.trim(),
    personId: $("#userPersonId")?.value || "",
    password: $("#userPassword")?.value || undefined,
    status: $("#userStatus").value,
    mustChangePassword: $("#userMustChangePassword")?.checked === true,
    roles: [...selectedChecks("userBaseRole"), ...selectedChecks("userRbacRoles")],
    scopes: readModuleScopes()
  };
}

function syncUserSelectionUi() {
  const selectedCount = state.selectedUserIds.size;
  const boxes = $$("[data-user-select]:not(:disabled)");
  const visibleSelected = boxes.filter(box => box.checked).length;
  const hiddenCount = selectedCount - visibleSelected;
  const count = $("#userBatchCount");
  if (count) count.textContent = `已选 ${selectedCount} 个${hiddenCount ? `（${hiddenCount} 个在筛选外）` : ""}`;
  const button = $("#openUserBatchBtn");
  if (button) button.disabled = !selectedCount;
  const all = $("#userSelectAll");
  if (all) {
    all.checked = boxes.length > 0 && visibleSelected === boxes.length;
    all.indeterminate = visibleSelected > 0 && !all.checked;
  }
}

function settingsTabOptions() {
  return [
    ["accounts", "登录账户管理", hasRbac("accounts.read")],
    ["roles", "角色与权限", hasRbac("roles.read")],
    ["general", "通用设置", hasRbac("settings.manage")],
    ["audit", "审计", hasRbac("audit.read")]
  ].filter(([, , visible]) => visible);
}

function personnelTabOptions() {
  return [
    ["list", "人员列表", hasRbac("personnel.list.view")],
    ["imports", "导入中心", hasRbac("personnel.import.view")],
    ["quality", "数据质量", hasRbac("personnel.quality.view")],
    ["changes", "变更记录", hasRbac("personnel.audit.view")],
    ["settings", "后台设置", hasRbac("personnel.qualification.manage") || hasRbac("personnel.organization.manage")]
  ].filter(([, , visible]) => visible);
}

function qualificationActions(kind, recordId) {
  return hasRbac("personnel.qualification.manage") ? `<span class="actions"><button class="link-btn" type="button" data-edit-qualification="${kind}:${escapeHtml(recordId)}">修改</button><button class="link-btn danger-text" type="button" data-void-qualification="${kind}:${escapeHtml(recordId)}">作废</button></span>` : "";
}

async function refreshPersonnel({ keepDetail = false } = {}) {
  if (!hasRbac("personnel.list.view")) return;
  const actor = state.user.id;
  const result = await personnelService.list({
    q: state.personnelSearch,
    ...state.personnelFilters,
    page: state.personnelPage,
    pageSize: state.personnelPageSize,
    sort: state.personnelSort,
    order: state.personnelOrder
  });
  if (state.user?.id !== actor) return;
  state.personnel = result.items;
  state.personnelMeta = result;
  if (!keepDetail) { state.activePersonnelDetail = null; state.expandedAuthorizationCategory = ""; }
}

function invalidatePersonnelSearch() {
  clearTimeout(state.personnelSearchTimer);
  state.personnelSearchTimer = null;
  state.personnelSearchSequence = Number(state.personnelSearchSequence || 0) + 1;
  const status = $("#personnelSearchStatus"), results = $("#personnelResults");
  if (status) status.textContent = "";
  if (results) results.removeAttribute("aria-busy");
}

function schedulePersonnelSearch(delay = 350) {
  clearTimeout(state.personnelSearchTimer);
  if (state.personnelSearchComposing) return;
  state.personnelSearchTimer = setTimeout(runPersonnelSearch, delay);
}

async function runPersonnelSearch() {
  clearTimeout(state.personnelSearchTimer);
  state.personnelSearchTimer = null;
  const sequence = Number(state.personnelSearchSequence || 0) + 1;
  state.personnelSearchSequence = sequence;
  state.personnelPage = 1;
  const status = $("#personnelSearchStatus"), results = $("#personnelResults");
  if (status) status.textContent = "正在搜索…";
  if (results) results.setAttribute("aria-busy", "true");
  try {
    const result = await personnelService.list({ q: state.personnelSearch, ...state.personnelFilters, page: 1, pageSize: state.personnelPageSize, sort: state.personnelSort, order: state.personnelOrder });
    if (sequence !== state.personnelSearchSequence) return;
    state.personnel = result.items;
    state.personnelMeta = result;
    state.activePersonnelDetail = null;
    state.expandedAuthorizationCategory = "";
    resetPersonnelQualifications();
    renderPersonnelSearchResults();
    const currentStatus = $("#personnelSearchStatus");
    if (currentStatus) currentStatus.textContent = "";
  } catch (error) {
    if (sequence !== state.personnelSearchSequence) return;
    const currentStatus = $("#personnelSearchStatus");
    if (currentStatus) currentStatus.textContent = `搜索失败：${error.message}`;
  } finally {
    if (sequence === state.personnelSearchSequence) $("#personnelResults")?.removeAttribute("aria-busy");
  }
}

function personnelDeleteButton(person) {
  return state.user.id === SUPER_ACCOUNT_ID && person.employeeNo !== SUPER_ACCOUNT_ID
    ? `<button class="link-btn danger-text" type="button" data-delete-personnel="${escapeHtml(person.id)}">删除人员</button>` : "";
}

function personnelDeletionBlockers(blockers) {
  return blockers.length ? `<div class="personnel-delete-blockers"><strong>请先处理以下维修派工</strong><ul>${blockers.map(task => `<li>${escapeHtml(task.date || "")} · ${escapeHtml(task.flightNo || task.flightId)} · ${escapeHtml(task.taskName)} · ${escapeHtml(task.role)} · ${escapeHtml(task.status)}<small>任务编号：${escapeHtml(task.ownerId)}</small></li>`).join("")}</ul></div>` : "";
}

async function openPersonnelDeletionDialog(id) {
  if (state.user.id !== SUPER_ACCOUNT_ID) return;
  const impact = await apiRequest(`/personnel/${encodeURIComponent(id)}/deletion-preview`);
  $("#personnelDeleteDialogBody").innerHTML = `<div class="dialog-head"><h2>删除人员</h2><button class="icon-btn" type="button" data-close="personnelDeleteDialog" aria-label="关闭">×</button></div>
    <p><strong>${escapeHtml(impact.person.name)}</strong> · 工号 ${escapeHtml(impact.person.employeeNo)}</p>
    <p>关联账户：${impact.accounts.map(account => escapeHtml(account.username)).join("、") || "未开通账户"}</p>
    <p>保留资质记录（含已作废）：执照 ${impact.counts.licenses} 条、授权 ${impact.counts.authorizations} 条、培训 ${impact.counts.training} 条。</p>
    <p class="status-line">安全删除后，此人从正常人员列表和业务人员选择器移除，关联账户停用并立即退出登录。历史资质、信息回执和维修记录保留。工号继续占用，重新导入不会恢复，本页面不提供恢复操作。</p>
    <div id="personnelDeleteBlockers">${personnelDeletionBlockers(impact.blockers)}</div>
    ${impact.protectedIdentity ? '<p role="alert">唯一超级管理员不能删除自身人员记录。</p>' : ""}
    ${impact.alreadyDeleted ? '<p role="status">该人员已经删除，无需重复操作。</p>' : ""}
    <form id="personnelDeleteForm" class="entry-grid" data-person-id="${escapeHtml(id)}" data-employee-no="${escapeHtml(impact.person.employeeNo)}">
    <label>输入目标工号确认 *<input name="employeeNo" required inputmode="numeric" pattern="[0-9]{8}" maxlength="8" autocomplete="off"></label>
    <label>删除原因 *<textarea name="reason" required></textarea></label><p id="personnelDeleteError" role="alert"></p>
    <div class="form-actions"><button class="btn secondary" type="button" data-close="personnelDeleteDialog">取消</button><button class="btn danger" type="submit" ${impact.canDelete ? "" : "disabled"}>确认删除人员</button></div></form>`;
  $("#personnelDeleteDialog").showModal();
}

document.addEventListener("click", async event => {
  const button = event.target.closest("[data-delete-personnel]");
  if (!button) return;
  try { await openPersonnelDeletionDialog(button.dataset.deletePersonnel); }
  catch (error) { alert(error.message); }
});

document.addEventListener("submit", async event => {
  const form = event.target;
  if (form.id !== "personnelDeleteForm") return;
  event.preventDefault();
  if (state.user.id !== SUPER_ACCOUNT_ID) return;
  const fields = new FormData(form), employeeNo = String(fields.get("employeeNo") || "").trim(), reason = String(fields.get("reason") || "").trim();
  const errorBox = $("#personnelDeleteError"), button = form.querySelector('[type="submit"]');
  if (employeeNo !== form.dataset.employeeNo || !reason) { errorBox.textContent = "请正确输入目标工号，并填写删除原因。"; return; }
  button.disabled = true;
  try {
    await apiRequest(`/personnel/${encodeURIComponent(form.dataset.personId)}`, { method: "DELETE", body: { employeeNo, reason } });
    $("#personnelDeleteDialog").close();
    state.activePersonnelDetail = null;
    state.expandedAuthorizationCategory = "";
    state.personnelPage = 1;
    await renderAll();
  } catch (error) {
    errorBox.textContent = error.message;
    if (Array.isArray(error.blockers) && error.blockers.length) $("#personnelDeleteBlockers").innerHTML = personnelDeletionBlockers(error.blockers);
  } finally { button.disabled = false; }
});

function qualificationTabType(tab) { return ({ licenses: "license", authorizations: "authorization", training: "training" })[tab] || ""; }

function thirdPartyProjectName(item) {
  const company = String(item.thirdPartyCompany || "").trim(), name = String(item.projectName || "未命名项目").trim();
  if (!company || !name.startsWith(company)) return name;
  return name.slice(company.length).replace(/^[\s\-_—–:：·]+/, "") || name;
}

function thirdPartyCompanyTone(company = "") {
  return [...String(company)].reduce((sum, character) => sum + character.codePointAt(0), 0) % 6;
}

function renderQualificationItems(type, items, projectNameFor = item => item.projectName || "未命名项目") {
  if (!items.length) return '<div class="status-line personnel-qualification-empty">没有符合当前条件的记录。</div>';
  if (type === "authorization") return `<div class="personnel-qualification-table"><table><thead><tr><th>项目名称/项目代码</th><th>授权类型/单位</th><th>授权日期/有效期</th><th>状态</th><th>操作</th></tr></thead><tbody>${items.map(item => `<tr><td data-label="项目"><strong class="authorization-project-name">${escapeHtml(projectNameFor(item))}</strong><code class="authorization-project-code">${escapeHtml(item.projectCode)}</code></td><td data-label="类型/单位"><strong>${escapeHtml(item.authorizationType || "—")}</strong><small>${escapeHtml(item.authorizationUnit || "—")}</small></td><td data-label="日期/有效期">${escapeHtml(item.authorizedAt || "—")}<small>至 ${escapeHtml(item.authorizationExpiresAt || "未提供")}</small></td><td data-label="状态">${escapeHtml(item.authorizationStatus || "待核实")}</td><td data-label="操作">${qualificationActions("authorization", item.id)}</td></tr>`).join("")}</tbody></table></div>`;
  return `<div class="personnel-qualification-list personnel-flat-list">${items.map(item => type === "license" ? `<article class="setting-item"><b>${escapeHtml(item.licenseType || "未分类")}</b><span>${escapeHtml(item.licenseNo || "无号码")} · ${escapeHtml(item.isValid || "待核实")} · 有效期至 ${escapeHtml(item.expiresAt || "未提供")}</span>${qualificationActions("license", item.id)}</article>` : `<article class="setting-item"><b>${escapeHtml(item.courseName || "未命名课程")}</b><span>${escapeHtml(item.courseCode || "未编码")} · ${escapeHtml(item.completedAt || item.startedAt || "日期未提供")} · ${escapeHtml(item.qualificationStatus || item.trainingResult || "待核实")}</span>${qualificationActions("training", item.id)}</article>`).join("")}</div>`;
}

function renderThirdPartyAuthorizationGroups(items) {
  const grouped = new Map();
  items.forEach(item => { const company = String(item.thirdPartyCompany || "").trim() || "公司待配置"; if (!grouped.has(company)) grouped.set(company, []); grouped.get(company).push(item); });
  return `<div class="third-party-company-groups">${[...grouped.entries()].sort(([a],[b]) => a.localeCompare(b, "zh-Hans-CN")).map(([company, companyItems]) => {
    const expanded = state.expandedThirdPartyCompany === company;
    return `<section class="third-party-company company-tone-${thirdPartyCompanyTone(company)} ${expanded ? "expanded" : ""}"><button type="button" class="third-party-company-toggle" data-third-party-company-toggle="${escapeHtml(company)}" aria-expanded="${expanded}"><span>${expanded ? "▾" : "▸"} <b>${escapeHtml(company)}</b></span><strong>${companyItems.length}条</strong></button>${expanded ? `<div class="third-party-company-items">${renderQualificationItems("authorization", companyItems, thirdPartyProjectName)}</div>` : ""}</section>`;
  }).join("")}</div>`;
}

function renderAuthorizationCategoryPanel(detail) {
  const counts = detail.authorizationCategoryCounts || {}, qstate = state.personnelQualifications;
  return `<div class="authorization-accordion">${Object.entries(authorizationCategoryLabels).map(([key, label]) => {
    const count = Number(counts[key] || 0), expanded = state.expandedAuthorizationCategory === key;
    if (!expanded) return `<button type="button" class="authorization-category-row ${count ? "" : "empty"}" data-authorization-category-toggle="${key}" aria-expanded="false" ${count ? "" : "disabled"}><span><i>▸</i><strong>${label}</strong></span><b>${count}条</b></button>`;
    return `<section class="authorization-category-section"><button type="button" class="authorization-category-row expanded" data-authorization-category-toggle="${key}" aria-expanded="true"><span><i>▾</i><strong>${label}</strong></span><b>${count}条</b></button><div class="authorization-category-content"><form id="personnelQualificationSearchForm" class="personnel-qualification-tools"><input name="q" value="${escapeHtml(qstate.q || "")}" placeholder="搜索项目名称或项目代码"><select data-personnel-qualification-status><option value="">全部授权状态</option>${(qstate.facets?.statuses || []).map(value => `<option value="${escapeHtml(value)}" ${qstate.status === value ? "selected" : ""}>${escapeHtml(value)}</option>`).join("")}</select><button class="btn secondary" type="submit">搜索</button></form>${qstate.loading ? '<div class="status-line" role="status">正在读取全部明细…</div>' : qstate.error ? `<div role="alert">${escapeHtml(qstate.error)} <button class="link-btn" type="button" data-personnel-qualification-retry>重试</button></div>` : key === "third_party" ? renderThirdPartyAuthorizationGroups(qstate.items || []) : renderQualificationItems("authorization", qstate.items || [])}</div></section>`;
  }).join("")}</div>`;
}

function renderPersonnelDetail() {
  const detail = state.activePersonnelDetail;
  if (!detail?.person) return "";
  const person = detail.person, changes = detail.changes || [], tab = state.personnelDetailTab, type = qualificationTabType(tab), qstate = state.personnelQualifications;
  const counts = detail.qualificationCounts || { license: person.licenseCount || 0, authorization: person.authorizationCount || 0, training: person.trainingCount || 0 };
  const tabs = [["basic","基本资料"],["licenses",`执照（${counts.license}）`],["authorizations",`授权（${counts.authorization}）`],["training",`培训（${counts.training}）`],["changes",`变更记录（${changes.length}）`]];
  const englishLabel = detail.qualificationVisible ? (detail.englishLevels || []).join("、") || "未提供" : "无查看权限";
  const actualGradeLabel = person.actualGradeMasked ? "***" : (person.actualGrade || "未提供");
  let content = `<div class="personnel-detail-summary"><span><small>职位</small><b>${escapeHtml(person.position || "未设置")}</b>${personnelIdentityBadgeHtml(person)}</span><span><small>英语</small><b>${escapeHtml(englishLabel)}</b></span><span><small>在职状态</small><b>${escapeHtml(person.employmentStatus)}</b></span><span><small>教员</small><b>${person.isInstructor ? "是" : "否"}</b></span><span><small>实际岗级</small><b>${escapeHtml(actualGradeLabel)}</b></span></div>`;
  if (tab === "changes") content = `<div class="personnel-flat-list">${(state.activePersonnelOrgHistory || []).length ? `<div class="setting-item"><b>📋 组织归属变更</b>${(state.activePersonnelOrgHistory || []).map(h => `<div style="padding:2px 0"><small>${escapeHtml((h.changed_at || "").replace("T", " ").slice(0, 19))}</small> · ${escapeHtml(h.department_name || "—")} / ${escapeHtml(h.group_name || "—")} / ${escapeHtml(h.team_name || "—")}${h.change_reason ? ` · ${escapeHtml(h.change_reason)}` : ""}</div>`).join("")}</div>` : ""}${changes.map(item => `<div class="setting-item"><b>${escapeHtml(item.fieldLabel || item.fieldName || "人员资料")}</b><span>${escapeHtml(item.oldValue || "空")} → ${escapeHtml(item.newValue || "空")} · ${escapeHtml(item.operatorName || "系统")} · ${escapeHtml((item.createdAt || "").replace("T", " ").slice(0, 19))}</span></div>`).join("") || '<div class="status-line">暂无可查看的变更记录。</div>'}</div>`;
  if (tab === "authorizations") content = detail.qualificationVisible ? renderAuthorizationCategoryPanel(detail) : '<div class="status-line">当前账号没有查看授权明细的权限。</div>';
  if (type) {
    if (!detail.qualificationVisible) content = '<div class="status-line">当前账号没有查看执照、授权和培训明细的权限。</div>';
    else if (type !== "authorization") {
      const statusTool = "";
      const pages = Math.max(1, Math.ceil(Number(qstate.total || 0) / Number(qstate.pageSize || 20)));
      content = `<form id="personnelQualificationSearchForm" class="personnel-qualification-tools"><input name="q" value="${escapeHtml(qstate.q || "")}" placeholder="${type === "license" ? "搜索执照号码或类型" : "搜索课程名称或课程代码"}">${statusTool}<button class="btn secondary" type="submit">搜索</button></form>${qstate.loading ? '<div class="status-line" role="status">正在读取明细…</div>' : qstate.error ? `<div role="alert">${escapeHtml(qstate.error)} <button class="link-btn" type="button" data-personnel-qualification-retry>重试</button></div>` : renderQualificationItems(type, qstate.items || [])}<div class="personnel-pagination"><span>共 ${qstate.total || 0} 条 · 第 ${qstate.page || 1} / ${pages} 页</span><label>每页 <select data-personnel-qualification-page-size>${[20,50,100].map(value => `<option value="${value}" ${Number(qstate.pageSize) === value ? "selected" : ""}>${value}</option>`).join("")}</select></label><button class="btn secondary" type="button" data-personnel-qualification-page="${Number(qstate.page || 1)-1}" ${Number(qstate.page || 1)<=1 ? "disabled" : ""}>上一页</button><button class="btn secondary" type="button" data-personnel-qualification-page="${Number(qstate.page || 1)+1}" ${Number(qstate.page || 1)>=pages ? "disabled" : ""}>下一页</button></div>`;
    }
  }
  return `<section class="personnel-detail-panel"><div class="personnel-detail-head"><div><strong>${escapeHtml(person.name)}</strong><div class="status-line">工号 ${escapeHtml(person.employeeNo)} · ${escapeHtml(person.departmentName||"未分类")} · 人员分组 ${escapeHtml(person.personnelGroupName||"未分配")} · 行政班组 ${escapeHtml(person.administrativeTeamName||"无")} · 当前工作班组 ${escapeHtml(person.currentWorkingTeamName||"无")}</div></div><div class="actions">${(hasRbac("personnel.profile.update") || hasRbac("personnel.organization.manage") || hasRbac("personnel.lifecycle.manage")) ? `<button class="btn secondary" data-edit-personnel="${escapeHtml(person.id)}" type="button">修改资料</button>` : ""}${personnelDeleteButton(person)}<button class="link-btn" data-close-personnel-detail type="button">关闭</button></div></div><nav class="personnel-detail-tabs">${tabs.map(([key,label]) => `<button type="button" class="personnel-detail-tab ${tab === key ? "active" : ""}" data-personnel-detail-tab="${key}">${label}</button>`).join("")}</nav><div class="personnel-detail-content">${content}</div></section>`;
}

function renderPersonnelMaster() {
  const meta = state.personnelMeta || {};
  const facets = meta.facets || {};
  const departments = facets.departments || [];
  const teams = facets.homeTeams || [];
  return `<section class="personnel-master-grid">
    <div id="personnelMetrics" class="metric-grid">${renderPersonnelMetrics()}</div>
    <section class="data-panel personnel-list-panel"><div class="module-head"><div><strong>人员列表</strong><div class="status-line">工号是唯一业务识别源；其他模块只读取此处的人员资料。</div></div></div>
      <div class="personnel-filter-grid"><input id="personnelSearch" class="search" value="${escapeHtml(state.personnelSearch)}" placeholder="${hasRbac("personnel.qualification.view") ? "搜索工号、姓名、职位或授权项目" : "搜索工号、姓名或职位"}"><select data-personnel-filter="department"><option value="">全部部门</option>${departments.map(value => `<option ${state.personnelFilters.department === value ? "selected" : ""}>${escapeHtml(value)}</option>`).join("")}</select><select data-personnel-filter="homeTeam"><option value="">全部班组</option>${teams.map(value => `<option ${state.personnelFilters.homeTeam === value ? "selected" : ""}>${escapeHtml(value)}</option>`).join("")}</select><select data-personnel-filter="employmentStatus"><option value="">全部在职状态</option>${["在职","停职","离职"].map(value => `<option ${state.personnelFilters.employmentStatus === value ? "selected" : ""}>${value}</option>`).join("")}</select><select data-personnel-filter="accountStatus"><option value="">全部账户状态</option><option value="linked" ${state.personnelFilters.accountStatus === "linked" ? "selected" : ""}>已开通</option><option value="unlinked" ${state.personnelFilters.accountStatus === "unlinked" ? "selected" : ""}>未开通</option></select><button class="btn secondary" data-personnel-clear-filters type="button">清空筛选</button></div>
      <div id="personnelSearchStatus" class="status-line" role="status" aria-live="polite"></div>
      <div id="personnelResults" class="personnel-table">${renderPersonnelRows()}</div>
      <div id="personnelPagination" class="personnel-pagination">${renderPersonnelPagination()}</div>
    </section>
  </section>`;
}

function renderPersonnelMetrics() {
  const meta = state.personnelMeta || {}, facets = meta.facets || {};
  return `<div class="metric"><span>人员总数</span><strong>${facets.total ?? meta.total ?? 0}</strong></div><div class="metric"><span>在职人员</span><strong>${facets.active ?? 0}</strong></div><div class="metric"><span>已开通账户</span><strong>${facets.linked ?? 0}</strong></div><div class="metric"><span>未开通账户</span><strong>${Math.max(0, Number(facets.total || 0) - Number(facets.linked || 0))}</strong></div>`;
}

function renderPersonnelRows() {
  const rows = state.personnel || [];
  return `<div class="personnel-row head"><span>工号</span><span>姓名</span><span>正式组织/当前班组</span><span>职位</span><span>状态</span><span>执照/授权/培训</span><span>账户</span><span></span></div>${rows.map(person => `<div class="personnel-row"><span>${escapeHtml(person.employeeNo)}</span><span>${escapeHtml(person.name)}</span><span>${escapeHtml(person.departmentName||"待分类")} / ${escapeHtml(person.personnelGroupName||"未分配")}<small>行政：${escapeHtml(person.administrativeTeamName||"—")} · 当前：${escapeHtml(person.currentWorkingTeamName||"—")} · ${{complete:"完整",unclassified:"待分类",group_unassigned:"待分组",review_required:"待复核"}[person.organizationStatus]||"待复核"}</small></span><span>${escapeHtml(person.position || "未设置")}${personnelIdentityBadgeHtml(person)}</span><span>${escapeHtml(person.employmentStatus)}</span><span>${person.licenseCount ?? "—"} / ${person.authorizationCount ?? "—"} / ${person.trainingCount ?? "—"}</span><span>${person.hasAccount ? "已开通" : "未开通"}</span><span>${hasRbac("personnel.detail.view") ? `<button class="link-btn" type="button" data-personnel-detail="${escapeHtml(person.id)}">${state.activePersonnelDetail?.person?.id === person.id ? "收起" : "查看"}</button>` : ""}${personnelDeleteButton(person)}</span></div>${state.activePersonnelDetail?.person?.id === person.id ? renderPersonnelDetail() : ""}`).join("") || '<div class="status-line">暂无人员主数据，请先导入人员基本信息。</div>'}`;
}

function renderPersonnelPagination() {
  const meta = state.personnelMeta || {}, totalPages = Math.max(1, Math.ceil(Number(meta.total || 0) / state.personnelPageSize));
  return `<span>共 ${meta.total || 0} 人 · 第 ${meta.page || 1} / ${totalPages} 页</span><label>每页 <select id="personnelPageSize">${[20,50,100].map(value => `<option value="${value}" ${state.personnelPageSize === value ? "selected" : ""}>${value}</option>`).join("")}</select></label><button class="btn secondary" data-personnel-page="prev" ${state.personnelPage <= 1 ? "disabled" : ""}>上一页</button><button class="btn secondary" data-personnel-page="next" ${state.personnelPage >= totalPages ? "disabled" : ""}>下一页</button>`;
}

function renderPersonnelSearchResults() {
  const metrics = $("#personnelMetrics"), results = $("#personnelResults"), pagination = $("#personnelPagination");
  if (metrics) metrics.innerHTML = renderPersonnelMetrics();
  if (results) results.innerHTML = renderPersonnelRows();
  if (pagination) pagination.innerHTML = renderPersonnelPagination();
}

function renderPersonnelQuality() {
  const facets = state.personnelMeta?.facets || {};
  const summary = state.personnelImportMeta?.summary || {pending:0,errors:0};
  return `<section class="personnel-master-grid"><div class="metric-grid"><div class="metric"><span>工号异常</span><strong>0</strong></div><div class="metric"><span>待确认导入</span><strong>${summary.pending}</strong></div><div class="metric"><span>导入异常行</span><strong>${summary.errors}</strong></div><div class="metric"><span>未开通账户</span><strong>${Math.max(0, Number(facets.total || 0) - Number(facets.linked || 0))}</strong></div></div><section class="data-panel"><strong>数据质量规则</strong><div class="status-line">工号必须为8位数字且唯一；执照、授权和培训必须匹配已有人员；有异常的导入批次不会部分生效。</div></section></section>`;
}

function openPersonnelDialog(person) {
  if (!person || !(hasRbac("personnel.profile.update") || hasRbac("personnel.organization.manage") || hasRbac("personnel.lifecycle.manage"))) return;
  const protectedIdentity = false;
  const fields = [
    ["personName", "姓名", person.name, protectedIdentity],
    ["personPosition", "职位", person.position, false],
    ["personActualGrade", "实际岗级", person.actualGrade, false]
  ];
  $("#personnelDialogBody").innerHTML = `<div class="dialog-head"><h2>修改人员资料</h2><button class="icon-btn" data-close="personnelDialog" type="button">×</button></div><form id="personnelForm" class="entry-grid"><input id="personId" type="hidden" value="${escapeHtml(person.id)}"><label>员工工号<input value="${escapeHtml(person.employeeNo)}" disabled><small>工号是唯一识别源，创建后不可修改。</small></label>${fields.map(([id,label,value,disabled,type]) => `<label>${label}<input id="${id}" type="${type || "text"}" value="${escapeHtml(value ?? "")}" ${disabled ? "disabled" : ""}></label>`).join("")}<label class="login-check"><input id="personIsInstructor" type="checkbox" ${person.isInstructor ? "checked" : ""}>教员</label><label>在职状态<select id="personEmploymentStatus" ${protectedIdentity ? "disabled" : ""}>${["在职","停职","离职"].map(value => `<option ${person.employmentStatus === value ? "selected" : ""}>${value}</option>`).join("")}</select>${protectedIdentity ? "<small>唯一超级管理员的姓名和在职状态受保护。</small>" : ""}</label><label>修改原因<textarea id="personChangeReason" required placeholder="请说明人工修正原因"></textarea></label><div class="form-actions"><button class="btn secondary" data-close="personnelDialog" type="button">取消</button><button class="btn" type="submit">保存修改</button></div></form>`;
  const mapping={personName:"name",personPosition:"position",personActualGrade:"actualGrade",personIsInstructor:"isInstructor"};
  for(const [id,key] of Object.entries(mapping)){
    const input=$("#"+id);if(!input)continue;
    if((key === "actualGrade" && !hasRbac("personnel.actual_grade.manage")) || (key !== "actualGrade" && !hasRbac("personnel.profile.update")))input.closest("label")?.remove();
  }
  if(!hasRbac("personnel.lifecycle.manage"))$("#personEmploymentStatus")?.closest("label")?.remove();
  if(hasRbac("personnel.organization.manage")){
    $("#personnelForm").insertAdjacentHTML("afterbegin",organizationSelects("person",person));
  }
  $("#personnelDialog").showModal();
}

function personnelPayloadFromForm() {
 const payload={reason:$("#personChangeReason")?.value.trim()};
 const fields={personName:"name",personPosition:"position",personActualGrade:"actualGrade",personEmploymentStatus:"employmentStatus"};
 for(const [id,key] of Object.entries(fields)){const el=$("#"+id);if(el&&!el.disabled)payload[key]=el.value.trim();}
 if($("#personIsInstructor"))payload.isInstructor=$("#personIsInstructor").checked;
 if($("#personDepartmentId"))Object.assign(payload,organizationSelection("person"));
 return payload;
}

function qualificationRecord(kind, recordId) {
  return state.personnelQualifications.type === kind ? (state.personnelQualifications.items || []).find(item => item.id === recordId) : null;
}

function openQualificationDialog(kind, item) {
  if (!item || !hasRbac("personnel.qualification.manage")) return;
  const definitions = {
    license: [["licenseNo", "执照号码"], ["licenseType", "执照类型"], ["expiresAt", "执照有效期"], ["isValid", "是否有效"], ["remark", "备注"]],
    authorization: [["authorizationStatus", "授权状态"], ["authorizationExpiresAt", "授权有效期"]],
    training: [["courseName", "课程名称"], ["completedAt", "完成时间"], ["trainingResult", "培训结果"], ["attendanceStatus", "出席情况"], ["qualificationStatus", "合格情况"]]
  };
  $("#personnelDialogBody").innerHTML = `<div class="dialog-head"><h2>修改${{license:"执照",authorization:"授权",training:"培训"}[kind]}记录</h2><button class="icon-btn" data-close="personnelDialog" type="button">×</button></div><form id="qualificationForm" class="entry-grid"><input id="qualificationKind" type="hidden" value="${kind}"><input id="qualificationRecordId" type="hidden" value="${escapeHtml(item.id)}">${definitions[kind].map(([field,label]) => `<label>${label}<input data-qualification-field="${field}" value="${escapeHtml(item[field] || "")}"></label>`).join("")}<label>修改原因<textarea id="qualificationReason" required></textarea></label><div class="form-actions"><button class="btn secondary" data-close="personnelDialog" type="button">取消</button><button class="btn" type="submit">保存</button></div></form>`;
  if (kind === "authorization") $("#qualificationForm").insertAdjacentHTML("afterbegin", `<label>项目名称<input value="${escapeHtml(item.projectName)}" readonly><small>名称和分类由“授权项目设置”统一维护，不在单条授权中修改。</small></label><label>项目代码<input value="${escapeHtml(item.projectCode)}" readonly></label><label>项目分类<input value="${escapeHtml(item.categoryLabel || "待分类")}" readonly></label>`);
  $("#personnelDialog").showModal();
}

async function reloadActivePersonnelDetail() {
  const personId = state.activePersonnelDetail?.person?.id;
  if (!personId) return;
  state.activePersonnelDetail = await personnelService.detail(personId);
  try { state.activePersonnelOrgHistory = (await apiRequest(`/personnel/${encodeURIComponent(personId)}/organization-history`)).history || []; } catch { state.activePersonnelOrgHistory = []; }
  state.activePersonnelDetail.changes = hasRbac("personnel.audit.view") ? await personnelService.changes(personId) : [];
  const type = qualificationTabType(state.personnelDetailTab);
  if (type && (type !== "authorization" || state.expandedAuthorizationCategory)) await loadPersonnelQualifications(type, { keepFilters: true });
  await refreshPersonnel({ keepDetail: true });
  renderPersonnelPage();
}

function resetPersonnelQualifications(type = "") {
  state.personnelQualifications = { type, items: [], total: 0, page: 1, pageSize: 20, facets: {}, q: "", category: "", status: "", loading: false, error: "" };
}

async function loadPersonnelQualifications(type, { page, keepFilters = true } = {}) {
  const personId = state.activePersonnelDetail?.person?.id;
  if (!personId || !type || !state.activePersonnelDetail?.qualificationVisible) return;
  if (!keepFilters || state.personnelQualifications.type !== type) resetPersonnelQualifications(type);
  const current = state.personnelQualifications;
  current.loading = true; current.error = ""; if (page) current.page = page;
  renderPersonnelPage();
  try {
    if (type === "authorization") {
      const query = { type, page: 1, pageSize: 100, q: current.q, category: current.category, status: current.status };
      const first = await personnelService.qualifications(personId, query);
      const pageCount = Math.ceil(Number(first.total || 0) / 100);
      const remaining = pageCount > 1
        ? await Promise.all(Array.from({ length: pageCount - 1 }, (_, index) => personnelService.qualifications(personId, { ...query, page: index + 2 })))
        : [];
      const items = [first, ...remaining].flatMap(result => result.items || []);
      Object.assign(current, first, { items, type, page: 1, pageSize: Math.max(100, items.length), loading: false, error: "" });
    } else {
      const result = await personnelService.qualifications(personId, { type, page: current.page, pageSize: current.pageSize, q: current.q, category: "", status: "" });
      Object.assign(current, result, { type, loading: false, error: "" });
    }
  } catch (error) { current.items = []; current.total = 0; current.loading = false; current.error = error.message; }
  renderPersonnelPage();
}

document.addEventListener("submit", event => {
  if (event.target.id !== "personnelQualificationSearchForm") return;
  event.preventDefault();
  state.personnelQualifications.q = String(new FormData(event.target).get("q") || "").trim();
  state.personnelQualifications.page = 1;
  loadPersonnelQualifications(state.personnelQualifications.type, { keepFilters: true });
});

function renderPersonnelChanges() {
  return `<section class="data-panel setting-list"><strong>人员主数据变更记录</strong><div class="status-line">选择人员并打开详情，可查看该人员的字段级修改前后值。Excel导入操作保留在“导入中心”的批次记录中。</div>${state.personnelImportBatches.slice(0,20).map(batch => `<div class="setting-item"><b>${escapeHtml(batch.fileName || "未命名文件")}</b><span>${escapeHtml(batch.importType)} · ${escapeHtml(batch.status)} · ${escapeHtml(batch.createdAt || "")}</span></div>`).join("") || '<div class="status-line">暂无变更记录。</div>'}</section>`;
}

async function refreshAuthorizationProjects(page = state.authorizationProjects.page) {
  if (!hasRbac("personnel.qualification.manage")) return;
  try {
    const query = new URLSearchParams({ q: state.authorizationProjectSearch, category: state.authorizationProjectCategory, page, pageSize: 20 });
    state.authorizationProjects = await apiRequest(`/personnel/authorization-projects?${query}`);
    const visibleIds = new Set(state.authorizationProjects.items.map(item => item.id));
    state.selectedAuthorizationProjectIds = new Set([...state.selectedAuthorizationProjectIds].filter(id => visibleIds.has(id)));
    state.authorizationProjectError = "";
  } catch (error) {
    state.authorizationProjectError = error.message;
    state.authorizationProjects = { items: [], total: 0, page: 1, pageSize: 20 };
  }
}

function renderAuthorizationProjects() {
  if (!hasRbac("personnel.qualification.manage")) return "";
  const { items, total, page, pageSize } = state.authorizationProjects;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return `<section class="data-panel authorization-project-settings"><h2>授权项目设置</h2>
    <p class="status-line">项目分类固定为放行、试车、维修、专项、三方、其他。分类只影响展示和能力统计，不改变人员授权状态或RBAC权限。</p>
    <div class="authorization-project-tools"><form id="authorizationProjectSearchForm"><label>搜索代码、名称或三方公司<input name="q" value="${escapeHtml(state.authorizationProjectSearch)}" placeholder="输入项目代码、标准名称或公司"></label><label>项目分类<select name="category"><option value="">全部分类</option>${Object.entries(authorizationCategoryLabels).map(([key,label]) => `<option value="${key}" ${state.authorizationProjectCategory === key ? "selected" : ""}>${label}</option>`).join("")}</select></label><button class="btn secondary" type="submit">搜索</button><button class="btn secondary" type="button" data-project-reset>重置</button></form><span class="actions"><a class="btn secondary" href="/templates/authorization-project-import-template.xlsx" download="授权项目批量导入模板.xlsx">下载模板</a><input type="file" accept=".xlsx" data-project-import-file hidden><button class="btn secondary" type="button" data-project-import>批量导入</button><button class="btn secondary" type="button" data-project-bulk ${state.selectedAuthorizationProjectIds.size ? "" : "disabled"}>批量修改分类（${state.selectedAuthorizationProjectIds.size}）</button><button class="btn" type="button" data-project-create>新增项目</button></span></div>
    ${state.authorizationProjectImportResult ? `<p class="status-line" role="status">${escapeHtml(state.authorizationProjectImportResult)}</p>` : ""}
    ${state.authorizationProjectError ? `<p role="alert">${escapeHtml(state.authorizationProjectError)} <button class="link-btn" data-project-page="${page}" type="button">重试</button></p>` : ""}
    <div class="authorization-project-table"><table><thead><tr><th><span class="sr-only">选择</span></th><th>项目代码</th><th>项目名称</th><th>分类</th><th>三方公司</th><th>引用记录数</th><th>分类来源</th><th>更新时间</th><th>操作</th></tr></thead><tbody>${items.map(project => `<tr><td><input type="checkbox" aria-label="选择 ${escapeHtml(project.projectName)}" data-project-select="${escapeHtml(project.id)}" ${state.selectedAuthorizationProjectIds.has(project.id) ? "checked" : ""}></td><td>${escapeHtml(project.projectCode)}</td><td>${project.configured ? escapeHtml(project.projectName) : `<strong>待配置</strong><small>候选名称：${escapeHtml(project.candidateNames.join("、") || "无历史名称，请填写标准名称")}</small>`}</td><td><span class="authorization-category category-${escapeHtml(project.category)}">${escapeHtml(project.categoryLabel)}</span></td><td>${escapeHtml(project.thirdPartyCompany || "—")}</td><td>${project.referenceCount}</td><td>${project.categorySource === "xlsx_initial" ? "Excel初始化" : project.categorySource === "xlsx_import" ? "Excel导入" : project.categorySource === "manual" ? "人工修改" : "历史迁移"}</td><td>${escapeHtml(formatDisplayDate(project.categoryUpdatedAt || project.updatedAt))}</td><td><span class="actions"><button class="link-btn" type="button" data-project-edit="${escapeHtml(project.id)}">修改</button><button class="link-btn danger-text" type="button" data-project-delete="${escapeHtml(project.id)}">删除</button></span></td></tr>`).join("") || '<tr><td colspan="9">暂无匹配项目。</td></tr>'}</tbody></table></div>
    <div class="personnel-pagination"><span>共 ${total} 项 · 第 ${page} / ${pages} 页 · 每页 ${pageSize} 项</span><button class="btn secondary" type="button" data-project-page="${page - 1}" ${page <= 1 ? "disabled" : ""}>上一页</button><button class="btn secondary" type="button" data-project-page="${page + 1}" ${page >= pages ? "disabled" : ""}>下一页</button></div></section>`;
}

function openAuthorizationProjectDialog(project = null) {
  if (!hasRbac("personnel.qualification.manage")) return;
  $("#authorizationProjectDialogBody").innerHTML = `<div class="dialog-head"><h2>${project ? "修改授权项目" : "新增授权项目"}</h2><button class="icon-btn" data-close="authorizationProjectDialog" type="button" aria-label="关闭">×</button></div>
    <form id="authorizationProjectForm" class="entry-grid" data-project-id="${escapeHtml(project?.id || "")}">
    <label>项目代码 *<input name="projectCode" required value="${escapeHtml(project?.projectCode || "")}" ${project ? "readonly" : ""}><small>区分大小写；去除首尾空格后必须唯一，创建后不可修改。</small></label>
    ${project && !project.configured ? `<p>历史候选名称：${escapeHtml(project.candidateNames.join("、") || "无")}</p>` : ""}
    <label>项目名称 *<input name="projectName" required value="${escapeHtml(project?.projectName || "")}"></label>
    <label>项目分类 *<select name="category" data-project-category required><option value="">请选择</option>${Object.entries(authorizationCategoryLabels).map(([key,label]) => `<option value="${key}" ${project?.category === key ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    <label data-third-party-company-field ${project?.category === "third_party" ? "" : "hidden"}>三方公司 *<input name="thirdPartyCompany" value="${escapeHtml(project?.thirdPartyCompany || "")}" ${project?.category === "third_party" ? "required" : ""} placeholder="例如：大韩航空"><small>用于三方授权二级分组，不从项目名称猜测。</small></label>
    ${project ? '<label>修改原因 *<textarea name="reason" required placeholder="说明标准名称调整或确认的原因"></textarea></label>' : ""}
    <p class="status-line">保存后所有关联人员授权统一显示此名称。不会改变授权状态、有效期，也不需要重新登录。</p>
    <p data-project-form-error role="alert"></p><div class="form-actions"><button class="btn secondary" data-close="authorizationProjectDialog" type="button">取消</button><button class="btn" type="submit">保存</button></div></form>`;
  $("#authorizationProjectDialog").showModal();
}

function openAuthorizationProjectBulkDialog() {
  if (!state.selectedAuthorizationProjectIds.size) return;
  $("#authorizationProjectDialogBody").innerHTML = `<div class="dialog-head"><h2>批量修改项目分类</h2><button class="icon-btn" data-close="authorizationProjectDialog" type="button" aria-label="关闭">×</button></div><form id="authorizationProjectBulkForm" class="entry-grid"><p>已选择 <strong>${state.selectedAuthorizationProjectIds.size}</strong> 个项目。保存后能力统计将按新分类重新分组。</p><label>目标分类 *<select name="category" data-project-category required><option value="">请选择</option>${Object.entries(authorizationCategoryLabels).map(([key,label]) => `<option value="${key}">${label}</option>`).join("")}</select></label><label data-third-party-company-field hidden>三方公司 *<input name="thirdPartyCompany" placeholder="本批项目将统一归入该公司"><small>不同公司请分批处理。</small></label><label>修改原因 *<textarea name="reason" required></textarea></label><label class="check"><input type="checkbox" name="confirmed" required>我已确认批量修改范围</label><p data-project-form-error role="alert"></p><div class="form-actions"><button class="btn secondary" data-close="authorizationProjectDialog" type="button">取消</button><button class="btn" type="submit">确认修改</button></div></form>`;
  $("#authorizationProjectDialog").showModal();
}

async function refreshAfterProjectChange() {
  await refreshAuthorizationProjects();
  if (state.activePersonnelDetail) await reloadActivePersonnelDetail();
  renderPersonnelPage();
}

document.addEventListener("click", async event => {
  if (!hasRbac("personnel.qualification.manage")) return;
  if (event.target.closest("[data-project-create]")) { openAuthorizationProjectDialog(); return; }
  if (event.target.closest("[data-project-import]")) { document.querySelector("[data-project-import-file]")?.click(); return; }
  if (event.target.closest("[data-project-bulk]")) { openAuthorizationProjectBulkDialog(); return; }
  const selected = event.target.closest("[data-project-select]");
  if (selected) {
    if (selected.checked) state.selectedAuthorizationProjectIds.add(selected.dataset.projectSelect); else state.selectedAuthorizationProjectIds.delete(selected.dataset.projectSelect);
    renderPersonnelPage(); return;
  }
  const edit = event.target.closest("[data-project-edit]");
  if (edit) { openAuthorizationProjectDialog(state.authorizationProjects.items.find(item => item.id === edit.dataset.projectEdit)); return; }
  const page = event.target.closest("[data-project-page]"), reset = event.target.closest("[data-project-reset]");
  if (page || reset) {
    if (reset) { state.authorizationProjectSearch = ""; state.authorizationProjectCategory = ""; state.selectedAuthorizationProjectIds.clear(); }
    await refreshAuthorizationProjects(reset ? 1 : Number(page.dataset.projectPage));
    renderPersonnelPage(); return;
  }
  const remove = event.target.closest("[data-project-delete]");
  if (!remove) return;
  const project = state.authorizationProjects.items.find(item => item.id === remove.dataset.projectDelete);
  if (!project) return;
  if (!confirm(`确认删除授权项目？\n项目代码：${project.projectCode}\n项目名称：${project.projectName || "待配置"}\n引用记录数：${project.referenceCount}（含已作废）\n已引用项目不能删除；不会删除人员授权记录。`)) return;
  remove.disabled = true;
  try { await apiRequest(`/personnel/authorization-projects/${encodeURIComponent(project.id)}`, { method: "DELETE" }); }
  catch (error) { alert(error.message); }
  finally { await refreshAfterProjectChange(); }
});

document.addEventListener("submit", async event => {
  const form = event.target;
  if (!["authorizationProjectSearchForm", "authorizationProjectForm", "authorizationProjectBulkForm"].includes(form.id)) return;
  event.preventDefault();
  if (!hasRbac("personnel.qualification.manage")) return;
  const data = new FormData(form);
  if (form.id === "authorizationProjectSearchForm") {
    state.authorizationProjectSearch = String(data.get("q") || "").trim();
    state.authorizationProjectCategory = String(data.get("category") || "");
    await refreshAuthorizationProjects(1); renderPersonnelPage(); return;
  }
  if (form.id === "authorizationProjectBulkForm") {
    const button = form.querySelector('[type="submit"]'); button.disabled = true;
    try {
      await apiRequest("/personnel/authorization-projects/categories", { method: "PUT", body: { projectIds: [...state.selectedAuthorizationProjectIds], category: String(data.get("category") || ""), thirdPartyCompany: String(data.get("thirdPartyCompany") || "").trim(), reason: String(data.get("reason") || "").trim() } });
      state.selectedAuthorizationProjectIds.clear(); $("#authorizationProjectDialog").close(); await refreshAfterProjectChange();
    } catch (error) { form.querySelector("[data-project-form-error]").textContent = error.message; }
    finally { button.disabled = false; }
    return;
  }
  const id = form.dataset.projectId, button = form.querySelector('[type="submit"]');
  const payload = { projectName: String(data.get("projectName") || "").trim(), category: String(data.get("category") || ""), thirdPartyCompany: String(data.get("thirdPartyCompany") || "").trim() };
  if (id) payload.reason = String(data.get("reason") || "").trim();
  else payload.projectCode = String(data.get("projectCode") || "").trim();
  button.disabled = true;
  try {
    await apiRequest(`/personnel/authorization-projects${id ? `/${encodeURIComponent(id)}` : ""}`, { method: id ? "PUT" : "POST", body: payload });
    $("#authorizationProjectDialog").close();
    await refreshAfterProjectChange();
  } catch (error) { form.querySelector("[data-project-form-error]").textContent = error.message; }
  finally { button.disabled = false; }
});

document.addEventListener("change", event => {
  const importFile = event.target.closest("[data-project-import-file]");
  if (importFile) { importAuthorizationProjectFile(importFile.files?.[0]); return; }
  const select = event.target.closest("[data-project-category]");
  if (!select) return;
  const form = select.closest("form"), field = form?.querySelector("[data-third-party-company-field]"), input = field?.querySelector("input");
  if (!field || !input) return;
  const thirdParty = select.value === "third_party";
  field.hidden = !thirdParty;
  input.required = thirdParty;
  if (!thirdParty) input.value = "";
});

let personnelArea = null;
let capabilityModule = null;
let capabilityLoading = false;
let capabilityGeneration = 0;
function authorizationHighlight(value, query) {
  const source = String(value ?? ""), needle = String(query || "").trim();
  if (!needle) return escapeHtml(source);
  const lower = source.toLocaleLowerCase("zh-Hans-CN"), match = needle.toLocaleLowerCase("zh-Hans-CN");
  let result = "", offset = 0, index;
  while ((index = lower.indexOf(match, offset)) !== -1) {
    result += escapeHtml(source.slice(offset, index)) + `<mark>${escapeHtml(source.slice(index, index + match.length))}</mark>`;
    offset = index + match.length;
  }
  return result + escapeHtml(source.slice(offset));
}
function authorizationOverviewParams() {
  const view = state.personnelAuthorizationOverview;
  return { q: view.q, team: view.team, category: view.category, status: view.status, page: view.page, pageSize: view.pageSize };
}
async function refreshAuthorizationOverview() {
  const view = state.personnelAuthorizationOverview, sequence = ++view.requestSequence, firstLoad = !view.loaded;
  view.loading = true; view.error = "";
  renderAuthorizationOverviewResults();
  try {
    const result = await personnelService.authorizationOverview(authorizationOverviewParams());
    if (sequence !== view.requestSequence) return;
    Object.assign(view, { items: result.items || [], total: result.total || 0, page: result.page || 1, pageSize: result.pageSize || 20, facets: result.facets || { teams: [], statuses: [] }, loaded: true });
    if (view.openPersonId && !view.items.some(person => person.personId === view.openPersonId)) view.openPersonId = "";
  } catch (error) {
    if (sequence !== view.requestSequence) return;
    view.error = error.message || "读取人员授权失败"; view.loaded = true;
  } finally {
    if (sequence === view.requestSequence) { view.loading = false; if (firstLoad && personnelArea === "authorization") renderAuthorizationOverviewPage(); else renderAuthorizationOverviewResults(); }
  }
}
function authorizationOverviewDetailHtml(person) {
  const view = state.personnelAuthorizationOverview, detail = view.detail;
  if (view.detailLoading) return '<div class="status-line" role="status">正在读取授权明细…</div>';
  if (view.detailError) return `<div class="status-line" role="alert">${escapeHtml(view.detailError)} <button class="link-btn" type="button" data-auth-overview-retry>重试</button></div>`;
  if (!detail) return "";
  const highlight = view.showAll || person.identityMatched ? "" : view.q;
  const items = detail.items || [];
  const groups = Object.entries(authorizationCategoryLabels).map(([key, label]) => {
    const records = items.filter(item => item.category === key);
    if (!records.length) return "";
    const open = view.openCategory === key;
    return `<section class="auth-overview-group"><button class="auth-overview-group-toggle" type="button" data-auth-overview-category="${escapeHtml(key)}" aria-expanded="${open}"><span><i aria-hidden="true">${open ? "▾" : "▸"}</i>${escapeHtml(label)}</span><small>${records.length}条</small></button>${open ? `<div class="auth-overview-group-records">${records.map(item => {
      const expired = item.authorizationExpiresAt && item.authorizationExpiresAt < maintenanceLocalDateValue();
      return `<article class="auth-overview-record"><strong>${authorizationHighlight(item.projectName, highlight)}</strong><div class="auth-overview-record-secondary"><code>${authorizationHighlight(item.projectCode, highlight)}</code><span>${authorizationHighlight(item.authorizationType || "—", highlight)} · ${authorizationHighlight(item.authorizationUnit || "—", highlight)}</span></div><div class="auth-overview-record-tertiary"><span>${escapeHtml(item.authorizedAt || "日期未提供")} → ${escapeHtml(item.authorizationExpiresAt || "未提供")}</span><span class="${expired ? "auth-overview-expired" : ""}">${escapeHtml(item.authorizationStatus || "待核实")}${expired ? " · 已过有效期" : ""}</span></div></article>`;
    }).join("")}</div>` : ""}</section>`;
  }).join("");
  const pages = Math.max(1, Math.ceil((detail.total || 0) / (detail.pageSize || 100)));
  return `${!view.showAll && view.q && !person.identityMatched ? `<button class="link-btn" type="button" data-auth-overview-all>查看该人员全部${view.status === "有效" ? "有效" : "当前状态"}授权</button>` : ""}
    ${groups || '<div class="status-line">此条件下暂无授权明细。</div>'}
    ${pages > 1 ? `<div class="personnel-pagination"><span>共 ${detail.total} 条 · 第 ${detail.page} / ${pages} 页</span><button class="btn secondary" type="button" data-auth-detail-page="${detail.page - 1}" ${detail.page <= 1 ? "disabled" : ""}>上一页</button><button class="btn secondary" type="button" data-auth-detail-page="${detail.page + 1}" ${detail.page >= pages ? "disabled" : ""}>下一页</button></div>` : ""}`;
}
function renderAuthorizationOverviewResults() {
  const container = document.getElementById("authorizationOverviewResults"), view = state.personnelAuthorizationOverview;
  if (!container) return;
  if (view.loading && !view.loaded) { container.innerHTML = '<div class="status-line" role="status">正在读取人员授权…</div>'; return; }
  if (view.error) { container.innerHTML = `<div class="status-line" role="alert">${escapeHtml(view.error)} <button class="link-btn" type="button" data-auth-overview-refresh>重试</button></div>`; return; }
  const rows = (view.items || []).map(person => {
    const open = view.openPersonId === person.personId;
    const query = view.q;
    const categories = Object.entries(person.categoryCounts || {}).filter(([, count]) => count > 0)
      .map(([key, count]) => `<span class="authorization-category category-${escapeHtml(key)}">${escapeHtml(authorizationCategoryLabels[key] || "其他")} ${count}</span>`).join("");
    return `<article class="auth-overview-person"><button class="auth-overview-person-toggle" type="button" data-auth-overview-person="${escapeHtml(person.personId)}" aria-expanded="${open}"><span class="auth-overview-person-name"><strong>${authorizationHighlight(person.name, query)}</strong><small>工号 ${authorizationHighlight(person.employeeNo, query)}</small></span><span class="auth-overview-person-count">${person.displayCount} 条 <i aria-hidden="true">${open ? "▾" : "▸"}</i></span><span class="auth-overview-person-summary"><span class="auth-overview-person-team">${escapeHtml(person.administrativeTeam)}</span><span class="auth-overview-person-categories">${categories || '<small>暂无符合条件的授权</small>'}${person.matchPreview ? `<small class="auth-overview-preview">命中：${authorizationHighlight(person.matchPreview, query)}</small>` : ""}</span></span></button>${open ? `<div class="auth-overview-detail">${authorizationOverviewDetailHtml(person)}</div>` : ""}</article>`;
  }).join("");
  const pages = Math.max(1, Math.ceil(view.total / view.pageSize));
  container.innerHTML = `${rows || '<div class="status-line">没有符合条件的人员。可调整搜索或清空筛选。</div>'}<div class="personnel-pagination"><span>共 ${view.total} 人 · 第 ${view.page} / ${pages} 页</span><button class="btn secondary" type="button" data-auth-overview-page="${view.page - 1}" ${view.page <= 1 ? "disabled" : ""}>上一页</button><button class="btn secondary" type="button" data-auth-overview-page="${view.page + 1}" ${view.page >= pages ? "disabled" : ""}>下一页</button></div>`;
}
function renderAuthorizationOverviewPage() {
  const view = state.personnelAuthorizationOverview;
  const authOption = (value, label, current) => `<option value="${escapeHtml(value)}" ${value === current ? "selected" : ""}>${escapeHtml(label)}</option>`;
  const teamOptions = (view.facets?.teams || []).map(team => authOption(team.id, team.name, view.team)).join("");
  const statusOptions = [...new Set(["有效", ...(view.facets?.statuses || [])])].map(status => authOption(status, status, view.status)).join("");
  document.getElementById("personnelAuthorizationWrap").innerHTML = `<section class="data-panel auth-overview-panel"><div class="auth-overview-filters"><select data-auth-overview-filter="team" aria-label="行政班组">${authOption("", "全部班组", view.team)}${teamOptions}</select><select data-auth-overview-filter="category" aria-label="授权分类">${authOption("", "全部分类", view.category)}${Object.entries(authorizationCategoryLabels).map(([key,label]) => authOption(key,label,view.category)).join("")}</select><select data-auth-overview-filter="status" aria-label="授权状态">${authOption("all", "全部状态", view.status)}${statusOptions}</select><input class="search" data-auth-overview-search value="${escapeHtml(view.q)}" placeholder="搜索姓名、工号、授权项目名称或代码" aria-label="搜索人员授权"><button class="btn secondary" type="button" data-auth-overview-clear>清空筛选</button></div><div id="authorizationOverviewResults" aria-live="polite"></div></section>`;
  renderAuthorizationOverviewResults();
  if (!view.loaded && !view.loading) refreshAuthorizationOverview();
}
async function loadAuthorizationOverviewDetail() {
  const view = state.personnelAuthorizationOverview, person = view.items.find(item => item.personId === view.openPersonId);
  if (!person) return;
  const personId = person.personId, token = ++view.requestSequence;
  view.detailLoading = true; view.detailError = ""; renderAuthorizationOverviewResults();
  try {
    view.detail = await personnelService.qualifications(personId, { type: "authorization", q: view.showAll || person.identityMatched ? "" : view.q,
      category: view.showAll ? "" : view.category, status: view.status === "all" ? "" : view.status, page: view.detailPage, pageSize: 100 });
  } catch (error) { if (token === view.requestSequence) view.detailError = error.message || "读取授权明细失败"; }
  finally { if (token === view.requestSequence) { view.detailLoading = false; renderAuthorizationOverviewResults(); } }
}
const CAPABILITY_SHAPE_LAYER_CSS = `
/* V16 形状层：仅统一圆角；颜色、投影、布局均保持模块原样 */
.panel{border-radius:6px}
.modal,.priority-project-settings,.person-hover-card{border-radius:6px}
button,input,select,textarea{border-radius:6px}
.modal-close{border-radius:6px}
.combo-options,.status-phase-options,.combo-readonly,.candidate,.error,.notice{border-radius:6px}
.status-person-card,.status-people-card,.handover-days>div>label{border-radius:6px}
`;

function applyCapabilityShapeLayer(shadow) {
  if (!shadow) return;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CAPABILITY_SHAPE_LAYER_CSS);
    shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, sheet];
  } catch {
    const style = document.createElement("style");
    style.dataset.capabilityShapeLayer = "v16";
    style.textContent = CAPABILITY_SHAPE_LAYER_CSS;
    shadow.append(style);
  }
}

function renderPersonnelArea() {
  // 层①：优先从导航树获取子区域可见性（V1.1 §4.1）
  const navChildren = navigationTreeChildren("personnelPage");
  const capabilityAllowed = navChildren.length ? navChildren.some(c => c.id === "capability") : ["capability.overview.view", "capability.allocation.view", "capability.status.view", "capability.history.view", "capability.scenario.view", "capability.report.view"].some(hasRbac);
  const authorizationAllowed = navChildren.length ? navChildren.some(c => c.id === "authorization") : hasRbac("personnel.list.view") && hasRbac("personnel.qualification.view");
  const masterAllowed = navChildren.length ? navChildren.some(c => c.id === "master") : personnelTabOptions().length > 0;
  if (!personnelArea || (personnelArea === "capability" && !capabilityAllowed) || (personnelArea === "authorization" && !authorizationAllowed) || (personnelArea === "master" && !masterAllowed)) personnelArea = capabilityAllowed ? "capability" : authorizationAllowed ? "authorization" : "master";
  document.getElementById("personnelAreaNav").innerHTML = `<div class="settings-tabs">${capabilityAllowed ? `<button type="button" class="chip ${personnelArea === "capability" ? "active" : ""}" data-personnel-area="capability">人员配置</button>` : ""}${authorizationAllowed ? `<button type="button" class="chip ${personnelArea === "authorization" ? "active" : ""}" data-personnel-area="authorization">人员授权</button>` : ""}${masterAllowed ? `<button type="button" class="chip ${personnelArea === "master" ? "active" : ""}" data-personnel-area="master">主数据管理</button>` : ""}</div>`;
  const host = document.getElementById("capabilityHost");
  host.hidden = personnelArea !== "capability";
  document.getElementById("personnelAuthorizationWrap").hidden = personnelArea !== "authorization";
  document.getElementById("personnelMasterWrap").hidden = personnelArea !== "master";
  const active = personnelArea === "capability" && state.activePage === "personnelPage";
  capabilityModule?.setActive(active);
  if (active && !capabilityModule && !capabilityLoading) {
    capabilityLoading = true; const generation = capabilityGeneration; host.textContent = "正在加载能力配置…";
    import("/capability/module.js?v=20261007-first-open").then(module => {
      if (generation !== capabilityGeneration) return;
      host.textContent = "";
      capabilityModule = module.mountCapability(host, { exportWorkbook: buildXlsxWorkbook });
      applyCapabilityShapeLayer(host.shadowRoot);
      capabilityModule.setActive(personnelArea === "capability" && state.activePage === "personnelPage");
    }).catch(error => { if (generation === capabilityGeneration) host.textContent = `能力配置加载失败：${error.message}。请检查模块构建。`; }).finally(() => { capabilityLoading = false; });
  }
  return personnelArea;
}
document.addEventListener("click", async event => { const area = event.target.closest("[data-personnel-area]"); if (area) { invalidatePersonnelSearch(); personnelArea = area.dataset.personnelArea; if (personnelArea === "capability") capabilityModule?.showOverview(); if (personnelArea === "authorization") { state.personnelAuthorizationOverview.loaded = false; state.personnelAuthorizationOverview.openPersonId = ""; } await renderAll({force:false}); } });

function resetAuthorizationOverviewDetail() {
  const view = state.personnelAuthorizationOverview;
  view.openPersonId = ""; view.openCategory = ""; view.detail = null; view.detailError = ""; view.detailLoading = false; view.detailPage = 1; view.showAll = false;
}
document.addEventListener("input", event => {
  if (!event.target.matches("[data-auth-overview-search]")) return;
  const view = state.personnelAuthorizationOverview;
  view.q = event.target.value; view.page = 1; resetAuthorizationOverviewDetail();
  clearTimeout(view.searchTimer);
  if (!event.isComposing) view.searchTimer = setTimeout(refreshAuthorizationOverview, 350);
});
document.addEventListener("compositionend", event => {
  if (!event.target.matches("[data-auth-overview-search]")) return;
  const view = state.personnelAuthorizationOverview;
  view.q = event.target.value; view.page = 1; resetAuthorizationOverviewDetail();
  clearTimeout(view.searchTimer); view.searchTimer = setTimeout(refreshAuthorizationOverview, 350);
});
document.addEventListener("change", event => {
  const view = state.personnelAuthorizationOverview;
  if (!event.target.matches("[data-auth-overview-filter]")) return;
  view[event.target.dataset.authOverviewFilter] = event.target.value;
  view.page = 1; resetAuthorizationOverviewDetail(); refreshAuthorizationOverview();
});
document.addEventListener("click", event => {
  const view = state.personnelAuthorizationOverview;
  if (event.target.closest("[data-auth-overview-clear]")) {
    clearTimeout(view.searchTimer);
    Object.assign(view, { q: "", team: "", category: "", status: "有效", page: 1 });
    resetAuthorizationOverviewDetail(); renderAuthorizationOverviewPage(); refreshAuthorizationOverview(); return;
  }
  if (event.target.closest("[data-auth-overview-refresh]")) { refreshAuthorizationOverview(); return; }
  const page = event.target.closest("[data-auth-overview-page]");
  if (page) { view.page = Number(page.dataset.authOverviewPage); resetAuthorizationOverviewDetail(); refreshAuthorizationOverview(); return; }
  const person = event.target.closest("[data-auth-overview-person]");
  if (person) {
    const id = person.dataset.authOverviewPerson;
    if (view.openPersonId === id) { resetAuthorizationOverviewDetail(); renderAuthorizationOverviewResults(); }
    else { resetAuthorizationOverviewDetail(); view.openPersonId = id; loadAuthorizationOverviewDetail(); }
    return;
  }
  const category = event.target.closest("[data-auth-overview-category]");
  if (category) { view.openCategory = view.openCategory === category.dataset.authOverviewCategory ? "" : category.dataset.authOverviewCategory; renderAuthorizationOverviewResults(); return; }
  if (event.target.closest("[data-auth-overview-all]")) { view.showAll = true; view.detailPage = 1; view.openCategory = ""; loadAuthorizationOverviewDetail(); return; }
  if (event.target.closest("[data-auth-overview-retry]")) { loadAuthorizationOverviewDetail(); return; }
  const detailPage = event.target.closest("[data-auth-detail-page]");
  if (detailPage) { view.detailPage = Number(detailPage.dataset.authDetailPage); view.openCategory = ""; loadAuthorizationOverviewDetail(); }
});

function renderPersonnelPage() {
  const panel = $("#personnelPanel");
  if (!panel || !canView("personnelPage")) return;
  const area = renderPersonnelArea();
  if (area === "capability") return;
  if (area === "authorization") { renderAuthorizationOverviewPage(); return; }
  if (personnelLoading) { panel.innerHTML = '<div class="status-line" role="status">正在加载主数据…</div>'; return; }
  if (personnelLoadError) { panel.innerHTML = `<div class="status-line" role="alert">${escapeHtml(personnelLoadError)} <button type="button" data-personnel-retry>重试</button></div>`; return; }
  const tabs = personnelTabOptions();
  if (!tabs.some(([key]) => key === state.personnelTab)) state.personnelTab = tabs[0]?.[0] || "list";
  const content = state.personnelTab === "list" ? renderPersonnelMaster()
    : state.personnelTab === "imports" ? renderPersonnelImports()
      : state.personnelTab === "quality" ? renderPersonnelQuality()
        : state.personnelTab === "settings" ? renderOrganizationSettings()+renderAuthorizationProjects() : renderPersonnelChanges();
  panel.innerHTML = `<div class="settings-tabs">${tabs.map(([key,label]) => `<button class="chip ${state.personnelTab === key ? "active" : ""}" data-personnel-tab="${key}" type="button">${label}</button>`).join("")}</div>${content}`;
}

function renderPersonnelImports() {
  const meta = state.personnelImportMeta || {page:1,pageSize:50,total:0};
  const types = [["personnel", "人员基本信息", "标准列：员工工号、员工姓名、部门、人员分组、行政班组、职位、是否教员、实际岗级、用工状态。"], ["license", "执照信息", "必须包含已有人员的员工工号"], ["authorization", "授权信息", "标准列：工号、姓名、项目代码、项目名称、授权类型、授权单位、授权日期、授权有效期、授权状态。项目名称和日期可空；其余必填。项目须先配置。每次替换文件内人员全部授权，必须上传各人员完整清单。"], ["training", "培训信息", "人员工号、课程代码、课程名称"]];
  return `<section class="settings-grid personnel-import-grid"><div class="data-panel setting-list manual-personnel-card"><strong>单独录入人员</strong><form id="manualPersonnelForm" class="entry-grid"><label>员工工号 *<input id="manualEmployeeNo" inputmode="numeric" pattern="[0-9]{8}" minlength="8" maxlength="8" required></label><label>姓名 *<input id="manualPersonName" required></label>${hasRbac("personnel.organization.manage") ? organizationSelects("manual") : ""}<label>职位<input id="manualPosition"></label>${hasRbac("personnel.actual_grade.manage") ? '<label>实际岗级<input id="manualActualGrade"></label>' : ""}<label class="login-check"><input id="manualIsInstructor" type="checkbox">教员</label><label>在职状态<select id="manualEmploymentStatus"><option>在职</option><option>停职</option><option>离职</option></select></label><div class="form-actions"><button class="btn" type="submit" ${hasRbac("personnel.profile.create") ? "" : "disabled"}>保存人员</button></div><div id="manualPersonnelResult" class="status-line">工号必须为8位数字，姓名为必填项，保存后可继续开通登录账户。</div></form></div>${types.map(([type, label, hint]) => `<div class="data-panel setting-list"><strong>${label}</strong><label>选择 Excel 文件<input id="personnelImportFile-${type}" type="file" accept=".xlsx"></label><span class="status-line">${hint}</span><button class="btn secondary" type="button" data-personnel-import="${type}" ${hasRbac("personnel.import.execute") ? "" : "disabled"}>检查并暂存</button><div id="personnelImportResult-${type}" class="status-line"></div></div>`).join("")}
    <div class="data-panel setting-list user-admin-card"><strong>导入历史</strong><div class="personnel-import-history">${state.personnelImportBatches.map(batch => `<div class="setting-item personnel-import-batch"><span><b>${escapeHtml({ personnel: "人员", license: "执照", authorization: "授权", training: "培训" }[batch.importType] || batch.importType)}</b> · ${escapeHtml(batch.fileName || "未命名文件")}</span><span>${escapeHtml(batch.status)} · 总计 ${batch.summary?.total || 0} · 错误 ${batch.summary?.errors || 0} · 警告 ${batch.summary?.warnings || 0}</span>${batch.importType==="authorization"&&batch.summary?.replacement?`<span class="status-line">将替换所列人员全部授权：${batch.summary.replacement.personCount}人 · 旧${batch.summary.replacement.oldCount}条 → 新${batch.summary.replacement.newCount}条 · 不再保留${batch.summary.replacement.removedCount}条（跨授权单位）</span>`:""}${batch.summary?.errors ? `<span style="color:#b42318">存在${batch.summary.errors}条错误，无法生效；请打开处理区查看并修正。</span>` : ""}${hasRbac("personnel.import.execute") ? `<button class="btn secondary" type="button" data-process-import="${escapeHtml(batch.id)}">检查与处理 / 查看替换差异</button>` : ""}${batch.status === "pending" && hasRbac("personnel.import.execute") ? `<span class="actions"><button class="link-btn" data-confirm-personnel-import="${escapeHtml(batch.id)}" type="button" ${batch.summary?.errors ? "disabled" : ""}>确认生效</button><button class="link-btn danger-text" data-cancel-personnel-import="${escapeHtml(batch.id)}" type="button">取消</button></span>` : ""}</div>`).join("") || '<div class="status-line">暂无导入记录。</div>'}</div></div>
    <div class="personnel-pagination"><span>共 ${meta.total} 批 · 第 ${meta.page} 页</span><button type="button" data-import-history-page="${meta.page-1}" ${meta.page<=1?'disabled':''}>上一页</button><button type="button" data-import-history-page="${meta.page+1}" ${meta.page*meta.pageSize>=meta.total?'disabled':''}>下一页</button></div>
  </section>`;
}

function permissionHelpHtml(permission) {
  const dependencies = (permission.dependencies || []).map(item=>item.name).join("、");
  return `<span class="permission-help"><strong>${escapeHtml(permission.name)}</strong><small>${escapeHtml(permission.description || "详细说明暂未配置，请核实后再分配。")}</small>${dependencies?`<small>前置权限：${escapeHtml(dependencies)}</small>`:""}<code>${escapeHtml(permission.code)}</code></span>`;
}

function renderRbacCatalog() {
  const permissionMap = new Map((state.rbacCatalog.permissions || []).map(permission => [permission.code, permission]));
  const canManage = hasRbac("roles.manage");
  const isSuperAdmin = state.user.id === SUPER_ACCOUNT_ID;
  return `<section class="data-panel setting-list"><div class="module-head"><div><strong>角色与权限</strong><div class="status-line">通过中文权限项组合角色；人员资质不会自动授予系统权限。</div></div>${canManage ? '<button class="btn" type="button" data-create-role>新增角色</button>' : ""}</div><details class="permission-directory"><summary>全部权限说明（${permissionMap.size} 项）</summary><p class="status-line">操作还受数据范围、业务状态及人员资格限制；勾选权限不会绕过这些校验。</p>${[...new Set([...permissionMap.values()].map(item=>item.module))].map(module=>`<section><h3>${escapeHtml(rbacModuleLabels[module] || module)}</h3>${[...permissionMap.values()].filter(item=>item.module===module).map(permission=>`<div class="permission-directory-item">${permissionHelpHtml(permission)}</div>`).join("")}</section>`).join("")}</details><div class="rbac-role-grid">${(state.rbacCatalog.roles || []).map(role => {
    const permissionNames = (role.permissions || []).map(code => permissionMap.get(code)?.name).filter(Boolean);
    const canEdit = canManage && (!role.systemRole || (isSuperAdmin && role.code !== "system_admin"));
    const lockedHint = role.code === "system_admin" ? '<div class="status-line">系统管理员固定拥有全部权限</div>' : "";
    return `<article class="setting-item rbac-role-card"><div class="rbac-role-card-head"><div><strong>${escapeHtml(role.name)}</strong><span class="status-pill">${role.systemRole ? "系统预置" : "自定义"}</span></div><span class="status-line">${role.assignedUserCount || 0} 个账户使用</span></div><p>${escapeHtml(role.description || "暂无说明")}</p><div class="rbac-permission-tags">${permissionNames.map(name => `<span>${escapeHtml(name)}</span>`).join("")}</div>${lockedHint}${canEdit ? `<div class="form-actions"><button class="link-btn" type="button" data-edit-role="${escapeHtml(role.id)}">编辑角色与权限</button>${role.systemRole ? "" : `<button class="link-btn danger-text" type="button" data-delete-role="${escapeHtml(role.id)}">删除</button>`}</div>` : ""}</article>`;
  }).join("") || '<div class="status-line">暂无角色目录。</div>'}</div></section>`;
}

const rbacModuleLabels = {
  personnel: "人员与能力",
  accounts: "账户与权限",
  settings: "系统设置",
  info: "信息传达",
  maintenance: "维修管控",
  fixed: "固化项目",
  performance: "绩效管理",
  hours: "工时统计",
  attendance: "考勤管理"
};

function openRoleDialog(role = null) {
  const selected = new Set(role?.permissions || []);
  const excluded = new Set(role?.excludedPermissions || []);
  const grouped = new Map();
  (state.rbacCatalog.permissions || []).forEach(permission => {
    if (!grouped.has(permission.module)) grouped.set(permission.module, []);
    grouped.get(permission.module).push(permission);
  });
  $("#roleDialogBody").innerHTML = `<div class="dialog-head"><div><h2>${role ? "编辑角色" : "新增角色"}</h2>${role?.systemRole ? `<div class="status-line">仅超级管理员54002010可受控调整；系统编码与角色类型保持不变，且角色不能删除。当前关联 ${role.assignedUserCount || 0} 个账户。明确撤销不会在重启或升级时补回；重新勾选并保存才会恢复。其他角色的独立授权不受影响。</div>` : ""}</div><button class="icon-btn" data-close="roleDialog" type="button">×</button></div><form id="roleForm" class="entry-grid role-form"><input id="roleId" type="hidden" value="${escapeHtml(role?.id || "")}"><label>角色名称<input id="roleName" value="${escapeHtml(role?.name || "")}" maxlength="60" required></label><label>角色说明<textarea id="roleDescription" rows="3" maxlength="300" placeholder="说明该角色的适用对象和职责">${escapeHtml(role?.description || "")}</textarea></label><div><strong>选择权限</strong><div class="status-line">至少选择一项且必须满足权限依赖；保存后受影响账户需重新登录。下方说明仅解释操作用途，数据范围、业务状态和人员资格仍独立校验。</div><div class="rbac-permission-groups">${[...grouped.entries()].map(([module, permissions]) => `<fieldset><legend>${escapeHtml(rbacModuleLabels[module] || "其他权限")}</legend><div class="check-grid">${permissions.map(permission => `<label class="check-option"><input type="checkbox" name="rolePermissions" value="${escapeHtml(permission.code)}" ${selected.has(permission.code) ? "checked" : ""}>${permissionHelpHtml(permission)}${excluded.has(permission.code) ? " <small>已撤销，不自动补回</small>" : ""}</label>`).join("")}</div></fieldset>`).join("")}</div></div>${role?.systemRole && role.code !== "system_admin" ? '<label>权限变更原因<textarea id="rolePermissionChangeReason" maxlength="500" rows="2" placeholder="撤销或恢复权限时必填"></textarea></label>' : ""}<div class="form-actions"><button class="btn secondary" type="button" data-close="roleDialog">取消</button><button class="btn" type="submit">保存角色</button></div></form>`;
  $("#roleDialog").showModal();
}

function renderGeneralSettings() {
  const settings = state.settings;
  return `<section class="settings-grid"><div class="data-panel setting-list"><strong>分类设置</strong><textarea id="settingsCategories" rows="5">${escapeHtml((settings.categories || []).join("\n"))}</textarea><span class="status-line">每行一个分类，保存后会同步到发布表单和筛选。</span></div>
    <div class="data-panel setting-list"><strong>超期门限</strong><label>信息超期门限天数<input id="settingsOverdueDays" type="number" min="1" max="60" value="${escapeHtml(settings.overdueDays || 3)}"></label><label>即将超期提醒天数<input id="settingsReminderDays" type="number" min="1" max="60" value="${escapeHtml(settings.reminderDays || 1)}"></label></div>
    <div class="data-panel setting-list user-admin-card"><strong>信息批量导入</strong><div class="import-box"><label>Excel / CSV 导入信息<input id="settingsBatchImportFile" type="file" accept=".xlsx,.xls,.csv,.txt"></label><button id="settingsBatchImportBtn" class="btn secondary" type="button">批量导入信息</button><div id="settingsBatchImportResult" class="status-line">列名：日期、类别、标题、原文、发布者。</div></div></div></section><div class="form-actions"><button id="saveSettingsBtn" class="btn" type="button">保存设置</button></div>`;
}

function renderSettings() {
  if (!canOpenSettings()) return;
  const tabs = settingsTabOptions();
  if (!tabs.some(([key]) => key === state.settingsTab)) state.settingsTab = tabs[0]?.[0] || "accounts";
  const content = state.settingsTab === "accounts" ? `<section class="settings-grid">${renderUserManagement()}</section>`
        : state.settingsTab === "roles" ? renderRbacCatalog()
          : state.settingsTab === "audit" ? `<section data-login-audit>正在读取…</section>` : renderGeneralSettings();
  $("#settingsPanel").innerHTML = `<div class="settings-tabs">${tabs.map(([key, label]) => `<button class="chip ${state.settingsTab === key ? "active" : ""}" type="button" data-settings-tab="${key}">${label}</button>`).join("")}</div>${content}`;
  if (state.settingsTab === "accounts") syncUserSelectionUi();
  if(state.settingsTab === "audit") {
    const root=document.querySelector('[data-login-audit]'),accountId=state.user.id;
    import('./login-audit.mjs').then(({mountLoginAudit})=>{if(root?.isConnected&&state.user.id===accountId)mountLoginAudit({root,api:apiRequest,escapeHtml,canExport:hasRbac('audit.export'),accountId});}).catch(error=>{if(root?.isConnected)root.textContent='审计页面加载失败，请切换页签重试：'+error.message;});
  }
}

function renderEntryOptions() {
  $("#entryCategory").innerHTML = (state.settings.categories || []).map(category => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join("");
  renderRecipientPicker();
}

function selectedRecipientIds() {
  return Array.from(state.selectedRecipientIds);
}

function setRecipientSelection(ids) {
  state.allRecipientsInScope = false;
  state.selectedRecipientIds = new Set(ids);
  syncRecipientCheckboxes();
}

function syncRecipientCheckboxes() {
  $$("#recipientOptions input[data-recipient]").forEach(input => {
    input.checked = state.selectedRecipientIds.has(input.dataset.recipient);
  });
  syncRecipientSelectionCount();
}

function visibleRecipientIds() {
  return $$("#recipientOptions input[data-recipient]").map(input => input.dataset.recipient);
}

function renderRecipientPicker() {
  const people = normalizePeople(state.infoPeople || []);
  const options = personnelSelectionOptions(people);
  const selectedCategory = $("#recipientTeamFilter")?.value || "";
  const currentTeam = options.some(item => item.value === selectedCategory) ? selectedCategory : "";
  const currentSearch = ($("#recipientSearch")?.value || "").trim().toLowerCase();
  $("#recipientTeamFilter").innerHTML = personnelSelectionOptionsHtml(people, currentTeam, "全部");
  const visible = people.filter(person => {
    const text = [person.id, person.employeeNo, person.name, personnelSelectionLabel(person)].join(" ").toLowerCase();
    return personnelSelectionMatches(person, currentTeam) && (!currentSearch || text.includes(currentSearch));
  });
  $("#recipientOptions").innerHTML = visible.map(person => `<label class="recipient-option"><span class="recipient-name">${escapeHtml(person.name)}${personnelCadreBadgeHtml(person)}${isCadrePerson(person) ? "" : ` · ${escapeHtml(personnelSelectionLabel(person))}`}</span><input type="checkbox" data-recipient="${escapeHtml(person.id)}" ${state.selectedRecipientIds.has(person.id) ? "checked" : ""}></label>`).join("") || '<div class="status-line">没有匹配人员。</div>';
  syncRecipientSelectionCount();
}

function syncRecipientSelectionCount() {
  const count = $("#recipientSelectedCount");
  if (count) count.textContent = `已选 ${state.selectedRecipientIds.size} 人`;
  const toggle = $("#recipientToggle");
  if (toggle) {
    const hasSelection = state.selectedRecipientIds.size > 0;
    toggle.disabled = !hasSelection && visibleRecipientIds().length === 0;
    const action = hasSelection ? "清空全部已选人员" : "全选当前搜索和分类中的人员";
    toggle.setAttribute("aria-label", action);
    toggle.title = action;
  }
}

function toggleRecipientSelection() {
  setRecipientSelection(state.selectedRecipientIds.size ? [] : visibleRecipientIds());
}

function setOriginalExpanded(expanded) {
  $("#entryForm").classList.toggle("original-expanded", expanded);
  const button = $("#entryOriginalResize");
  button.textContent = expanded ? "收起" : "放大";
  button.setAttribute("aria-expanded", String(expanded));
}

function renderFixedAtaOptions() {
  $("#fixedAta").innerHTML = ataOptions.map(ata => `<option value="${ata}">${ata}</option>`).join("");
  $("#fixedAtaFilter").innerHTML = `<option value="全部">全部</option>` + ataOptions.map(ata => `<option value="${ata}">${ata}</option>`).join("");
}

function filteredFixed() {
  const term = $("#fixedSearch").value.trim().toLowerCase();
  const ata = $("#fixedAtaFilter").value;
  return state.fixedProjects.filter(item => {
    const text = [item.ata, item.title, item.contentHtml, item.references, (item.attachments || []).map(file => file.name).join(" ")].join(" ").toLowerCase();
    return (ata === "全部" || item.ata === ata) && (!term || text.includes(term));
  });
}

function renderFixedProjects() {
  const items = filteredFixed();
  $("#fixedStatus").textContent = `共 ${state.fixedProjects.length} 项 · 当前显示 ${items.length} 项`;
  $("#fixedEmpty").hidden = !!items.length;
  $("#fixedList").innerHTML = items.map(project => `<article class="card fixed-card" data-fixed-id="${escapeHtml(project.id)}">
    <div class="card-row"><span class="tag cat-规定">ATA ${escapeHtml(project.ata)}</span><h2 class="title"><span class="title-text">${escapeHtml(project.title)}</span>${project.attachments?.length ? '<span class="title-meta"><span class="badge attachment-badge">附件</span></span>' : ""}</h2>
    <div class="more-wrap"><button class="more-btn" type="button" data-more>⋯</button><div class="more-menu">${hasRbac("fixed.manage") ? `<button class="item-btn" type="button" data-edit-fixed="${escapeHtml(project.id)}">修改</button><button class="item-btn delete" type="button" data-delete-fixed="${escapeHtml(project.id)}">删除</button>` : ""}</div></div></div>
    <div class="card-row secondary"><span>更新 ${escapeHtml((project.updatedAt || "").slice(0, 10))}</span><span>·</span><button class="link-btn" type="button" data-toggle-panel>展开</button><span>·</span><button class="link-btn" type="button" data-print-fixed="${escapeHtml(project.id)}">打印</button></div>
    <div class="fixed-panel" hidden><div class="rich-view">${sanitizeRichHtml(project.contentHtml || "<p>暂无内容</p>")}</div>${project.references ? `<div class="references"><strong>参考资料：</strong>\n${escapeHtml(project.references)}</div>` : ""}${renderAttachments(project, "fixedProject")}</div>
  </article>`).join("");
}

const maintenanceTabs = [
  ["dispatch", "派工"],
  ["execute", "执行"],
  ["data", "数据"],
  ["report", "报表"],
  ["hours", "工时"],
  ["reviews", "工时评议"],
  ["periods", "工时账期"],
  ["corrections", "工时更正"],
  ["workflows", "流程办理（模拟）"],
  ["standards", "非例行工作库"],
  ["standardReviews", "标准评议"],
  ["publications", "标准准入发布"]
];
const aircraftTypes = ["A319", "A320", "A321", "A330", "B737", "B767", "B777", "B787", "ARJ21", "C919", "大机型", "小机型", "其他"];
const maintenanceOpportunityOptions = ["航前", "航后", "航后/航前", "短停", "热备机", "停场", "附加", "其他", "三方短停", "三方航后", "三方航前"];
const taskStatuses = ["未派工", "已派工", "已提报", "待复核", "已确认"];
const maintenanceSortOptions = [
  ["default", "默认排序"],
  ["aircraftNo:asc", "机号 正序"],
  ["aircraftNo:desc", "机号 倒序"],
  ["stand:asc", "机位 正序"],
  ["stand:desc", "机位 倒序"],
  ["plannedArrival:asc", "落地 正序"],
  ["plannedArrival:desc", "落地 倒序"],
  ["plannedDeparture:asc", "起飞 正序"],
  ["plannedDeparture:desc", "起飞 倒序"]
];
let subtaskCategories=[];
let activeNonroutineCategories=[];
let NONROUTINE_COMBINATION_CATEGORIES=[];
const priorityOptions = ["普通", "重要", "紧急"];
const maintenanceRoleOptions = ["放行", "接机", "送机", "勤务", "例行检查", "例行机内", "例行L/G", "例行发动机", "例行机外", "例行电子"];
const maintenanceSubtaskRoleOptions = ["主做", "检验", "辅助"];
const maintenanceRoleAliases = { "主作": "主做", "航后机内": "例行机内", "航后起落架": "例行L/G", "航后发动机": "例行发动机", "航后外部": "例行机外", "航后电子": "例行电子" };

function maintenanceSubtaskRoles(category, singleRole) {
  return [...nonroutineRolesForCategory(category,singleRole,{testRunSorties:Boolean(state.maintenanceTestRunAuxOnly)})];
}
function maintenanceLegacyCategories(existingCategory='') {
  return [...new Set([...activeNonroutineCategories.filter(category=>category!=='拖机'||existingCategory==='拖机'),...(existingCategory&&subtaskCategories.includes(existingCategory)?[existingCategory]:[])])];
}

async function ensureMaintenanceRules() {
  if (state.maintenanceRuleVersion) return;
  const data = await apiRequest("/maintenance/rules");
  state.maintenanceCategoryStrategies=data.categoryStrategies||null;
  state.maintenanceRules = data.rules || [];state.maintenanceRuleVersion=data.ruleVersion||null;
  state.maintenanceAircraftHours = data.aircraftHours || { version: 0, groups: [] };
}

function maintenanceOperationalTimeValue(value) {
  const match = String(value || "").trim().match(/^(\d{1,4})(\+)?$/);
  if (!match) return null;
  const digits = match[1].padStart(4, "0");
  const hours = Number(digits.slice(0, 2));
  const minutes = Number(digits.slice(2));
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes + (match[2] ? 24 * 60 : 0);
}

function maintenanceLocalDateValue(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function compareMaintenanceOptionalTime(left, right, direction = "asc") {
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  const compared = left - right;
  return direction === "desc" ? -compared : compared;
}

function nonroutineDisplayHours(item){
  const a=item.hourAssessment;
  if(a?.voidInfo)return '已作废';
  if(a?.cancelled)return '评议已取消 · 未入账';
  if(a?.reviewPending){
    const stage=({IN_REVIEW:'评议中',SEALED:'待终审'})[a.reviewState]||'待评议';
    return (a.requestedHours==null?'已提报':'已提报 '+a.requestedHours+'h')+' · '+stage;
  }
  if(a?.syncPending)return a.recognized?.recognizedHours===0?'已认定 0h':(a.recognized?.recognizedHours!=null?'已认定 '+a.recognized.recognizedHours+'h · ':'')+'待处理';
  if(a?.effectiveHours!=null&&a.sourceKind==='REVIEW')return a.effectiveHours===0?'已认定 0h':a.effectiveHours+'h'+(['已提报','待复核'].includes(item.status)?' · 待确认':'');
  return maintenanceStandardHoursLabel(a?.effectiveHours??item.standardHours,Boolean(item.standardId||item.standardSnapshot||a&&!a.pending));
}

function maintenanceStandardHoursLabel(value,allowZero=false) {
  if(value===null||value===undefined||value==='')return "未填写工时";
  const hours = Number(value);
  return Number.isFinite(hours)&&(hours > 0 || allowZero&&hours===0) ? `${hours}h` : "未填写工时";
}

function maintenanceRolesForOpportunity(value) {
  const opportunity = value || "其他";
  if (["短停", "三方短停"].includes(opportunity)) return ["放行", "接机", "送机", "例行检查"];
  if (["航前", "三方航前"].includes(opportunity)) return ["放行", "送机", "勤务", "例行检查"];
  if (["航后", "三方航后"].includes(opportunity)) return ["放行", "接机", "勤务", "例行机内", "例行L/G", "例行发动机", "例行机外", "例行电子"];
  if (opportunity === "停场") return ["放行"];
  return maintenanceRoleOptions;
}

function maintenanceRolesForOwner(ownerType, opportunity, category = "") {
  return ownerType === "subtask" ? maintenanceSubtaskRoles(category) : maintenanceRolesForOpportunity(opportunity);
}

function normalizeMaintenanceRoleForMenu(value, roles) {
  const role = maintenanceRoleAliases[value] || value || "";
  return roles.includes(role) ? role : "";
}

function canManageMaintenance() {
  return hasRbac("maintenance.dispatch.view") || hasRbac("maintenance.review.view");
}

function maintenanceAllowedTabs() {
  const identity=maintenanceCapabilityIdentity();
  return maintenanceTabs.filter(([key]) => key === "dispatch" ? canManageMaintenance()
    : key === 'workflows' ? state.maintenanceWorkflowEnabled && state.maintenanceWorkflowCapsUser===identity && hasRbac('maintenance.workflow.view')
    : key === 'reviews' ? state.maintenanceReviewEnabled && state.maintenanceReviewCapsUser===identity && hasRbac('maintenance.nonroutine.review.view')
    : key === 'corrections' ? state.maintenanceCorrectionsEnabled && state.maintenanceCorrectionCapsUser===identity && ['maintenance.archive.modify','maintenance.hours.period.cross_period.authorize'].some(hasRbac)
    : key === 'publications' ? state.maintenancePublicationEnabled && state.maintenancePublicationCapsUser===identity
    : key === 'standardReviews' ? state.maintenanceStandardReviewEnabled && state.maintenanceStandardReviewCapsUser===identity
    : key === 'periods' ? state.maintenancePeriodsEnabled && state.maintenancePeriodCapsUser===identity && hasRbac('maintenance.hours.period.view')
    : key === 'standards' ? (state.maintenanceLibraryEnabled&&state.maintenanceReviewCapsUser===identity)||((state.maintenanceStandardManagementEnabled||state.maintenanceApprovedImportEnabled)&&state.maintenanceStandardCapsUser===identity)
    : key === "data" ? managementViews().length>0 : key === "execute" ? hasRbac("maintenance.execute.view")
      : key === "report" ? canManageMaintenance() || hasRbac("maintenance.stats.manage.view")
      : key === "hours" && ["maintenance.rules.view", "maintenance.rules.manage"].some(hasRbac));
}

function maintenanceDisplayFlightNo(flight) {
  return ["航前", "三方航前"].includes(flight.workKind || flight.workType || flight.opportunity)
    ? flight.departureFlightNo || flight.flightNo || ""
    : flight.flightNo || flight.departureFlightNo || "";
}

function maintenanceTitle(flight) {
  return [maintenanceDisplayFlightNo(flight), flight.aircraftNo, flight.workKind || flight.workType].filter(Boolean).join(" · ") || "未命名航班任务";
}

function maintenanceOpportunityTag(flight) {
  const opportunity = flight.workKind || flight.workType || "其他";
  const colors = {
    "航前": ["#E0F2FE", "#0369A1"],
    "航后": ["#EDE9FE", "#6D28D9"],
    "航后/航前": ["#DBEAFE", "#1D4ED8"],
    "短停": ["#DCFCE7", "#047857"],
    "热备机": ["#FEF3C7", "#B45309"],
    "停场": ["#FEE2E2", "#B91C1C"],
    "附加": ["#F1F5F9", "#475569"],
    "其他": ["#E5E7EB", "#4B5563"],
    "三方短停": ["#CCFBF1", "#0F766E"],
    "三方航后": ["#FCE7F3", "#BE185D"],
    "三方航前": ["#FFEDD5", "#C2410C"]
  };
  const [background, color] = colors[opportunity] || colors["其他"];
  return `<span class="maintenance-opportunity-tag" style="--opportunity-bg:${background};--opportunity-color:${color}">${escapeHtml(opportunity)}</span>`;
}

function maintenanceFlightPrimaryHtml(flight) {
  const date = maintenanceFlightMonthDay(flight.date);
  return `<strong class="maintenance-flight-primary">${maintenanceOpportunityTag(flight)}<span class="maintenance-aircraft-no">${escapeHtml(flight.aircraftNo || "-")}</span>${flight.flightNo ? `<span class="maintenance-flight-no">${escapeHtml(flight.flightNo)}</span>` : ""}<span class="maintenance-flight-separator"> · </span><span class="maintenance-aircraft-type">${escapeHtml(flight.aircraftType || "-")}</span>${date ? `<span class="maintenance-flight-date"> · ${escapeHtml(date)}</span>` : ""}</strong>`;
}

function maintenanceFlightSecondaryHtml(flight) {
  const location = `<span class="maintenance-location-tag">${escapeHtml(flight.locationName || "青岛")}</span>`;
  const stand = `<span class="maintenance-stand-tag">机位 ${escapeHtml(flight.stand || "-")}</span>`;
  const departure = flight.departureFlightNo ? `<span class="maintenance-flight-no">${escapeHtml(flight.departureFlightNo)}</span>` : "";
  return `<span class="maintenance-flight-secondary">${stand}${flight.flightNo ? `<span class="maintenance-time-tag">落地 ${escapeHtml(flight.plannedArrival || "-")}</span>` : ""}<span class="maintenance-time-tag">起飞 ${escapeHtml(flight.plannedDeparture || "-")}</span>${departure}${location}</span>`;
}

// Shared opportunity header: homepage opens execution; execution toggles its details.
function maintenanceExecuteHeaderHtml(flight, { home = false, expanded = false } = {}) {
  const id = escapeHtml(flight.id);
  const action = home ? `data-home-maint-goto="${id}"` : `data-maint-execute-toggle="${id}" aria-expanded="${expanded ? "true" : "false"}"`;
  const label = home ? `打开维修机会：${maintenanceTitle(flight)}` : `${expanded ? "收起" : "展开"}维修机会`;
  const subtaskCount = (flight.subtasks || []).filter(t=>!t.hourAssessment?.voidInfo).length;
  const draftCount = flight.nonroutineDraft?.items?.length || 0;
  const complete = flight.status === "已提报" && flight.personalReportProgress?.allAssignedWorkComplete
    ? '<span class="execute-personal-complete-check" role="img" aria-label="个人相关工作已全部提报" title="个人相关工作已全部提报"></span>' : "";
  const date = maintenanceFlightMonthDay(flight.date);
  const arrival = flight.flightNo ? `<span class="maintenance-time-tag">落 ${escapeHtml(flight.plannedArrival || "-")}</span>
      <span class="maintenance-flight-no">${escapeHtml(flight.flightNo)}</span>` : "";
  const departure = flight.departureFlightNo ? `<span class="maintenance-flight-no">${escapeHtml(flight.departureFlightNo)}</span>` : "";
  return `<div class="execute-opportunity-header">
    <button class="execute-flight-toggle" type="button" ${action} aria-label="${escapeHtml(label)}">
      <span class="maintenance-flight-identity execute-opportunity-rows">
        <strong class="maintenance-flight-primary execute-tag-box">${maintenanceOpportunityTag(flight)}</strong>
        <span class="execute-opportunity-line maintenance-flight-secondary">
          <strong class="maintenance-flight-primary"><span class="maintenance-aircraft-no">${escapeHtml(flight.aircraftNo || "-")}</span><span class="maintenance-flight-separator">·</span><span class="maintenance-aircraft-type">${escapeHtml(flight.aircraftType || "-")}</span></strong>
          ${arrival}
        </span>
        <span class="maintenance-flight-secondary execute-tag-box"><span class="maintenance-stand-tag">${escapeHtml(flight.stand || "-")}</span></span>
        <span class="execute-opportunity-line maintenance-flight-secondary">
          <span class="maintenance-time-tag">起 ${escapeHtml(flight.plannedDeparture || "-")}</span>
          ${departure}
          <strong class="maintenance-flight-primary"><span class="maintenance-location-tag">${escapeHtml(flight.locationName || "青岛")}</span>${date ? `<span class="maintenance-flight-date">· ${escapeHtml(date)}</span>` : ""}</strong>
        </span>
      </span>
      <span class="execute-flight-head-meta">${complete}${maintenanceStatusBadge(flight.status || "已派工", "", "", "", flight)}<span class="execute-subtask-count ${subtaskCount > 0 ? "has-items" : ""}">非例行 ${subtaskCount} 项</span>${draftCount ? `<span class="execute-subtask-count draft-count">草稿 ${draftCount} 项</span>` : ""}</span>
    </button>
    ${String(flight.remark || "").trim() ? `<button class="maintenance-remark-indicator" type="button" ${home ? `data-home-maint-goto="${id}"` : `data-maint-remark-view="${id}"`} aria-label="${home ? "进入执行页查看维修机会备注" : "查看维修机会备注"}" title="查看维修机会备注"><span class="maintenance-remark-symbol" aria-hidden="true"></span></button>` : ""}
  </div>`;
}

function maintenanceAssigneeGroups(item, ownerType = "flight") {
  const grouped = new Map();
  for (const person of item.assignments || []) {
    const role = maintenanceRoleAliases[person.role] || person.role || "未设置";
    if (!grouped.has(role)) grouped.set(role, []);
    const names = grouped.get(role);
    const name = person.userName || "未知人员";
    if (!names.includes(name)) names.push(name);
  }
  if (!grouped.size) return [];
  const order = maintenanceRolesForOwner(ownerType, item.workKind || item.workType || "其他", item.category || "");
  return [...grouped.entries()]
    .sort(([left], [right]) => {
      const leftIndex = order.indexOf(left);
      const rightIndex = order.indexOf(right);
      return (leftIndex < 0 ? order.length : leftIndex) - (rightIndex < 0 ? order.length : rightIndex);
    });
}

function maintenanceAssignees(item, ownerType = "flight") {
  const groups = maintenanceAssigneeGroups(item, ownerType);
  return groups.length ? groups.map(([role, names]) => `${role}：${names.join("、")}`).join("；") : "未派工";
}

function maintenanceAssigneesHtml(item, ownerType = "flight") {
  const groups = maintenanceAssigneeGroups(item, ownerType);
  if (!groups.length) return '<span class="maintenance-assignment-names">未派工</span>';
  return groups.map(([role, names], index) => `${index ? '<span class="maintenance-assignment-separator">；</span>' : ""}<span class="maintenance-assignment-group"><strong class="maintenance-assignment-role">${escapeHtml(role)}：</strong><span class="maintenance-assignment-names">${escapeHtml(names.join("、"))}</span></span>`).join("");
}

function maintenanceReportProgressHtml(flight, compact = false) {
  const segments = flight?.reportProgress?.segments || [];
  if (!segments.length) return "";
  const description = `已提报：${segments.map(segment => `${segment.label}${segment.status}`).join("，")}`;
  if (compact) {
    return `<span class="execute-report-status-segments" aria-hidden="true">${segments.map(segment => `<span class="execute-report-status-part ${segment.status === "已提报" ? "submitted" : segment.status === "无需报工" ? "skipped" : "pending"}" style="--report-color:${escapeHtml(segment.color)}"></span>`).join("")}</span>
      <span class="execute-report-status-label" aria-hidden="true">已提报</span>`;
  }
  return `<div class="maintenance-report-progress" aria-label="${escapeHtml(description)}">${segments.map(segment => `<div class="maintenance-report-segment ${segment.status === "已提报" ? "submitted" : segment.status === "无需报工" ? "skipped" : "pending"}" style="--report-color:${escapeHtml(segment.color)}"><strong>${escapeHtml(segment.label)}</strong><span>${escapeHtml(segment.status)}</span></div>`).join("")}</div>`;
}

function maintenanceReportTypeSubmitted(flight, reportType) {
  return ["已提报", "待复核", "已确认"].includes(flight?.reportProgress?.batches?.[reportType]?.status || "");
}

function maintenanceLockedDispatchRoles(flight, ownerType) {
  const locked = new Set();
  if (ownerType === "subtask") {
    if (maintenanceReportTypeSubmitted(flight, "nonroutine")) maintenanceSubtaskRoleOptions.forEach(role => locked.add(role));
    return locked;
  }
  if (maintenanceReportTypeSubmitted(flight, "release")) locked.add("放行");
  if (maintenanceReportTypeSubmitted(flight, "routine")) {
    maintenanceRolesForOpportunity(flight?.workKind || flight?.workType || "其他")
      .filter(role => role !== "放行")
      .forEach(role => locked.add(role));
  }
  return locked;
}

function maintenanceStatusBadge(status, dispatchTarget = "", reviewFlightId = "", reviewFocus = "", item = null) {
  const cls = status === "已确认" ? "ok" : status === "待复核" ? "warn" : status === "已提报" ? "submitted" : "";
  const ownerType = dispatchTarget.split(":")[0] || "flight";
  const flight = ownerType === "subtask" && item ? findMaintenanceSubtask(item.id).flight : item;
  const submittedCanDispatch = status === "已提报" && item && maintenanceLockedDispatchRoles(flight, ownerType).size < maintenanceRolesForOwner(ownerType, flight?.workKind || flight?.workType || "其他", ownerType === "subtask" ? item.category : "").length;
  if (dispatchTarget && canManageMaintenance() && (["未派工", "已派工"].includes(status) || submittedCanDispatch)) {
    const segmented = status === "已提报" && flight?.reportProgress?.segments?.length;
    const description = segmented ? `已提报：${flight.reportProgress.segments.map(segment => `${segment.label}${segment.status}`).join("，")}` : status;
    return `<button class="status-badge status-action ${cls} ${segmented ? "execute-report-status" : ""}" type="button" data-maint-dispatch="${escapeHtml(dispatchTarget)}" title="${status === "已提报" ? "调整尚未提报类别的人员" : "点击派工"}" aria-label="${escapeHtml(description)}">${segmented ? maintenanceReportProgressHtml(flight, true) : escapeHtml(status)}</button>`;
  }
  if (reviewFlightId && hasRbac("maintenance.review.view") && ["待复核", "已确认"].includes(status)) {
    return `<button class="status-badge status-action ${cls}" type="button" data-maint-review="${escapeHtml(reviewFlightId)}" data-maint-review-focus="${escapeHtml(reviewFocus)}" title="查看并复核任务树">${escapeHtml(status)}</button>`;
  }
  if (status === "已提报" && item?.reportProgress?.segments?.length) {
    const description = `已提报：${item.reportProgress.segments.map(segment => `${segment.label}${segment.status}`).join("，")}`;
    return `<span class="status-badge execute-report-status" role="img" aria-label="${escapeHtml(description)}" title="${escapeHtml(description)}">${maintenanceReportProgressHtml(item, true)}</span>`;
  }
  return `<span class="status-badge ${cls}">${escapeHtml(status || "未派工")}</span>`;
}

function voidedSubtasks(flight){
  const entries=(flight.subtasks||[]).filter(t=>t.hourAssessment?.voidInfo);
  if(!entries.length)return '';
  return `<details class="mw-note"><summary>已作废工作（${entries.length} 项）</summary>${entries.map(t=>{
    const v=t.hourAssessment.voidInfo;
    return `<p>${escapeHtml(t.title)} · 已作废 · —</p><small>${escapeHtml(v.reason)} · ${escapeHtml(v.actor)} · ${escapeHtml(v.date.slice(0,10))}</small>`;
  }).join('')}</details>`;
}
function maintenanceSubtaskCard(flight, item) {
  const confirmed = flight.status === "已确认" || Boolean(flight.archivedAt);
  const pendingReview = !confirmed && flight.status === "待复核";
  const protectedDelete = confirmed || pendingReview;
  const canDelete = !item.hourAssessment && hasRbac("maintenance.content.manage") && (!confirmed || hasRbac("maintenance.archive.modify"));
  return `<article class="maintenance-subtask" ${hasRbac("maintenance.content.manage") ? `data-maint-edit-target="subtask:${escapeHtml(item.id)}" title="双击修改"` : ""}>
    <div class="maintenance-subtask-main">
      <strong>${escapeHtml(item.title || "未填写标题")}</strong>
      <span>${escapeHtml(nonroutineCategoryLabel(item.category || "-"))} · ${escapeHtml(nonroutineDisplayHours(item))} · ${escapeHtml(maintenanceAssignees(item, "subtask"))}</span>
    </div>
    <div class="actions">
      ${maintenanceStatusBadge(item.status, `subtask:${item.id}`, flight.id, `subtask:${item.id}`, item)}
      ${canDelete ? `<button class="link-btn danger-text" type="button" data-maint-delete-subtask="${escapeHtml(item.id)}" data-maint-delete-protected="${protectedDelete ? "true" : "false"}">删除</button>` : ""}
    </div>
  </article>`;
}

function maintenanceDraftSubtaskCard(item) {
  const roleOrder = maintenanceSubtaskRoles(item.category,item.standardSnapshot?.allocationRole||item.selectionStandard?.allocationRole||item.hourAssessment?.standard?.allocationRole||item.allocationRole);
  const groups = new Map(roleOrder.map(role => [role, []]));
  (item.entries || []).forEach(entry => {
    if (!groups.has(entry.role) || !entry.userName) return;
    const names = groups.get(entry.role);
    if (!names.includes(entry.userName)) names.push(entry.userName);
  });
  const people = roleOrder
    .filter(role => groups.get(role)?.length)
    .map(role => `<span><strong>${escapeHtml(role)}：</strong>${escapeHtml(groups.get(role).join("、"))}</span>`)
    .join("");
  return `<article class="maintenance-subtask maintenance-subtask-draft">
    <div class="maintenance-subtask-main">
      <strong>${escapeHtml(item.title || "未命名非例行")}</strong>
      <span>${escapeHtml(nonroutineCategoryLabel(item.category || "其他"))} · ${escapeHtml(item.standardHours === "" ? "-" : item.standardHours || 0)}h</span>
      ${people ? `<div class="maintenance-draft-people">${people}</div>` : ""}
    </div>
    <span class="status-badge draft">草稿</span>
  </article>`;
}

function maintenanceFlightCard(flight) {
  const subtaskCount = (flight.subtasks || []).filter(t=>!t.hourAssessment?.voidInfo).length;
  const draftItems = flight.nonroutineDraft?.items || [];
  const draftCount = draftItems.length;
  const expanded = state.maintenanceDispatchOpenFlightId === flight.id;
  const nonroutineExpanded = state.maintenanceDispatchOpenNonroutineIds.has(flight.id);
  const roleGroups = new Map();
  (flight.assignments || []).forEach(item => {
    if (!roleGroups.has(item.role)) roleGroups.set(item.role, []);
    const names = roleGroups.get(item.role);
    if (!names.includes(item.userName)) names.push(item.userName);
  });
  const roleOrder = maintenanceRolesForOpportunity(flight.workKind || flight.workType || "其他");
  const roster = [...roleGroups.entries()].sort(([left], [right]) => roleOrder.indexOf(left) - roleOrder.indexOf(right));
  const releaseBatch = flight.reportProgress?.batches?.release;
  const routineBatch = flight.reportProgress?.batches?.routine;
  const releaseSubmitted = maintenanceReportTypeSubmitted(flight, "release");
  const submittedRoutineRoles = maintenanceReportTypeSubmitted(flight, "routine")
    ? new Set((routineBatch?.entries || []).map(item => maintenanceRoleAliases[item.role] || item.role))
    : new Set();
  const confirmedDelete = flight.status === "已确认" || Boolean(flight.archivedAt);
  const protectedDelete = confirmedDelete || flight.status === "待复核";
  const canDelete = hasRbac("maintenance.opportunity.delete") && (!confirmedDelete || hasRbac("maintenance.archive.modify"));
  return `<article class="maintenance-card maintenance-flight-card ${expanded ? "expanded" : "collapsed"}" data-maint-dispatch-card="${escapeHtml(flight.id)}" ${hasRbac("maintenance.opportunity.update") ? `data-maint-edit-target="flight:${escapeHtml(flight.id)}" title="单击展开，双击修改"` : ""}>
    <div class="maintenance-card-head">
      <div class="maintenance-flight-identity">
        ${maintenanceFlightPrimaryHtml(flight)}
        ${maintenanceFlightSecondaryHtml(flight)}
      </div>
      <div class="actions">${maintenanceStatusBadge(flight.status, `flight:${flight.id}`, flight.id, `flight:${flight.id}`, flight)}${canDelete ? `<button class="link-btn danger-text" type="button" data-maint-delete-flight="${escapeHtml(flight.id)}" data-maint-delete-protected="${protectedDelete ? "true" : "false"}">删除</button>` : ""}</div>
    </div>
    <div class="maintenance-progress"><span class="maintenance-assignment-prefix">派工：</span>${maintenanceAssigneesHtml(flight, "flight")}</div>
    ${expanded ? `<div class="maintenance-dispatch-detail">
      ${roster.length ? `<div class="execute-role-roster maintenance-dispatch-roster">${roster.map(([role, names]) => {
        const normalizedRole = maintenanceRoleAliases[role] || role;
        const submitted = normalizedRole === "放行" ? releaseSubmitted && Boolean(releaseBatch) : submittedRoutineRoles.has(normalizedRole);
        return `<div class="execute-role-row ${submitted ? `submitted ${normalizedRole === "放行" ? "release" : "routine"}` : ""}"><strong>${escapeHtml(role)}</strong><span>${escapeHtml(names.join("、"))}</span></div>`;
      }).join("")}</div>` : ""}
      ${flight.remark ? `<div class="original compact maintenance-remark-text">${escapeHtml(flight.remark)}</div>` : ""}
    </div>` : ""}
    <div class="maintenance-children ${nonroutineExpanded ? "open" : ""}">
      <div class="maintenance-child-head">
        <button class="maintenance-child-toggle" type="button" data-maint-toggle-subtasks="${escapeHtml(flight.id)}" aria-expanded="${nonroutineExpanded ? "true" : "false"}"><span>＋ 非例行 <b class="maintenance-child-count ${subtaskCount ? "has-items" : ""}">${subtaskCount}</b> 项${draftCount ? ` · 草稿 <b class="maintenance-child-count draft-count">${draftCount}</b> 项` : ""}</span></button>
        ${canManageMaintenance() ? `<div class="maintenance-child-actions">${hasRbac("maintenance.content.manage")?`<button class="link-btn" type="button" data-maint-add-subtask="${escapeHtml(flight.id)}">新增</button>`:""}${!flight.archivedAt && ["未派工", "已派工", "已提报"].includes(flight.status) ? `<button class="link-btn maintenance-remark-action ${String(flight.remark || "").trim() ? "has-remark" : ""}" type="button" data-maint-remark-edit="${escapeHtml(flight.id)}" aria-label="备注，${String(flight.remark || "").trim() ? "已有内容" : "暂无内容"}">备注</button>` : ""}</div>` : ""}
      </div>
      ${nonroutineExpanded ? `<div class="maintenance-subtask-list">${(flight.subtasks || []).filter(t=>!t.hourAssessment?.voidInfo).map(item => maintenanceSubtaskCard(flight, item)).join("")}${voidedSubtasks(flight)}${draftItems.map(maintenanceDraftSubtaskCard).join("")}${!flight.subtasks?.length && !draftCount ? '<div class="status-line">暂无非例行。</div>' : ""}</div>` : ""}
    </div>
  </article>`;
}

function maintenanceAssignmentsForMeFrom(flights) {
  const groups = (flights || []).map((flight, index) => {
    const mainAssignments = (flight.assignments || []);
    const mine = mainAssignments.filter(assignment => assignment.personId === state.user.personId && ["已派工", "已提报"].includes(assignment.status));
    const subtasks = [];
    (flight.subtasks || []).forEach(item => {
      (item.assignments || []).filter(assignment => assignment.personId === state.user.personId && ["已派工", "已提报"].includes(assignment.status))
        .forEach(assignment => subtasks.push({ item, ownerType: "subtask", assignment }));
    });
    return { flight, mainAssignments, mine, subtasks, index };
  }).filter(group => group.mine.length || group.subtasks.length || group.flight.draftMember);
  const groupPriority = flight => {
    if (flight.status === "已派工") return 0;
    const personal = flight.personalReportProgress || {};
    if (personal.hasPendingWork) return 1;
    if (personal.awaitingFinalConfirmation) return 3;
    return 2;
  };
  return groups.sort((left, right) => {
    const date = String(right.flight.date || "").localeCompare(String(left.flight.date || ""), "zh-CN", { numeric: true });
    if (date) return date;
    const priority = groupPriority(left.flight) - groupPriority(right.flight);
    if (priority) return priority;
    const direction = state.maintenanceExecuteTimeSort === "asc" ? "asc" : "desc";
    const leftArrival = maintenanceOperationalTimeValue(left.flight.plannedArrival);
    const rightArrival = maintenanceOperationalTimeValue(right.flight.plannedArrival);
    const leftDeparture = maintenanceOperationalTimeValue(left.flight.plannedDeparture);
    const rightDeparture = maintenanceOperationalTimeValue(right.flight.plannedDeparture);
    const time = compareMaintenanceOptionalTime(leftArrival ?? leftDeparture, rightArrival ?? rightDeparture, direction);
    if (time) return time;
    const departure = compareMaintenanceOptionalTime(leftDeparture, rightDeparture, direction);
    if (departure) return departure;
    const updated = String(right.flight.updatedAt || right.flight.createdAt || "")
      .localeCompare(String(left.flight.updatedAt || left.flight.createdAt || ""), "zh-CN", { numeric: true });
    return updated || left.index - right.index;
  });
}

function maintenanceAssignmentsForMe() {
  return maintenanceAssignmentsForMeFrom(state.maintenanceFlights);
}

function sortMaintenanceFlights(items, sortValue) {
  if (!sortValue || sortValue === "default") {
    return items.map((item, index) => ({ item, index })).sort((left, right) => {
      const date = String(right.item.date || "").localeCompare(String(left.item.date || ""), "zh-CN", { numeric: true });
      if (date) return date;
      const arrival = compareMaintenanceOptionalTime(maintenanceOperationalTimeValue(left.item.plannedArrival), maintenanceOperationalTimeValue(right.item.plannedArrival), "desc");
      if (arrival) return arrival;
      const departure = compareMaintenanceOptionalTime(maintenanceOperationalTimeValue(left.item.plannedDeparture), maintenanceOperationalTimeValue(right.item.plannedDeparture), "desc");
      if (departure) return departure;
      const updated = String(right.item.updatedAt || right.item.createdAt || "")
        .localeCompare(String(left.item.updatedAt || left.item.createdAt || ""), "zh-CN", { numeric: true });
      return updated || left.index - right.index;
    }).map(entry => entry.item);
  }
  const [field, direction] = sortValue.split(":");
  const sortableFields = new Set(["aircraftNo", "stand", "plannedArrival", "plannedDeparture"]);
  if (!sortableFields.has(field)) return items;
  return items.map((item, index) => ({ item, index })).sort((left, right) => {
    const a = String(left.item[field] || "").trim();
    const b = String(right.item[field] || "").trim();
    if (!a && !b) return left.index - right.index;
    if (!a) return 1;
    if (!b) return -1;
    const compared = ["plannedArrival", "plannedDeparture"].includes(field)
      ? compareMaintenanceOptionalTime(maintenanceOperationalTimeValue(a), maintenanceOperationalTimeValue(b), direction)
      : a.localeCompare(b, "zh-CN", { numeric: true, sensitivity: "base" }) * (direction === "desc" ? -1 : 1);
    return compared || left.index - right.index;
  }).map(entry => entry.item);
}

function maintenanceSortOptionsHtml(selected) {
  return maintenanceSortOptions.map(([value, label]) => `<option value="${value}" ${value === selected ? "selected" : ""}>${label}</option>`).join("");
}

function maintenanceStatusMenuHtml(side, selectedStatuses) {
  const selected = selectedStatuses instanceof Set ? selectedStatuses : new Set();
  const selectedLabels = taskStatuses.filter(status => selected.has(status));
  const summary = selectedLabels.length === 1 ? selectedLabels[0] : `${selectedLabels.length} 个状态`;
  const sideLabel = side === "left" ? "左侧" : "右侧";
  return `<details class="maintenance-status-menu" data-maint-status-menu="${side}">
    <summary class="maintenance-status-filter" aria-label="${sideLabel}状态筛选" title="${escapeHtml(selectedLabels.join("、"))}">${escapeHtml(summary)}</summary>
    <div class="maintenance-status-options" role="group" aria-label="${sideLabel}状态筛选选项">${taskStatuses.map(status => `<label><input type="checkbox" data-maint-status-option="${side}" value="${escapeHtml(status)}" ${selected.has(status) ? "checked" : ""}><span>${escapeHtml(status)}</span></label>`).join("")}</div>
  </details>`;
}

function maintenanceLocationMenuHtml(kind, selected) {
  const locations = state.maintenanceLocations || [];
  const selectedNames = locations.filter(item => selected.has(item.id)).map(item => item.name);
  const label = selectedNames.length ? selectedNames.length === 1 ? selectedNames[0] : `${selectedNames.length} 个地点` : "全部地点";
  return `<details class="maintenance-status-menu maintenance-location-menu"><summary class="maintenance-status-filter" aria-label="作业地点筛选" title="${escapeHtml(selectedNames.join("、") || "全部地点")}">${escapeHtml(label)}</summary>
    <div class="maintenance-status-options" role="group" aria-label="作业地点">${locations.map(item => `<label><input type="checkbox" data-maint-location-option="${kind}" value="${escapeHtml(item.id)}" ${selected.has(item.id) ? "checked" : ""}><span>${escapeHtml(item.name)}</span></label>`).join("")}</div></details>`;
}

function maintenanceOpportunityMenuHtml() {
  const selected = state.maintenanceOpportunityFilters instanceof Set
    ? state.maintenanceOpportunityFilters
    : new Set(maintenanceOpportunityOptions);
  const selectedLabels = maintenanceOpportunityOptions.filter(item => selected.has(item));
  const summary = selectedLabels.length === maintenanceOpportunityOptions.length
    ? "维修机会"
    : selectedLabels.length === 1
      ? selectedLabels[0]
      : selectedLabels.length ? `已选 ${selectedLabels.length} 项` : "未选择";
  const open = document.querySelector(".maintenance-opportunity-menu[open]");
  return `<details class="maintenance-opportunity-menu"${open ? " open" : ""}>
    <summary class="maintenance-opportunity-filter" aria-label="维修机会筛选" title="${escapeHtml(selectedLabels.join("、"))}">${escapeHtml(summary)}</summary>
    <div class="maintenance-opportunity-options" role="group" aria-label="维修机会筛选选项">
      <button class="maintenance-opportunity-select-all" type="button" data-maint-opportunity-all>${selectedLabels.length === maintenanceOpportunityOptions.length ? "全部取消" : "全部选择"}</button>
      ${maintenanceOpportunityOptions.map(item => `<label><input type="checkbox" data-maint-opportunity-option value="${escapeHtml(item)}" ${selected.has(item) ? "checked" : ""}><span>${escapeHtml(item)}</span></label>`).join("")}
    </div>
  </details>`;
}

function maintenanceDispatchCountsHtml() {
  const counts = state.maintenanceDispatchCounts;
  if (!counts) return "";
  const primary = ["航前", "短停", "航后", "停场", "热备机", "三方短停", "航后/航前"];
  const order = [...primary, ...maintenanceOpportunityOptions.filter(kind => !primary.includes(kind))];
  const visible = order.filter(kind => counts[kind] > 0 && state.maintenanceOpportunityFilters.has(kind));
  const total = visible.reduce((sum, kind) => sum + counts[kind], 0);
  const label = kind => `<span>${escapeHtml(kind)}<b>${counts[kind]}</b></span>`;
  return `<div class="maintenance-dispatch-counts" aria-label="维修机会统计" role="status">
    <strong>共<b>${total}</b> 项</strong>${visible.map(label).join("")}
  </div>`;
}

function renderMaintenanceDispatch() {
  const currentFlightIds = new Set((state.maintenanceFlights || []).map(flight => flight.id));
  for (const flightId of state.maintenanceDispatchOpenNonroutineIds) {
    if (!currentFlightIds.has(flightId)) state.maintenanceDispatchOpenNonroutineIds.delete(flightId);
  }
  const search = state.maintenanceFlightSearch.trim().toLowerCase();
  const flights = (state.maintenanceFlights || []).filter(flight => {
    const opportunity = flight.workKind || flight.workType || "其他";
    const flightDate = inputDateValue(flight.date);
    if (state.maintenanceStartDate && flightDate < state.maintenanceStartDate) return false;
    if (state.maintenanceEndDate && flightDate > state.maintenanceEndDate) return false;
    if (state.maintenanceOpportunityFilters instanceof Set && !state.maintenanceOpportunityFilters.has(opportunity)) return false;
    if (!search) return true;
    const assignedNames = [
      ...(flight.assignments || []).map(item => item.userName),
      ...(flight.subtasks || []).flatMap(item => (item.assignments || []).map(assignment => assignment.userName))
    ];
    return [flight.flightNo, flight.departureFlightNo, flight.aircraftNo, flight.stand, flight.aircraftType, opportunity, ...assignedNames]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(search);
  });
  ensureMaintenanceDispatchStatusDefaults();
  const renderColumn = (side, selectedStatuses) => {
    const sortValue = side === "left" ? state.maintenanceLeftSort : state.maintenanceRightSort;
    const selectedLocations = side === 'left' ? state.maintenanceLeftLocations : state.maintenanceRightLocations;
    const items = sortMaintenanceFlights(flights.filter(flight => selectedStatuses.has(flight.status || "未派工") && (!selectedLocations.size || selectedLocations.has(flight.locationId))), sortValue);
    return `<section class="maintenance-dispatch-column maintenance-dispatch-column-${side}" data-maintenance-column="${side}">
      <div class="maintenance-column-tools">
        ${maintenanceStatusMenuHtml(side, selectedStatuses)}
        ${maintenanceLocationMenuHtml(side, selectedLocations)}
        <select class="maintenance-sort-filter" data-maint-sort-filter="${side}" aria-label="${side === "left" ? "左侧" : "右侧"}任务排序">${maintenanceSortOptionsHtml(sortValue)}</select>
        <span>${items.length} 项</span>
      </div>
      <div class="maintenance-list">${items.map(maintenanceFlightCard).join("") || '<div class="status-line">暂无符合筛选条件的任务。</div>'}</div>
    </section>`;
  };
  return `<section class="data-panel maintenance-panel">
    <div class="maintenance-dispatch-actions">
      <div class="maintenance-dispatch-filters">
        <div class="maintenance-date-filter">
          <div class="maintenance-date-inputs">
            <input id="maintenanceStartDateFilter" type="date" value="${escapeHtml(state.maintenanceStartDate || "")}" aria-label="航班开始日期">
            <span aria-hidden="true">–</span>
            <input id="maintenanceEndDateFilter" type="date" value="${escapeHtml(state.maintenanceEndDate || "")}" aria-label="航班结束日期">
          </div>
        </div>
        ${maintenanceOpportunityMenuHtml()}
        <input id="maintenanceFlightSearch" class="search" type="search" placeholder="航班 / 机号 / 人员" value="${escapeHtml(state.maintenanceFlightSearch)}" aria-label="搜索航班、机号、机位、机型或人员">
      </div>
      <div class="actions">${hasRbac("maintenance.opportunity.import") || hasRbac("maintenance.assignment.manage") ? '<button class="btn secondary" type="button" data-maint-import>导入</button>' : ""}${hasRbac("maintenance.opportunity.create") ? '<button class="btn" type="button" data-maint-create-flight aria-label="新建维修机会">新建</button>' : ""}</div>
    </div>
    ${state.maintenanceImportNotice ? `<p class="status-line" role="status">${escapeHtml(state.maintenanceImportNotice)}</p>` : ''}
    ${maintenanceDispatchCountsHtml()}
    <div class="maintenance-dispatch-board">${renderColumn("left", state.maintenanceLeftStatuses)}${renderColumn("right", state.maintenanceRightStatuses)}</div>
    ${state.maintenanceNextCursor ? '<div class="maintenance-list-more"><button class="btn secondary" type="button" data-maint-load-more>继续加载</button></div>' : ""}
  </section>`;
}

function renderMaintenanceExecute() {
  const groups = maintenanceAssignmentsForMe();
  const visibleFlightIds = new Set(groups.map(group => group.flight.id));
  if (!visibleFlightIds.has(state.maintenanceExecuteOpenFlightId)) state.maintenanceExecuteOpenFlightId = "";
  const executeDateKey = date => date || "__undated__";
  const visibleDates = new Set(groups.map(group => executeDateKey(group.flight.date)));
  if (!visibleDates.has(state.maintenanceExecuteOpenDate)) state.maintenanceExecuteOpenDate = "";
  const personNamesHtml = (entries, highlightSelf = true) => {
    const seen = new Set();
    const people = (entries || []).reduce((result, entry) => {
      const person = typeof entry === "string"
        ? { personId: "", userName: entry }
        : { personId: entry?.personId || "", userName: entry?.userName || entry?.name || "" };
      if (!person.userName) return result;
      const key = person.personId || `name:${person.userName}`;
      if (seen.has(key)) return result;
      seen.add(key);
      result.push(person);
      return result;
    }, []);
    if (!people.length) return "-";
    return people.map((person, index) => {
      const isSelf = highlightSelf && (
        (person.personId && person.personId === state.user?.id)
        || (!person.personId && person.userName === state.user?.name)
      );
      return `${index ? "、" : ""}<span class="execute-person-name${isSelf ? " is-self" : ""}">${escapeHtml(person.userName)}</span>`;
    }).join("");
  };
  const nonroutineHtml = flight => {
    const batchEntries = flight.reportProgress?.batches?.nonroutine?.entries || [];
    const formalItems = (flight.subtasks || []).map(item => ({ ...item, draft: false }));
    const draftItems = (flight.nonroutineDraft?.items || []).map(item => ({
      ...item,
      id: item.clientId || item.id || "",
      assignments: item.entries || [],
      draft: true
    }));
    return [...formalItems, ...draftItems].map(item => {
      const entries = item.draft ? [] : batchEntries.filter(entry => entry.ownerId === item.id);
      const source = entries.length ? entries : (item.assignments || []);
      const grouped = new Map();
      source.forEach(entry => {
        if (!entry.role || !entry.userName) return;
        grouped.set(entry.role, [...(grouped.get(entry.role) || []), entry]);
      });
      const orderedRoles = [
        ...maintenanceSubtaskRoleOptions.filter(role => grouped.has(role)),
        ...[...grouped.keys()].filter(role => !maintenanceSubtaskRoleOptions.includes(role))
      ];
      const peopleHtml = orderedRoles.length
        ? orderedRoles.map(role => {
          return `<span class="execute-nonroutine-person-group"><strong>${escapeHtml(role)}：</strong><span>${personNamesHtml(grouped.get(role) || [])}</span></span>`;
        }).join("")
        : `<div class="execute-nonroutine-empty">尚未派工</div>`;
      return `<section class="execute-nonroutine-item ${item.draft ? "draft" : ""}">
        <div class="execute-nonroutine-head"><strong class="execute-nonroutine-title">${escapeHtml(item.title || "未填写标题")}</strong><small class="execute-nonroutine-meta">${escapeHtml(nonroutineCategoryLabel(item.category || "非例行"))} · ${escapeHtml(nonroutineDisplayHours(item))}</small>${item.draft ? '<span class="execute-nonroutine-draft-badge">草稿</span>' : ""}</div>
        <div class="execute-nonroutine-people">${peopleHtml}</div>
      </section>`;
    }).join("");
  };
  const mainWorkHtml = ({ flight, mainAssignments, mine, subtasks }) => {
    const hasTreeAssignment = Boolean(mine.length || subtasks.length || flight.draftMember);
    if (!hasTreeAssignment) return "";
    const canSubmitReport = hasRbac("maintenance.execute.submit") && hasTreeAssignment;
    const progress = flight.reportProgress || {};
    const routineBatch = progress.batches?.routine;
    const releaseBatch = progress.batches?.release;
    const reportEntries = routineBatch?.entries?.length ? routineBatch.entries : mainAssignments.filter(item => item.role !== "放行");
    const peopleByRole = new Map();
    const releaseEntries = releaseBatch?.entries?.length ? releaseBatch.entries : mainAssignments.filter(item => item.role === "放行");
    releaseEntries.forEach(item => peopleByRole.set("放行", [...(peopleByRole.get("放行") || []), item]));
    reportEntries.forEach(item => peopleByRole.set(item.role, [...(peopleByRole.get(item.role) || []), item]));
    const roles = maintenanceRolesForOpportunity(flight.workKind || flight.workType || "其他").filter(role => peopleByRole.has(role));
    const submittedRoutineRoles = new Set((routineBatch?.entries || []).map(item => item.role));
    const release = mine.find(item => item.role === "放行");
    const canAdjustRelease = canSubmitReport && !releaseBatch && releaseEntries.some(item => item.status === "已派工") && !flight.reportFinalizedAt && !["待复核", "已确认"].includes(flight.status);
    const canRoutine = flight.canRoutine !== false && canSubmitReport && ((progress.hasRoutine && !routineBatch) || canAdjustRelease);
    const canNonroutine = canSubmitReport && hasRbac("maintenance.nonroutine.update.own") && progress.hasFormalNonroutine && !progress.batches?.nonroutine;
    const hasImportedDraft = (flight.nonroutineDraft?.items || []).some(item => item.sourceFingerprint);
    const canCreateNonroutine = canSubmitReport && hasRbac(progress.hasNonroutineDraft ? "maintenance.nonroutine.update.own" : "maintenance.nonroutine.create.own") && (!progress.hasFormalNonroutine || hasImportedDraft) && !progress.batches?.nonroutine && !["待复核", "已确认"].includes(flight.status);
    const finalizeBlockedByDraft = releaseBatch?.submittedBy === state.user.id && progress.hasNonroutineDraft && !flight.reportFinalizedAt;
    const canFinalize = flight.canRoutine !== false && canSubmitReport && releaseBatch?.submittedBy === state.user.id && progress.ready && !progress.hasNonroutineDraft && !flight.reportFinalizedAt;
    return `<section class="execute-main-work">
      ${flight.reportFinalizationMode === "automatic" ? '<small class="muted">系统自动报工确认</small>' : ""}
      <div class="execute-role-roster">${roles.map(role => {
        const submitted = role === "放行" ? Boolean(releaseBatch) : submittedRoutineRoles.has(role);
        return `<div class="execute-role-row ${submitted ? `submitted ${role === "放行" ? "release" : "routine"}` : ""}"><strong>${escapeHtml(role)}</strong><span>${personNamesHtml(peopleByRole.get(role) || [], role !== "放行")}</span></div>`;
      }).join("")}</div>
      <div class="execute-main-actions">
        ${canRoutine ? `<button class="btn secondary" type="button" data-maint-report="${escapeHtml(flight.id)}" data-report-type="routine">${routineBatch ? "调整放行人员" : "例行报工"}</button>` : ""}
        ${canNonroutine ? `<button class="btn secondary" type="button" data-maint-report="${escapeHtml(flight.id)}" data-report-type="nonroutine">非例行报工</button>` : ""}
        ${canCreateNonroutine ? `<button class="btn secondary" type="button" data-maint-report="${escapeHtml(flight.id)}" data-report-type="nonroutine-create">${hasImportedDraft ? "编辑非例行草稿" : "新增非例行报工"}</button>` : ""}
        ${canSubmitReport && release?.status === "已派工" && !releaseBatch ? `<button class="btn secondary" type="button" data-maint-release-confirm="${escapeHtml(release.id)}" data-maint-flight-id="${escapeHtml(flight.id)}">放行报工</button>` : releaseBatch ? `<span class="status-badge released">放行已提报</span>` : ""}
        ${finalizeBlockedByDraft ? `<button class="btn secondary" type="button" disabled title="存在未提交的非例行草稿，请先提交或删除草稿">报工确认</button><span class="execute-finalize-blocker">请先提交或删除非例行草稿</span>` : ""}
        ${canFinalize ? `<button class="btn" type="button" data-maint-report="${escapeHtml(flight.id)}" data-report-type="finalize">报工确认</button>` : ""}
      </div>
    </section>`;
  };
  const flightCardHtml = group => { const { flight } = group; const subtaskCount = (flight.subtasks || []).filter(t=>!t.hourAssessment?.voidInfo).length; const draftCount = flight.nonroutineDraft?.items?.length || 0; const expanded = state.maintenanceExecuteOpenFlightId === flight.id; return `<article class="maintenance-card execute-flight-card ${expanded ? "expanded" : "collapsed"}">
      ${maintenanceExecuteHeaderHtml(flight, { expanded })}
      ${expanded ? `<div class="execute-flight-body">${mainWorkHtml(group)}${subtaskCount || draftCount ? `<div class="execute-subtask-heading">非例行${draftCount ? ` · 草稿 ${draftCount} 项` : ""}</div><div class="execute-nonroutine-list">${nonroutineHtml(flight)}</div>` : ""}</div>` : ""}
    </article>`; };
  const today = maintenanceLocalDateValue();
  const dateGroups = [];
  groups.forEach(group => {
    const date = group.flight.date || "";
    const current = dateGroups[dateGroups.length - 1];
    if (current?.date === date) current.items.push(group);
    else dateGroups.push({ date, items: [group] });
  });
  const listHtml = dateGroups.map(dateGroup => {
    if (dateGroup.date === today) return dateGroup.items.map(flightCardHtml).join("");
    const dateKey = executeDateKey(dateGroup.date);
    const open = state.maintenanceExecuteOpenDate === dateKey;
    const label = dateGroup.date || "未设置日期";
    return `<section class="execute-date-group ${open ? "open" : "collapsed"}">
      <button class="execute-date-toggle" type="button" data-maint-execute-date="${escapeHtml(dateKey)}" aria-expanded="${open ? "true" : "false"}">
        <span><strong>${escapeHtml(label)}</strong><small>${dateGroup.items.length} 项</small></span><span class="execute-date-toggle-icon" aria-hidden="true">${open ? "−" : "＋"}</span>
      </button>
      ${open ? `<div class="execute-date-items">${dateGroup.items.map(flightCardHtml).join("")}</div>` : ""}
    </section>`;
  }).join("");
  const timeAscending = state.maintenanceExecuteTimeSort === "asc";
  const locationOption = (id, name) => `<option value="${escapeHtml(id)}" ${state.maintenanceExecuteLocation === id ? "selected" : ""}>${escapeHtml(name)}</option>`;
  return `<section class="maintenance-panel maintenance-execute-panel">
    <div class="execute-list-tools"><select data-maint-execute-location aria-label="作业地点" title="作业地点">${locationOption("", "全部地点")}${(state.maintenanceLocations || []).map(item => locationOption(item.id, item.name)).join("")}</select><button class="execute-time-sort" type="button" data-maint-execute-time-sort title="切换计划时间排序" aria-label="计划时间${timeAscending ? "正序" : "倒序"}">时间 <span aria-hidden="true">${timeAscending ? "↑" : "↓"}</span></button></div>
    <div class="maintenance-list execute-list">${listHtml || '<section class="data-panel execute-empty"><div class="status-line">暂无派给你的维修任务。</div></section>'}</div>
    ${state.maintenanceNextCursor ? '<div class="maintenance-list-more"><button class="btn secondary" type="button" data-maint-load-more>继续加载</button></div>' : ""}
  </section>`;
}

function readMaintenanceAircraftHours() {
  return { version: state.maintenanceAircraftHours?.version || 0, groups: $$('[data-aircraft-group]').map(column => ({
    id: column.dataset.aircraftGroup,
    name: column.querySelector('[data-aircraft-name]').value,
    codes: column.querySelector('[data-aircraft-codes]').value,
    enabled: column.querySelector('[data-aircraft-enabled]').checked,
    hours: Object.fromEntries([...column.querySelectorAll('[data-aircraft-hours]')].map(input => [input.dataset.aircraftHours, input.value === '' ? '' : Number(input.value)]))
  })) };
}

function renderMaintenanceAircraftHours() {
  const config = state.maintenanceAircraftHoursDraft || state.maintenanceAircraftHours || { version: 0, groups: [] };
  const editable = hasRbac('maintenance.rules.manage');
  if (!config.groups.length) return `<div class="mw-matrix-empty"><p class="mw-hint">暂无机型组。标准工时未配置。</p>${editable ? '<button type="button" class="btn secondary" data-aircraft-add>＋机型组</button>' : ''}</div>`;
  return `<div class="mw-aircraft-scroll" style="overflow-x:auto;max-width:100%;overscroll-behavior-x:contain"><div style="display:flex;gap:12px;width:max-content;min-width:100%;padding:12px">
    <div class="mw-aircraft-labels" style="flex:none;width:90px">${maintenanceOpportunityOptions.map(opportunity => `<div class="mw-aircraft-row">${escapeHtml(opportunity)}</div>`).join('')}</div>
    ${config.groups.map(group => `<div data-aircraft-group="${escapeHtml(group.id)}" style="flex:none;width:210px">
      <div class="mw-aircraft-group-head">
        <input aria-label="机型组名称" data-aircraft-name value="${escapeHtml(group.name)}" placeholder="机型组名称" ${editable ? '' : 'disabled'}>
        <input aria-label="机型代码（空格分隔）" data-aircraft-codes value="${escapeHtml(Array.isArray(group.codes) ? group.codes.join(' ') : group.codes)}" placeholder="如 32N 320 325" ${editable ? '' : 'disabled'}>
        <div class="mw-aircraft-group-actions"><label><input type="checkbox" data-aircraft-enabled ${group.enabled !== false ? 'checked' : ''} ${editable ? '' : 'disabled'}>启用</label>${editable ? `<button type="button" class="btn secondary" data-aircraft-remove="${escapeHtml(group.id)}">删除组</button>` : ''}</div>
      </div>
      ${maintenanceOpportunityOptions.map(opportunity => `<div class="mw-aircraft-row"><input style="width:160px" type="number" min="0.01" step="0.01" aria-label="${escapeHtml(group.name)} ${escapeHtml(opportunity)}标准工时" data-aircraft-hours="${escapeHtml(opportunity)}" value="${escapeHtml(group.hours?.[opportunity] ?? '')}" placeholder="未配置" ${editable ? '' : 'disabled'}><small>小时</small></div>`).join('')}
    </div>`).join('')}
    ${editable ? '<button type="button" class="btn secondary" style="align-self:flex-start" data-aircraft-add>＋机型组</button>' : ''}
  </div></div>`;
}

function renderMaintenanceCategoryStrategies() {
  const strategies=state.maintenanceCategoryStrategies;
  if(!strategies||Object.keys(strategies).length!==8)return '<section class="status-line" role="status">新标准流程的类别策略尚未读取，请刷新核对；不自动补用默认策略。</section>';
  const labels={ROLE_COMBINATION:'角色组合分配',EQUAL:'有效参与人均分',UNDECIDED:'待业务确定'};
  return `<details class="maintenance-rule-group" data-maint-category-strategies><summary><strong>非例行类别分配方式</strong></summary><p>工卡指令、单项工作各用一套独立比例；工时平均分配只选一种工种，实际人员均分；试车辅助均分、试车架次另计。其余类别仅保留历史及已有在途。修改比例不重算已提报、已确认工时。</p><div class="maintenance-rule-category-list">${Object.entries(strategies).map(([category,strategy])=>`<section class="maintenance-rule-category maintenance-strategy-row"><p><strong>${escapeHtml(nonroutineCategoryLabel(category))}</strong> <span class="mw-status">· ${escapeHtml(labels[strategy]||'待核对')}</span></p><p>${strategy==='ROLE_COMBINATION'?'使用本类别独立的 7 个工种组合；在途沿用提报快照，新比例仅用于新提报。':strategy==='EQUAL'?(category==='试车'?'辅助人员均分该条工时；试车人员独立统计架次，不计入工时或放行架次；同一人若实际承担两个职责则分别记录。':category==='拖机'?'仅选定一种工种，由实际参与人员均分有效标准或终审工时。':'保留历史及在途的有效参与人均分。'):'新标准流程尚无已批准分配策略，不能默认均分、套用其他类别比例或直接入账。'}</p></section>`).join('')}</div></details>`;
}

function renderMaintenanceHours() {
  const rules = state.maintenanceRules || [];
  const canManageRules = hasRbac("maintenance.rules.manage");
  const ruleByKey = new Map(rules.map(rule => [`${rule.rule_type}:${rule.name}`, rule]));
  const nonroutineCombinations = [
    ["主做", "检验", "辅助"], ["主做", "检验"], ["主做", "辅助"], ["检验", "辅助"],
    ["主做"], ["检验"], ["辅助"]
  ];
  const unlistedRules=Object.keys(state.maintenanceCategoryStrategies||{}).map(name=>
    ruleByKey.get(`nonroutineUnlistedHours:${name}`)||{id:"",rule_type:"nonroutineUnlistedHours",name,value:""});
  const fieldHtml = (rule, unit, step = "0.1") => `<label><span>${escapeHtml(rule.role || nonroutineCategoryLabel(rule.name))}</span><span class="maintenance-rule-control"><input type="number" min="0" step="${step}" inputmode="decimal" data-maint-rule="${escapeHtml(rule.id)}" data-rule-type="${escapeHtml(rule.rule_type)}" data-rule-category="${escapeHtml(rule.category||'')}" data-rule-name="${escapeHtml(rule.name)}" ${rule.opportunity ? `data-rule-opportunity="${escapeHtml(rule.opportunity)}" data-rule-role="${escapeHtml(rule.role)}"` : ""} ${rule.combination ? `data-rule-combination="${escapeHtml(rule.combination)}" data-rule-role="${escapeHtml(rule.role)}"` : ""} ${rule.combination && rule.combination === rule.role ? "disabled" : ""} value="${escapeHtml(rule.value)}"><small>${escapeHtml(unit)}</small></span></label>`;
  const simpleGroup = (key, title, groupRules, unit) => `<details class="maintenance-rule-group" data-maint-rule-group="${escapeHtml(key)}" ${state.maintenanceRuleGroupsOpen.has(key) ? "open" : ""}>
    <summary><span><strong>${escapeHtml(title)}</strong><small>${groupRules.length} 项</small></span></summary>
    <div class="maintenance-rule-fields">${groupRules.map(rule => fieldHtml(rule, unit)).join("") || '<div class="status-line">暂无可配置规则。</div>'}</div>
  </details>`;
  const routineCategories = maintenanceOpportunityOptions.filter(opportunity => opportunity !== "停场");
  const routineCategoryHtml = routineCategories.map(opportunity => {
    const roles = maintenanceRolesForOpportunity(opportunity).filter(role => role !== "放行");
    const categoryRules = roles.map(role => rules.find(rule => rule.rule_type === "routineRatio" && rule.opportunity === opportunity && rule.role === role)).filter(Boolean);
    const total = categoryRules.reduce((sum, rule) => sum + Number(rule.value || 0), 0);
    const categoryKey = `routine:${opportunity}`;
    return `<details class="maintenance-rule-category" data-maint-rule-group="${escapeHtml(categoryKey)}" ${state.maintenanceRuleGroupsOpen.has(categoryKey) ? "open" : ""}>
      <summary><span><strong>${escapeHtml(opportunity)}</strong><small>${categoryRules.length} 项</small></span><span class="maintenance-rule-total">合计 ${maintenanceRatioLabel(total)}</span></summary>
      <div class="maintenance-rule-fields">${categoryRules.map(rule => fieldHtml(rule, "比例", "0.001")).join("") || '<div class="status-line">暂无可配置规则。</div>'}</div>
    </details>`;
  }).join("");
  const routineGroup = `<details class="maintenance-rule-group" data-maint-rule-group="routineRatio" ${state.maintenanceRuleGroupsOpen.has("routineRatio") ? "open" : ""}>
    <summary><span><strong>例行工种分配比例</strong><small>${routineCategories.length} 类</small></span></summary>
    <div class="maintenance-rule-category-list">${routineCategoryHtml}</div>
  </details>`;
  const nonroutineCategoriesFor = category => nonroutineCombinations.map(roles => {
    const combination = roles.join("+");
    const groupRules = roles.map(role => ruleByKey.get(`nonroutineCombinationRatio:${category}::${combination}::${role}`)).filter(Boolean);
    const total = groupRules.reduce((sum, rule) => sum + Number(rule.value || 0), 0);
    return `<details class="maintenance-rule-category" data-maint-rule-group="nonroutine:${escapeHtml(category)}:${escapeHtml(combination)}" ${state.maintenanceRuleGroupsOpen.has(`nonroutine:${category}:${combination}`) ? "open" : ""}>
      <summary><span><strong>${escapeHtml(roles.join("＋"))}</strong><small>${roles.length} 项</small></span><span class="maintenance-rule-total">合计 ${maintenanceRatioLabel(total)}</span></summary>
      <div class="maintenance-rule-fields">${groupRules.map(rule => fieldHtml(rule, "比例", "0.01")).join("")}</div>
    </details>`;
  }).join("");
  const nonroutineGroup = `<details class="maintenance-rule-group" data-maint-rule-group="nonroutineRatio" ${state.maintenanceRuleGroupsOpen.has("nonroutineRatio") ? "open" : ""}>
    <summary><span><strong>按类别设置非例行工种比例</strong><small>分开维护</small></span></summary>
    <div class="maintenance-rule-category-list">${NONROUTINE_COMBINATION_CATEGORIES.map(category=>`<h4>${escapeHtml(category)}</h4>${nonroutineCategoriesFor(category)}`).join("")}</div>
  </details>`;
  const groupHtml = `<details class="maintenance-rule-group" open><summary><strong>机型组 × 维修机会标准工时</strong></summary><p>同列机型共用标准工时；代码以空格、逗号或顿号分隔，精确匹配。空白表示未配置，不能提交例行工时。</p><div id="maintenanceAircraftMatrix">${renderMaintenanceAircraftHours()}</div></details>${routineGroup}${nonroutineGroup}${unlistedRules.length?simpleGroup("unlistedHours","未收录非例行工时规则（留空为未配置）",unlistedRules,"小时"):""}`;
  return `<section class="data-panel maintenance-panel maintenance-rule-settings" data-maint-workspace data-maint-ui-v2="hours">
    <div class="panel-title"><div><strong>工时规则</strong><span>维护标准工时与人员分配比例。</span></div></div>
    <div class="maintenance-rule-groups">${groupHtml}${renderMaintenanceCategoryStrategies()}</div>
    <details class="maintenance-rule-group"><summary><strong>规则变更历史</strong></summary><div data-rule-history-workbench></div></details>
    ${canManageRules ? '<div class="actions maintenance-rule-save"><button class="btn" type="button" data-maint-save-rules>保存工时规则</button></div>' : ""}
  </section>`;
}

function maintenanceHoursLabel(value) {
  const number = Number(value || 0);
  return Number.isInteger(number) ? String(number) : number.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function maintenanceRatioLabel(value) {
  const number = Number(value || 0);
  return Number.isInteger(number) ? String(number) : number.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

const personalWeightNames = {routine: "例行", nonroutine: "非例行"};

function personalWeightCard(type, personal) {
  const name = personalWeightNames[type];
  const weight = personal.teamWeights?.[type];
  const title = `<span class="maintenance-card-kicker"><span>个人组内</span>${name}权重</span>`;
  if (!weight) {
    const reason = personal.teamComparison?.available ? "班组暂无该类工时"
      : personal.teamComparison?.reason === "incomplete_scope" ? "需完整班组数据" : "暂无参评班组";
    return `<article class="maintenance-comparison-card" data-hour-kind="${type}">${title}
      <div class="maintenance-comparison-main"><strong>—</strong></div><p>${reason}</p></article>`;
  }
  const gap = weight.isHighest ? "当前最高" :
    `距上一名 <b>${maintenanceHoursLabel(weight.gapHours)} <span class="weight-long-unit">小时</span><span class="weight-short-unit">h</span></b>`;
  return `<button type="button" class="maintenance-comparison-card" data-hour-kind="${type}" data-weight-info="${type}">
    ${title}
    <span class="maintenance-comparison-main"><strong>${maintenanceHoursLabel(weight.contributionPercent)}<small>%</small></strong></span>
    <span class="weight-line">超过 <b>${maintenanceHoursLabel(weight.exceededPercent)}%</b><span class="weight-members">班组成员</span></span>
    <span class="weight-line">${gap}</span>
  </button>`;
}

function openPersonalWeightInfo(type) {
  const personal = state.maintenancePersonalStats;
  const weight = personal?.teamWeights?.[type];
  if (!weight) return;
  const name = personalWeightNames[type];
  const dialog = ensureMaintenanceDataDetailDialog();
  const gap = weight.isHighest ? "当前最高" : `距上一名 ${maintenanceHoursLabel(weight.gapHours)} 小时`;
  $("#maintenanceDataDetailDialogBody").innerHTML = `<div class="dialog-head"><h2>个人组内${name}权重</h2>
    <button class="icon-btn" data-close="maintenanceDataDetailDialog" type="button" aria-label="关闭">×</button></div>
    <div class="maintenance-detail-summary">${escapeHtml(personal.period.month)} · ${escapeHtml(personal.teamComparison.team)} <strong>${maintenanceHoursLabel(weight.contributionPercent)}%</strong></div>
    <p>个人已确认${name}工时 ÷ 班组已确认${name}工时 × 100%</p>
    <p>按当月已确认${name}工时比较，超过 ${maintenanceHoursLabel(weight.exceededPercent)}% 的其他班组成员，${gap}。</p>`;
  lockMaintenanceDataDetailBackground();
  dialog.showModal();
}

function personalTeamRankingCard(ranking = {}) {
  const title = '<span class="maintenance-card-kicker"><span>本月</span>班组排名</span>';
  if (!ranking.available) {
    const reason = ranking.reason === "incomplete_scope" ? "需完整比较范围" : "不在班组排名范围";
    return `<article class="maintenance-comparison-card">${title}<div class="maintenance-comparison-main"><strong>—</strong></div><p>${reason}</p></article>`;
  }
  const gap = ranking.isHighest ? "当前最高" : `距上名 <b>${maintenanceHoursLabel(ranking.gapHours)} 小时</b>`;
  return `<article class="maintenance-comparison-card">${title}
    <div class="maintenance-comparison-main maintenance-rank-main"><strong><small>第</small><b>${ranking.rank}</b><small>名</small></strong></div>
    <span class="weight-line">参评 <b>${ranking.teamCount} 个班组</b></span><span class="weight-line">${gap}</span></article>`;
}

function maintenanceTrendDayNumber(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return Math.floor(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86400000);
}

function maintenanceConfirmedTrendPath(points, x, y) {
  let path = "";
  let previousDay = null;
  let active = false;
  points.forEach((item, index) => {
    const total = Number(item.total || 0);
    const day = maintenanceTrendDayNumber(item.date);
    const consecutive = active && day !== null && previousDay !== null && day === previousDay + 1;
    if (total > 0) {
      path += `${consecutive ? " L" : path ? " M" : "M"}${x(index).toFixed(1)},${y(total).toFixed(1)}`;
      active = true;
    } else {
      active = false;
    }
    previousDay = day;
  });
  return path;
}

function maintenanceTrendSvg(points = []) {
  if (!points.length) return '<div class="maintenance-chart-empty">所选范围暂无工时数据。</div>';
  const width = 760;
  const height = 282;
  const left = 48;
  const right = 24;
  const top = 28;
  const bottom = 48;
  const chartWidth = width - left - right;
  const pointSpan = points.length <= 1 ? 0 : Math.min(chartWidth, Math.max(180, (points.length - 1) * 70));
  const pointLeft = left + (chartWidth - pointSpan) / 2;
  const chartHeight = height - top - bottom;
  const max = Math.max(1, ...points.map(item => Number(item.total || 0) + Number(item.pendingTotal || 0)));
  const x = index => points.length === 1 ? left + chartWidth / 2 : pointLeft + index * pointSpan / (points.length - 1);
  const y = value => top + chartHeight - Number(value || 0) / max * chartHeight;
  const line = maintenanceConfirmedTrendPath(points, x, y);
  const pendingLine = points.map((item, index) => `${index ? "L" : "M"}${x(index).toFixed(1)},${y(Number(item.total || 0) + Number(item.pendingTotal || 0)).toFixed(1)}`).join(" ");
  const hasPending = points.some(item => Number(item.pendingTotal || 0) > 0);
  const grid = [0, .25, .5, .75, 1].map(step => {
    const gy = top + chartHeight * (1 - step);
    return `<line x1="${left}" y1="${gy}" x2="${width - right}" y2="${gy}" class="maintenance-chart-grid"/><text x="${left - 9}" y="${gy + 4}" text-anchor="end" class="maintenance-chart-axis">${maintenanceHoursLabel(max * step)}</text>`;
  }).join("");
  const labelStep = Math.max(1, Math.ceil(points.length / 7));
  const marks = points.map((item, index) => {
    const px = x(index);
    const barWidth = Math.min(15, Math.max(8, chartWidth / Math.max(points.length, 1) / 5));
    const stackedBarWidth = barWidth * 2 + 4;
    const barX = px - stackedBarWidth / 2;
    const routine = Number(item.routine || 0);
    const nonroutine = Number(item.nonroutine || 0);
    const confirmedTotal = routine + nonroutine;
    const pendingRoutine = Number(item.pendingRoutine || 0);
    const pendingNonroutine = Number(item.pendingNonroutine || 0);
    const routineY = y(item.routine);
    const confirmedTotalY = y(confirmedTotal);
    const pendingRoutineY = y(confirmedTotal + pendingRoutine);
    const pendingNonroutineY = y(confirmedTotal + pendingRoutine + pendingNonroutine);
    const pendingTotal = Number(item.pendingTotal || 0);
    return `<g>
      ${routine ? `<rect class="maintenance-chart-bar routine" tabindex="0" role="button" aria-label="${escapeHtml(item.date)} 已确认例行 ${maintenanceHoursLabel(item.routine)} 小时" data-maint-personal-detail data-detail-status="confirmed" data-detail-date="${escapeHtml(item.date)}" data-detail-type="routine" x="${barX}" y="${routineY}" width="${stackedBarWidth}" height="${top + chartHeight - routineY}" rx="2"/>` : ""}
      ${nonroutine ? `<rect class="maintenance-chart-bar nonroutine" tabindex="0" role="button" aria-label="${escapeHtml(item.date)} 已确认非例行 ${maintenanceHoursLabel(item.nonroutine)} 小时" data-maint-personal-detail data-detail-status="confirmed" data-detail-date="${escapeHtml(item.date)}" data-detail-type="nonroutine" x="${barX}" y="${confirmedTotalY}" width="${stackedBarWidth}" height="${Math.max(0, routineY - confirmedTotalY)}" rx="2"/>` : ""}
      ${pendingRoutine ? `<rect class="maintenance-chart-bar routine pending" tabindex="0" role="button" aria-label="${escapeHtml(item.date)} 待复核例行 ${maintenanceHoursLabel(item.pendingRoutine)} 小时" data-maint-personal-detail data-detail-status="pending" data-detail-date="${escapeHtml(item.date)}" data-detail-type="routine" x="${barX}" y="${pendingRoutineY}" width="${stackedBarWidth}" height="${Math.max(0, confirmedTotalY - pendingRoutineY)}" rx="2"/>` : ""}
      ${pendingNonroutine ? `<rect class="maintenance-chart-bar nonroutine pending" tabindex="0" role="button" aria-label="${escapeHtml(item.date)} 待复核非例行 ${maintenanceHoursLabel(item.pendingNonroutine)} 小时" data-maint-personal-detail data-detail-status="pending" data-detail-date="${escapeHtml(item.date)}" data-detail-type="nonroutine" x="${barX}" y="${pendingNonroutineY}" width="${stackedBarWidth}" height="${Math.max(0, pendingRoutineY - pendingNonroutineY)}" rx="2"/>` : ""}
      ${Number(item.total || 0) ? `<circle class="maintenance-chart-point" tabindex="0" role="button" aria-label="${escapeHtml(item.date)} 已确认总工时 ${maintenanceHoursLabel(item.total)} 小时" data-maint-personal-detail data-detail-status="confirmed" data-detail-date="${escapeHtml(item.date)}" data-detail-type="all" cx="${px}" cy="${y(item.total)}" r="5"/>` : ""}
      ${pendingTotal ? `<circle class="maintenance-chart-point pending" tabindex="0" role="button" aria-label="${escapeHtml(item.date)} 待复核总工时 ${maintenanceHoursLabel(pendingTotal)} 小时" data-maint-personal-detail data-detail-status="pending" data-detail-date="${escapeHtml(item.date)}" data-detail-type="all" cx="${px}" cy="${y(Number(item.total || 0) + pendingTotal)}" r="4"/>` : ""}
      ${Number(item.total || 0) ? `<text x="${px}" y="${y(item.total) - 10}" text-anchor="middle" class="maintenance-chart-value">${maintenanceHoursLabel(item.total)}</text>` : ""}
      ${index % labelStep === 0 || index === points.length - 1 ? `<text x="${px}" y="${height - 18}" text-anchor="middle" class="maintenance-chart-axis">${escapeHtml(item.date.slice(5))}</text>` : ""}
    </g>`;
  }).join("");
  return `<div class="maintenance-trend-scroll"><svg class="maintenance-trend-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" aria-label="每日工时趋势">${grid}${hasPending ? `<path d="${pendingLine}" class="maintenance-chart-line pending"/>` : ""}<path d="${line}" class="maintenance-chart-line"/>${marks}</svg></div>`;
}

function maintenanceCompositionView(composition = {}, period = "day", date = "") {
  const colors = ["#0F6B7D", "#38A169", "#3B82F6", "#8B5CF6", "#F59E0B", "#14B8A6", "#64748B", "#EC4899", "#84CC16", "#6366F1", "#F97316"];
  const items = composition.items || [];
  if (!items.length) return '<div class="maintenance-chart-empty">当前周期暂无工时数据。</div>';
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const rings = items.map((item, index) => {
    const length = circumference * Number(item.percent || 0) / 100;
    const circle = `<circle class="maintenance-donut-segment" tabindex="0" role="button" data-maint-personal-detail data-detail-status="confirmed" data-detail-period="${period}" data-detail-date="${period === "day" ? escapeHtml(date) : ""}" data-detail-category="${escapeHtml(item.category)}" cx="70" cy="70" r="${radius}" fill="none" stroke="${colors[index % colors.length]}" stroke-width="22" stroke-dasharray="${length} ${circumference - length}" stroke-dashoffset="${-offset}"/>`;
    offset += length;
    return circle;
  }).join("");
  return `<div class="maintenance-composition-layout"><div class="maintenance-donut-wrap"><svg viewBox="0 0 140 140" aria-label="工时构成"><circle cx="70" cy="70" r="${radius}" fill="none" stroke="#EDF1F5" stroke-width="22"/>${rings}<text x="70" y="67" text-anchor="middle" class="maintenance-donut-total">${maintenanceHoursLabel(composition.total)}</text><text x="70" y="85" text-anchor="middle" class="maintenance-donut-unit">小时</text></svg>${Number(composition.pendingTotal || 0) ? `<span class="maintenance-pending-summary">+ ${maintenanceHoursLabel(composition.pendingTotal)} 小时待复核</span>` : ""}</div><div class="maintenance-composition-legend">${items.map((item, index) => `<div class="maintenance-composition-item"><button type="button" data-maint-personal-detail data-detail-status="confirmed" data-detail-period="${period}" data-detail-date="${period === "day" ? escapeHtml(date) : ""}" data-detail-category="${escapeHtml(item.category)}"><i style="background:${colors[index % colors.length]}"></i><strong>${escapeHtml(item.categoryLabel||nonroutineCategoryLabel(item.category))}</strong><span>${maintenanceHoursLabel(item.hours)} 小时</span><small>${maintenanceHoursLabel(item.percent)}%</small></button>${Number(item.pendingHours || 0) ? `<button class="maintenance-composition-pending" type="button" data-maint-personal-detail data-detail-status="pending" data-detail-period="${period}" data-detail-date="${period === "day" ? escapeHtml(date) : ""}" data-detail-category="${escapeHtml(item.category)}">+ ${maintenanceHoursLabel(item.pendingHours)} 小时待复核</button>` : ""}</div>`).join("")}</div></div>`;
}

const personalProgressLabels = {
  PENDING_ACCEPTANCE: "待受理", IN_REVIEW: "评议中", SEALED: "待终审", FINALIZED: "待处理", ACTIVE:"评议中", POSTED:"已入账", ZERO:"认定零工时", CANCELLED:"已取消", VOID:"已作废", CHECK:"待核实", ALL:"累计提报"
};

function monthlyMetricCard(title, type, values, monthText) {
  const unit = type === "sortie" ? "架次" : "小时";
  const attrs = `type="button" data-maint-personal-detail data-detail-type="${type}" data-detail-period="month"`;
  const amount = values ? maintenanceHoursLabel(values.confirmed) : "—";
  return `<article class="personal-metric-card" data-hour-kind="${type}">
    <span>${title}</span>
    <button class="personal-metric-main-action" ${attrs} data-detail-status="confirmed" aria-label="${title} 已确认 ${amount} ${unit}" ${values ? "" : "disabled"}>
      <strong data-digits="${amount.length}">${amount}<small>${unit}</small></strong><em>${escapeHtml(monthText)}</em>
    </button>
    ${values?.pending ? `<button class="personal-metric-pending actionable" ${attrs} data-detail-status="pending" aria-label="${title} 待确认 ${maintenanceHoursLabel(values.pending)} ${unit}">待确认 ${maintenanceHoursLabel(values.pending)} ${unit}</button>` : ""}
  </article>`;
}

function progressRows(personal,filter){
  const items=[...(personal.reviewProgress||[]),...(personal.reviewOutcomes||[])];
  return items.filter(r=>filter==='ALL'||(filter==='ACTIVE'?['PENDING_ACCEPTANCE','IN_REVIEW','SEALED'].includes(r.state):r.state===filter));
}
function monthlyProgressHtml(personal) {
  if(!progressRows(personal,'ALL').length)return '';
  const button=key=>{
    const n=progressRows(personal,key).length;
    if(!n&&!['ACTIVE','POSTED'].includes(key))return '';
    return `<button type="button" data-maint-personal-detail data-progress="${key}" ${n?'':'disabled'}>${personalProgressLabels[key]} <b>${n} 项</b></button>`;
  };
  return `<section class="personal-month-progress"><strong>本月非例行工时进度</strong>${button('ALL')}<div>${button('ACTIVE')}${button('POSTED')}</div>${['ZERO','CANCELLED','VOID','CHECK','FINALIZED'].map(button).join('')}</section>`;
}

let managementDashboardUi;
function managementViews(){
 const t=Date.now(),types=(state.user?.dataScopes||[]).filter(s=>s.module==="maintenance"&&(!s.resource||s.resource==="hour_result")&&(!s.validFrom||Date.parse(s.validFrom)<=t)&&(!s.validTo||Date.parse(s.validTo)>=t)).map(s=>s.scopeType);
 const broad=types.some(x=>["all","department","personnel_group","specified_groups"].includes(x)),manage=hasRbac("maintenance.stats.manage.view");
 return [["personal","个人",hasRbac("maintenance.stats.self.view")],["team","班组",manage&&(broad||types.some(x=>["administrative_team","specified_teams"].includes(x)))],["group","车间",manage&&broad]].filter(x=>x[2]);
}
function normalizeManagementView(){const views=managementViews();if(!views.some(x=>x[0]===state.maintenanceDataView))state.maintenanceDataView=views[0]?.[0]||"personal";}
function managementIdentity(){return JSON.stringify([state.user?.id,state.maintenanceTaskListSession,state.user?.rbacPermissions,state.user?.dataScopes]);}
function mgmtQuery(extra={}){
 const p=state.managementDashboard;
 return new URLSearchParams({view:state.maintenanceDataView,month:state.maintenanceMonth||"",team:p.team,departmentId:p.department,locationId:p.location,sort:p.sort,order:p.order,search:p.search,role:p.role,page:String(p.page),pageSize:"20",...extra}).toString();
}
function mgmtInvalidate(reset=false){
 const p=state.managementDashboard;if(!p)return;
 p.seq++;p.identity="";p.data=null;p.error="";p.loading=false;p.detailSeq++;
 if(reset){Object.assign(p,{team:"",department:"",location:"",sort:"name",order:"asc",search:"",role:"",page:1});state.maintenanceDataView="personal";}
 const d=$("#maintenanceManagementDetail");if(d?.open)d.close();d?.remove();
 document.querySelector(".mgmt-dashboard")?.remove();
 if(reset)document.querySelector(".maintenance-data-dashboard")?.remove();
}
async function loadManagementDashboard(){
 normalizeManagementView();if(state.maintenanceDataView==="personal")return;
 const p=state.managementDashboard,id=managementIdentity(),seq=++p.seq,query=mgmtQuery(),view=state.maintenanceDataView;
 const oldDetail=$("#maintenanceManagementDetail");if(oldDetail?.open)oldDetail.close();
 p.data=null;p.identity=id;p.loading=true;p.error="";
 const current=()=>seq===p.seq&&id===managementIdentity()&&view===state.maintenanceDataView&&query===mgmtQuery()&&state.maintenanceTab==="data";
 if(state.activePage==="maintenancePage")renderMaintenance();
 try{const [module,data]=await Promise.all([managementDashboardUi?Promise.resolve(managementDashboardUi):import("./maintenance-management-dashboard-ui.mjs?v=20270101-admin-attribution-v31"),apiRequest("/maintenance/stats/management?"+query)]);
 if(!current())return;managementDashboardUi=module;p.data=data;p.team=data.team||"";p.department=data.departmentId||"";p.page=data.page;p.loading=false;
 }catch(error){if(!current())return;p.data=null;p.error=error.status===403||error.status===404?"访问范围已变化，请重新选择授权班组。":error.message;p.loading=false;if(error.status===401)await handleAuthExpired();}
}
function mgmtDisplay(){
 const p=state.managementDashboard;
 if(p.identity!==managementIdentity())return '<div class="maintenance-data-placeholder">正在读取管理范围…</div>';
 if(!managementDashboardUi)return '<div class="maintenance-data-placeholder" role="status">'+escapeHtml(p.error||"正在读取管理看板…")+(p.error?'<button type="button" data-mgmt-refresh>重试</button>':'')+'</div>';
 return managementDashboardUi.renderManagementDashboard(p.data,p,state.maintenanceLocations||[]);
}
async function mgmtRefresh(){
 const p=state.managementDashboard;p.detailSeq++;const d=$("#maintenanceManagementDetail");if(d?.open)d.close();
 await loadManagementDashboard();if(state.activePage==="maintenancePage"&&state.maintenanceTab==="data")renderMaintenance();
}
async function mgmtDetail(metric,personId="",page=1){
 const p=state.managementDashboard;if(!p.data||p.identity!==managementIdentity()||!managementDashboardUi)return;
 const key=++p.detailSeq,id=p.identity,snapshot=p.data.snapshot;
 let d=$("#maintenanceManagementDetail");
 if(!d){document.body.insertAdjacentHTML("beforeend",'<dialog id="maintenanceManagementDetail" class="mgmt-detail-dialog"><div class="mgmt-detail-body"></div></dialog>');d=$("#maintenanceManagementDetail");d.addEventListener("close",()=>{p.detailSeq++;d.remove();});}
 d.dataset.metric=metric;d.dataset.person=personId;
 const body=d.querySelector(".mgmt-detail-body");body.innerHTML='<div class="mgmt-detail-title"><h2>数据明细</h2><button type="button" data-mgmt-close>×</button></div><p>正在读取…</p>';
 if(!d.open)d.showModal();
 const current=()=>key===p.detailSeq&&id===managementIdentity()&&p.data?.snapshot===snapshot&&state.maintenanceTab==="data"&&d.open&&d.isConnected;
 try{const result=await apiRequest("/maintenance/stats/management?"+mgmtQuery({metric,personId,page:String(page),snapshot}));if(current())body.innerHTML=managementDashboardUi.renderManagementDetail(result);}
 catch(error){if(!current())return;body.innerHTML='<div class="mgmt-detail-title"><h2>数据明细</h2><button type="button" data-mgmt-close>×</button></div><p class="status-line error">'+escapeHtml(error.message)+'</p>'+(error.status===409?'<button type="button" data-mgmt-refresh>刷新看板</button>':'');
 if([401,403,404].includes(error.status)){mgmtInvalidate();p.error="管理统计访问资格变化，请重新读取。";p.identity=managementIdentity();renderMaintenance();if(error.status===401)await handleAuthExpired();}}
}
async function mgmtExport(){
 const p=state.managementDashboard;if(!p.data||p.identity!==managementIdentity())return;const id=p.identity,snapshot=p.data.snapshot;
 try{const blob=await apiRequest("/maintenance/stats/management/export.xlsx?"+mgmtQuery({snapshot}));if(id!==managementIdentity()||snapshot!==p.data?.snapshot)return;const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="维修管理统计_"+p.data.month+".xlsx";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}catch(error){if(id===managementIdentity())alert(error.message);}
}
document.addEventListener("click",async event=>{
 const b=event.target.closest("[data-mgmt-sort],[data-mgmt-detail],[data-mgmt-team],[data-mgmt-page],[data-mgmt-search],[data-mgmt-export],[data-mgmt-refresh],[data-mgmt-detail-page],[data-mgmt-close]");if(!b||b.disabled)return;
 const p=state.managementDashboard;
 if(b.hasAttribute("data-mgmt-close")){$("#maintenanceManagementDetail")?.close();return;}
 if(b.hasAttribute("data-mgmt-refresh")){await mgmtRefresh();return;}
 if(b.hasAttribute("data-mgmt-export")){await mgmtExport();return;}
 if(b.hasAttribute("data-mgmt-detail-page")){const d=$("#maintenanceManagementDetail");if(d)await mgmtDetail(d.dataset.metric,d.dataset.person,Number(b.dataset.mgmtDetailPage));return;}
 if(b.hasAttribute("data-mgmt-detail")){await mgmtDetail(b.dataset.mgmtDetail,b.dataset.mgmtPerson||"");return;}
 if(b.hasAttribute("data-mgmt-team")){Object.assign(p,{team:b.dataset.mgmtTeam,page:1,search:"",role:"",sort:"name",order:"asc"});await mgmtRefresh();return;}
 if(b.hasAttribute("data-mgmt-sort")){const k=b.dataset.mgmtSort;p.order=p.sort===k&&p.order==="desc"?"asc":"desc";p.sort=k;p.page=1;}
 else if(b.hasAttribute("data-mgmt-page"))p.page=Number(b.dataset.mgmtPage);
 else{p.search=$("#mgmtSearch")?.value||"";p.page=1;}await mgmtRefresh();
});
document.addEventListener("change",async event=>{
 const p=state.managementDashboard,key=event.target.id;if(!["mgmtTeam","mgmtDepartment","mgmtLocation","mgmtRole","mgmtSort"].includes(key))return;
 if(key==="mgmtTeam"){p.team=event.target.value;p.role="";p.search="";}
 if(key==="mgmtDepartment"){p.department=event.target.value;p.team="";p.role="";p.search="";}
 if(key==="mgmtLocation")p.location=event.target.value;
 if(key==="mgmtRole")p.role=event.target.value;
 if(key==="mgmtSort"){p.sort=event.target.value;p.order="desc";}
 p.page=1;await mgmtRefresh();
});
document.addEventListener("keydown",async event=>{
 if(event.key==="Enter"&&event.target.id==="mgmtSearch"){event.preventDefault();state.managementDashboard.search=event.target.value;state.managementDashboard.page=1;await mgmtRefresh();}
});


function renderMaintenanceData() {
  const personal = state.maintenancePersonalStats || { metrics: {}, period: {}, trend: [], composition: {}, teamComparison: {}, departmentComparison: {}, groupComparison: {}, teamRanking: {} };
  normalizeManagementView();
  const view = state.maintenanceDataView || "personal";
  const monthText = String(personal.period?.month || state.maintenanceMonth || "").replace("-", "年") + "月";
  const toolbar = `<div class="maintenance-data-toolbar"><div class="maintenance-data-subtabs" role="tablist">${managementViews().map(([key, label]) => `<button type="button" role="tab" aria-selected="${view === key}" class="${view === key ? "active" : ""}" data-maint-data-view="${key}">${label}</button>`).join("")}</div><label class="maintenance-data-month"><span>统计月份</span><input id="maintenanceDataMonth" type="month" value="${escapeHtml(state.maintenanceMonth || "")}"></label></div>`;
  if (view !== "personal") return `<section class="maintenance-data-dashboard">${toolbar}${mgmtDisplay()}</section>`;
  const metrics = personal.metrics || {};
  const compositionPeriod = state.maintenanceCompositionPeriod === "month" ? "month" : "day";
  const chartView = state.maintenanceDataChartView === "trend" ? "trend" : "composition";
  const chartTabs = `<div class="maintenance-insight-tabs" role="tablist">${[["composition", "工时构成"], ["trend", "工时趋势"]].map(([key, label]) => `<button type="button" role="tab" aria-selected="${chartView === key}" class="${chartView === key ? "active" : ""}" data-maint-data-chart="${key}">${label}</button>`).join("")}</div>`;
  const chartBody = chartView === "composition"
    ? `<div class="maintenance-chart-head"><div><span>${compositionPeriod === "day" ? "真实今日" : escapeHtml(monthText)}</span></div><div class="maintenance-segmented">${[["day", "当日"], ["month", "当月"]].map(([key, label]) => `<button type="button" class="${compositionPeriod === key ? "active" : ""}" data-maint-composition-period="${key}">${label}</button>`).join("")}</div></div>${maintenanceCompositionView(personal.composition?.[compositionPeriod], compositionPeriod, personal.period?.today || "")}`
    : `<div class="maintenance-chart-head"><div><span class="maintenance-chart-legend"><i class="total"></i>已确认总工时<i class="routine"></i>例行<i class="nonroutine"></i>非例行<i class="pending"></i>待复核附加</span></div><div class="maintenance-segmented">${[["half", "半个月"], ["month", "整月"]].map(([key, label]) => `<button type="button" class="${state.maintenanceDataRange === key ? "active" : ""}" data-maint-data-range="${key}">${label}</button>`).join("")}</div></div>${maintenanceTrendSvg(personal.trend || [])}`;
  return `<section class="maintenance-data-dashboard">${toolbar}
    <section class="maintenance-personal-metrics">
      ${monthlyMetricCard("本月例行工时", "routine", personal.monthlyHours?.routine, monthText)}
      ${monthlyMetricCard("本月非例行工时", "nonroutine", personal.monthlyHours?.nonroutine, monthText)}
      ${monthlyMetricCard("月度放行架次", "sortie", {confirmed: metrics.monthSorties, pending: metrics.pendingMonthSorties}, monthText)}
    </section>
    <section class="maintenance-comparison-grid">
      ${personalWeightCard("routine", personal)}
      ${personalWeightCard("nonroutine", personal)}
      ${personalTeamRankingCard(personal.teamRanking)}
    </section>
    ${monthlyProgressHtml(personal)}
    <section class="maintenance-chart-card maintenance-insights-card">${chartTabs}${chartBody}</section>
    ${testRunReportPanel()}
  </section>`;
}

function maintenanceAttributionPolicyText(data={}){
 const date=/^\d{4}-\d{2}-\d{2}$/.test(data.administrativeAttributionEffectiveDate||'')?data.administrativeAttributionEffectiveDate:'';
 const basis=data.administrativeAttributionRangeBasis;
 let policy='统计班组归属口径待核实。';
 if(basis==='LEGACY')policy=date?'本期早于 '+date+' 的行政班组生效日，沿用历史原口径。':'行政班组新口径尚未启用，沿用历史原口径。';
 else if(basis==='MIXED'&&date)policy='行政班组口径自 '+date+' 起生效；本期跨生效日，历史原口径与行政班组分列。';
 else if(basis==='ADMINISTRATIVE'&&date)policy='行政班组口径自 '+date+' 起生效；本期按作业日行政班组统计。';
 const legacy=Number(data.teamAttributionLegacyCount)||0,unresolved=Number(data.teamAttributionUnresolvedCount)||0;
 if(Number.isSafeInteger(legacy)&&legacy>0)policy+=' 历史原口径 '+legacy+' 条，保留原记录。';
 if(Number.isSafeInteger(unresolved)&&unresolved>0)policy+=' 行政归属待核实 '+unresolved+' 条，不推断班组。';
 if(!legacy&&!unresolved&&Number(data.teamAttributionFallbackCount)>0)policy+=' 部分记录归属口径待核实。';
 return policy;
}
function maintenanceAttributionRowText(row={},context={}){
 if(row.teamAttributionBasis==='LEGACY')return '历史原口径 · 保留原记录';
 if(row.teamAttributionBasis==='UNRESOLVED')return '行政归属待核实 · 不推断班组';
 const notes=[];
 if(Number(row.teamAttributionLegacyCount)>0)notes.push('历史原口径');
 if(Number(row.teamAttributionUnresolvedCount)>0)notes.push('行政归属待核实');
 if(notes.length)return notes.join(' / ');
 if(row.teamAttributionFallback!==true&&!(Number(row.teamAttributionFallbackCount)>0))return '';
 if(context.administrativeAttributionRangeBasis==='LEGACY')return '历史原口径';
 if(context.administrativeAttributionRangeBasis==='ADMINISTRATIVE')return '行政归属待核实';
 if(context.administrativeAttributionRangeBasis==='MIXED')return '含历史原口径/行政归属待核实';
 return '归属口径待核实';
}

function maintenanceReportFilterOptions() {
  const options = state.maintenanceReportOptions || { people: [], teams: [] };
  const people = (options.people || []).filter(person => !state.maintenanceReportTeam || person.teams?.includes(state.maintenanceReportTeam));
  const teams = options.teams || [];
  return { people, teams };
}

function maintenanceReportSignatureBlock(label, data = {}) {
  return `<article class="maintenance-report-signature"><span>${escapeHtml(label)}</span><div><strong>${escapeHtml(data.electronic || 0)}</strong><small>电签 ${maintenanceHoursLabel(data.electronicPercent || 0)}%</small></div><div><strong>${escapeHtml(data.paper || 0)}</strong><small>纸签 ${maintenanceHoursLabel(data.paperPercent || 0)}%</small></div></article>`;
}

function maintenanceReportFiltersHtml() {
  const { people, teams } = maintenanceReportFilterOptions();
  const option = (value, label, current) => `<option value="${escapeHtml(value)}" ${value === current ? "selected" : ""}>${escapeHtml(label)}</option>`;
  return `<div class="maintenance-report-filters">
    <label><span>开始日期</span><input type="date" data-maint-report-filter="dateFrom" value="${escapeHtml(state.maintenanceReportDateFrom || "")}"></label>
    <label><span>结束日期</span><input type="date" data-maint-report-filter="dateTo" value="${escapeHtml(state.maintenanceReportDateTo || "")}"></label>
    <label><span>统计班组</span><select data-maint-report-filter="team">${option("", "全部班组", state.maintenanceReportTeam)}${teams.map(team => option(team, team, state.maintenanceReportTeam)).join("")}</select></label>
    <label><span>人员</span><select data-maint-report-filter="userId">${option("", "全部人员", state.maintenanceReportUserId)}${people.map(person => option(person.personId, `${person.name} · ${person.employeeNo || person.personId}`, state.maintenanceReportUserId)).join("")}</select></label>
    <label><span>维修机会</span><select data-maint-report-filter="opportunity">${option("", "全部类别", state.maintenanceReportOpportunity)}${maintenanceOpportunityOptions.map(item => option(item, item, state.maintenanceReportOpportunity)).join("")}</select></label>
    ${state.maintenanceReportView === "nonroutine" ? `<label><span>非例行类别</span><select data-maint-report-filter="nonroutineCategory">${option("", "全部类别", state.maintenanceReportNonroutineCategory)}${subtaskCategories.map(item => option(item, item, state.maintenanceReportNonroutineCategory)).join("")}</select></label>` : `<label><span>工时类型</span><select data-maint-report-filter="workType">${option("all", "全部", state.maintenanceReportWorkType)}${option("routine", "例行", state.maintenanceReportWorkType)}${option("nonroutine", "非例行", state.maintenanceReportWorkType)}</select></label>`}
    <label><span>状态</span><select data-maint-report-filter="status">${(state.maintenanceReportView === "nonroutine" ? ["未派工", "已派工", "已提报", "待复核", "已确认"] : ["已确认", "待复核", "已提报"]).map(item => option(item, item, state.maintenanceReportStatus)).join("")}</select></label>
    <div class="maintenance-report-location-filter"><span>作业地点</span>${maintenanceLocationMenuHtml("report", state.maintenanceReportLocations)}</div>
    <label><span>签署方式</span><select data-maint-report-filter="signature" ${state.maintenanceReportStatus === "已确认" ? "" : "disabled"}>${option("all", "全部", state.maintenanceReportSignature)}${option("routineElectronic", "例行电签", state.maintenanceReportSignature)}${option("routinePaper", "例行纸签", state.maintenanceReportSignature)}${option("nonroutineElectronic", "非例行电签", state.maintenanceReportSignature)}${option("nonroutinePaper", "非例行纸签", state.maintenanceReportSignature)}</select></label>
    <label class="maintenance-report-search"><span>关键词</span><input type="search" id="maintenanceReportSearch" placeholder="航班 / 机号 / 姓名 / 工号" value="${escapeHtml(state.maintenanceReportSearch || "")}"></label>
    ${state.maintenanceReportView === "people" ? `<label><span>排序</span><select data-maint-report-filter="sort">${option("totalHours:desc", "总工时倒序", state.maintenanceReportSort || "totalHours:desc")}${option("routineHours:desc", "例行工时倒序", state.maintenanceReportSort)}${option("nonroutineHours:desc", "非例行工时倒序", state.maintenanceReportSort)}${option("sorties:desc", "放行架次倒序", state.maintenanceReportSort)}${option("name:asc", "姓名正序", state.maintenanceReportSort)}</select></label>` : state.maintenanceReportView === "opportunities" || state.maintenanceReportView === "nonroutine" ? `<label><span>排序</span><select data-maint-report-filter="sort">${option("date:desc", "日期倒序", state.maintenanceReportSort || "date:desc")}${option("date:asc", "日期正序", state.maintenanceReportSort)}${state.maintenanceReportView === "nonroutine" ? `${option("actualHours:desc", "实际工时倒序", state.maintenanceReportSort)}${option("actualHours:asc", "实际工时正序", state.maintenanceReportSort)}` : `${option("totalHours:desc", "总工时倒序", state.maintenanceReportSort)}${option("sorties:desc", "放行架次倒序", state.maintenanceReportSort)}`}</select></label>` : ""}
  </div>`;
}

function maintenanceReportDashboard(data) {
  const summary = data.summary || {};
  const status = summary.status || state.maintenanceReportStatus;
  return `<div class="maintenance-report-dashboard">
    <div class="maintenance-report-metrics">
      ${[["例行工时", summary.routineHours, "小时"], ["非例行工时", summary.nonroutineHours, "小时"], ["总工时", summary.totalHours, "小时"], ["放行架次", summary.sorties, "架次"], ["报工涉及维修机会", summary.opportunityCount, "项"]].map(([label, value, unit]) => `<article><span>${escapeHtml(label)}</span><strong>${escapeHtml(maintenanceHoursLabel(value || 0))}<small>${escapeHtml(unit)}</small></strong><em>${escapeHtml(status)}</em></article>`).join("")}
    </div>
    ${summary.signaturesAvailable ? `<div class="maintenance-report-signatures">${maintenanceReportSignatureBlock("例行签署", summary.routineSignature)}${maintenanceReportSignatureBlock("非例行签署", summary.nonroutineSignature)}</div>` : '<div class="maintenance-report-note">签署比例仅按已确认维修机会统计。</div>'}
  </div>`;
}

function maintenanceReportPeople(data) {
  const rows = data.rows || [];
  return `<div class="maintenance-report-list people">
    <div class="maintenance-report-row head"><span>姓名 / 统计班组</span><span>例行</span><span>非例行</span><span>总工时</span><span>放行</span><span>参与维修机会</span></div>
    ${rows.map(row => `<button class="maintenance-report-row" type="button" data-maint-report-person="${escapeHtml(row.userId)}" data-person-name="${escapeHtml(row.name)}"><span data-label="姓名 / 统计班组"><strong>${escapeHtml(row.name)}</strong><small>${escapeHtml(row.team)}${maintenanceAttributionRowText(row,data)?"（"+escapeHtml(maintenanceAttributionRowText(row,data))+"）":""}</small></span><span data-label="例行">${maintenanceHoursLabel(row.routineHours)}h</span><span data-label="非例行">${maintenanceHoursLabel(row.nonroutineHours)}h</span><span data-label="总工时"><b>${maintenanceHoursLabel(row.totalHours)}h</b></span><span data-label="放行">${escapeHtml(row.sorties)} 架次</span><span data-label="参与维修机会">${escapeHtml(row.opportunityCount)} 项</span></button>`).join("") || '<div class="maintenance-report-empty">没有符合条件的人员数据。</div>'}
  </div>${maintenanceReportPagination(data.pagination)}`;
}

function maintenanceReportOpportunities(data) {
  const rows = data.rows || [];
  return `<div class="maintenance-report-list opportunities">
    <div class="maintenance-report-row head"><span>日期 / 航班</span><span>类别</span><span>人员</span><span>工时</span><span>放行</span><span>签署</span><span>状态</span></div>
    ${rows.map(row => `<div class="maintenance-report-opportunity-entry"><button class="maintenance-report-row" type="button" data-maint-report-opportunity="${escapeHtml(row.id)}" aria-expanded="${state.maintenanceReportOpenOpportunityIds.has(row.id)}"><span class="maintenance-report-identity" data-label="日期 / 航班"><strong>${escapeHtml(row.date)} · ${escapeHtml(row.flightNo)}</strong><small>${escapeHtml(row.aircraftNo)} · ${escapeHtml(row.aircraftType)} · ${escapeHtml(row.locationName || "青岛")}</small></span><span class="maintenance-report-category" data-label="类别">${escapeHtml(row.opportunity)}</span><span class="maintenance-report-mobile-meta">${escapeHtml(row.aircraftNo)} · ${escapeHtml(row.aircraftType)} · ${escapeHtml(row.locationName || "青岛")} · ${escapeHtml(row.opportunity)}</span><span data-label="人员" class="maintenance-report-people">${escapeHtml((row.participants || []).map(person => person.name).join("、") || "-")}</span><span class="maintenance-report-hours" data-label="工时"><b>${maintenanceHoursLabel(row.totalHours)}h</b><small>例 ${maintenanceHoursLabel(row.routineHours)} / 非 ${maintenanceHoursLabel(row.nonroutineHours)}</small></span><span class="maintenance-report-release" data-label="放行"><b>${escapeHtml(row.sorties)} 架次</b><small>${escapeHtml((row.releasePeople || []).join("、") || "-")}</small></span><span class="maintenance-report-signature-cell" data-label="签署"><b>例行<span class="maintenance-report-mobile-label">签署：</span> ${escapeHtml(row.routineSignature || "-")}</b><small><span class="maintenance-report-mobile-label">· </span>非例行<span class="maintenance-report-mobile-label">签署：</span> ${escapeHtml(row.nonroutineSignature || "-")}</small></span><span class="maintenance-report-status" data-label="状态">${maintenanceStatusBadge(row.status)}</span></button>${state.maintenanceReportOpenOpportunityIds.has(row.id) ? `<div class="maintenance-report-opportunity-detail" data-maint-opportunity-detail="${escapeHtml(row.id)}">${state.maintenanceReportOpportunityDetails.has(row.id) ? maintenanceOpportunityAuditHtml(state.maintenanceReportOpportunityDetails.get(row.id)) : "正在读取..."}</div>` : ""}</div>`).join("") || '<div class="maintenance-report-empty">没有符合条件的维修机会。</div>'}
  </div>${maintenanceReportPagination(data.pagination)}`;
}

function maintenanceOpportunityAuditHtml(detail = {}) {
  const people = detail.people || [];
  const personHtml = (person, release = false) => `<div class="maintenance-audit-person"><strong>${escapeHtml(person.userName)}<small>${escapeHtml(person.team)}</small></strong><span>${escapeHtml(person.role)} · ${escapeHtml(person.assignmentStatus)}</span><span>${release ? "" : `原始 ${person.resultHours == null ? "-" : `${maintenanceHoursLabel(person.resultHours)}h`}`}</span><span>${release ? "" : `调整 ${person.adjustedHours == null ? "-" : `${maintenanceHoursLabel(person.adjustedHours)}h`}`}</span><b>${release ? (person.sorties == null ? "尚无架次结果" : `${escapeHtml(person.sorties)} 架次`) : (person.finalHours == null ? "尚无工时结果" : `最终 ${maintenanceHoursLabel(person.finalHours)}h`)}</b><em>${escapeHtml(person.resultStatus || "-")}</em></div>`;
  const routine = people.filter(person => person.role !== "放行");
  const release = people.filter(person => person.role === "放行");
  return `<div class="maintenance-audit-summary"><span>例行 <b>${maintenanceHoursLabel(detail.routineHours)}h</b></span><span>非例行 <b>${maintenanceHoursLabel(detail.nonroutineHours)}h</b></span><span>合计 <b>${maintenanceHoursLabel(detail.totalHours)}h</b></span><span>放行 <b>${escapeHtml(detail.sorties)} 架次</b></span></div>
    <section class="maintenance-opportunity-audit-section"><h4>例行派工</h4><div class="maintenance-audit-people">${routine.map(person => personHtml(person)).join("") || '<div class="maintenance-report-empty">暂无例行派工。</div>'}</div></section>
    <section class="maintenance-opportunity-audit-section"><h4>非例行工作</h4>${(detail.subtasks || []).map(task => `<div class="maintenance-opportunity-audit-task"><strong>${escapeHtml(task.title)}</strong><small>${escapeHtml(task.status)}</small>${maintenanceNonroutineAuditHtml(task)}</div>`).join("") || '<div class="maintenance-report-empty">暂无非例行工作。</div>'}</section>
    <section class="maintenance-opportunity-audit-section"><h4>放行派工</h4><div class="maintenance-audit-people">${release.map(person => personHtml(person, true)).join("") || '<div class="maintenance-report-empty">暂无放行派工。</div>'}</div></section>`;
}

async function loadMaintenanceOpportunityAudit(id, target) {
  const accountId=state.user?.id,version=state.maintenanceReportRequestVersion;
  const current=()=>target.isConnected&&state.user?.id===accountId&&state.maintenanceReportRequestVersion===version&&state.maintenanceTab==='report'&&state.activePage==='maintenancePage';
  try {
    const { detail } = await maintenanceService.getOpportunityAudit(id);
    if (!current()) return;
    state.maintenanceReportOpportunityDetails.set(id, detail);
    target.innerHTML = maintenanceOpportunityAuditHtml(detail);
  } catch (error) {
    if(!current())return;
    if([401,403,404].includes(error.status)){clearMaintenanceReportAccessState('当前明细访问资格已变化，旧报表及明细已清除。');return;}
    state.maintenanceReportOpportunityDetails.delete(id);
    if (target.isConnected) target.innerHTML = `<div class="status-line error">${escapeHtml(error.message)}</div>`;
  }
}

function maintenanceNonroutineStandardLabel(row) {
  if(row.standardHours===null||row.standardHours===undefined||row.standardHours==='')return escapeHtml(row.recognitionStatusLabel||'未认定');
  return `${maintenanceHoursLabel(row.standardHours)}h`;
}

function maintenanceNonroutineAuditHtml(detail = {}) {
  return `<div class="maintenance-audit-summary"><span>章节 ${escapeHtml(detail.chapter || "-")} · ${escapeHtml(detail.category || "其他")}</span><span>标准总工时 <b>${maintenanceNonroutineStandardLabel(detail)}</b></span><span>实际总工时 <b>${detail.hasResults ? `${maintenanceHoursLabel(detail.actualHours)}h` : "尚无工时结果"}</b></span></div>
    ${detail.reportExplanation ? `<p class="maintenance-audit-explanation">报工说明：${escapeHtml(detail.reportExplanation)}</p>` : ""}
    <div class="maintenance-audit-people">${(detail.people || []).map(person => `<div class="maintenance-audit-person"><strong>${escapeHtml(person.userName)}<small>${escapeHtml(person.team)}</small></strong><span>${person.assignmentRole&&person.assignmentRole!==person.role?`原施工 ${escapeHtml(person.assignmentRole)} · 核算 ${escapeHtml(person.role)}`:escapeHtml(person.role)} · ${escapeHtml(person.assignmentStatus)}</span><span>原始 ${person.resultHours == null ? "-" : `${maintenanceHoursLabel(person.resultHours)}h`}</span><span>调整 ${person.adjustedHours == null ? "-" : `${maintenanceHoursLabel(person.adjustedHours)}h`}</span><b>最终 ${person.finalHours == null ? "尚无结果" : `${maintenanceHoursLabel(person.finalHours)}h`}</b><em>${escapeHtml(person.resultStatus || "-")}</em></div>`).join("") || '<div class="maintenance-report-empty">尚未派工。</div>'}</div>`;
}

function maintenanceReportNonroutine(data) {
  return `<div class="maintenance-report-list nonroutine">
    <div class="maintenance-report-row head"><span>日期 / 航班</span><span>非例行工作</span><span>类别 / 章节</span><span>标准总工时</span><span>实际总工时</span><span>派工人数</span><span>状态</span></div>
    ${(data.rows || []).map(row => `<div class="maintenance-report-nonroutine-entry"><button class="maintenance-report-row" type="button" data-maint-report-nonroutine="${escapeHtml(row.id)}" aria-expanded="${state.maintenanceReportOpenNonroutineIds.has(row.id)}"><span data-label="日期 / 航班"><strong>${escapeHtml(row.date)} · ${escapeHtml(row.flightNo)}</strong><small>${escapeHtml(row.aircraftNo)}</small></span><span data-label="非例行工作"><strong>${escapeHtml(row.title)}</strong><small>${escapeHtml(row.opportunity)}</small></span><span data-label="类别 / 章节">${escapeHtml(row.categoryLabel||nonroutineCategoryLabel(row.category))} · ${escapeHtml(row.chapter || "-")}</span><span data-label="标准总工时">${maintenanceNonroutineStandardLabel(row)}</span><span data-label="实际总工时">${row.hasResults ? `${maintenanceHoursLabel(row.actualHours)}h` : "尚无工时结果"}</span><span data-label="派工人数">${escapeHtml(row.assignedCount)} 人</span><span data-label="状态">${escapeHtml(row.status)}${row.recognitionStatusLabel?`<small>${escapeHtml(row.recognitionStatusLabel)}</small>`:""}</span></button>${state.maintenanceReportOpenNonroutineIds.has(row.id) ? `<div class="maintenance-report-nonroutine-detail" data-maint-audit-detail="${escapeHtml(row.id)}">${state.maintenanceReportNonroutineDetails.has(row.id) ? maintenanceNonroutineAuditHtml(state.maintenanceReportNonroutineDetails.get(row.id)) : "正在读取..."}</div>` : ""}</div>`).join("") || '<div class="maintenance-report-empty">没有符合条件的非例行工作。</div>'}
  </div>${maintenanceReportPagination(data.pagination)}`;
}

async function loadMaintenanceNonroutineAudit(id, target) {
  const accountId=state.user?.id,version=state.maintenanceReportRequestVersion;
  const current=()=>target.isConnected&&state.user?.id===accountId&&state.maintenanceReportRequestVersion===version&&state.maintenanceTab==='report'&&state.activePage==='maintenancePage';
  try {
    const { detail } = await maintenanceService.getNonroutineAudit(id);
    if (!current()) return;
    state.maintenanceReportNonroutineDetails.set(id, detail);
    target.innerHTML = maintenanceNonroutineAuditHtml(detail);
  } catch (error) {
    if(!current())return;
    if([401,403,404].includes(error.status)){clearMaintenanceReportAccessState('当前明细访问资格已变化，旧报表及明细已清除。');return;}
    state.maintenanceReportNonroutineDetails.delete(id);
    if (target.isConnected) target.innerHTML = `<div class="status-line error">${escapeHtml(error.message)}</div>`;
  }
}

function maintenanceReportPagination(pagination = {}) {
  if (!pagination.total) return "";
  return `<div class="maintenance-report-pagination"><span>共 ${escapeHtml(pagination.total)} 条 · 第 ${escapeHtml(pagination.page)} / ${escapeHtml(pagination.pages)} 页</span><div><button class="btn secondary" type="button" data-maint-report-page="${Math.max(1, Number(pagination.page || 1) - 1)}" ${Number(pagination.page || 1) <= 1 ? "disabled" : ""}>上一页</button><button class="btn secondary" type="button" data-maint-report-page="${Math.min(Number(pagination.pages || 1), Number(pagination.page || 1) + 1)}" ${Number(pagination.page || 1) >= Number(pagination.pages || 1) ? "disabled" : ""}>下一页</button></div></div>`;
}


const testRunReportStates=new Map();
function testRunReportSessionKey(){
  if(!state.user?.id)return '';
  return JSON.stringify([state.user.id,state.user.personId,state.user.rbacPermissions||[],state.user.dataScopes||[]]);
}
function clearTestRunReportStates(){
 testRunReportStates.clear();
 for(const output of document.querySelectorAll('[data-test-run-output]'))output.replaceChildren();
 for(const select of document.querySelectorAll('[data-test-run-team]')){select.innerHTML='<option value="">全部班组</option>';select.value='';select.disabled=true;}
}
function testRunReportState(which){
 const session=testRunReportSessionKey(),existing=testRunReportStates.get(which);
 if(existing?.session===session)return existing;
 const current=new Date(Date.now()+8*60*60*1000).toISOString().slice(0,7);
 const month=which==='own'&&/^\d{4}-\d{2}$/.test(state.maintenanceMonth||'')?state.maintenanceMonth:current;
 const initial={session,month,nonce:0,data:null,loading:false,error:'',notice:'',...(which==='manage'?{team:'',teams:[]}: {})};
 testRunReportStates.set(which,initial);return initial;
}
function loadPersonalTestRuns() {
  const saved = testRunReportState("own");
  const month = state.maintenanceMonth || saved.month;
  if (saved.dashboardMonth === month && saved.stats === state.maintenancePersonalStats) return;
  if (saved.dashboardMonth !== month) saved.month = month;
  saved.dashboardMonth = month;
  saved.stats = state.maintenancePersonalStats;
  return fetchTestRunReport("own", saved.month);
}

function personalTestRunDataHtml(saved) {
  if (saved.error) return `<p class="status-line">${escapeHtml(saved.error)} <button type="button" class="btn secondary" data-test-run-load>重试</button></p>`;
  if (!saved.data) return '<p class="status-line">查询中…</p>';
  const { confirmedSorties, pendingSorties, rows } = saved.data;
  const metric = (status, label, count) => `
    <button type="button" data-test-run-status="${status}" aria-expanded="${saved.expanded === status}" aria-controls="personalTestRunList">
      ${label}<strong>${Number(count)}<small>架次</small></strong>
    </button>`;
  const selected = saved.expanded;
  const label = selected === "CONFIRMED" ? "已确认" : "待确认";
  const details = selected ? rows.filter(row => row.status === selected).map(row => `
    <article>
      <div>${escapeHtml(row.title)}<small>${escapeHtml(row.date.slice(5))} · ${escapeHtml(row.aircraftNo || "—")}</small></div>
      <div>${Number(row.sorties)} 架次<small>${label}</small></div>
    </article>`).join("") : "";
  return `<div class="personal-test-run-metrics">
      ${metric("CONFIRMED", "已确认", confirmedSorties)}
      ${metric("PENDING", "待确认", pendingSorties)}
    </div>
    <div id="personalTestRunList" data-status="${selected || ""}" ${selected ? "" : "hidden"}>
      ${selected ? details || `<p class="status-line">当月暂无${label}的试车记录</p>` : ""}
    </div>`;
}

function testRunReportDataHtml(which,target){
 if(which==='own')return personalTestRunDataHtml(target);
 if(target.loading)return '<p>查询中…</p>';
 if(target.error)return `<p role="status">${escapeHtml(target.error)}</p>`;
 const data=target.data;
 if(!data)return '';
 return `<p>已确认 <strong>${Number(data.confirmedSorties)||0}</strong> 架次；待确认 <strong>${Number(data.pendingSorties)||0}</strong> 架次</p><p class="status-line">${escapeHtml(maintenanceAttributionPolicyText(data))}</p><div class="table-scroll"><table><thead><tr><th>试车人</th><th>统计班组</th><th>已确认</th><th>待确认</th></tr></thead><tbody>${data.people.map(row=>`<tr><td>${escapeHtml(row.name)}</td><td>${escapeHtml(row.team)}${maintenanceAttributionRowText(row,data)?"（"+escapeHtml(maintenanceAttributionRowText(row,data))+"）":""}</td><td>${Number(row.confirmedSorties)}</td><td>${Number(row.pendingSorties)}</td></tr>`).join('')}</tbody></table></div><details><summary>试车架次明细（${data.rows.length} 条）</summary><div class="table-scroll"><table><thead><tr><th>日期</th><th>机号</th><th>工作</th><th>试车人</th><th>架次</th><th>状态</th></tr></thead><tbody>${data.rows.map(row=>`<tr><td>${escapeHtml(row.date)}</td><td>${escapeHtml(row.aircraftNo)}</td><td>${escapeHtml(row.title)}</td><td>${escapeHtml(row.name)}${row.team?`<br><small>${escapeHtml(row.team)}${maintenanceAttributionRowText(row,data)?"（"+escapeHtml(maintenanceAttributionRowText(row,data))+"）":""}</small>`:""}</td><td>${Number(row.sorties)}</td><td>${row.status==='CONFIRMED'?'已确认':'待确认'} ${which==='manage'&&row.status==='CONFIRMED'&&hasRbac('maintenance.archive.modify')?`<button class="btn secondary" type="button" data-test-run-correct="${escapeHtml(row.subtaskId)}">更正 / 履历</button>`:''}</td></tr>`).join('')}</tbody></table></div></details><div data-test-run-correction>${target.notice?escapeHtml(target.notice):''}</div>`;
}
function testRunReportTeamOptions(saved){
 return '<option value="">全部班组</option>'+ (saved.teams||[]).map(team=>'<option value="'+escapeHtml(team)+'" '+(team===saved.team?'selected':'')+'>'+escapeHtml(team)+'</option>').join('');
}
function testRunReportPanel(manage=false){
 const which=manage?'manage':'own';
 const saved=testRunReportState(which);
 if (!manage) return `<section class="maintenance-chart-card personal-test-run" data-test-run-panel="own">
    <div class="personal-test-run-heading">
      <h3>个人试车架次</h3>
      <input type="month" aria-label="试车统计月份" data-test-run-month value="${escapeHtml(saved.month)}">
    </div>
    <div data-test-run-output aria-live="polite">${personalTestRunDataHtml(saved)}</div>
    <details>
      <summary>按实际作业日期统计<span aria-hidden="true">i</span></summary>
      <p>正式架次只统计已确认的试车记录。试车架次单独统计，不计入放行架次、工时或 V3 工时账。</p>
    </details>
  </section>`;
 return `<section class="maintenance-report-empty" data-test-run-panel="${which}"><h3>${manage?'试车架次专项统计':'个人试车架次'}</h3><div class="maintenance-picker-tools"><label>统计月份 <input type="month" data-test-run-month value="${escapeHtml(saved.month)}"></label><label>统计班组 <select data-test-run-team ${saved.teams?.length?"":"disabled"}>${testRunReportTeamOptions(saved)}</select></label><button class="btn secondary" type="button" data-test-run-load>查询</button>${manage?'<button class="btn secondary" type="button" data-test-run-export>导出试车架次</button>':''}</div><p class="status-line">按实际作业日期统计。待确认不计入正式架次；不计入放行、工时或 V3 工时账。</p><div data-test-run-output aria-live="polite">${testRunReportDataHtml(which,saved)}</div></section>`;
}
function testRunReportParams(which,month,team=''){
 if(!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month))throw Error('请选择有效统计月份');
 const [y,m]=month.split('-').map(Number),days=new Date(Date.UTC(y,m,0)).getUTCDate();
 const params=new URLSearchParams({scope:which,dateFrom:month+'-01',dateTo:month+'-'+days});
 if(which==='manage'&&team)params.set('team',team);
 return params;
}
function paintTestRunReport(which,saved){
 if(testRunReportStates.get(which)!==saved||saved.session!==testRunReportSessionKey())return;
 for(const panel of document.querySelectorAll('[data-test-run-panel]')){
  if(panel.dataset.testRunPanel!==which)continue;
  const input=panel.querySelector('[data-test-run-month]');
  if(input&&input.value!==saved.month)input.value=saved.month;
  if(which==='manage'){const select=panel.querySelector('[data-test-run-team]');if(select){const html=testRunReportTeamOptions(saved);if(select.innerHTML!==html)select.innerHTML=html;select.value=saved.team||'';select.disabled=!saved.teams?.length;}}
  const output=panel.querySelector('[data-test-run-output]');
  if(output)output.innerHTML=testRunReportDataHtml(which,saved);
 }
}
async function fetchTestRunReport(which,month,{notice=''}={}){
 const saved=testRunReportState(which),nonce=++saved.nonce;
 if(!saved.session)return;
 if(which==='manage'&&saved.month!==month){saved.team='';saved.teams=[];}
 const team=which==='manage'?saved.team||'':'';
 saved.month=month;saved.data=null;saved.loading=true;saved.error='';saved.notice='';
 paintTestRunReport(which,saved);
 const current=()=>testRunReportStates.get(which)===saved&&saved.session===testRunReportSessionKey()&&saved.nonce===nonce;
 try{
  const data=await apiRequest('/maintenance/test-run-sorties?'+testRunReportParams(which,month,team));
  if(!current())return;
  if(which==='manage'&&!team)saved.teams=[...new Set((data.rows||[]).map(row=>row.team).filter(value=>typeof value==='string'&&value))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
  saved.data=data;saved.notice=notice;
 }catch(error){
  if(!current())return;
  saved.error=error.message||'试车架次查询未完成';
  if(which==='manage'&&[401,403,404].includes(error.status)){saved.team='';saved.teams=[];}
  if(error.status===401){clearTestRunReportStates();await handleAuthExpired();return;}
 }finally{
  if(current()){saved.loading=false;paintTestRunReport(which,saved);}
 }
}
document.addEventListener('change',event=>{
 const input=event.target;
 const choosingTeam=input?.matches?.('[data-test-run-team]');
 if(!choosingTeam&&!input?.matches?.('[data-test-run-month]'))return;
 const panel=input.closest('[data-test-run-panel]');if(!panel)return;
 const which=panel.dataset.testRunPanel,saved=testRunReportState(which);
 if(choosingTeam){
   if(which!=='manage'||saved.team===input.value||(input.value&&!saved.teams.includes(input.value)))return;
   saved.team=input.value;return fetchTestRunReport(which,saved.month);
 }
 if(saved.month===input.value)return;
 if(which==='own')return fetchTestRunReport(which,input.value);
 saved.month=input.value;saved.team='';saved.teams=[];saved.nonce++;saved.loading=false;saved.data=null;saved.error='';saved.notice='';
 paintTestRunReport(which,saved);
});
document.addEventListener("click", event => {
  const button = event.target.closest?.("[data-test-run-status]");
  if (!button) return;
  const panel = button.closest('[data-test-run-panel="own"]');
  const saved = testRunReportState("own");
  if (!panel || !saved.data) return;
  const status = button.dataset.testRunStatus;
  saved.expanded = saved.expanded === status ? null : status;
  paintTestRunReport("own", saved);
  panel.querySelector(`[data-test-run-status="${status}"]`)?.focus({ preventScroll: true });
  if (saved.expanded) panel.scrollIntoView({ block: "nearest" });
});
async function openTestRunCorrection(panel,id){
 const target=panel.querySelector('[data-test-run-correction]');
 if(!target)return;
 const session=testRunReportSessionKey(),which=panel.dataset.testRunPanel;
 target.textContent='加载试车架次履历…';
 try{
  const info=await apiRequest('/maintenance/test-run-sorties/'+encodeURIComponent(id)+'/corrections');
  if(!target.isConnected)return;
  const record=info.record;
  const item={testRunPersonIds:record.people.map(p=>p.personId),testRunWorkDate:record.workDate};
  target.innerHTML=`<form><h4>独立更正试车架次（版本 ${record.revision}）</h4><p class="status-line">更正只写试车架次日志，不改非例行工时、V3 或放行。</p>${testRunInputHtml(item,info.people,record.workDate,slot=>'name="test-run-'+slot+'"')}<label>更正 / 冲销原因 <textarea rows="2" name="reason" required></textarea></label><div class="form-actions"><button class="btn secondary" type="submit" value="REPLACE">更正</button><button class="btn danger secondary" type="submit" value="VOID">冲销试车架次</button></div><p role="status"></p><details><summary>架次履历</summary><ul>${info.history.map(row=>`<li>${escapeHtml(row.at)} · V${Number(row.revision)} · ${escapeHtml(row.reason)} · ${escapeHtml((row.before?.people||[]).map(p=>p.name+' '+(p.halfUnits/2)).join('、')||'无')} → ${escapeHtml(row.after.status==='VOID'?'已冲销':row.after.people.map(p=>p.name+' '+(p.halfUnits/2)).join('、'))}</li>`).join('')}</ul></details></form>`;
  const form=target.querySelector('form');
  const requestByContent=new Map();
  form.addEventListener('submit',async event=>{
   event.preventDefault();const action=event.submitter?.value;
   if(!action||action==='VOID'&&!window.confirm('确认冲销该试车记录的整笔架次？此操作不更改工时。'))return;
   const raw=new FormData(form),body={action,revision:record.revision,reason:raw.get('reason'),testRunPersonIds:[raw.get('test-run-0'),raw.get('test-run-1')].filter(Boolean),testRunWorkDate:raw.get('test-run-date')};
   const key=JSON.stringify(body);if(!requestByContent.has(key))requestByContent.set(key,'run_'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'_'+Math.random().toString(36).slice(2)));
   for(const button of form.querySelectorAll('button'))button.disabled=true;
   try{await apiRequest('/maintenance/test-run-sorties/'+encodeURIComponent(id)+'/corrections',{method:'POST',body:{...body,requestId:requestByContent.get(key)}});if(testRunReportSessionKey()===session)await fetchTestRunReport(which,testRunReportState(which).month,{notice:'试车架次更正已记录。'});}
   catch(error){form.querySelector('[role=status]').textContent=error.message;for(const button of form.querySelectorAll('button'))button.disabled=false;}
  });
 }catch(error){target.textContent=error.message;}
}
document.addEventListener('click',event=>{
 const btn=event.target.closest?.('[data-test-run-load],[data-test-run-export],[data-test-run-correct]');if(!btn)return;
 const panel=btn.closest('[data-test-run-panel]');if(!panel)return;
 const which=panel.dataset.testRunPanel,month=panel.querySelector('[data-test-run-month]').value;
 if(btn.hasAttribute('data-test-run-load'))fetchTestRunReport(which,month);
 if(btn.hasAttribute('data-test-run-correct'))openTestRunCorrection(panel,btn.dataset.testRunCorrect);
 if(btn.hasAttribute('data-test-run-export')){
  try{const saved=testRunReportState(which);window.location.assign('/api/maintenance/test-run-sorties/export.xlsx?'+testRunReportParams(which,month,saved.month===month?saved.team:''));}catch(error){panel.querySelector('[data-test-run-output]').textContent=error.message;}
 }
});

function renderMaintenanceReport() {
  const data = state.maintenanceReport || { summary: {}, rows: [], pagination: {} };
  const view = state.maintenanceReportView || "dashboard";
  const body = state.maintenanceReport ? maintenanceReportBody(data, view) : `<div class="maintenance-report-empty" role="status">${escapeHtml(state.maintenanceReportError||(state.maintenanceReportLoading?"正在核对当前报表访问范围…":"请查询当前可访问报表。"))}</div>`;
  return `<section class="maintenance-report-panel">
    <div class="maintenance-report-head"><div class="maintenance-report-views" role="tablist">${[["dashboard", "看板"], ["people", "人员清单"], ["opportunities", "维修机会清单"], ["nonroutine", "非例行清单"]].map(([key, label]) => `<button type="button" role="tab" aria-selected="${view === key}" class="${view === key ? "active" : ""}" data-maint-report-view="${key}">${label}</button>`).join("")}</div><button class="btn secondary" type="button" data-maint-report-export ${!state.maintenanceReport||state.maintenanceReportLoading?"disabled":""}>导出报表</button></div>
    ${maintenanceReportFiltersHtml()}
    ${state.maintenanceReport?`<p class="maintenance-report-note">${escapeHtml(maintenanceAttributionPolicyText(data))}</p>`:""}
    <div class="maintenance-report-content">${body}</div>
    ${testRunReportPanel(true)}
  </section>`;
}

function maintenanceReportBody(data = {}, view = state.maintenanceReportView) {
  return view === "people" ? maintenanceReportPeople(data) : view === "opportunities" ? maintenanceReportOpportunities(data) : view === "nonroutine" ? maintenanceReportNonroutine(data) : maintenanceReportDashboard(data);
}

function renderMaintenanceReportAccessState() {
  if(state.activePage!=='maintenancePage'||state.maintenanceTab!=='report')return;
  const focused=document.activeElement,search=focused?.id==='maintenanceReportSearch'?{start:focused.selectionStart,end:focused.selectionEnd}:null;
  renderMaintenance();
  if(search){const input=document.getElementById('maintenanceReportSearch');if(input){input.focus({preventScroll:true});input.setSelectionRange(search.start,search.end);}}
}

function clearMaintenanceReportAccessState(message='',loading=false,render=true) {
  state.maintenanceReportRequestVersion=Number(state.maintenanceReportRequestVersion||0)+1;
  state.maintenanceReportPersonRequestVersion=Number(state.maintenanceReportPersonRequestVersion||0)+1;
  state.maintenanceReport=null;state.maintenanceReportOptions={people:[],teams:[]};
  state.maintenanceReportNonroutineDetails.clear();state.maintenanceReportOpportunityDetails.clear();
  state.maintenanceReportLoading=loading;state.maintenanceReportError=message;
  if((!render&&!loading)||(/资格已变化|访问被撤销/.test(message)))clearTestRunReportStates();
  for(const id of ['maintenanceDataDetailDialog','maintenanceReportExportDialog']){const dialog=document.querySelector('#'+id);if(dialog?.open)dialog.close();}
  const body=document.querySelector('#maintenanceDataDetailDialogBody');if(body)body.textContent='';
  if(render)renderMaintenanceReportAccessState();else document.querySelector('.maintenance-report-panel')?.remove();
  return state.maintenanceReportRequestVersion;
}

async function loadMaintenanceReportFresh() {
  const accountId=state.user?.id,page=state.activePage,tab=state.maintenanceTab;
  const version=clearMaintenanceReportAccessState('',true);
  const current=()=>state.user?.id===accountId&&state.activePage===page&&state.maintenanceTab===tab&&state.maintenanceReportRequestVersion===version;
  if(!accountId)return false;
  try{
    const [report,options]=await Promise.all([maintenanceService.getReport(),maintenanceService.getReportOptions()]);
    if(!current())return false;
    state.maintenanceReport=report;state.maintenanceReportOptions=options;state.maintenanceReportLoading=false;state.maintenanceReportError='';
    renderMaintenanceReportAccessState();
    if(state.activePage==='maintenancePage'&&state.maintenanceTab==='report'){
      const content=document.querySelector('.maintenance-report-content');
      for(const target of content?.querySelectorAll('[data-maint-audit-detail]')||[])loadMaintenanceNonroutineAudit(target.dataset.maintAuditDetail,target);
      for(const target of content?.querySelectorAll('[data-maint-opportunity-detail]')||[])loadMaintenanceOpportunityAudit(target.dataset.maintOpportunityDetail,target);
    }
    return true;
  }catch(error){
    if(!current())return false;
    clearMaintenanceReportAccessState([401,403,404].includes(error.status)?'当前报表访问资格已变化，旧数据已清除，请重新查询。':`查询未完成：${error.message}。请重试，旧数据已清除。`);
    if(error.status===401)await handleAuthExpired();
    return false;
  }
}

async function refreshMaintenanceReportContent() {
  return await loadMaintenanceReportFresh();
}

function maintenanceReportPersonGroups(hours = [], sorties = []) {
  const groups = new Map();
  const ensureGroup = (row, fallbackKey) => {
    const key = row.flightId ? `flight:${row.flightId}` : fallbackKey;
    if (!groups.has(key)) groups.set(key, {
      key,
      date: row.date || "",
      flightNo: row.flightNo || "-",
      aircraftNo: row.aircraftNo || "-",
      aircraftType: row.aircraftType || "-",
      opportunity: row.opportunity || "其他",
      hours: 0,
      sorties: 0,
      types: new Set(),
      hourItems: [],
      sortieItems: []
    });
    return groups.get(key);
  };
  hours.forEach((row, index) => {
    const group = ensureGroup(row, `hour:${row.id || index}`);
    const value = Number(row.finalHours ?? row.hours ?? 0);
    const type = row.ownerType === "subtask" || row.type === "非例行" || row.type === "nonroutine" ? "nonroutine" : "routine";
    group.hours += value;
    group.types.add(type);
    group.hourItems.push({ ...row, type, hours: value });
  });
  sorties.forEach((row, index) => {
    const group = ensureGroup(row, `sortie:${row.id || index}`);
    const value = Number(row.sorties || 1);
    group.sorties += value;
    group.sortieItems.push({ ...row, sorties: value });
  });
  const routineOrder = new Map(maintenanceRoleOptions.map((role, index) => [role, index]));
  return [...groups.values()].map(group => ({
    ...group,
    hours: Number(group.hours.toFixed(2)),
    hourItems: group.hourItems.sort((left, right) => {
      if (left.type !== right.type) return left.type === "routine" ? -1 : 1;
      if (left.type === "routine") return (routineOrder.get(left.role) ?? 999) - (routineOrder.get(right.role) ?? 999);
      return String(left.taskName || left.role || "").localeCompare(String(right.taskName || right.role || ""), "zh-Hans-CN");
    })
  })).sort((left, right) => String(right.date || "").localeCompare(String(left.date || ""))
    || String(left.flightNo || "").localeCompare(String(right.flightNo || ""), "zh-Hans-CN")
    || String(left.aircraftNo || "").localeCompare(String(right.aircraftNo || ""), "zh-Hans-CN")
    || String(left.key).localeCompare(String(right.key)));
}

function maintenanceReportPersonGroupHtml(group, index) {
  const kindBadges = [
    ...Array.from(group.types).map(type => `<i class="maintenance-detail-kind ${type}">${type === "nonroutine" ? "非例行" : "例行"}</i>`),
    ...(group.sortieItems.length ? ['<i class="maintenance-detail-kind release">放行</i>'] : [])
  ].join("");
  const sortieItems = group.sortieItems.map(row => `<div class="maintenance-detail-work-item release"><div><strong>放行</strong><span>${escapeHtml(row.aircraftType || group.aircraftType || "-")} · ${escapeHtml(group.opportunity)}</span></div><div><b>${escapeHtml(row.sorties)} 架次</b><em class="maintenance-detail-status ${row.status === "已确认" ? "confirmed" : "pending"}">${escapeHtml(row.status)}</em></div></div>`).join("");
  const detailId = `maintenance-report-person-group-${index}`;
  const groupLabel = `${group.date} ${group.flightNo} ${group.aircraftNo}`;
  return `<article class="maintenance-hour-detail-group maintenance-report-person-group">
    <button class="maintenance-detail-group-toggle" type="button" data-maint-hour-group-toggle aria-expanded="false" aria-controls="${detailId}" aria-label="展开维修机会 ${escapeHtml(groupLabel)}">
      <span class="maintenance-detail-group-heading"><strong>${escapeHtml(group.date)} · ${escapeHtml(group.flightNo)} · ${escapeHtml(group.aircraftNo)}</strong><span class="maintenance-detail-task-line">${kindBadges}<span>${escapeHtml(group.opportunity)}</span></span></span>
      <span class="maintenance-detail-group-total"><span>合计</span><b>${maintenanceHoursLabel(group.hours)} 小时</b>${group.sorties ? `<small>放行 ${escapeHtml(group.sorties)} 架次</small>` : ""}<i aria-hidden="true"></i></span>
    </button>
    <div class="maintenance-detail-work-items" id="${detailId}" hidden>${group.hourItems.map(maintenancePersonalHourItemHtml).join("")}${sortieItems}</div>
  </article>`;
}

async function openMaintenanceReportPersonDetails(userId, personName) {
  if(!state.maintenanceReport||state.maintenanceReportLoading)return;
  const accountId=state.user?.id,version=state.maintenanceReportRequestVersion,request=Number(state.maintenanceReportPersonRequestVersion||0)+1;state.maintenanceReportPersonRequestVersion=request;
  const current=()=>state.user?.id===accountId&&state.maintenanceReportRequestVersion===version&&state.maintenanceReportPersonRequestVersion===request&&state.maintenanceTab==='report'&&state.activePage==='maintenancePage';
  const dialog = ensureMaintenanceDataDetailDialog();
  const body = $("#maintenanceDataDetailDialogBody");
  body.innerHTML = `<div class="dialog-head"><h2>${escapeHtml(personName || "人员")} · 报表明细</h2><button class="icon-btn" data-close="maintenanceDataDetailDialog" type="button">×</button></div><div class="maintenance-detail-loading">正在读取...</div>`;
  lockMaintenanceDataDetailBackground();
  dialog.showModal();
  try {
    const result = await maintenanceService.getReport({ view: "personDetails", userId, page: "1" });
    if(!current()||!dialog.open)return;
    const hours = result.hours || [];
    const sorties = result.sorties || [];
    const groups = maintenanceReportPersonGroups(hours, sorties);
    body.innerHTML = `<div class="dialog-head"><h2>${escapeHtml(personName || "人员")} · 报表明细</h2><button class="icon-btn" data-close="maintenanceDataDetailDialog" type="button">×</button></div><div class="maintenance-detail-summary">工时 <strong>${maintenanceHoursLabel(hours.reduce((sum, row) => sum + Number(row.finalHours ?? row.hours ?? 0), 0))} 小时</strong> · 放行 <strong>${sorties.reduce((sum, row) => sum + Number(row.sorties || 1), 0)} 架次</strong></div><div class="maintenance-personal-detail-list">${groups.map(maintenanceReportPersonGroupHtml).join("") || '<div class="maintenance-chart-empty">没有对应记录。</div>'}</div>`;
  } catch (error) {
    if(!current())return;
    if([401,403,404].includes(error.status)){clearMaintenanceReportAccessState('当前人员明细访问资格已变化，旧报表及明细已清除。');return;}
    body.innerHTML = `<div class="dialog-head"><h2>报表明细</h2><button class="icon-btn" data-close="maintenanceDataDetailDialog" type="button">×</button></div><div class="status-line error">${escapeHtml(error.message)}</div>`;
  }
}

function openMaintenanceReportExportDialog() {
  if(!state.maintenanceReport||state.maintenanceReportLoading)return;
  if ($("#maintenanceReportExportDialog")) return;
  const defaultSections = state.maintenanceReportView === "nonroutine" ? new Set(["nonroutine"]) : state.maintenanceReportView === "opportunities" ? new Set(["opportunities"]) : new Set(["people", "hours", "signatures", "sorties", "teams"]);
  document.body.insertAdjacentHTML("beforeend", `<dialog id="maintenanceReportExportDialog" class="maintenance-report-export-dialog"><form class="dialog-body"><div class="dialog-head"><h2>导出综合报表</h2><button class="icon-btn" data-close="maintenanceReportExportDialog" type="button">×</button></div><p class="maintenance-report-export-range">${escapeHtml(state.maintenanceReportDateFrom)} 至 ${escapeHtml(state.maintenanceReportDateTo)}</p><div class="maintenance-report-export-options">${[["people", "人员汇总"], ["hours", "工时明细"], ["signatures", "签署明细"], ["sorties", "放行明细"], ["teams", "统计班组汇总"], ["opportunities", "维修机会核对"], ["nonroutine", "非例行核对"]].map(([key, label]) => `<label><input type="checkbox" name="section" value="${key}" ${defaultSections.has(key) ? "checked" : ""}><span>${label}</span></label>`).join("")}</div><div class="status-line error" role="alert"></div><div class="actions"><button class="btn secondary" type="button" data-close="maintenanceReportExportDialog">取消</button><button class="btn" type="submit">导出 Excel</button></div></form></dialog>`);
  const dialog = $("#maintenanceReportExportDialog");
  dialog.addEventListener("close", () => dialog.remove());
  dialog.querySelector("form").addEventListener("submit", event => {
    event.preventDefault();
    if(!state.maintenanceReport||state.maintenanceReportLoading){dialog.close();return;}
    const sections = [...dialog.querySelectorAll('input[name="section"]:checked')].map(input => input.value);
    const error = dialog.querySelector('[role="alert"]');
    if (!sections.length) {
      error.textContent = "请至少选择一项导出内容。";
      return;
    }
    window.open(maintenanceService.reportExportUrl(sections), "_blank", "noopener");
    closeDialog(dialog);
  });
  dialog.showModal();
}

let maintenanceDataDetailScrollLock = null;

function lockMaintenanceDataDetailBackground() {
  if (maintenanceDataDetailScrollLock) return;
  const body = document.body;
  const root = document.documentElement;
  const scrollY = window.scrollY;
  maintenanceDataDetailScrollLock = {
    scrollY,
    bodyPosition: body.style.position,
    bodyTop: body.style.top,
    bodyWidth: body.style.width,
    bodyOverflow: body.style.overflow,
    rootOverflow: root.style.overflow
  };
  root.style.overflow = "hidden";
  body.style.position = "fixed";
  body.style.top = `-${scrollY}px`;
  body.style.width = "100%";
  body.style.overflow = "hidden";
}

function unlockMaintenanceDataDetailBackground() {
  const lock = maintenanceDataDetailScrollLock;
  if (!lock) return;
  const body = document.body;
  const root = document.documentElement;
  body.style.position = lock.bodyPosition;
  body.style.top = lock.bodyTop;
  body.style.width = lock.bodyWidth;
  body.style.overflow = lock.bodyOverflow;
  root.style.overflow = lock.rootOverflow;
  maintenanceDataDetailScrollLock = null;
  window.scrollTo(0, lock.scrollY);
}

function openMaintenanceRemark(flightId, editing = false) {
  const flight = state.maintenanceFlights.find(item => item.id === flightId);
  if (!flight || document.querySelector("dialog[open]")) return;
  if (editing && (!canManageMaintenance() || flight.archivedAt || !["未派工", "已派工", "已提报"].includes(flight.status))) return;
  const originalRemark = flight.remark || "";
  const dialog = document.createElement("dialog");
  dialog.id = "maintenanceRemarkDialog";
  dialog.className = "maintenance-remark-dialog";
  dialog.setAttribute("aria-labelledby", "maintenanceRemarkTitle");
  dialog.innerHTML = `<form class="dialog-body"><div class="dialog-head"><h2 id="maintenanceRemarkTitle">维修机会备注</h2><button type="button" class="icon-btn" data-close="maintenanceRemarkDialog" aria-label="关闭">×</button></div><div class="maintenance-remark-identity">${escapeHtml([flight.date, maintenanceDisplayFlightNo(flight), flight.aircraftNo].filter(Boolean).join(" · "))}</div>${editing ? `<label class="maintenance-remark-label">备注<textarea name="remark" maxlength="2000" rows="6">${escapeHtml(originalRemark)}</textarea></label>` : `<div class="maintenance-remark-content maintenance-remark-text">${escapeHtml(originalRemark)}</div>`}<div class="status-line error" role="alert"></div>${editing ? '<div class="actions"><button type="button" class="btn secondary" data-close="maintenanceRemarkDialog">取消</button><button type="submit" class="btn">保存</button></div>' : ""}</form>`;
  document.body.append(dialog);
  let saving = false;
  dialog.addEventListener("close", () => { unlockMaintenanceDataDetailBackground(); dialog.remove(); });
  dialog.addEventListener("cancel", event => { if (saving) event.preventDefault(); });
  dialog.addEventListener("click", event => {
    if (event.target === dialog) event.stopPropagation();
    if (event.target !== dialog || saving) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeDialog(dialog);
  });
  let touchY = 0;
  dialog.addEventListener("touchstart", event => { touchY = event.touches[0]?.clientY || 0; }, { passive: true });
  dialog.addEventListener("touchmove", event => {
    const scroller = event.target.closest("textarea, .maintenance-remark-content");
    const y = event.touches[0]?.clientY || touchY;
    if (!scroller || (y > touchY && scroller.scrollTop <= 0) || (y < touchY && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1)) event.preventDefault();
    touchY = y;
  }, { passive: false });
  dialog.querySelector("form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!editing || saving) return;
    saving = true;
    const buttons = dialog.querySelectorAll("button");
    buttons.forEach(button => { button.disabled = true; });
    const errorLine = dialog.querySelector('[role="alert"]');
    errorLine.textContent = "";
    try {
      const result = await apiRequest(`/maintenance/flights/${encodeURIComponent(flightId)}/remark`, { method: "PUT", body: { remark: dialog.querySelector("textarea").value, originalRemark } });
      const current = state.maintenanceFlights.find(item => item.id === flightId);
      if (current) current.remark = result.remark;
      closeDialog(dialog);
      renderMaintenance();
      await refreshMaintenance();
    } catch (error) {
      errorLine.textContent = error.message;
    } finally {
      saving = false;
      buttons.forEach(button => { button.disabled = false; });
    }
  });
  lockMaintenanceDataDetailBackground();
  dialog.showModal();
}

function ensureMaintenanceDataDetailDialog() {
  let dialog = $("#maintenanceDataDetailDialog");
  if (!dialog) {
    document.body.insertAdjacentHTML("beforeend", `<dialog id="maintenanceDataDetailDialog" class="maintenance-data-detail-dialog"><div class="dialog-body" id="maintenanceDataDetailDialogBody"></div></dialog>`);
    dialog = $("#maintenanceDataDetailDialog");
    dialog.addEventListener("close", unlockMaintenanceDataDetailBackground);
  }
  return dialog;
}

function maintenancePersonalHourGroups(rows = []) {
  const groups = new Map();
  rows.forEach((row, index) => {
    const key = row.flightId ? `flight:${row.flightId}` : `row:${row.id || index}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        date: row.date || "",
        flightNo: row.flightNo || "-",
        aircraftNo: row.aircraftNo || "-",
        opportunity: row.opportunity || "其他",
        locationName: row.locationName || "青岛",
        hours: 0,
        types: new Set(),
        items: []
      };
      groups.set(key, group);
    }
    group.hours += Number(row.hours || 0);
    group.types.add(row.type === "nonroutine" ? "nonroutine" : "routine");
    group.items.push(row);
  });
  return Array.from(groups.values()).map(group => ({ ...group, hours: Number(group.hours.toFixed(2)) }));
}

function maintenancePersonalHourItemHtml(row) {
  const type = row.type === "nonroutine" ? "nonroutine" : "routine";
  const primary = type === "nonroutine" ? (row.taskName || "非例行") : (row.role || row.category || "例行");
  const metadata = type === "nonroutine"
    ? [row.role, row.category].filter((value, index, values) => value && value !== primary && values.indexOf(value) === index)
    : [row.category].filter(value => value && value !== primary);
  const subtaskId = type === "nonroutine" ? (row.subtaskId || row.ownerId || "") : "";
  if(row.settlementMonth&&row.settlementMonth!==row.date.slice(0,7))metadata.push('跨期结算 · 计入'+row.settlementMonth+'绩效');
  if(row.settlementMonth==='')metadata.push('绩效待补记');
  const tag = subtaskId ? "button" : "div";
  return `<${tag} class="maintenance-detail-work-item ${type} ${subtaskId ? "maintenance-hour-audit-trigger" : ""}" ${subtaskId ? `type="button" data-maint-nonroutine-audit="${escapeHtml(subtaskId)}" aria-expanded="false" aria-label="查看${escapeHtml(primary)}派工及工时"` : ""}>
    <div><strong>${escapeHtml(primary)}</strong>${metadata.length ? `<span>${metadata.map(escapeHtml).join(" · ")}</span>` : ""}</div>
    <div><b>${maintenanceHoursLabel(row.hours)} 小时</b><em class="maintenance-detail-status ${row.status === "已确认" ? "confirmed" : "pending"}">${escapeHtml(row.status)}</em></div>
  </${tag}>`;
}

function personalProgressItemHtml(item) {
  if(item.personalHours!=null){
    const posted=item.state==='POSTED';
    const summary=[item.requestedHours!=null?'申请 '+item.requestedHours+'h':'',item.recognizedHours!=null?'认定 '+item.recognizedHours+'h':'',posted?item.resultState:'',
      ...(item.months||[]).filter(m=>m!==item.date.slice(0,7)).map(m=>'跨期结算 · '+m+'绩效')].filter(Boolean).join(' · ');
    return `<div class="maintenance-detail-work-item nonroutine personal-progress-item"><div><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(summary)}</span></div><div><b>${posted?'本人 '+maintenanceHoursLabel(item.personalHours)+'h':''}</b><em class="maintenance-detail-status ${posted?'confirmed':'pending'}">${personalProgressLabels[item.state]}</em></div></div>`;
  }
  const final = item.state === "FINALIZED";
  const description = final ? item.settlementReason : `评议 ${item.submittedOpinions}/${item.requiredOpinions} · ${item.requestedHours == null ? "尚未配置工时规则" : `参考总工时 ${maintenanceHoursLabel(item.requestedHours)} 小时`}`;
  const value = final ? item.recognizedHours : item.estimatedHours;
  const text = value == null ? (final ? "认定工时待核实" : "暂估待分配")
    : `${final ? "认定总工时" : "个人暂估"} ${maintenanceHoursLabel(value)} 小时`;
  return `<div class="maintenance-detail-work-item nonroutine personal-progress-item">
    <div><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(description)}</span></div>
    <div><b>${text}</b><em class="maintenance-detail-status pending">${personalProgressLabels[item.state]}</em></div>
  </div>`;
}

function maintenancePersonalHourGroupHtml(group, index, unit = "小时") {
  const kindBadges = unit === "架次" ? '<i class="maintenance-detail-kind release">放行</i>' : Array.from(group.types).map(type => `<i class="maintenance-detail-kind ${type}">${type === "nonroutine" ? "非例行" : "例行"}</i>`).join("");
  const total = unit === "小时" ? maintenanceHoursLabel(group.hours) : group.items.length;
  const items = group.items.map(row => {
    if (unit === "项") return personalProgressItemHtml(row);
    if (unit === "架次") return `<div class="maintenance-detail-work-item release"><div><strong>放行</strong><span>${escapeHtml(row.aircraftType)}</span></div><div><b>1 架次</b><em class="maintenance-detail-status ${row.status === "已确认" ? "confirmed" : "pending"}">${escapeHtml(row.status)}</em></div></div>`;
    return maintenancePersonalHourItemHtml(row);
  });
  const detailId = `maintenance-hour-group-${index}`;
  const groupLabel = `${group.date} ${group.flightNo} ${group.aircraftNo}`;
  return `<article class="maintenance-hour-detail-group">
    <button class="maintenance-detail-group-toggle" type="button" data-maint-hour-group-toggle aria-expanded="false" aria-controls="${detailId}" aria-label="展开维修机会 ${escapeHtml(groupLabel)}">
      <span class="maintenance-detail-group-heading"><strong>${escapeHtml(group.date)} · ${escapeHtml(group.flightNo)} · ${escapeHtml(group.aircraftNo)}</strong><span class="maintenance-detail-task-line">${kindBadges}<span>${escapeHtml(group.opportunity)} · ${escapeHtml(group.locationName)}</span></span></span>
      <span class="maintenance-detail-group-total"><span>合计</span><b>${total} ${unit}</b><i aria-hidden="true"></i></span>
    </button>
    <div class="maintenance-detail-work-items" id="${detailId}" hidden>${items.join("")}</div>
  </article>`;
}

async function openMaintenanceDataDetails(trigger) {
  const dialog = ensureMaintenanceDataDetailDialog();
  const body = $("#maintenanceDataDetailDialogBody");
  const params = {
    month: state.maintenancePersonalStats?.period?.month || state.maintenanceMonth || "",
    type: trigger.dataset.detailType || "all",
    status: trigger.dataset.detailStatus || "confirmed"
  };
  if (trigger.dataset.detailDate) params.date = trigger.dataset.detailDate;
  if (trigger.dataset.detailCategory) params.category = trigger.dataset.detailCategory;
  if (trigger.dataset.detailPeriod) params.period = trigger.dataset.detailPeriod;
  if (trigger.dataset.detailLocation) params.locationId = trigger.dataset.detailLocation;
  body.innerHTML = `<div class="dialog-head"><h2>数据明细</h2><button class="icon-btn" data-close="maintenanceDataDetailDialog" type="button">×</button></div><div class="maintenance-detail-loading">正在读取...</div>`;
  lockMaintenanceDataDetailBackground();
  dialog.showModal();
  const loading = body.firstElementChild;
  const current = () => dialog.open && body.firstElementChild === loading;
  try {
    const progress = trigger.dataset.progress;
    const result = progress ? {
      title: `${params.month} 非例行 · ${personalProgressLabels[progress]}`,
      unit: "项",
      rows: progressRows(state.maintenancePersonalStats,progress)
        .map(item => ({ ...item, type: "nonroutine" }))
    } : await maintenanceService.getPersonalDetails(params);
    if (!current()) return;
    const rows = result.rows || [];
    const detailRowsHtml = maintenancePersonalHourGroups(rows)
      .map((group, index) => maintenancePersonalHourGroupHtml(group, index, result.unit)).join("");
    const count = result.unit === "小时" ? maintenanceHoursLabel(result.total) : rows.length;
    const breakdown=progress==='POSTED'?['requestedHours','recognizedHours','personalHours'].map((key,i)=>['申请','认定','本人'][i]+(rows.some(r=>r[key]==null)?'待核实':maintenanceHoursLabel(rows.reduce((n,r)=>n+r[key],0))+'h')).join(' · '):'';
    const hourType = {routine: "例行" , nonroutine: "非例行"}[params.type];
    const title = hourType && params.period === "month" && !params.category
      ? `${params.month} ${params.status === "pending" ? "待确认" : "已确认"}${hourType}工时明细` : result.title;
    body.innerHTML = `<div class="dialog-head"><h2>${escapeHtml(title || "数据明细")}</h2><button class="icon-btn" data-close="maintenanceDataDetailDialog" type="button">×</button></div>
      <div class="maintenance-detail-summary">合计 <strong>${count} ${result.unit}</strong> ${breakdown}</div>
      <div class="maintenance-personal-detail-list">${detailRowsHtml || '<div class="maintenance-chart-empty">没有对应记录。</div>'}</div>`;
  } catch (error) {
    if (!current()) return;
    body.innerHTML = `<div class="dialog-head"><h2>数据明细</h2><button class="icon-btn" data-close="maintenanceDataDetailDialog" type="button">×</button></div><div class="status-line error">${escapeHtml(error.message)}</div>`;
  }
}

async function openStandardReview(id){
  const accountId=state.user.id;
  const capability=await apiRequest('/maintenance/standard-review-capabilities');
  if(state.user.id!==accountId)throw new Error('账户已切换，请重新打开标准评议');
  if(!capability.enabled)throw new Error('标准评议尚未启用');
  // Verify access before leaving the management form; failed navigation retains its inputs.
  await apiRequest(`/maintenance/standard-reviews/${encodeURIComponent(id)}`);
  if(state.user.id!==accountId)throw new Error('账户已切换，请重新打开标准评议');
  state.maintenanceStandardReviewEnabled=true;state.maintenanceStandardNotificationsEnabled=capability.notificationsEnabled===true;state.maintenanceStandardReviewCapsUser=maintenanceCapabilityIdentity();
  state.maintenanceStandardReviewInitialId=id;state.maintenanceTab='standardReviews';
  await refreshMaintenance();
}

// Keep the live search input (including selection and IME composition) across results refreshes.
function updateDispatchResults(panel, html) {
  const toolbar = panel.querySelector(".maintenance-dispatch-actions");
  if (!toolbar || !toolbar.contains(document.activeElement)) return false;
  const template = document.createElement("template");
  template.innerHTML = html;
  const next = template.content.querySelector(".maintenance-dispatch-actions");
  const search = toolbar.querySelector("#maintenanceFlightSearch");
  const nextSearch = next?.querySelector("#maintenanceFlightSearch");
  if (!search || !nextSearch || search.value !== nextSearch.value) return false;
  // Typing changes the live value, not its original HTML attribute.
  nextSearch.defaultValue = search.defaultValue;
  if (!toolbar.isEqualNode(next) || !panel.firstElementChild.isEqualNode(template.content.firstElementChild)) return false;
  while (toolbar.nextSibling) toolbar.nextSibling.remove();
  const results = document.createDocumentFragment();
  while (next.nextSibling) results.append(next.nextSibling);
  toolbar.after(results);
  return true;
}

function renderMaintenance() {
  const panel = $("#maintenancePanel");
  if (!panel) return;
  if (!canView("maintenancePage")) {
    state.maintenanceWorkflowController?.destroy();state.maintenanceWorkflowController=null;
    state.maintenanceCorrectionController?.destroy();state.maintenanceCorrectionController=null;
    state.maintenanceReviewController?.destroy();state.maintenanceReviewController=null;
    state.maintenancePeriodController?.destroy();state.maintenancePeriodController=null;
    state.maintenancePublicationController?.destroy();state.maintenancePublicationController=null;
    state.maintenanceStandardController?.destroy();state.maintenanceStandardController=null;
    panel.innerHTML = `<section class="data-panel"><div class="status-line">当前账号未授权维修管控模块。</div></section>`;
    return;
  }
  const tabs = maintenanceAllowedTabs();
  if (!tabs.some(([key]) => key === state.maintenanceTab)) state.maintenanceTab = tabs[0]?.[0] || "data";
  if(['reviews','standardReviews'].includes(state.maintenanceTab) && panel.querySelector('[data-review-workbench]') && state.maintenanceReviewControllerUser===state.user.id&&state.maintenanceReviewControllerPurpose===(state.maintenanceTab==='standardReviews'?'STANDARD':'WORK'))return;
  if(state.maintenanceTab==='periods' && panel.querySelector('[data-period-workbench]') && state.maintenancePeriodControllerUser===state.user.id)return;
  if(state.maintenanceTab==='publications'&&panel.querySelector('[data-publication-workbench]')&&state.maintenancePublicationControllerUser===state.user.id)return;
  if(state.maintenanceTab==='corrections'&&panel.querySelector('[data-correction-workbench]')&&state.maintenanceCorrectionControllerUser===state.user.id)return;
  if(state.maintenanceTab==='workflows'&&panel.querySelector('[data-workflow-workbench]')&&state.maintenanceWorkflowControllerUser===state.user.id)return;
  if(state.maintenanceTab==='standards' && panel.querySelector('[data-standard-workbench]') && state.maintenanceStandardControllerUser===state.user.id)return;
  state.maintenanceReviewController?.destroy();state.maintenanceReviewController=null;
  state.maintenancePeriodController?.destroy();state.maintenancePeriodController=null;
  state.maintenanceStandardController?.destroy();state.maintenanceStandardController=null;
  state.maintenancePublicationController?.destroy();state.maintenancePublicationController=null;
  state.maintenanceCorrectionController?.destroy();state.maintenanceCorrectionController=null;
  state.maintenanceWorkflowController?.destroy();state.maintenanceWorkflowController=null;
  const body = state.maintenanceTab==='workflows'?'<section class="data-panel" data-workflow-workbench></section>':state.maintenanceTab==='corrections'?'<section class="data-panel" data-maint-workspace data-maint-ui-v2="corrections" data-correction-workbench></section>':state.maintenanceTab==='publications'?'<section class="data-panel" data-publication-workbench></section>':state.maintenanceTab==='standards'?'<section class="data-panel" data-maint-workspace data-maint-ui-v2="standards" data-standard-workbench></section>':state.maintenanceTab==='periods'?'<section class="data-panel" data-maint-workspace data-maint-ui-v2="periods" data-period-workbench></section>':['reviews','standardReviews'].includes(state.maintenanceTab)?`<section class="data-panel" data-maint-workspace ${state.maintenanceTab==='reviews'?'data-maint-ui-v2="reviews"':''} data-review-workbench></section>`:{ dispatch: renderMaintenanceDispatch, execute: renderMaintenanceExecute, data: renderMaintenanceData, report: renderMaintenanceReport, hours: renderMaintenanceHours }[state.maintenanceTab]?.() || "";
  const html = `<div class="maintenance-tabs">${tabs.map(([key, label]) => `<button class="chip ${state.maintenanceTab === key ? "active" : ""}" type="button" data-maint-tab="${key}">${label}</button>`).join("")}</div>${body}`;
  if (state.maintenanceTab !== "dispatch" || !updateDispatchResults(panel, html)) {
    // Replacing the panel also recreates its horizontally scrolled tab strip.
    const tabOffset = panel.querySelector(":scope > .maintenance-tabs")?.scrollLeft || 0;
    panel.innerHTML = html;
    if (tabOffset) panel.querySelector(":scope > .maintenance-tabs").scrollLeft = tabOffset;
  }
  if (state.maintenanceTab === "data" && panel.querySelector('[data-test-run-panel="own"]')) loadPersonalTestRuns();
  state.maintenanceRuleHistoryController?.destroy();state.maintenanceRuleHistoryController=null;
  if(state.maintenanceTab==='hours'){const root=panel.querySelector('[data-rule-history-workbench]'),accountId=state.user.id;if(root)import('./maintenance-rule-history-view.mjs?v=20261221-subpages').then(module=>{if(root.isConnected&&state.user.id===accountId&&state.maintenanceTab==='hours')state.maintenanceRuleHistoryController=module.createRuleHistoryView({root,api:apiRequest,escapeHtml,accountId,currentAccount:()=>state.user.id});}).catch(error=>{if(root.isConnected&&state.user.id===accountId)root.textContent=error.message;});}
  if(state.maintenanceTab==='workflows'){
    const root=panel.querySelector('[data-workflow-workbench]'),accountId=state.user.id;state.maintenanceWorkflowControllerUser=accountId;
    import('./maintenance-workflow-workbench.mjs?v=20261112-audit-1').then(module=>{if(root.isConnected&&state.maintenanceTab==='workflows'&&state.user.id===accountId)state.maintenanceWorkflowController=module.createWorkflowWorkbench({root,api:apiRequest,escapeHtml,accountId});}).catch(error=>{if(root.isConnected&&state.user.id===accountId)root.textContent=error.message;});
  }
  if(['reviews','standardReviews'].includes(state.maintenanceTab)){
    const root=panel.querySelector('[data-review-workbench]'),tab=state.maintenanceTab,purpose=tab==='standardReviews'?'STANDARD':'WORK',accountId=state.user.id;
    state.maintenanceReviewControllerUser=accountId;state.maintenanceReviewControllerPurpose=purpose;
    const initialReviewId=purpose==='STANDARD'?state.maintenanceStandardReviewInitialId:null;
    import('./nonroutine-review-workbench.mjs?v=20261222-category-display').then(module=>{if(root.isConnected && state.maintenanceTab===tab&&state.user.id===accountId){
      state.maintenanceReviewController=module.createReviewWorkbench({root,api:apiRequest,escapeHtml,accountId,purpose,initialReviewId,notificationsEnabled:purpose==='STANDARD'&&state.maintenanceStandardNotificationsEnabled});
      if(purpose==='STANDARD')state.maintenanceStandardReviewInitialId=null;
    }}).catch(error=>{if(root.isConnected)root.textContent=error.message;});
  }
  if(state.maintenanceTab==='periods'){
    const root=panel.querySelector('[data-period-workbench]'),accountId=state.user.id;
    state.maintenancePeriodControllerUser=accountId;
    const current=()=>root.isConnected&&state.maintenanceTab==='periods'&&state.user.id===accountId;
    if(state.performanceAvailable){
      import('./performance-ledger.mjs?v=20261221-subpages').then(({createPerformanceWorkbench})=>{
        if(current())state.maintenancePeriodController=createPerformanceWorkbench({root,api:apiRequest,escapeHtml,onRead:refreshPerformanceInbox});
      }).catch(error=>{if(current())root.textContent=error.message;});
    }else Promise.all([import('./maintenance-period-workbench.mjs?v=20261204-workspace-r3'),import('./maintenance-cross-period-workbench.mjs?v=20261204-workspace-r3')]).then(([periods,cross])=>{
      if(!current())return;
      root.innerHTML='<nav class="maintenance-tabs mw-period-tabs" aria-label="账期视图"><button class="chip active" type="button" aria-pressed="true" data-period-view="main">月度账期</button><button class="chip" type="button" aria-pressed="false" data-period-view="cross">跨期任务</button></nav><section data-period-main aria-label="月度账期"></section><section data-period-cross aria-label="跨期任务" hidden></section>';
      const sections=[root.querySelector('[data-period-main]'),root.querySelector('[data-period-cross]')];
      const controllers=[periods.createPeriodWorkbench({root:sections[0],api:apiRequest,escapeHtml}),cross.createCrossPeriodWorkbench({root:sections[1],api:apiRequest,escapeHtml})];
      const buttons=[...root.querySelectorAll('[data-period-view]')];
      let active=0;
      const select=event=>{
        const index=buttons.indexOf(event.target.closest('[data-period-view]'));
        if(index<0||index===active)return;
        active=index;
        buttons.forEach((button,position)=>{
          button.classList.toggle('active',position===index);
          button.setAttribute('aria-pressed',String(position===index));
          sections[position].hidden=position!==index;
        });
      };
      const navigation=root.querySelector('nav');
      navigation.addEventListener('click',select);
      state.maintenancePeriodController={
        refresh:()=>controllers[active].refresh(),
        hasUnsaved:()=>controllers.some(item=>item.hasUnsaved()),
        isBusy:()=>controllers.some(item=>item.isBusy()),
        destroy(){navigation.removeEventListener('click',select);controllers.forEach(item=>item.destroy());}
      };
    }).catch(error=>{if(current())root.textContent=error.message;});
  }
  if(state.maintenanceTab==='corrections'){
    const root=panel.querySelector('[data-correction-workbench]'),accountId=state.user.id;state.maintenanceCorrectionControllerUser=accountId;
    import('./nonroutine-correction-workbench.mjs?v=20261231-settlement-status').then(module=>{if(root.isConnected&&state.maintenanceTab==='corrections'&&state.user.id===accountId)state.maintenanceCorrectionController=module.createCorrectionWorkbench({root,api:apiRequest,escapeHtml});}).catch(error=>{if(root.isConnected&&state.user.id===accountId)root.textContent=error.message;});
  }
  if(state.maintenanceTab==='publications'){
    const root=panel.querySelector('[data-publication-workbench]'),accountId=state.user.id;state.maintenancePublicationControllerUser=accountId;
    import('./maintenance-standard-publication-workbench.mjs?v=20261129-rule-based').then(module=>{if(root.isConnected&&state.maintenanceTab==='publications'&&state.user.id===accountId)state.maintenancePublicationController=module.createStandardPublicationWorkbench({root,api:apiRequest,escapeHtml});}).catch(error=>{if(root.isConnected)root.textContent=error.message;});
  }
  if(state.maintenanceTab==='standards'){
    const host=panel.querySelector('[data-standard-workbench]'),accountId=state.user.id;
    state.maintenanceStandardControllerUser=accountId;
    const current=()=>host.isConnected&&state.maintenanceTab==='standards'&&state.user.id===accountId;
    const children=[];
    state.maintenanceStandardController={
      refresh:()=>Promise.all(children.map(c=>c.refresh())),
      destroy:()=>children.forEach(c=>c.destroy()),
      hasUnsaved:()=>children.some(c=>c.hasUnsaved()),isBusy:()=>children.some(c=>c.isBusy())
    };
    const library=state.maintenanceLibraryEnabled;
    if(library){
      const root=document.createElement('div');host.append(root);
      import('./nonroutine-library.mjs?v=equal-main-v1').then(m=>{
        if(current())children.push(m.mountLibrary({root,api:apiRequest,escapeHtml}));
      }).catch(err=>root.textContent=err.message);
    }
    if(state.maintenanceStandardManagementEnabled||state.maintenanceApprovedImportEnabled){
      const root=document.createElement('div');
      if(library){
        const panel=document.createElement('details');panel.className='mw-panel mw-library-tools';panel.innerHTML=state.maintenanceStandardManagementEnabled?'<summary>新增标准、批量导入及历史管理</summary>':'<summary>已审定标准批量导入</summary>';panel.append(root);host.append(panel);
      }else host.append(root);
      const manage=state.maintenanceStandardManagementEnabled;
      const load=manage?import('./maintenance-standard-management-workbench.mjs?v=equal-main-v1'):import('./maintenance-approved-standard-workbench.mjs?v=equal-main-v1');
      load.then(m=>{if(current())children.push((manage?m.createStandardManagementWorkbench:m.createApprovedStandardWorkbench)({
        root,api:apiRequest,escapeHtml,onReview:openStandardReview,unifiedReview:state.maintenanceUnifiedReview,aircraftEnabled:state.maintenanceStandardAircraftEnabled,
        importEnabled:state.maintenanceStandardImportEnabled,approvedImportEnabled:state.maintenanceApprovedImportEnabled,storageKey:`muc_standard_import_${accountId}`
      }))}).catch(err=>root.textContent=err.message);
    }
  }
}

function syncPeopleScopedState() {
  const teams = new Set(["全部", ...normalizePeople(state.infoPeople || []).map(person => person.team).filter(Boolean)]);
  if (!teams.has(state.statsTeam)) state.statsTeam = "全部";
}

async function loadActivePageData({ force = true } = {}) {
  const loaded = state.loadedData instanceof Set ? state.loadedData : (state.loadedData = new Set());
  const page = state.activePage;
  const recordPage = ["homePage", "infoPage"].includes(page);
  if (recordPage && (force || !loaded.has("records"))) {
    state.records = await recordService.list();
    await loadPersonnelDirectories(["info"]);
    state.user = authService.withSettings(state.user);
    loaded.add("records");
    loaded.add("settings");
  } else if (force || !loaded.has("settings")) {
    state.settings = await settingsService.get();
    state.user = authService.withSettings(state.user);
    loaded.add("settings");
  }
  if (page === "fixedPage" && (force || !loaded.has("fixedProjects"))) {
    state.fixedProjects = await fixedProjectService.list();
    loaded.add("fixedProjects");
  }
  if (page === "homePage" && (force || !loaded.has("homeMetrics"))) {
    const results = await Promise.all([
      homeDataService.loadAttendance(force),
      loadHomeActionTasks(),
      homeDataService.loadMaintenance(force)
    ]);
    if (results.every(Boolean)) loaded.add("homeMetrics");
  }
  if (page === "settingsPage" && (force || !loaded.has("users"))) {
    await loadPersonnelDirectories(["info", "accounts", "organizations"]);
    state.users = await userService.list();
    state.rbacCatalog = hasRbac("roles.read") ? await rbacService.catalog() : { roles: [], permissions: [], scopeResources: [] };
    loaded.add("users");
  }
  if (page === "personnelPage" && personnelArea === "master") {
    const tab = state.personnelTab, key = `personnel:${tab}`;
    if (force || !loaded.has(key)) {
      if (["list", "quality"].includes(tab)) {
        await loadPersonnelDirectories(["organizations"]);
        if (hasRbac("personnel.list.view")) await refreshPersonnel({ keepDetail: true });
        else { state.personnel = []; state.personnelMeta = { total: 0, page: 1, pageSize: 20, facets: {} }; }
      }
      if (["imports","quality","changes"].includes(tab)) {
        if(tab==='imports') await loadPersonnelDirectories(["organizations"]);
        state.personnelImportBatches = hasRbac("personnel.import.view") ? await personnelService.imports() : [];
        if(!hasRbac("personnel.import.view"))state.personnelImportMeta = null;
      }
      if (tab === "settings") {
        await loadPersonnelDirectories(["organizations"]);
        if (hasRbac("personnel.qualification.manage")) await refreshAuthorizationProjects();
      }
      loaded.add(key);
    }
  }
  if (page === "maintenancePage" && (force || !loaded.has(`maintenance:${state.maintenanceTab}`))) {
    await maintenanceService.load();
    loaded.add(`maintenance:${state.maintenanceTab}`);
  }
}

function updateBottomReserve() {
  const nav = $("#bottomNav"), pager = $("#pager");
  const navH = nav && !nav.hidden ? nav.offsetHeight : 0;
  const pagerH = pager && !pager.hidden ? pager.offsetHeight : 0;
  const root = document.documentElement.style;
  root.setProperty("--bottom-nav-h", `${navH}px`);
  root.setProperty("--app-bottom-reserve", `${navH + pagerH}px`);
}
const bottomReserveObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => updateBottomReserve()) : null;

function renderActivePage() {
  renderShell();
  renderEntryOptions();
  if (["homePage", "infoPage"].includes(state.activePage)) {
    renderHome();
    renderRecords();
    renderStats();
    renderHandover();
  } else if (state.activePage === "settingsPage") {
    renderSettings();
  } else if (state.activePage === "fixedPage") {
    renderFixedProjects();
  } else if (state.activePage === "maintenancePage") {
    renderMaintenance();
  } else if (state.activePage === "attendancePage") {
    renderAttendancePage();
  } else if (state.activePage === "personnelPage") {
    renderPersonnelPage();
  }
}

let personnelLoading = false, personnelLoadError = "", personnelLoadSequence = 0;
async function renderAll(options = {}) {
  if (!isLoggedIn()) {
    renderShell();
    return;
  }
  clearAllDeferredReclassify();
  const personnelPage = state.activePage === "personnelPage";
  const sequence = ++personnelLoadSequence;
  if (personnelPage) {
    // Show the destination immediately; unrelated management data must not gate capability mounting.
    personnelLoading = personnelArea === "master";
    personnelLoadError = "";
    renderActivePage();
  }
  try { await loadActivePageData(options); }
  catch (error) {
    if (!personnelPage) throw error;
    if (sequence !== personnelLoadSequence) return;
    if (isAuthExpired(error)) { await handleAuthExpired("登录状态已失效，请重新登录。"); return; }
    personnelLoadError = error.message || "主数据加载失败";
  }
  if (sequence !== personnelLoadSequence) return;
  personnelLoading = false;
  syncPeopleScopedState();
  renderActivePage();
  startMaintenanceSync();
  startInfoSync();
  startActionTaskRealtime();
}

const pullRefreshGesture = {
  tracking: false,
  refreshing: false,
  startX: 0,
  startY: 0,
  distance: 0,
  settleTimer: null
};
const PULL_REFRESH_START_DISTANCE = 10;
const PULL_REFRESH_THRESHOLD = 72;
const PULL_REFRESH_MAX_OFFSET = 96;
const PULL_REFRESH_HOLD_OFFSET = 48;

function pullRefreshScrollTop() {
  return Math.max(0, window.scrollY || document.scrollingElement?.scrollTop || 0);
}

function pullRefreshBlocked(event) {
  if (!isLoggedIn() || !document.body.classList.contains("app-ready")) return true;
  if (document.body.classList.contains("pull-refresh-settling")) return true;
  if (document.querySelector("dialog[open]")) return true;
  const capabilityRoot = $("#capabilityHost")?.shadowRoot;
  if (capabilityRoot?.querySelector(".overlay,.compact-overlay")) return true;
  const path = event?.composedPath?.() || [event?.target];
  return path.some(node => node instanceof Element && (
    node.matches("input,textarea,select,button,a,[contenteditable='true'],[role='textbox'],.rich-editor,.viewer-content,.overlay,.compact-overlay,.modal,.priority-project-settings")
  ));
}

function setPullRefreshVisual(offset, text = "下拉刷新") {
  const safeOffset = Math.max(0, Math.min(PULL_REFRESH_MAX_OFFSET, Number(offset) || 0));
  document.body.style.setProperty("--pull-refresh-offset", `${safeOffset}px`);
  const indicator = $("#pullRefreshIndicator");
  const label = $("#pullRefreshText");
  if (indicator) indicator.setAttribute("aria-hidden", safeOffset > 0 || pullRefreshGesture.refreshing ? "false" : "true");
  if (label) label.textContent = text;
}

function settlePullRefresh(delay = 0) {
  window.clearTimeout(pullRefreshGesture.settleTimer);
  pullRefreshGesture.tracking = false;
  pullRefreshGesture.distance = 0;
  const wasVisible = document.body.classList.contains("pull-refresh-tracking")
    || document.body.classList.contains("pull-refresh-refreshing");
  document.body.classList.remove("pull-refresh-tracking", "pull-refresh-ready", "pull-refresh-refreshing");
  // A tap only arms the gesture; never animate an indicator that was not shown.
  if (!wasVisible) {
    setPullRefreshVisual(0);
    return;
  }
  document.body.classList.add("pull-refresh-settling");
  pullRefreshGesture.settleTimer = window.setTimeout(() => {
    setPullRefreshVisual(0);
    window.setTimeout(() => {
      document.body.classList.remove("pull-refresh-settling");
      $("#pullRefreshIndicator")?.setAttribute("aria-hidden", "true");
    }, 230);
  }, delay);
}

async function performPullRefresh() {
  if (pullRefreshGesture.refreshing) return;
  pullRefreshGesture.refreshing = true;
  pullRefreshGesture.tracking = false;
  document.body.classList.remove("pull-refresh-tracking", "pull-refresh-ready");
  document.body.classList.add("pull-refresh-refreshing");
  setPullRefreshVisual(PULL_REFRESH_HOLD_OFFSET, "正在刷新");
  try {
    await renderAll({ force: true });
    setPullRefreshVisual(PULL_REFRESH_HOLD_OFFSET, "刷新完成");
    settlePullRefresh(420);
  } catch (error) {
    setPullRefreshVisual(PULL_REFRESH_HOLD_OFFSET, "刷新失败");
    settlePullRefresh(720);
    window.setTimeout(() => alert(`刷新失败：${error.message}`), 0);
  } finally {
    pullRefreshGesture.refreshing = false;
  }
}

function handlePullRefreshStart(event) {
  if (pullRefreshGesture.refreshing || event.touches.length !== 1 || pullRefreshScrollTop() > 0 || pullRefreshBlocked(event)) return;
  const touch = event.touches[0];
  pullRefreshGesture.tracking = true;
  pullRefreshGesture.startX = touch.clientX;
  pullRefreshGesture.startY = touch.clientY;
  pullRefreshGesture.distance = 0;
}

function handlePullRefreshMove(event) {
  if (!pullRefreshGesture.tracking || pullRefreshGesture.refreshing) return;
  if (event.touches.length !== 1) {
    settlePullRefresh();
    return;
  }
  const touch = event.touches[0];
  const deltaX = touch.clientX - pullRefreshGesture.startX;
  const deltaY = touch.clientY - pullRefreshGesture.startY;
  if (!document.body.classList.contains("pull-refresh-tracking")
    && Math.hypot(deltaX, deltaY) < PULL_REFRESH_START_DISTANCE) return;
  if (deltaY <= 0 || Math.abs(deltaX) >= Math.abs(deltaY) || pullRefreshScrollTop() > 0) {
    settlePullRefresh();
    return;
  }
  if (event.cancelable) event.preventDefault();
  pullRefreshGesture.distance = deltaY;
  const ready = deltaY >= PULL_REFRESH_THRESHOLD;
  document.body.classList.add("pull-refresh-tracking");
  document.body.classList.toggle("pull-refresh-ready", ready);
  setPullRefreshVisual(Math.min(PULL_REFRESH_MAX_OFFSET, deltaY), ready ? "松开刷新" : "下拉刷新");
}

function handlePullRefreshEnd() {
  if (!pullRefreshGesture.tracking || pullRefreshGesture.refreshing) return;
  if (pullRefreshGesture.distance >= PULL_REFRESH_THRESHOLD) performPullRefresh();
  else settlePullRefresh();
}

document.addEventListener("touchstart", handlePullRefreshStart, { passive: true });
document.addEventListener("touchmove", handlePullRefreshMove, { passive: false });
document.addEventListener("touchend", handlePullRefreshEnd, { passive: true });
document.addEventListener("touchcancel", () => {
  if (pullRefreshGesture.tracking && !pullRefreshGesture.refreshing) settlePullRefresh();
}, { passive: true });

const BOTTOM_NAV_PAGES = ["homePage", "infoPage", "maintenancePage", "personnelPage", "attendancePage"];

function bottomMorePages() {
  return $$(".top-tab").map(tab => tab.dataset.page)
    .filter(page => !BOTTOM_NAV_PAGES.includes(page) && canView(page));
}

function renderBottomMoreItems() {
  const box = $("#bottomMoreItems");
  if (!box) return;
  const pages = bottomMorePages();
  box.innerHTML = pages.map(page => {
    const label = $(`.top-tab[data-page="${page}"]`)?.textContent?.trim() || page;
    return `<button class="bottom-more-item" type="button" data-bottom-more-page="${escapeHtml(page)}">${escapeHtml(label)}</button>`;
  }).join("");
}

function openBottomMoreSheet() {
  const sheet = $("#bottomMoreSheet");
  if (sheet) sheet.hidden = false;
}

function closeBottomMoreSheet() {
  const sheet = $("#bottomMoreSheet");
  if (sheet) sheet.hidden = true;
}

function canLeaveCorrectionWorkbench() {
  if(state.maintenanceRulesSaving)return false;
  if(state.maintenanceRulesDirty&&!confirm("离开会放弃尚未保存的工时规则，是否继续？"))return false;
  const workflow=state.maintenanceWorkflowController;
  if(workflow&&(workflow.isBusy()||workflow.hasUnsaved()&&!confirm('离开会放弃尚未提交的流程内容或待核对请求，是否继续？')))return false;
  const controller=state.maintenanceCorrectionController;
  if(controller?.isBusy())return false;
  if(controller?.hasUnsaved()&&!confirm('离开会放弃尚未提交的工时更正内容，是否继续？'))return false;
  state.maintenanceRulesDirty=false;
  return true;
}

async function showPage(page) {
  if(state.activePage==='maintenancePage'&&page!=='maintenancePage'){
    if(!canLeaveCorrectionWorkbench())return;
    state.maintenanceWorkflowController?.destroy();state.maintenanceWorkflowController=null;state.maintenanceWorkflowControllerUser=null;
    document.querySelector('[data-workflow-workbench]')?.remove();
    state.maintenanceCorrectionController?.destroy();state.maintenanceCorrectionController=null;state.maintenanceCorrectionControllerUser=null;
    document.querySelector('[data-correction-workbench]')?.remove();
  }
  state.activePage = canView(page) ? page : "homePage";
  if(state.activePage!=="attendancePage")pendingHomeDayTarget=null;
  if (state.activePage === "personnelPage") {
    const capabilityAllowed = ["capability.overview.view", "capability.allocation.view", "capability.status.view", "capability.history.view", "capability.scenario.view", "capability.report.view"].some(hasRbac);
    if (capabilityAllowed) {
      personnelArea = "capability";
      capabilityModule?.showOverview();
    }
  }
  await renderAll({ force: false });
  if (state.activePage === "homePage" && (state.homeScrollRestorePending || state.homeScrollY)) {
    const restoreY = state.homeScrollY;
    state.homeScrollY = 0;state.homeScrollRestorePending=false;
    await new Promise(requestAnimationFrame);
    window.scrollTo({ top: restoreY, behavior: "instant" });
  }
}

// ===== 班组交接（信息传达左上角菜单第三项）=====
const handoverUi={tab:"create",epoch:0,listEpoch:0,optionsError:"",submitting:false,oppFilter:{aircraft:"",kind:""},oppKinds:[],editor:null,options:[],recipientCache:new Map(),context:null,lists:{pending:[],drafts:[],history:[]},historyFilter:{from:"",to:"",teamId:"",aircraft:"",q:""},view:{mode:"list"},detail:null,changesOpen:"",baseline:null,baselineLeaders:{}};
function handoverActive(){return state.activePage==="infoPage"&&state.activeSubpage==="handoverSubpage";}
// Handover-only readers retain their scoped API permissions; never open the maintenance stream for them.
setInterval(()=>{
  if(document.hidden||!isLoggedIn()||!handoverActive()||canView("maintenancePage")||handoverUi.submitting)return;
  if(handoverUi.view.mode==="detail"||(handoverUi.tab==="create"&&handoverUi.editor&&!handoverUi.editor.needsInit))refreshHandoverView();
},15000);
function handoverStatusText(status){return {draft:"草稿",pending:"待接收",accepted:"已接收"}[status]||status;}
function handoverTime(value){if(!value)return "—";const date=new Date(value);return Number.isNaN(date.getTime())?value:date.toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});}
function newHandoverEditor(){
  return {id:null,version:0,status:"draft",needsInit:true,fromTeam:"",toTeamId:"",otherItems:"",recipients:[],opportunities:[],recommended:[],recipientBasis:"none",available:[],pickerOpen:new Set(),saving:false,message:""};
}
function handoverBegin(){return ++handoverUi.epoch;}
function handoverValid(token){return token===handoverUi.epoch&&handoverActive();}
function handoverFlightLike(entry){
  const snapshot=entry.snapshot||{};
  return {date:snapshot.date||snapshot.plannedArrival||"",aircraftNo:snapshot.aircraftNo||"",flightNo:snapshot.flightNo||"",workKind:snapshot.workKind||"",stand:snapshot.stand||"",plannedArrival:snapshot.plannedArrival||"",locationName:snapshot.locationName||"青岛"};
}
async function openHandoverTask(id){
 if(!canViewSubpage("handoverSubpage")){alert("你没有班组交接的访问权限。");return;}
 state.activePage="infoPage";state.activeSubpage="handoverSubpage";handoverUi.tab="pending";handoverUi.view={mode:"list"};
 await showPage("infoPage");
 await openHandoverDetail(id);
}
async function openHandoverDetail(id){
  if(!handoverActive()){if(!canViewSubpage("handoverSubpage")){alert("你没有班组交接的访问权限。");return;}state.activePage="infoPage";state.activeSubpage="handoverSubpage";await showPage("infoPage");}
  const token=handoverBegin();
  try{
    const detail=await apiRequest(`/handover/${encodeURIComponent(id)}`);
    if(!handoverValid(token))return;
    handoverUi.detail=detail;handoverUi.view={mode:"detail"};handoverUi.changesOpen="";
    if(detail.handover.status==="pending"&&hasRbac("maintenance.dispatch.view"))maintenanceService.load().catch(()=>{});
    renderHandover();
  }catch(error){if(handoverValid(token))alert(`载入交接单失败：${error.message}`);}
}
async function openHandoverEditor(id){
  if(!canViewSubpage("handoverSubpage")){alert("你没有班组交接的访问权限。");return;}
  if(!handoverActive()){state.activePage="infoPage";state.activeSubpage="handoverSubpage";await showPage("infoPage");}
  handoverUi.tab="create";handoverUi.view={mode:"list"};handoverUi.editor=newHandoverEditor();
  handoverUi.editor.needsInit=false;
  renderHandover();
  const token=handoverBegin();
  try{
    if(id){
      const detail=await apiRequest(`/handover/${encodeURIComponent(id)}`);
      if(!handoverValid(token))return;
      handoverUi.editor={...newHandoverEditor(),needsInit:false,id:detail.handover.id,version:detail.handover.version,status:detail.handover.status,fromTeamId:detail.handover.fromTeamId||"",fromTeamName:detail.handover.fromTeamName||"",toTeamId:detail.handover.toTeamId||"",otherItems:detail.handover.otherItems||"",recipients:detail.recipients.map(r=>({userId:r.user_id,user_name:r.user_name})),opportunities:detail.opportunities.filter(o=>!o.removedAt).map(o=>({flightId:o.flightId,note:o.note||"",snapshot:o.snapshot||{},live:o.live||null}))};
    }else{
      const context=await apiRequest("/handover/shift-context");
      if(!handoverValid(token))return;
      handoverUi.context=context;
      handoverUi.editor.needsInit=false;
      handoverUi.editor.fromTeamId=context.fromTeam?.id||"";
      handoverUi.editor.fromTeamName=context.fromTeam?.name||"";
      handoverUi.editor.toTeamId=context.toTeam?.id||"";
    }
    await handoverLoadRecipientOptions(handoverUi.editor.toTeamId,token);
    if(!id)for(const recipient of handoverUi.editor.recommended)if(!handoverUi.editor.recipients.some(r=>r.userId===recipient.userId))handoverUi.editor.recipients.push(recipient);
    await handoverLoadOptions(token);
    if(handoverValid(token))handoverRepaint();
  }catch(error){if(handoverValid(token)){handoverUi.editor.message=`载入失败：${error.message}`;handoverRepaint();}}
}
async function handoverLoadRecipientOptions(teamId,token){
  try{
    const query=teamId?`?teamId=${encodeURIComponent(teamId)}`:"";
    const data=await apiRequest(`/handover/recipient-options${query}`);
    if(!handoverValid(token??handoverUi.epoch))return;
    const editor=handoverUi.editor;if(!editor)return;
    editor.available=data.items||[];editor.recommended=data.recommended||[];editor.recipientBasis=data.recipientBasis||"none";
  }catch{}
}
function handoverRemarkIndicatorHtml(flight){
  if(!flight?.id||!String(flight.remark||"").trim())return "";
  return `<button class="maintenance-remark-indicator" type="button" data-hov-remark="${escapeHtml(flight.id)}" aria-label="查看维修机会备注" title="查看维修机会备注"><span class="maintenance-remark-symbol" aria-hidden="true"></span></button>`;
}
function handoverRemarkFlight(id){
  if(handoverUi.view.mode==="detail")return handoverUi.detail?.opportunities.find(o=>o.flightId===id)?.live||null;
  return handoverUi.options.find(o=>o.id===id)||handoverUi.editor?.opportunities.find(o=>o.flightId===id)?.live||null;
}
function syncHandoverRemarkDialog(){
  const dialog=$("#handoverRemarkDialog");
  if(!dialog?.open||dialog.dataset.loading==="true"||dialog.querySelector('[role="alert"]').textContent)return;
  const flight=handoverRemarkFlight(dialog.dataset.flightId);
  dialog.querySelector(".maintenance-remark-content").textContent=flight?String(flight.remark||"").trim()||"暂无备注":"该维修机会已不在当前可查看范围。";
}
function openHandoverRemark(flightId,trigger=document.activeElement){
  if(document.querySelector("dialog[open]")||!handoverActive())return;
  const origin=trigger;
  const returnToggle=origin?.closest("article")?.querySelector("[data-hov-expand-detail],[data-hov-expand]");
  const returnKey=returnToggle?[...returnToggle.attributes].filter(a=>a.name.startsWith("data-hov-expand")).map(a=>[a.name,a.value]):[];
  const userId=state.user?.id;
  const handoverId=handoverUi.view.mode==="detail"?handoverUi.detail?.handover?.id:handoverUi.editor?.id;
  const flight=handoverRemarkFlight(flightId);
  if(!flight)return;
  const dialog=document.createElement("dialog");
  dialog.id="handoverRemarkDialog";dialog.className="maintenance-remark-dialog";dialog.dataset.flightId=flightId;
  dialog.setAttribute("aria-labelledby","handoverRemarkTitle");
  dialog.innerHTML=`<div class="dialog-body"><div class="dialog-head"><h2 id="handoverRemarkTitle">维修机会备注</h2><button type="button" class="icon-btn" aria-label="关闭" data-close="handoverRemarkDialog">×</button></div><div class="maintenance-remark-identity">${escapeHtml([flight.date,maintenanceDisplayFlightNo(flight),flight.aircraftNo].filter(Boolean).join(" · "))}</div><div class="maintenance-remark-content maintenance-remark-text" role="status"></div><div class="status-line error" role="alert"></div><div class="form-actions"><button type="button" class="btn secondary" data-hov-remark-retry hidden>重试</button></div></div>`;
  document.body.append(dialog);
  let request=0;
  async function refresh(){
    const token=++request;dialog.dataset.loading="true";
    const body=dialog.querySelector(".maintenance-remark-content"),error=dialog.querySelector('[role="alert"]'),retry=dialog.querySelector('[data-hov-remark-retry]');
    body.textContent="正在读取最新备注…";error.textContent="";retry.hidden=true;
    try{
      const data=await apiRequest(handoverId?`/handover/${encodeURIComponent(handoverId)}`:"/handover/maintenance-options");
      if(!dialog.open||token!==request||state.user?.id!==userId||!handoverActive())return;
      const latest=handoverId?data.opportunities.find(o=>o.flightId===flightId)?.live:data.items.find(o=>o.id===flightId);
      body.textContent=latest?String(latest.remark||"").trim()||"暂无备注":"该维修机会已不在当前可查看范围。";
      const cached=handoverRemarkFlight(flightId);
      if(cached)cached.remark=latest?.remark||"";
      if(handoverUi.view.mode==="detail"&&handoverUi.detail?.handover?.id===handoverId){
        const entry=handoverUi.detail.opportunities.find(o=>o.flightId===flightId);if(entry)entry.live=latest||null;
      }
    }catch(e){
      if(!dialog.open||token!==request||state.user?.id!==userId)return;
      body.textContent="";error.textContent=`读取备注失败：${e.message}`;retry.hidden=false;
    }finally{if(token===request){dialog.dataset.loading="false";}}
  }
  dialog.querySelector('[data-hov-remark-retry]').addEventListener("click",refresh);
  dialog.addEventListener("close",()=>{
    request++;unlockMaintenanceDataDetailBackground();dialog.remove();
    const target=origin?.isConnected?origin:[...document.querySelectorAll('[data-hov-remark]')].find(el=>el.dataset.hovRemark===flightId);
    const fallback=returnKey.length?[...document.querySelectorAll("[data-hov-expand-detail],[data-hov-expand]")].find(el=>returnKey.every(([key,value])=>el.getAttribute(key)===value)):null;
    (target||fallback)?.focus({preventScroll:true});
  });
  lockMaintenanceDataDetailBackground();dialog.showModal();dialog.querySelector('[data-close]').focus();refresh();
}
async function handoverLoadOptions(token){
  try{
    const data=await apiRequest("/handover/maintenance-options");
    if(!handoverValid(token??handoverUi.epoch))return;
    handoverUi.options=data.items||[];
    if(handoverUi.editor?.id){
      const editor=handoverUi.editor;
      const detail=await apiRequest(`/handover/${encodeURIComponent(editor.id)}`);
      if(!handoverValid(token??handoverUi.epoch)||handoverUi.editor!==editor)return;
      for(const item of editor.opportunities)item.live=detail.opportunities.find(o=>o.flightId===item.flightId)?.live||null;
    }
    handoverUi.oppKinds=[...new Set(handoverUi.options.map(o=>o.workKind).filter(Boolean))];
    handoverUi.optionsError="";
  }catch(error){
    if(!handoverValid(token??handoverUi.epoch))return;
    handoverUi.optionsError=error.message;
  }
}
function paintHandover(){
  if(!handoverActive())return;
  const panel=$("#handoverPanel");if(!panel)return;
  const active=document.activeElement;
  const focus=panel.contains(active)?{attrs:[...active.attributes].filter(a=>a.name.startsWith("data-hov-")).map(a=>[a.name,a.value]),start:active.selectionStart,end:active.selectionEnd,scroll:active.scrollTop}:null;
  const scrollY=window.scrollY;
  if(handoverUi.view.mode==="detail")panel.innerHTML=handoverDetailBodyHtml();
  else if(handoverUi.tab==="create")panel.innerHTML=handoverEditorHtml();
  else if(handoverUi.tab==="drafts")panel.innerHTML=handoverDraftsHtml();
  else if(handoverUi.tab==="pending")panel.innerHTML=handoverPendingHtml();
  else panel.innerHTML=handoverHistoryHtml();
  if(focus?.attrs.length){
    const target=[...panel.querySelectorAll("input,textarea,select,button")].find(el=>focus.attrs.every(([key,value])=>el.getAttribute(key)===value));
    if(target){target.focus({preventScroll:true});if(typeof focus.start==="number"&&target.setSelectionRange)try{target.setSelectionRange(focus.start,focus.end);}catch{}target.scrollTop=focus.scroll;}
  }
  if(!maintenanceDataDetailScrollLock)window.scrollTo({top:scrollY,behavior:"instant"});
  syncHandoverRemarkDialog();
}
function renderHandover(){
  if(!handoverActive())return;
  if(handoverUi.tab==="create"&&(!handoverUi.editor||handoverUi.editor.needsInit)){handoverUi.editor=null;openHandoverEditor();return;}
  paintHandover();
  refreshHandoverView();
}
function handoverRepaint(){paintHandover();}
function refreshHandoverView(options={}){
  const {fromDispatch=false}=options||{};
  const token=handoverBegin();
  (async()=>{
    if(handoverUi.view.mode==="detail"&&handoverUi.detail?.handover?.id){
      const id=handoverUi.detail.handover.id;
      const scrollY=window.scrollY;
      try{
        const detail=await apiRequest(`/handover/${encodeURIComponent(id)}`);
        if(!handoverValid(token)||handoverUi.view.mode!=="detail"||handoverUi.detail?.handover?.id!==id)return;
        handoverUi.refreshError="";
        handoverUi.detail=detail;
        handoverRepaint();
        window.scrollTo({top:scrollY,behavior:"instant"});
      }catch(error){
        if(!handoverValid(token))return;
        if(fromDispatch){handoverUi.refreshError=`派工已保存，详情刷新失败：${error.message}`;handoverRepaint();}
      }
      return;
    }
    if(handoverUi.tab==="create"&&handoverUi.editor&&!handoverUi.editor.needsInit){
      await handoverLoadOptions(token);
      if(handoverValid(token)&&handoverUi.tab==="create"&&handoverUi.view.mode==="list")handoverRepaint();
      return;
    }
    if(handoverUi.tab==="drafts"){
      try{
        const drafts=await apiRequest("/handover?scope=drafts");
        if(!handoverValid(token))return;
        handoverUi.lists.drafts=drafts.items||[];
        if(handoverActive()&&handoverUi.tab==="drafts"&&handoverUi.view.mode==="list")panelRenderHandover();
      }catch{}
      return;
    }
    if(handoverUi.tab==="pending"){
      try{
        const [pending,drafts,mine]=await Promise.all([apiRequest("/handover?scope=pending"),apiRequest("/handover?scope=drafts"),apiRequest("/handover?scope=mine")]);
        if(!handoverValid(token))return;
        handoverUi.lists={pending:pending.items||[],drafts:drafts.items||[],history:mine.items||[]};
        if(handoverUi.tab==="pending"&&handoverUi.view.mode==="list")panelRenderHandover();
      }catch{}
      return;
    }
    if(handoverUi.tab==="history"){
      try{
        const scope=hasRbac("handover.history.all")?"all":"mine";
        const query=new URLSearchParams({scope});
        if(handoverUi.historyFilter.from)query.set("from",handoverUi.historyFilter.from);
        if(handoverUi.historyFilter.to)query.set("to",handoverUi.historyFilter.to);
        if(handoverUi.historyFilter.teamId)query.set("teamId",handoverUi.historyFilter.teamId);
        if(handoverUi.historyFilter.aircraft)query.set("aircraft",handoverUi.historyFilter.aircraft);
        if(handoverUi.historyFilter.q)query.set("q",handoverUi.historyFilter.q);
        const data=await apiRequest(`/handover?${query}`);
        if(!handoverValid(token))return;
        handoverUi.lists.history=data.items||[];
        if(handoverUi.tab==="history"&&handoverUi.view.mode==="list")panelRenderHandover();
      }catch{}
    }
  })();
}
function panelRenderHandover(){const panel=$("#handoverPanel");if(!panel)return;panel.innerHTML=handoverUi.tab==="pending"?handoverPendingHtml():handoverUi.tab==="drafts"?handoverDraftsHtml():handoverUi.tab==="history"?handoverHistoryHtml():handoverEditorHtml();}
function handoverStatusBadgeClass(status){return status==="accepted"?"ok":status==="pending"?"warn":"";}
function handoverMark(text,terms){
  let html=escapeHtml(String(text??""));
  for(const term of terms||[]){
   const safe=escapeHtml(String(term||"")).replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
   if(!safe)continue;
   html=html.replace(new RegExp(`(${safe})`,"gi"),'<mark class="handover-mark">$1</mark>');
  }
  return html;
}
function handoverHistoryTerms(){return [handoverUi.historyFilter.q,handoverUi.historyFilter.aircraft].filter(v=>String(v||"").trim());}
function handoverTabsHtml(){
  const tabs=[["create","发起交接"],["drafts","草稿"],["pending","待接收"],["history","历史记录"]];
  return `<div class="chips handover-tabs">${tabs.map(([key,label])=>`<button class="chip ${handoverUi.tab===key?"active":""}" type="button" data-hov-tab="${key}">${label}</button>`).join("")}</div>`;
}
function handoverRosterHtml(item){
  const groups=maintenanceAssigneeGroups(item,item.subtasks?"flight":"subtask");
  if(!groups.length)return '<div class="execute-nonroutine-empty">尚未派工</div>';
  return `<div class="execute-role-roster">${groups.map(([role,names])=>`<div class="execute-role-row"><strong>${escapeHtml(role)}</strong><span>${names.map(name=>`<span class="execute-person-name">${escapeHtml(name)}</span>`).join("、")}</span></div>`).join("")}</div>`;
}
function handoverNonroutineCountsHtml(flight){
  const count=Array.isArray(flight?.subtasks)?flight.subtasks.length:"—";
  const draftCount=flight?.nonroutineDraft?.items?.length||0;
  return `<span class="handover-summary-count">非例行 ${count} 项</span>${draftCount?`<span class="handover-summary-count draft-count">草稿 ${draftCount} 项</span>`:""}`;
}
function handoverFlightTimesHtml(flight){
  const fields=[["进港",flight.flightNo],["落地",flight.plannedArrival],["起飞",flight.plannedDeparture],["出港",flight.departureFlightNo],["地点",flight.locationName]];
  return `<div class="handover-flight-times">${fields.map(([label,value])=>`<span><span class="handover-time-label">${label}</span> ${escapeHtml(String(value??"").trim()||"—")}</span>`).join('<span class="handover-time-separator" aria-hidden="true"> · </span>')}</div>`;
}
function handoverSubtaskCanDispatch(flight,item){
  return handoverActive()&&handoverUi.tab==="pending"&&handoverUi.view.mode==="detail"&&handoverUi.detail?.handover?.status==="pending"
    &&hasRbac("maintenance.dispatch.view")&&hasRbac("maintenance.assignment.manage")
    &&flight&&!flight.archived&&!flight.archivedAt&&!flight.reportFinalizedAt&&!["待复核","已确认"].includes(flight.status)
    &&item?.id&&["未派工","已派工"].includes(item.status);
}
function handoverSubtaskStatusHtml(flight,item){
  if(handoverSubtaskCanDispatch(flight,item))return `<button class="status-badge status-action" type="button" data-hov-subtask-dispatch="${escapeHtml(item.id)}" data-hov-flight-id="${escapeHtml(flight.id)}" title="调整非例行派工">${escapeHtml(item.status)}</button>`;
  return `<span class="status-badge ${item.status==="已确认"?"ok":item.status==="待复核"?"warn":""}">${escapeHtml(item.status||"未派工")}</span>`;
}
async function openHandoverSubtaskDispatch(flightId,subtaskId){
  if(handoverUi.subtaskOpening)return;
  const detail=handoverUi.detail,flight=detail?.opportunities.find(o=>o.flightId===flightId)?.live;
  const item=flight?.subtasks?.find(s=>s.id===subtaskId);
  if(!handoverSubtaskCanDispatch(flight,item)){alert("当前非例行不能调整派工，或你没有派工权限。");return;}
  const handoverId=detail.handover.id,userId=state.user?.id;
  const isCurrent=()=>handoverActive()&&state.user?.id===userId&&handoverUi.tab==="pending"&&handoverUi.view.mode==="detail"&&handoverUi.detail?.handover?.id===handoverId&&handoverUi.detail.handover.status==="pending";
  handoverUi.subtaskOpening=true;
  try{
    const fresh=await hydrateMaintenanceFlight(flightId,"dispatch");
    if(!isCurrent())return;
    const subtask=fresh?.subtasks?.find(s=>s.id===subtaskId);
    if(!fresh||!subtask)throw Error("该非例行已删除或不在你的派工范围，请刷新交接单。");
    if(!handoverSubtaskCanDispatch(fresh,subtask))throw Error("该非例行状态已变化，当前不能调整派工，请刷新交接单。");
    const roles=maintenanceRolesForOwner("subtask",fresh.workKind||fresh.workType||"其他",subtask.category||"");
    const locked=maintenanceLockedDispatchRoles(fresh,"subtask");
    if(roles.every(role=>locked.has(role)))throw Error("该非例行已提报，不能调整派工。");
    const opened=await openMaintenanceDispatchDialog("subtask",subtaskId,isCurrent);
    if(!opened&&isCurrent())throw Error("未找到可派工的非例行，请刷新交接单后重试。");
  }catch(error){if(isCurrent())alert(`打开非例行派工失败：${error.message}`);}
  finally{handoverUi.subtaskOpening=false;}
}
function handoverRoutineExplanationHtml(flight){
  const report=flight.routineReport,feedback=String(report?.feedback||"").trim();
  if(!feedback)return "";
  return `<div class="handover-routine-explanation"><strong>例行报工说明${report.source==="draft"?"（未提交）":""}：</strong><span>${escapeHtml(feedback)}</span></div>`;
}
function handoverNonroutineListHtml(flight){
  const subtasks=flight.subtasks||[];
  if(!subtasks.length)return "";
  return `<div class="execute-subtask-heading">非例行 ${subtasks.length} 项</div><div class="execute-nonroutine-list">${subtasks.map(item=>{
    const groups=maintenanceAssigneeGroups(item,"subtask");
    const peopleHtml=groups.length?groups.map(([role,names])=>`<span class="execute-nonroutine-person-group"><strong>${escapeHtml(role)}：</strong><span>${names.map(name=>`<span class="execute-person-name">${escapeHtml(name)}</span>`).join("、")}</span></span>`).join(""):'<div class="execute-nonroutine-empty">尚未派工</div>';
    return `<section class="execute-nonroutine-item"><div class="execute-nonroutine-head"><strong class="execute-nonroutine-title">${escapeHtml(item.title||"未填写标题")}</strong><small class="execute-nonroutine-meta">${escapeHtml(nonroutineCategoryLabel(item.category||"非例行"))} · ${escapeHtml(nonroutineDisplayHours(item))}</small>${handoverSubtaskStatusHtml(flight,item)}</div><div class="execute-nonroutine-people">${peopleHtml}</div>${String(item.content||"").trim()?`<small class="handover-opp-remark">报工说明：${escapeHtml(item.content)}</small>`:""}</section>`;
  }).join("")}</div>`;
}
function handoverDraftSubtaskHtml(item){
  const assigned=(item.entries||[]).some(entry=>entry.personId||entry.userName);
  const explanation=String(item.reportExplanation||"").trim();
  return `<section class="handover-draft-work">${maintenanceDraftSubtaskCard(item)}<div class="handover-draft-state"><span class="status-badge ${assigned?"":"warn"}">${assigned?"已选派工人员，未提交":"未派工，未提交"}</span></div>${explanation?`<p class="handover-draft-explanation">${escapeHtml(explanation)}</p>`:""}</section>`;
}
function handoverOpportunityBodyHtml(flight){
  const roster=handoverRosterHtml(flight);
  const nonroutine=handoverNonroutineListHtml(flight);
  const remark=String(flight.remark||"").trim()?`<p class="handover-opp-remark">维修备注：${escapeHtml(flight.remark)}</p>`:"";
  const drafts=flight.nonroutineDraft?.items||[];
  const draftBody=drafts.length?`<div class="execute-subtask-heading">共享草稿 ${drafts.length} 项</div><div class="execute-nonroutine-list">${drafts.map(handoverDraftSubtaskHtml).join("")}</div>`:"";
  return `<section class="execute-main-work">${roster}</section>${handoverRoutineExplanationHtml(flight)}${nonroutine}${draftBody}${remark}`;
}
function handoverOpportunityCardHtml(entry,{selectable=false,checked=false,expanded=false,note=false,noteIndex=null,expandKey=null,snapshotBadge=""}={}){
  const open=Boolean(expanded);
  const subtaskCount=(entry.subtasks||[]).length;
  const key=expandKey??entry.id??"";
  return `<article class="maintenance-card execute-flight-card ${open?"expanded":"collapsed"}">
    <div class="handover-opp">
      ${selectable?`<input type="checkbox" class="handover-opp-check" data-hov-pick="${escapeHtml(entry.id)}" ${checked?"checked":""} aria-label="${checked?"取消勾选":"勾选"}该维修机会">`:""}
      <div class="handover-opp-main">
        <button class="execute-flight-toggle" type="button" data-hov-expand="${escapeHtml(key)}" aria-expanded="${open?"true":"false"}" aria-label="${open?"收起":"展开"}维修机会">
          <span class="maintenance-flight-identity">${maintenanceFlightPrimaryHtml(entry)}</span>
          <span class="execute-flight-head-meta">${maintenanceStatusBadge(entry.status||"未派工")}${snapshotBadge}<span class="execute-subtask-count ${subtaskCount>0?"has-items":""}">非例行 ${subtaskCount} 项</span></span>
        </button>
        <div class="execute-flight-info-row"><button class="execute-flight-info-toggle" type="button" data-hov-expand="${escapeHtml(key)}" aria-expanded="${open?"true":"false"}">${maintenanceFlightSecondaryHtml(entry)}</button>${handoverRemarkIndicatorHtml(entry)}</div>
      </div>
    </div>
    ${open?`<div class="execute-flight-body">${handoverOpportunityBodyHtml(entry)}</div>`:""}
    ${note?`<label class="handover-opp-note">交接说明（该机会仅一条整体说明）<textarea class="handover-textarea" rows="2" data-hov-note="${noteIndex}">${escapeHtml(entry.note||"")}</textarea></label>`:""}
  </article>`;
}
function handoverLiveFlight(entry){
  const snapshot=entry.snapshot||{};
  const option=handoverUi.options.find(o=>o.id===entry.flightId);
  return {...snapshot,...(entry.live||{}),...(option||{}),remark:option?.remark??entry.live?.remark??"",id:entry.flightId,note:entry.note};
}
function handoverEditorHtml(){
  const editor=handoverUi.editor;if(!editor)return '<p class="status-line">正在准备发起交接…</p>';
  const teamOptions=[["TEAM-LINE-1","一组"],["TEAM-LINE-2","二组"],["TEAM-LINE-3","三组"],["TEAM-LINE-4","四组"]];
  const selectedIds=new Set(editor.recipients.map(r=>r.userId));
  const recommendedIds=new Set(editor.recommended.map(r=>r.userId));
  const addOptions=editor.available.filter(r=>!selectedIds.has(r.userId)).map(r=>`<option value="${escapeHtml(r.userId)}">${escapeHtml(r.name)}${r.teamName?`（${escapeHtml(r.teamName)}）`:""}${recommendedIds.has(r.userId)?" ★":""}</option>`).join("");
  const recipientChips=editor.recipients.map(r=>`<span class="chip handover-recipient-chip">${escapeHtml(r.user_name)}${recommendedIds.has(r.userId)?" ★":""}<button type="button" class="handover-recipient-remove" data-hov-remove-recipient="${escapeHtml(r.userId)}" aria-label="移除接收人">×</button></span>`).join("");
  const selectableOptions=[...handoverUi.options,...editor.opportunities.filter(o=>!handoverUi.options.some(option=>option.id===o.flightId)).map(handoverLiveFlight)];
  const pickerRows=selectableOptions.filter(item=>(!handoverUi.oppFilter.aircraft||(item.aircraftNo||"").toUpperCase().includes(handoverUi.oppFilter.aircraft.toUpperCase()))&&(!handoverUi.oppFilter.kind||handoverUi.oppFilter.kind==="全部"||item.workKind===handoverUi.oppFilter.kind)).map(item=>{const oppIndex=editor.opportunities.findIndex(o=>o.flightId===item.id);return handoverOpportunityCardHtml(oppIndex>=0?{...item,note:editor.opportunities[oppIndex].note}:item,{selectable:true,checked:oppIndex>=0,expanded:editor.pickerOpen.has(item.id),note:oppIndex>=0,noteIndex:oppIndex});}).join("");
  return `${handoverTabsHtml()}
  <section class="data-panel handover-card">
    <h3 style="margin:0 0 6px">发起交接</h3>
    <div class="handover-team-row">
      <label>交班班组<select class="handover-select" data-hov-from-team>${editor.fromTeamId?"":'<option value="" selected disabled>请选择</option>'}${teamOptions.map(([value,label])=>`<option value="${value}" ${editor.fromTeamId===value?"selected":""}>${label}</option>`).join("")}</select></label>
      <span class="handover-team-arrow" aria-hidden="true">→</span>
      <label>接班班组<select class="handover-select" data-hov-to-team>${teamOptions.map(([value,label])=>`<option value="${value}" ${editor.toTeamId===value?"selected":""}>${label}</option>`).join("")}</select></label>
    </div>
    <fieldset class="handover-field"><legend>接收人员（任一人确认整单完成）</legend>
      <div class="handover-recipient-row">
        <div class="chips handover-recipients">${recipientChips||'<small class="status-line">尚未选择接收人</small>'}</div>
        <select class="handover-select" data-hov-add-recipient><option value="">添加接收人…</option>${addOptions}</select>
      </div>
      <small class="handover-hint status-line">${editor.recipientBasis==="team_leader_position"?"★ 为接班班组的班组长（按组长职位与班组自动过滤）":"候选为班组长职位人员；换接班班组后自动更新推荐"}</small>
    </fieldset>
    <fieldset class="handover-field"><legend>维修机会（已选 ${editor.opportunities.length} 项，勾选即填交接说明）</legend>
      <div class="handover-filters">
        <label>机号 <input type="search" class="handover-inline-input" data-hov-opp-aircraft value="${escapeHtml(handoverUi.oppFilter.aircraft||"")}" placeholder="6587"></label>
        <label>类别 <select class="handover-select" data-hov-opp-kind>${["全部",...handoverUi.oppKinds].map(kind=>`<option value="${escapeHtml(kind)}" ${handoverUi.oppFilter.kind===kind||(kind==="全部"&&!handoverUi.oppFilter.kind)?"selected":""}>${escapeHtml(kind)}</option>`).join("")}</select></label>
      </div>
      <div>${pickerRows||`<p class="status-line">没有匹配的维修机会（服务端候选 ${handoverUi.options.length} 项${handoverUi.optionsError?`；加载失败：${escapeHtml(handoverUi.optionsError)}`:""}）。</p>`}</div>
    </fieldset>
    <label class="handover-label">其他交接事项<textarea class="handover-textarea" rows="3" data-hov-other placeholder="没有维修机会时必须填写此处">${escapeHtml(editor.otherItems)}</textarea></label>
    <div class="handover-actions"><button type="button" class="btn secondary" data-hov-save ${handoverUi.submitting?"disabled":""}>存草稿</button><button type="button" class="btn" data-hov-submit ${handoverUi.submitting?"disabled":""}>${handoverUi.submitting?"正在提交…":"提交交接"}</button></div>
    ${editor.message?`<p class="status-line" role="status">${escapeHtml(editor.message)}</p>`:""}
  </section>`;
}
function handoverListCardHtml(item,actions,{exportable=true,terms=null}={}){
  const mark=t=>terms&&terms.length?handoverMark(t,terms):escapeHtml(t);
  return `<article class="data-panel handover-card">
    <div class="handover-card-head"><div class="handover-card-title">${escapeHtml(item.fromTeamName)} <span aria-hidden="true">→</span> ${escapeHtml(item.toTeamName||"—")}</div><span class="status-badge ${handoverStatusBadgeClass(item.status)}">${escapeHtml(handoverStatusText(item.status))}</span></div>
    <small class="handover-meta">交班 ${mark(item.createdByName||"")} · ${handoverTime(item.submittedAt||item.createdAt)} · 机会 ${item.opportunityCount} 项 · 接收 ${item.recipientCount} 人${item.confirmedByName?` · 确认 ${mark(item.confirmedByName)} ${handoverTime(item.confirmedAt)}`:""}</small>
    ${item.otherItems?`<div class="handover-note-box"><strong>其他交接事项：</strong>${mark(item.otherItems)}</div>`:""}
    ${item.matchedAircraft?`<div class="handover-meta">匹配机号：${handoverMark(item.matchedAircraft,terms||[])}</div>`:""}
    <div class="handover-actions">${actions}${exportable?`<button type="button" class="btn secondary" data-hov-export-id="${escapeHtml(item.id)}">导出</button>`:""}</div>
  </article>`;
}
function handoverDraftsHtml(){
  const drafts=handoverUi.lists.drafts||[];
  return `${handoverTabsHtml()}
  <section class="data-panel handover-card">
    <h3 style="margin:0 0 6px">草稿（${drafts.length}）</h3>
    ${drafts.length?drafts.map(item=>handoverListCardHtml(item,`<button type="button" class="btn secondary" data-hov-edit="${escapeHtml(item.id)}">继续填写</button><button type="button" class="btn secondary" data-hov-delete="${escapeHtml(item.id)}">删除</button>`,{exportable:false})).join(""):'<p class="status-line">暂无草稿。在「发起交接」保存草稿后，可随时继续填写或删除。</p>'}
    <small class="status-line">草稿可继续填写或删除；删除后不可恢复。</small>
  </section>`;
}
function handoverPendingHtml(){
  const me=state.user?.id;
  const pendingMine=handoverUi.lists.pending||[];
  const outgoing=(handoverUi.lists.history||[]).filter(h=>h.status==="pending"&&h.createdBy===me);
  const section=(title,items,build)=>`<h3 style="margin:12px 0 4px">${title}</h3>${items.length?items.map(build).join(""):'<p class="status-line">暂无。</p>'}`;
  return `${handoverTabsHtml()}
  ${section("待我确认",pendingMine,item=>handoverListCardHtml(item,`<button type="button" class="btn" data-hov-open="${escapeHtml(item.id)}">查看并确认</button>`))}
  ${section("我发起的待接收",outgoing,item=>handoverListCardHtml(item,`<button type="button" class="btn secondary" data-hov-open="${escapeHtml(item.id)}">查看</button>`))}`;
}
function handoverHistoryHtml(){
  const canAll=hasRbac("handover.history.all");
  const teamOptions=[["","全部班组"],["TEAM-LINE-1","一组"],["TEAM-LINE-2","二组"],["TEAM-LINE-3","三组"],["TEAM-LINE-4","四组"]];
  return `${handoverTabsHtml()}
  <div class="handover-filters">
    <label>从 <input type="date" class="handover-input-date" data-hov-filter-from value="${escapeHtml(handoverUi.historyFilter.from)}"></label>
    <label>至 <input type="date" class="handover-input-date" data-hov-filter-to value="${escapeHtml(handoverUi.historyFilter.to)}"></label>
    <label>机号 <input type="search" class="handover-inline-input" data-hov-filter-aircraft value="${escapeHtml(handoverUi.historyFilter.aircraft||"")}" placeholder="如 B-1234"></label>
    <label>关键词 <input type="search" class="handover-inline-input" data-hov-filter-q value="${escapeHtml(handoverUi.historyFilter.q||"")}" placeholder="交接说明"></label>
    ${canAll?`<label>班组 <select class="handover-select" data-hov-filter-team>${teamOptions.map(([value,label])=>`<option value="${value}" ${handoverUi.historyFilter.teamId===value?"selected":""}>${label}</option>`).join("")}</select></label>`:""}
    <button type="button" class="btn secondary" data-hov-export>批量导出 Excel</button>
  </div>
  ${(handoverUi.lists.history||[]).length?handoverUi.lists.history.map(item=>handoverListCardHtml(item,`<button type="button" class="btn secondary" data-hov-open="${escapeHtml(item.id)}">查看原始记录</button>`,{terms:handoverHistoryTerms()})).join(""):'<section class="data-panel handover-card"><div class="status-line">没有匹配的交接记录。</div></section>'}
  <small class="status-line">历史记录按最近交接时间倒序；卡片为整张交接单，查看历史不授予维修派工或报工权限。</small>`;
}
function handoverDetailBodyHtml(){
  const detail=handoverUi.detail;if(!detail)return '<div class="status-line">正在载入交接单…</div>';
  const handover=detail.handover,me=state.user?.id;
  const isRecipient=detail.recipients.some(r=>r.user_id===me);
  const canEdit=handover.status==="draft"&&(handover.createdBy===me||hasRbac("handover.create"));
  const recipientChips=detail.recipients.map(r=>`<span class="chip handover-recipient-chip">${escapeHtml(r.user_name)}</span>`).join("");
  const opportunities=detail.opportunities.map(entry=>{
   const live=entry.live;
   const merged={...(entry.snapshot||{}),...(live||{}),id:entry.flightId};
   const open=handoverUi.changesOpen===`opp:${entry.id}`;

   const dispatchable=live&&!live.archived&&handover.status==="pending";
   const liveStatus=live?(live.archived?"已确认":live.status):(entry.snapshot?.status||"未派工");
   const noteBody=entry.note?`<div class="handover-note-box"><strong>交接说明：</strong>${escapeHtml(entry.note)}</div>`:'<div class="handover-note-box muted">未填写交接说明</div>';
   const summaryToggle=`<button class="handover-summary-toggle handover-detail-summary" type="button" data-hov-expand-detail="${escapeHtml(entry.id)}" aria-expanded="${open?"true":"false"}">${maintenanceOpportunityTag(merged)}<span class="handover-summary-dot" aria-hidden="true"> · </span><span>${escapeHtml(merged.aircraftNo||"—")}</span><span class="handover-summary-dot" aria-hidden="true"> · </span><span>${escapeHtml(merged.stand||"—")}</span><span class="handover-summary-dot" aria-hidden="true"> · </span><span>${escapeHtml(merged.date||"—")}</span><span class="handover-summary-dot" aria-hidden="true"> · </span>${handoverNonroutineCountsHtml(live)}</button>`;
   const statusBadge=maintenanceStatusBadge(liveStatus,dispatchable?`flight:${escapeHtml(entry.flightId)}`:"","","",live);
   const dispatchButton=dispatchable?`<button class="btn secondary" type="button" data-maint-dispatch="flight:${escapeHtml(entry.flightId)}">派工调整人员</button>`:"";
   return `<article class="handover-note-card${handoverUi.tab==="pending"&&handover.status==="pending"?" handover-opportunity-set":""}${entry.removedAt?" removed":""}">
      <div class="handover-opp-summary">${summaryToggle}${handoverRemarkIndicatorHtml(live)}${statusBadge}<span class="handover-summary-chevron" aria-hidden="true">${open?"▴":"▾"}</span></div>
      ${entry.removedAt?`<small class="handover-meta">该机会已于 ${handoverTime(entry.removedAt)} 被取消勾选（历史保留）。</small>`:""}
      ${open?`<div class="execute-flight-body">
        ${handoverFlightTimesHtml(merged)}
        ${!live?'<small class="handover-meta">该维修机会已不存在，以下为提交时快照；非例行数量无法实时读取。</small>':""}
        ${handoverOpportunityBodyHtml(live||merged)}
      </div>`:""}
      ${noteBody}
    </article>`;
  }).join("");
  const activeCount=detail.opportunities.filter(o=>!o.removedAt).length;
  const actionButtons=[];
  if(handover.status==="pending"&&isRecipient)actionButtons.push(`<button type="button" class="btn" data-hov-confirm="${escapeHtml(handover.id)}">确认接收（整单完成）</button>`);
  if(canEdit)actionButtons.push(`<button type="button" class="btn secondary" data-hov-edit="${escapeHtml(handover.id)}">编辑</button>`);
  actionButtons.push(`<button type="button" class="btn secondary" data-hov-export-id="${escapeHtml(handover.id)}">导出 Excel</button>`);
  actionButtons.push(`<button type="button" class="btn secondary" data-hov-back>返回</button>`);
  return `${handoverTabsHtml()}
  <section class="data-panel handover-card">
    <div class="handover-card-head"><h3 style="margin:0">${escapeHtml(handover.fromTeamName)} → ${escapeHtml(handover.toTeamName||"—")}</h3><span class="status-badge ${handoverStatusBadgeClass(handover.status)}">${escapeHtml(handoverStatusText(handover.status))}</span></div>
    <small class="handover-meta">交班 ${escapeHtml(handover.createdByName||"")} · 提交 ${handoverTime(handover.submittedAt)} ${handover.confirmedByName?`· 确认 ${escapeHtml(handover.confirmedByName)} ${handoverTime(handover.confirmedAt)}`:""} · 版本 v${handover.version}</small>
    <p class="handover-meta"><strong>接收人员：</strong>${recipientChips||"—"}</p>
    <h4 style="margin:12px 0 4px">交接内容（${activeCount} 项维修机会）</h4>
    ${opportunities||'<p class="status-line">本单未勾选维修机会。</p>'}
    <h4 style="margin:12px 0 4px">其他交接事项</h4>
    ${handover.otherItems?`<div class="handover-note-box">${escapeHtml(handover.otherItems)}</div>`:'<p class="status-line">—</p>'}
    ${handoverUi.refreshError?`<div class="handover-refresh-error" role="alert">派工已保存，详情刷新失败<button type="button" class="btn secondary" data-hov-retry-refresh>重试</button></div>`:""}
    <div class="handover-actions">${actionButtons.join("")}</div>
  </section>`;
}
function handoverChangesBlockHtml(){
  const detail=handoverUi.detail;if(!detail||!handoverUi.changesOpen)return "";
  const changes=detail.changes.filter(change=>handoverUi.changesOpen==="all"||handoverUi.changesOpen===`opp:${change.entityId}`||(handoverUi.changesOpen.startsWith("opp:")&&change.entityType==="opportunity_note"&&change.entityId===handoverUi.changesOpen.slice(4)));
  const rows=changes.map(change=>{
    let text="";
    if(change.entityType==="opportunity_note"||change.entityType==="other_items")text=`<small>「${escapeHtml(change.old?.text||"")}」→「${escapeHtml(change.new?.text||"（已删除）")}」</small>`;
    else if(change.entityType==="recipient")text=`<small>${change.action==="add"?`加入 ${escapeHtml(change.new?.userName||"")}`:`移除 ${escapeHtml(change.old?.userName||"")}`}</small>`;
    else if(change.entityType==="to_team")text=`<small>${escapeHtml(change.old?.teamName||"—")} → ${escapeHtml(change.new?.teamName||"—")}</small>`;
    else if(change.entityType==="opportunity")text=`<small>${escapeHtml(change.new?.snapshot?.aircraftNo||change.old?.snapshot?.aircraftNo||change.new?.flightId||change.old?.flightId||"")}${change.old?.note?` · 说明「${escapeHtml(change.old.note)}」`:""}</small>`;
    return `<li>${escapeHtml(handoverChangeText(change))} ${text} <small class="status-line">${handoverTime(change.changedAt)}</small></li>`;
  }).join("");
  return `<div class="handover-changes"><h4 style="margin:0 0 6px">${handoverUi.changesOpen==="all"?"全部变更":"修改记录"}</h4>${rows?`<ul>${rows}</ul>`:'<p class="status-line">暂无变更记录。</p>'}<button type="button" class="btn secondary" data-hov-changes="" style="margin-top:6px">收起</button></div>`;
}
async function saveHandoverDraft(){
  const editor=handoverUi.editor;if(!editor)return false;
  if(!editor.fromTeamId){editor.message="请选择交班班组。";handoverRepaint();return false;}
  const payload={fromTeamId:editor.fromTeamId||null,toTeamId:editor.toTeamId||null,otherItems:editor.otherItems,recipients:editor.recipients.map(r=>({userId:r.userId})),opportunities:editor.opportunities.map(o=>({flightId:o.flightId,note:o.note})),expectedVersion:editor.version};
  try{
    const result=editor.id?await apiRequest(`/handover/${encodeURIComponent(editor.id)}`,{method:"PUT",body:payload}):await apiRequest("/handover",{method:"POST",body:payload});
    handoverUi.editor={...editor,id:result.handover.id,version:result.handover.version,status:result.handover.status,message:"已保存。"};
    if(editor.status==="pending")handoverUi.editor.message="已保存，修改已记录变更历史。";
    handoverRepaint();
    refreshHandoverView();
    return true;
  }catch(error){editor.message=`保存失败：${error.message}`;handoverRepaint();return false;}
}
function showHandoverSubmitted(){
  const dialog=document.createElement("dialog");
  dialog.id="handoverSubmittedDialog";
  dialog.className="maintenance-remark-dialog";
  dialog.setAttribute("aria-labelledby","handoverSubmittedTitle");
  dialog.innerHTML='<div class="dialog-body"><div class="dialog-head"><h2 id="handoverSubmittedTitle">提交成功</h2></div><p class="handover-submitted-message">交接单已提交，等待接收。任一接收人确认后整单完成，可在“待接收”页签跟踪。</p><div class="form-actions"><button class="btn" type="button" data-hov-submitted-ok>确认</button></div></div>';
  document.body.append(dialog);
  dialog.addEventListener("cancel",event=>event.preventDefault());
  dialog.addEventListener("close",()=>{unlockMaintenanceDataDetailBackground();dialog.remove();document.querySelector("[data-hov-submit]")?.focus({preventScroll:true});});
  dialog.querySelector("button").addEventListener("click",()=>closeDialog(dialog));
  lockMaintenanceDataDetailBackground();dialog.showModal();dialog.querySelector("button").focus();
}
async function submitHandover(){
  const editor=handoverUi.editor;if(!editor||handoverUi.submitting)return;
  if(!editor.toTeamId){editor.message="请先选择接班班组。";handoverRepaint();return;}
  if(!editor.recipients.length){editor.message="请至少选择一名接收人。";handoverRepaint();return;}
  if(!editor.opportunities.length&&!editor.otherItems.trim()){editor.message="请至少勾选一个维修机会或填写其他交接事项。";handoverRepaint();return;}
  handoverUi.submitting=true;handoverRepaint();
  try{
    const saved=await saveHandoverDraft();
    const current=handoverUi.editor;
    if(!saved||!current?.id)return;
    await apiRequest(`/handover/${encodeURIComponent(current.id)}/submit`,{method:"POST",body:{expectedVersion:current.version}});
  }catch(error){if(handoverUi.editor)handoverUi.editor.message=`提交失败：${error.message}`;return;}
  finally{handoverUi.submitting=false;handoverRepaint();}
  // Submission has committed. UI reinitialization errors must never invite resubmission.
  handoverUi.editor=null;handoverUi.tab="create";handoverUi.view={mode:"list"};
  try{renderHandover();}catch{handoverUi.editor=newHandoverEditor();handoverUi.editor.message="交接已提交，页面刷新失败，请重新进入发起交接。";}
  showHandoverSubmitted();
}
async function gotoHandoverMaintenance(flightId,snapshot){
  if(!canView("maintenancePage")){alert("你没有维修管控页面的访问权限。");return;}
  state.maintenanceTab="execute";
  try{await maintenanceService.load();}catch(error){alert(`进入维修页面失败：${error.message}`);return;}
  state.maintenanceExecuteOpenDate=snapshot?.date||"__undated__";
  state.maintenanceExecuteOpenFlightId=flightId;
  await showPage("maintenancePage");
  try{await hydrateMaintenanceFlight(flightId);renderMaintenance();}catch{}
  const target=document.querySelector(`[data-maint-execute-toggle="${cssEscapeValue(flightId)}"]`);
  if(!target)alert("该机会可能不在执行页显示范围（未派工给你或已归档），你可在执行页检索查看。");
}
const handoverPanelElement=document.getElementById("handoverPanel");
if(handoverPanelElement){
 handoverPanelElement.addEventListener("click",async event=>{
  const dispatch=event.target.closest("[data-hov-subtask-dispatch]");
  if(dispatch){event.preventDefault();event.stopPropagation();await openHandoverSubtaskDispatch(dispatch.dataset.hovFlightId,dispatch.dataset.hovSubtaskDispatch);return;}
  const remark=event.target.closest("[data-hov-remark]");
  if(remark){event.preventDefault();event.stopPropagation();openHandoverRemark(remark.dataset.hovRemark,remark);return;}
  const target=event.target.closest("[data-hov-tab],[data-hov-open],[data-hov-edit],[data-hov-confirm],[data-hov-save],[data-hov-submit],[data-hov-pick],[data-hov-expand],[data-hov-remove-recipient],[data-hov-remove-opp],[data-hov-back],[data-hov-changes],[data-hov-expand-detail],[data-hov-export],[data-hov-export-id],[data-hov-delete],[data-hov-retry-refresh]");
  if(!target)return;
  const editor=handoverUi.editor;
  if(target.dataset.hovTab){handoverUi.tab=target.dataset.hovTab;handoverUi.view={mode:"list"};if(handoverUi.tab==="create"&&!handoverUi.editor)openHandoverEditor();else renderHandover();return;}
  if(target.dataset.hovOpen)return openHandoverDetail(target.dataset.hovOpen);
  if(target.dataset.hovEdit)return openHandoverEditor(target.dataset.hovEdit);
  if(target.dataset.hovConfirm){target.disabled=true;try{handoverUi.detail=await apiRequest(`/handover/${encodeURIComponent(target.dataset.hovConfirm)}/confirm`,{method:"POST",body:{}});handoverUi.view={mode:"detail"};handoverRepaint();}catch(error){alert(`确认失败：${error.message}`);target.disabled=false;}return;}
  if(target.dataset.hovSave!==undefined)return saveHandoverDraft();
  if(target.dataset.hovSubmit!==undefined)return submitHandover();
  if(target.dataset.hovPick){const flightId=target.dataset.hovPick;const editor2=handoverUi.editor;if(!editor2)return;const existing=editor2.opportunities.find(o=>o.flightId===flightId);if(existing)editor2.opportunities=editor2.opportunities.filter(o=>o.flightId!==flightId);else{const option=handoverUi.options.find(o=>o.id===flightId);editor2.opportunities.push({flightId,note:"",snapshot:option?{date:option.date,aircraftNo:option.aircraftNo,flightNo:option.flightNo,workKind:option.workKind,stand:option.stand,plannedArrival:option.plannedArrival,status:option.status}:{}});}handoverRepaint();return;}
  if(target.dataset.hovExpand){const set=editor?.pickerOpen;if(!set)return;const id=target.dataset.hovExpand;set.has(id)?set.delete(id):set.add(id);handoverRepaint();return;}
  if(target.dataset.hovRemoveRecipient){editor.recipients=editor.recipients.filter(r=>r.userId!==target.dataset.hovRemoveRecipient);handoverRepaint();return;}
  if(target.dataset.hovRemoveOpp){editor.opportunities.splice(Number(target.dataset.hovRemoveOpp),1);handoverRepaint();return;}
  if(target.dataset.hovExportId!==undefined||target.dataset.hovExport!==undefined){
   const params=new URLSearchParams();
   if(target.dataset.hovExportId)params.set("id",target.dataset.hovExportId);
   else{const f=handoverUi.historyFilter;if(f.from)params.set("from",f.from);if(f.to)params.set("to",f.to);if(f.teamId)params.set("teamId",f.teamId);if(f.aircraft)params.set("aircraft",f.aircraft);if(f.q)params.set("q",f.q);}
   window.open(`${API_BASE_URL}/handover/export.xlsx?${params}`);
   return;
  }
  if(target.dataset.hovDelete){
   const id=target.dataset.hovDelete;
   if(!confirm("确定删除该草稿？删除后不可恢复。"))return;
   try{await apiRequest(`/handover/${encodeURIComponent(id)}`,{method:"DELETE"});refreshHandoverView();if(handoverUi.editor?.id===id){handoverUi.editor=null;renderHandover();}}catch(error){alert(`删除失败：${error.message}`);}
   return;
  }
  if(target.dataset?.hovDispatch){
   const flightId=target.dataset.hovDispatch;
   try{
    await maintenanceService.load();
    if(!findMaintenanceFlight(flightId)){alert("该维修机会不在你的派工管理范围。");return;}
    await openMaintenanceDispatchDialog("flight",flightId);
    document.getElementById("maintenanceDispatchDialog")?.addEventListener("close",()=>refreshHandoverView(),{once:true});
   }catch(error){alert(`打开派工失败：${error.message}`);}
   return;
  }
  if(target.dataset?.hovRetryRefresh!==undefined){handoverUi.refreshError="";handoverRepaint();refreshHandoverView({fromDispatch:true});return;}
  if(target.dataset.hovBack!==undefined){handoverUi.view={mode:"list"};handoverUi.detail=null;renderHandover();return;}
  if(target.dataset.hovChanges!==undefined){handoverUi.changesOpen=target.dataset.hovChanges;handoverRepaint();return;}
  if(target.dataset.hovExpandDetail){handoverUi.changesOpen=handoverUi.changesOpen===`opp:${target.dataset.hovExpandDetail}`?"":`opp:${target.dataset.hovExpandDetail}`;handoverRepaint();return;}
 });
 handoverPanelElement.addEventListener("change",async event=>{
  const target=event.target;
  if(target.dataset?.hovFromTeam!==undefined){const editor=handoverUi.editor;if(!editor)return;editor.fromTeamId=target.value;editor.fromTeamName=target.selectedOptions[0]?.textContent||"";handoverRepaint();return;}
  if(target.dataset?.hovToTeam!==undefined){const editor=handoverUi.editor;if(!editor)return;editor.toTeamId=target.value;await handoverLoadRecipientOptions(editor.toTeamId);handoverRepaint();return;}
  if(target.dataset?.hovOppAircraft!==undefined){handoverUi.oppFilter.aircraft=target.value;handoverRepaint();return;}
  if(target.dataset?.hovOppKind!==undefined){handoverUi.oppFilter.kind=target.value;handoverRepaint();return;}
  if(target.dataset?.hovAddRecipient!==undefined){const editor=handoverUi.editor;if(!editor||!target.value)return;const option=editor.available.find(r=>r.userId===target.value);if(option&&!editor.recipients.some(r=>r.userId===option.userId))editor.recipients.push({userId:option.userId,user_name:option.name});handoverRepaint();return;}
  if(target.dataset?.hovFilterFrom!==undefined){handoverUi.historyFilter.from=target.value;refreshHandoverView();return;}
  if(target.dataset?.hovFilterTo!==undefined){handoverUi.historyFilter.to=target.value;refreshHandoverView();return;}
  if(target.dataset?.hovFilterTeam!==undefined){handoverUi.historyFilter.teamId=target.value;refreshHandoverView();return;}
  if(target.dataset?.hovFilterAircraft!==undefined){handoverUi.historyFilter.aircraft=target.value;refreshHandoverView();return;}
  if(target.dataset?.hovFilterQ!==undefined){handoverUi.historyFilter.q=target.value;refreshHandoverView();return;}
  if(target.dataset?.hovLeaderTeam){handoverUi.baselineLeaders[target.dataset.hovLeaderTeam]=target.value;return;}
 });
 handoverPanelElement.addEventListener("input",event=>{
  const target=event.target;
  if(target.dataset?.hovNote!==undefined){const editor=handoverUi.editor;if(editor?.opportunities[Number(target.dataset.hovNote)])editor.opportunities[Number(target.dataset.hovNote)].note=target.value;return;}
  if(target.dataset?.hovOther!==undefined){const editor=handoverUi.editor;if(editor)editor.otherItems=target.value;return;}
 });
}
async function showSubpage(subpage) {
  if (!canViewSubpage(subpage)) subpage = "infoListSubpage";
  state.activeSubpage = subpage;
  await renderAll({ force: true });
}

function openInfoFromHome(filter) {
  clearAllDeferredReclassify();
  state.activePage = canView("infoPage") ? "infoPage" : "homePage";
  state.activeSubpage = "infoListSubpage";
  state.statusFilter = filter || "全部";
  state.activeMonth = "全部";
  state.selectedCategories.clear();
  state.page = 1;
  const search = $("#searchInput");
  if (search) search.value = "";
  renderShell();
  renderRecords();
  window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
}

function resetRecordForm() {
  $("#entryForm").reset();
  setOriginalExpanded(false);
  $("#recipientTeamFilter").value = "";
  $("#entryId").value = "";
  state.recordFiles.length = 0;
  renderPending(state.recordFiles, $("#recordPending"));
  renderExistingRecordAttachments(null);
  setRecipientSelection(normalizePeople(state.infoPeople || []).map(person => person.id));
  renderEntryOptions();
  $("#entryDate").value = inputDateValue();
}

async function openRecordForm(record) {
  if(record){try{const data=await apiRequest(`/records/${encodeURIComponent(record.id)}`);record=enrichRecord(data.record);}catch(error){alert(error.message);return;}}
  resetRecordForm();
  $('#entryDialog').dataset.expectedUpdatedAt=record?.updatedAt || '';
  $("#entryTitleText").textContent = record ? "修改信息" : "发布信息";
  if (record) {
    $("#entryId").value = record.id;
    $("#entryDate").value = inputDateValue(record.date);
    $("#entryCategory").value = record.category;
    $("#entryTitle").value = record.title;
    $("#entryOriginal").value = record.original;
    $("#entryPriority").value = record.priority || "普通";
    const ids = new Set((record.recipients || []).map(person => person.id));
    setRecipientSelection(Array.from(ids));
    renderExistingRecordAttachments(record);
  }
  $("#entryDialog").showModal();
}

function resetFixedForm() {
  $("#fixedForm").reset();
  $("#fixedId").value = "";
  $("#fixedContent").innerHTML = "";
  state.fixedFiles.length = 0;
  renderPending(state.fixedFiles, $("#fixedPending"));
}

function openFixedForm(project) {
  resetFixedForm();
  $("#fixedDialogTitle").textContent = project ? "修改固化项目" : "新增固化项目";
  $("#fixedId").value = project?.id || "";
  $("#fixedAta").value = project?.ata || "00";
  $("#fixedTitle").value = project?.title || "";
  $("#fixedContent").innerHTML = sanitizeRichHtml(project?.contentHtml || "");
  $("#fixedReferences").value = project?.references || "";
  $("#fixedDialog").showModal();
}

function renderPending(files, container) {
  container.innerHTML = files.map((file, index) => `<div class="pending-file"><span class="pending-file-name">${escapeHtml(file.name)}</span><span>${Math.max(1, Math.round(file.size / 1024))} KB</span><button class="link-btn" type="button" data-remove-pending="${index}">移除</button></div>`).join("");
}

function setupDrop(zone, input, files, list) {
  const append=selected=>{
    const invalid=zone.id==='recordDrop'?selected.filter(file=>file.size>10*1024*1024):[];
    if(invalid.length)alert(`${invalid.map(file=>file.name).join('、')}：单个附件不能超过 10MiB（约10MB）`);
    files.push(...selected.filter(file=>!invalid.includes(file)));renderPending(files,list);
  };
  zone.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    append(Array.from(input.files || []));
    input.value = "";
    renderPending(files, list);
  });
  ["dragenter", "dragover"].forEach(type => zone.addEventListener(type, event => { event.preventDefault(); zone.classList.add("dragging"); }));
  ["dragleave", "drop"].forEach(type => zone.addEventListener(type, event => { event.preventDefault(); zone.classList.remove("dragging"); }));
  zone.addEventListener("drop", event => {
    append(Array.from(event.dataTransfer?.files || []));
    renderPending(files, list);
  });
  list.addEventListener("click", event => {
    const button = event.target.closest("[data-remove-pending]");
    if (!button) return;
    files.splice(Number(button.dataset.removePending), 1);
    renderPending(files, list);
  });
}

function readFileAsDataUrl(file) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

async function fileToAttachment(file, ownerType, ownerId) {
  return { name: file.name, type: file.type || "application/octet-stream", size: file.size, ownerType, ownerId, file };
}

async function attachmentsFrom(files, ownerType, ownerId) {
  return Promise.all(files.map(file => fileToAttachment(file, ownerType, ownerId)));
}

async function uploadFiles(ownerType, ownerId, files, onProgress = null) {
  if (!files.length) return [];
  if(ownerType==='record' && files.some(file=>file.size>10*1024*1024))throw new Error('单个附件不能超过 10MiB（约10MB），请移除超限附件后重试');
  const apiType = ownerType === "fixedProject" ? "fixed-projects" : "records";
  const uploaded = [];
  for (const [index, file] of files.entries()) {
    onProgress?.(`正在上传附件 ${index + 1}/${files.length}`);
    try {
      let presigned = null;
      try {
        presigned = await apiRequest(`/${apiType}/${encodeURIComponent(ownerId)}/attachments/presign`, {
          method: "POST",
          body: { name: file.name, type: file.type || "application/octet-stream", size: file.size }
        });
      } catch (error) {
        if (error.status !== 409) throw error;
      }
      if (presigned?.uploadUrl) {
        const put = await fetch(presigned.uploadUrl, {
          method: "PUT",
          headers: presigned.headers || { "Content-Type": file.type || "application/octet-stream" },
          body: file
        });
        if (!put.ok) throw new Error(`COS 上传失败（${put.status}）`);
        const completed = await apiRequest(`/${apiType}/${encodeURIComponent(ownerId)}/attachments/complete`, {
          method: "POST",
          body: {
            attachmentId: presigned.attachmentId,
            objectKey: presigned.objectKey,
            name: file.name,
            type: file.type || "application/octet-stream",
            size: file.size
          }
        });
        if (completed.attachment) uploaded.push(completed.attachment);
      } else {
        const form = new FormData();
        form.append("file", file, file.name);
        const data = await apiRequest(`/${apiType}/${encodeURIComponent(ownerId)}/attachments`, { method: "POST", body: form });
        uploaded.push(...(data.attachments || []));
      }
    } catch (error) {
      throw new Error(`${file.name}：${error.message}`);
    }
  }
  return uploaded;
}

function collectQueuedFiles(queue, input) {
  const files = Array.from(input?.files || []);
  if (files.length) {
    queue.push(...files);
    input.value = "";
  }
  return queue;
}

function allAttachmentOwners() {
  return [...state.records, ...state.fixedProjects];
}

function findAttachment(id, ownerType = "", ownerId = "") {
  const owners = ownerId ? allAttachmentOwners().filter(owner => owner.id === ownerId) : allAttachmentOwners();
  for (const owner of owners) {
    const file = (owner.attachments || []).find(item => item.id === id || item.attachmentId === id || item.name === id);
    if (file) return file;
  }
  return null;
}

async function attachmentSource(file, signal) {
  if (!file) return "";
  if (file.id || file.attachmentId) {
    const attachmentId = file.id || file.attachmentId;
    const access = await apiRequest(`/attachments/${encodeURIComponent(attachmentId)}/access`, { signal });
    return apiUrl(access.url || "");
  }
  return apiUrl(file.url || file.dataUrl || "");
}

async function attachmentBlob(file, sourceOverride = "", signal) {
  if (!file) return "";
  const source = sourceOverride || await attachmentSource(file);
  if (source && source.startsWith("data:")) {
    try {
      return await (await fetch(source, { signal })).blob();
    } catch {
      return null;
    }
  }
  if (source) {
    try {
      const targetOrigin = new URL(source, location.href).origin;
      const response = await fetch(source, { credentials: targetOrigin === location.origin ? "include" : "omit", signal });
      if (!response.ok) return null;
      return await response.blob();
    } catch {
      return null;
    }
  }
  return null;
}

function decodeAttachmentText(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {}
  try {
    return new TextDecoder("gb18030", { fatal: true }).decode(bytes);
  } catch {
    return "";
  }
}

function isImageAttachment(file, name = "") {
  return String(file?.type || "").startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name || file?.name || "");
}

function attachmentExt(file, name = "") {
  const target = String(name || file?.name || "").toLowerCase();
  return (target.match(/\.([a-z0-9]+)$/) || ["", ""])[1];
}

function isPdfAttachment(file, name = "") {
  return String(file?.type || "") === "application/pdf" || attachmentExt(file, name) === "pdf";
}

function isVideoAttachment(file, name = "") {
  return String(file?.type || "").startsWith("video/") || ["mp4", "mov", "webm", "m4v", "ogg"].includes(attachmentExt(file, name));
}

function isAudioAttachment(file, name = "") {
  return String(file?.type || "").startsWith("audio/") || ["mp3", "wav", "m4a", "aac", "oga", "ogg"].includes(attachmentExt(file, name));
}

function isTextAttachment(file, name = "") {
  return String(file?.type || "").startsWith("text/") || ["txt", "csv", "log", "md"].includes(attachmentExt(file, name));
}

function fileSizeText(size = 0) {
  if (!size) return "未知大小";
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.slice(index, index + chunkSize));
  }
  return btoa(binary);
}

function mimeFromPath(path = "") {
  const ext = path.toLowerCase().split(".").pop();
  return {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    bmp: "image/bmp",
    svg: "image/svg+xml"
  }[ext] || "application/octet-stream";
}

function downloadLink(src, file) {
  return src && src !== "#" ? `<p><a class="link-btn" href="${escapeHtml(attachmentDownloadUrl(file, src))}" download="${escapeHtml(file?.name || "附件")}">下载原文件</a></p>` : "";
}

function attachmentDownloadUrl(file, fallback = "") {
  const id = file?.id || file?.attachmentId;
  return id ? apiUrl(`/api/attachments/${encodeURIComponent(id)}?download=1`) : fallback || file?.dataUrl || file?.url || "";
}

let attachmentViewer;
const attachmentViewerReady = import('/attachment-viewer.mjs?v=20261012-3').then(({ AttachmentViewer }) => {
  attachmentViewer = new AttachmentViewer({ source: attachmentSource, preview: renderAttachmentPreview, download: attachmentDownloadUrl, escape: escapeHtml });
  return attachmentViewer;
});
attachmentViewerReady.catch(() => {});

function resetViewerDialog() {
  attachmentViewer?.close();
}

function closeDialog(dialog) {
  if (!dialog?.open) return;
  if (dialog.id === "maintenanceReleaseConfirmDialog" && state.maintenanceReleaseConfirmSubmitting) return;
  if (dialog.id === "viewerDialog") resetViewerDialog();
  if (dialog.id === "maintenanceDispatchDialog") state.maintenanceDispatchDraft = null;
  if (dialog.id === "maintenanceReviewDialog") state.maintenanceReviewDraft = null;
  if (dialog.id === "maintenanceArchiveDeleteDialog") state.maintenanceArchiveDeleteDraft = null;
  if (dialog.id === "maintenanceReleaseConfirmDialog") resetMaintenanceReleaseConfirmDialog();
  dialog.close();
}

function maintenanceDialogCloseBlocked(dialog) {
  if (!dialog?.hasAttribute('data-maintenance-light-dismiss')) return false;
  if (dialog.getAttribute('aria-busy') === 'true') return true;
  if (dialog.id === 'maintenanceTaskDialog') return dialog.savingNonroutine;
  if (dialog.id === 'maintenanceWorkReportDialog') {
    const draft = state.maintenanceWorkReportDraft;
    return draft?.busy && !draft.loadingStandard;
  }
  return false;
}

function maintenanceBackdropTarget(event) {
  const dialog = event.target;
  if (!dialog.matches?.('dialog[open][data-maintenance-light-dismiss]')) return null;
  const box = dialog.getBoundingClientRect();
  return event.clientX < box.left || event.clientX >= box.right || event.clientY < box.top || event.clientY >= box.bottom ? dialog : null;
}

let maintenanceBackdropPress = null;
function requestMaintenanceDialogClose(dialog) {
  if (maintenanceDialogCloseBlocked(dialog)) return;
  if (typeof dialog.requestClose === 'function') dialog.requestClose();
  else if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) closeDialog(dialog);
}

document.addEventListener('pointerdown', event => {
  maintenanceBackdropPress = event.isPrimary && event.button === 0 ? maintenanceBackdropTarget(event) : null;
}, true);
document.addEventListener('pointercancel', () => { maintenanceBackdropPress = null; }, true);
document.addEventListener('click', event => {
  const dialog = maintenanceBackdropPress;
  maintenanceBackdropPress = null;
  if (!dialog || !event.detail || maintenanceBackdropTarget(event) !== dialog) return;
  requestMaintenanceDialogClose(dialog);
}, true);
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.isComposing) return;
  const dialog = event.target.closest?.('dialog:modal') || [...document.querySelectorAll('dialog:modal')].at(-1);
  if (!dialog?.hasAttribute('data-maintenance-light-dismiss')) return;
  event.preventDefault();
  if (!event.repeat) requestMaintenanceDialogClose(dialog);
}, true);

function renderPreviewFallback(file, src, message = "该文件暂不支持页面内预览。") {
  return `<div class="preview-fallback"><strong>${escapeHtml(file?.name || "附件")}</strong><p>${escapeHtml(message)}</p><p>类型：${escapeHtml(file?.type || "未知")} · 大小：${escapeHtml(fileSizeText(file?.size || 0))}</p>${downloadLink(src, file)}</div>`;
}

function renderSheetPreview(rows) {
  const visibleRows = rows.slice(0, 200);
  const maxCols = Math.min(30, Math.max(1, ...visibleRows.map(row => row.length)));
  const htmlRows = visibleRows.map(row => `<tr>${Array.from({ length: maxCols }, (_, index) => `<td>${escapeHtml(row[index] ?? "")}</td>`).join("")}</tr>`).join("");
  const note = `<div class="status-line">简化预览，最多显示前200行、30列；完整格式请下载原文件。</div>`;
  return `<div class="preview-table-wrap"><table class="preview-table">${htmlRows}</table></div>${note}`;
}

function renderWorkbookPreview(sheets) {
  const safeSheets = sheets.length ? sheets : [{ name: "Sheet1", rows: [] }];
  const tabs = safeSheets.map((sheet, index) => `<button class="sheet-tab ${index === 0 ? "active" : ""}" type="button" data-sheet-tab="${index}">${escapeHtml(sheet.name || `Sheet${index + 1}`)}</button>`).join("");
  const panels = safeSheets.map((sheet, index) => `<div class="sheet-panel" data-sheet-panel="${index}" ${index === 0 ? "" : "hidden"}>${renderSheetPreview(sheet.rows || [])}</div>`).join("");
  return `<div class="sheet-preview"><div class="sheet-tabs">${tabs}</div>${panels}</div>`;
}

function xmlElements(node, localName) {
  return Array.from(node.getElementsByTagNameNS("*", localName));
}

function relsMap(xmlText) {
  if (!xmlText) return {};
  const xml = new DOMParser().parseFromString(xmlText, "application/xml");
  return xmlElements(xml, "Relationship").reduce((map, item) => {
    map[item.getAttribute("Id")] = item.getAttribute("Target") || "";
    return map;
  }, {});
}

function normalizeZipPath(path = "") {
  const parts = [];
  path.split("/").forEach(part => {
    if (!part || part === ".") return;
    if (part === "..") parts.pop();
    else parts.push(part);
  });
  return parts.join("/");
}

async function renderDocxPreview(blob, file, src) {
  const files = await readZipEntries(await blob.arrayBuffer()), decoder = new TextDecoder();
  const documentFile = files["word/document.xml"];
  if (!documentFile) throw new Error("未找到 Word 正文");
  const rels = relsMap(files["word/_rels/document.xml.rels"] ? decoder.decode(files["word/_rels/document.xml.rels"]) : "");
  const mediaHtml = rid => {
    const target = rels[rid];
    if (!target) return "";
    const path = normalizeZipPath(target.startsWith("/") ? target.slice(1) : `word/${target}`);
    const bytes = files[path];
    if (!bytes) return "";
    const mime = mimeFromPath(path);
    if (!mime.startsWith("image/")) return "";
    return `<img class="preview-doc-image" src="data:${mime};base64,${bytesToBase64(bytes)}" alt="Word 图片">`;
  };
  const xml = new DOMParser().parseFromString(decoder.decode(documentFile), "application/xml");
  const paragraphs = Array.from(xml.getElementsByTagName("w:p"));
  const html = paragraphs.map(paragraph => {
    const text = Array.from(paragraph.getElementsByTagName("w:t")).map(node => node.textContent || "").join("");
    const blips = Array.from(paragraph.getElementsByTagName("a:blip"));
    const images = blips.map(node => mediaHtml(node.getAttribute("r:embed") || node.getAttribute("r:link"))).filter(Boolean).join("");
    return (text.trim() || images) ? `<p>${escapeHtml(text)}</p>${images}` : "";
  }).filter(Boolean).join("");
  return `<div class="preview-doc"><div class="status-line">简化预览，完整格式请下载原文件。</div>${html || "<p>未识别到正文内容。</p>"}${downloadLink(src, file)}</div>`;
}

async function renderAttachmentPreview(file, src, signal) {
  const name = file?.name || "附件";
  const hasSource = !!src && src !== "#";
  if (isImageAttachment(file, name) && hasSource) return `<img class="image-fit-preview" src="${escapeHtml(src)}" alt="${escapeHtml(name)}">`;
  if (isVideoAttachment(file, name) && hasSource) return `<video src="${escapeHtml(src)}" controls></video>`;
  if (isAudioAttachment(file, name) && hasSource) return `<audio src="${escapeHtml(src)}" controls></audio>${downloadLink(src, file)}`;
  if (attachmentExt(file, name) === "doc") return renderPreviewFallback(file, src, "doc 格式暂不支持页面内预览，请下载或另存为 docx 后预览。");
  if (attachmentExt(file, name) === "xls") return renderPreviewFallback(file, src, "xls 格式暂不支持页面内预览，请下载或另存为 xlsx 后预览。");
  const blob = await attachmentBlob(file, src, signal);
  if (blob && isTextAttachment(file, name)) {
    const text = decodeAttachmentText(await blob.arrayBuffer());
    if (!text) return renderPreviewFallback(file, src, "无法识别附件文字编码，请下载原文件查看。");
    return `<pre class="preview-text">${escapeHtml(text)}</pre>`;
  }
  if (blob && attachmentExt(file, name) === "xlsx") {
    try {
      return renderWorkbookPreview(await parseXlsxWorkbook(blob));
    } catch (error) {
      return renderPreviewFallback(file, src, `Excel 预览失败：${error.message}`);
    }
  }
  if (blob && attachmentExt(file, name) === "docx") {
    try {
      return await renderDocxPreview(blob, file, src);
    } catch (error) {
      return renderPreviewFallback(file, src, `Word 预览失败：${error.message}`);
    }
  }
  return renderPreviewFallback(file, src);
}

function entryPayload(existing) {
  const selectedRecipients = selectedRecipientIds();
  const date = $("#entryDate").value || inputDateValue();
  return {
    date,
    category: $("#entryCategory").value,
    title: $("#entryTitle").value.trim(),
    original: $("#entryOriginal").value.trim(),
    publisher: existing?.publisher || state.user.name,
    allInScope: state.allRecipientsInScope,
    recipients: selectedRecipients.length ? normalizeRecipients(selectedRecipients) : [],
    deadline: calculateDeadline(date),
    priority: $("#entryPriority").value,
    pinned: false,
    remindEnabled: true,
    allowEdit: true,
    allowWithdraw: false,
    publisherId: existing?.publisherId || state.user.id,
    createdBy: existing?.createdBy || state.user.id,
    updatedBy: state.user.id,
    publishStatus: existing?.publishStatus || "已发布",
    attachments: existing?.attachments || []
  };
}

function feedbackRows(record) {
  return (record.recipients || []).map(person => {
    const receipt = state.receipts.find(item => item.recordId === record.id && item.userId === person.id);
    const status = receipt?.readAt ? (receipt.isOverdue ? "超期已读" : "已读") : (isPast(record.deadline) ? "已超期" : "未读");
    return { person, receipt, status };
  });
}

async function openFeedback(record) {
  try{
    const data=await apiRequest(`/records/${encodeURIComponent(record.id)}`);
    record.recipients=data.record.recipients;delete record.feedbackSummary;
    state.receipts=state.receipts.filter(r=>r.recordId!==record.id);state.receipts.push(...data.record.receipts);
  }catch(error){alert(error.message);return;}
  $("#feedbackTitle").textContent = `反馈明细：${record.title}`;
  const rows = feedbackRows(record);
  const statusOptions = ["未读", "已读", "已超期", "超期已读"];
  if (hasRbac("info.receipt.manage") && record.publishStatus !== "作废") {
    $("#feedbackBody").innerHTML = `<div class="feedback-tools"><button class="btn secondary" type="button" data-feedback-select-all>全选</button><button class="btn secondary" type="button" data-feedback-clear>取消选择</button><select id="feedbackBulkStatus">${statusOptions.map(status => `<option>${status}</option>`).join("")}</select><button class="btn" type="button" data-feedback-bulk>批量修改</button></div><div class="feedback-table feedback-admin"><div class="feedback-row head"><span>选择</span><span>姓名</span><span>部门/班组</span><span>状态</span><span>阅读时间</span><span>提醒</span></div>${rows.map(row => `<div class="feedback-row"><span><input type="checkbox" data-feedback-user="${escapeHtml(row.person.id)}"></span><span>${escapeHtml(row.person.name)}</span><span>${escapeHtml(row.person.department)} / ${escapeHtml(row.person.team)}</span><span><select data-feedback-status="${escapeHtml(row.person.id)}">${statusOptions.map(status => `<option value="${status}" ${status === row.status ? "selected" : ""}>${status}</option>`).join("")}</select></span><span>${escapeHtml(row.receipt?.readAt ? formatDisplayDate(row.receipt.readAt) : "-")}</span><span>${escapeHtml(row.receipt?.remindCount || 0)}</span></div>`).join("")}</div>`;
  } else {
    $("#feedbackBody").innerHTML = `<div class="feedback-table"><div class="feedback-row head"><span>姓名</span><span>部门/班组</span><span>状态</span><span>阅读时间</span><span>提醒</span></div>${rows.map(row => `<div class="feedback-row"><span>${escapeHtml(row.person.name)}</span><span>${escapeHtml(row.person.department)} / ${escapeHtml(row.person.team)}</span><span>${escapeHtml(row.status)}</span><span>${escapeHtml(row.receipt?.readAt ? formatDisplayDate(row.receipt.readAt) : "-")}</span><span>${escapeHtml(row.receipt?.remindCount || 0)}</span></div>`).join("")}</div>`;
  }
  const dialog = $("#feedbackDialog");
  dialog.dataset.recordId = record.id;
  if (!dialog.open) dialog.showModal();
}

async function exportFeedback(record) {
  try{const data=await apiRequest(`/records/${encodeURIComponent(record.id)}`);record=enrichRecord(data.record);state.receipts=state.receipts.filter(r=>r.recordId!==record.id);state.receipts.push(...data.record.receipts);}catch(error){alert(error.message);return;}
  const lines = ["姓名,部门,班组,状态,阅读时间,提醒次数"].concat(feedbackRows(record).map(row => [row.person.name, row.person.department, row.person.team, row.status, row.receipt?.readAt || "", row.receipt?.remindCount || 0].map(value => `"${String(value).replace(/"/g, '""')}"`).join(",")));
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${record.title}-反馈记录.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function statsOptions() {
  return { search: state.statsSearch, team: state.statsTeam, startDate: state.statsStartDate, endDate: state.statsEndDate };
}

function statsFilterText(options = statsOptions()) {
  const dates = options.startDate || options.endDate ? `${options.startDate || "最早"} 至 ${options.endDate || "最新"}` : "全部日期";
  const team = options.team && options.team !== "全部" ? `班组：${options.team}` : "全部班组";
  const search = options.search ? `搜索：${options.search}` : "全部人员";
  return `${dates} · ${team} · ${search}`;
}

function exportStatsCsv() {
  const csv = statsService.exportStatsCsv(state.records, state.receipts, statsOptions());
  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `信息阅读统计-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function exportStatsExcel() {
  const tables = statsService.exportTables(state.records, state.receipts, statsOptions());
  const blob = buildXlsxWorkbook(tables);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `信息阅读统计-${new Date().toISOString().slice(0, 10)}.xlsx`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function xmlEscape(value) {
  return String(value ?? "").replace(/[<>&'"]/g, char => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[char]));
}

function columnName(index) {
  let name = "";
  let number = index + 1;
  while (number > 0) {
    const mod = (number - 1) % 26;
    name = String.fromCharCode(65 + mod) + name;
    number = Math.floor((number - mod) / 26);
  }
  return name;
}

function worksheetXml(rows) {
  const sheetData = rows.map((row, rowIndex) => {
    const cells = row.map((value, colIndex) => {
      const ref = `${columnName(colIndex)}${rowIndex + 1}`;
      if (typeof value === "number" && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(value)}</t></is></c>`;
    }).join("");
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><sheetData>${sheetData}</sheetData></worksheet>`;
}

function workbookXml(tables) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${tables.map((table, index) => `<sheet name="${xmlEscape(table.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("")}</sheets></workbook>`;
}

function workbookRelsXml(tables) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tables.map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join("")}</Relationships>`;
}

function contentTypesXml(tables) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${tables.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`;
}

function rootRelsXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
}

function crc32(bytes) {
  const table = crc32.table || (crc32.table = Array.from({ length: 256 }, (_, index) => {
    let crc = index;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    return crc >>> 0;
  }));
  let crc = 0xffffffff;
  bytes.forEach(byte => { crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8); });
  return (crc ^ 0xffffffff) >>> 0;
}

function writeUint16(target, offset, value) {
  target[offset] = value & 0xff;
  target[offset + 1] = (value >>> 8) & 0xff;
}

function writeUint32(target, offset, value) {
  target[offset] = value & 0xff;
  target[offset + 1] = (value >>> 8) & 0xff;
  target[offset + 2] = (value >>> 16) & 0xff;
  target[offset + 3] = (value >>> 24) & 0xff;
}

function concatBytes(parts) {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  parts.forEach(part => {
    output.set(part, offset);
    offset += part.length;
  });
  return output;
}

function zipStore(files) {
  const encoder = new TextEncoder();
  const locals = [], centrals = [];
  let offset = 0;
  files.forEach(file => {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.content);
    const crc = crc32(data);
    const local = new Uint8Array(30 + name.length + data.length);
    writeUint32(local, 0, 0x04034b50);
    writeUint16(local, 4, 20);
    writeUint16(local, 6, 0);
    writeUint16(local, 8, 0);
    writeUint16(local, 10, 0);
    writeUint16(local, 12, 0);
    writeUint32(local, 14, crc);
    writeUint32(local, 18, data.length);
    writeUint32(local, 22, data.length);
    writeUint16(local, 26, name.length);
    writeUint16(local, 28, 0);
    local.set(name, 30);
    local.set(data, 30 + name.length);
    locals.push(local);
    const central = new Uint8Array(46 + name.length);
    writeUint32(central, 0, 0x02014b50);
    writeUint16(central, 4, 20);
    writeUint16(central, 6, 20);
    writeUint16(central, 8, 0);
    writeUint16(central, 10, 0);
    writeUint16(central, 12, 0);
    writeUint16(central, 14, 0);
    writeUint32(central, 16, crc);
    writeUint32(central, 20, data.length);
    writeUint32(central, 24, data.length);
    writeUint16(central, 28, name.length);
    writeUint16(central, 30, 0);
    writeUint16(central, 32, 0);
    writeUint16(central, 34, 0);
    writeUint16(central, 36, 0);
    writeUint32(central, 38, 0);
    writeUint32(central, 42, offset);
    central.set(name, 46);
    centrals.push(central);
    offset += local.length;
  });
  const centralStart = offset;
  const centralBytes = concatBytes(centrals);
  const end = new Uint8Array(22);
  writeUint32(end, 0, 0x06054b50);
  writeUint16(end, 8, files.length);
  writeUint16(end, 10, files.length);
  writeUint32(end, 12, centralBytes.length);
  writeUint32(end, 16, centralStart);
  writeUint16(end, 20, 0);
  return concatBytes([...locals, centralBytes, end]);
}

function buildXlsxWorkbook(tables) {
  const files = [
    { name: "[Content_Types].xml", content: contentTypesXml(tables) },
    { name: "_rels/.rels", content: rootRelsXml() },
    { name: "xl/workbook.xml", content: workbookXml(tables) },
    { name: "xl/_rels/workbook.xml.rels", content: workbookRelsXml(tables) },
    ...tables.map((table, index) => ({ name: `xl/worksheets/sheet${index + 1}.xml`, content: worksheetXml(table.rows) }))
  ];
  return new Blob([zipStore(files)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

function printFixed(project) {
  $("#printArea").innerHTML = `<h1>ATA ${escapeHtml(project.ata)} ${escapeHtml(project.title)}</h1><div class="rich-view">${sanitizeRichHtml(project.contentHtml || "")}</div>${project.references ? `<h2>参考资料</h2><div class="references">${escapeHtml(project.references)}</div>` : ""}${project.attachments?.length ? `<h2>附件</h2><ul>${project.attachments.map(file => `<li>${escapeHtml(file.name)}</li>`).join("")}</ul>` : ""}`;
  $("#printArea").hidden = false;
  window.print();
  $("#printArea").hidden = true;
}

async function saveSettingsFromForm() {
  const categories = $("#settingsCategories").value.split(/\n+/).map(item => item.trim()).filter(Boolean);
  state.settings = await settingsService.save({ ...state.settings, categories, overdueDays: Number($("#settingsOverdueDays").value) || 3, reminderDays: Number($("#settingsReminderDays").value) || 1 });
  alert("设置已保存。人员信息由登录用户管理自动同步。");
  await renderAll();
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index], next = text[index + 1];
    if (quoted) {
      if (char === '"' && next === '"') { cell += '"'; index++; }
      else if (char === '"') quoted = false;
      else cell += char;
      continue;
    }
    if (char === '"') { quoted = true; continue; }
    if (char === ",") { row.push(cell); cell = ""; continue; }
    if (char === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; continue; }
    if (char !== "\r") cell += char;
  }
  row.push(cell);
  if (row.some(value => String(value).trim())) rows.push(row);
  return rows;
}

function normalizeHeader(value) {
  return String(value || "").trim().replace(/\s+/g, "");
}

function excelSerialToDate(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 20000 || number > 80000) return "";
  const utc = Math.round((number - 25569) * 86400 * 1000);
  const date = new Date(utc);
  const pad = item => String(item).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function normalizeBatchDate(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const serialDate = excelSerialToDate(raw);
  if (serialDate) return serialDate;
  const parsed = parseDate(raw);
  return parsed ? formatDisplayDateOnly(parsed) : raw;
}

function batchRowsFromRows(rows) {
  const filtered = rows.map(row => row.map(cell => String(cell ?? "").trim())).filter(row => row.some(Boolean));
  if (!filtered.length) return { rows: [], skipped: 0 };
  const headers = filtered[0].map(normalizeHeader);
  const indexOf = names => headers.findIndex(header => names.includes(header));
  const dateIndex = indexOf(["日期", "时间", "发布时间"]);
  const categoryIndex = indexOf(["类别", "分类"]);
  const titleIndex = indexOf(["标题", "题目"]);
  const originalIndex = indexOf(["原文", "内容", "正文"]);
  const publisherIndex = indexOf(["发布者", "发布人"]);
  const hasHeader = [dateIndex, categoryIndex, titleIndex, originalIndex].every(index => index >= 0);
  const dataRows = hasHeader ? filtered.slice(1) : filtered;
  let skipped = 0;
  const parsedRows = dataRows.map(row => {
    const draft = hasHeader ? {
      date: row[dateIndex],
      category: row[categoryIndex],
      title: row[titleIndex],
      original: row[originalIndex],
      publisher: publisherIndex >= 0 ? row[publisherIndex] : ""
    } : {
      date: row[0],
      category: row[1],
      title: row[2],
      original: row[3],
      publisher: row[4]
    };
    const item = {
      date: normalizeBatchDate(draft.date),
      category: String(draft.category || "").trim(),
      title: String(draft.title || "").trim(),
      original: String(draft.original || "").trim(),
      publisher: String(draft.publisher || "").trim() || state.user.name
    };
    if (!item.date || !item.category || !item.title || !item.original) {
      skipped++;
      return null;
    }
    return item;
  }).filter(Boolean);
  return { rows: parsedRows, skipped };
}

async function batchRowsFromFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls") && !name.endsWith(".xlsx")) throw new Error("xls 格式请先另存为 xlsx 或 CSV");
  if (name.endsWith(".xlsx")) return batchRowsFromRows(await parseXlsx(file));
  return batchRowsFromRows(parseCsv(await file.text()));
}

function maintenanceFlightNumberError(item) {
  const kind = item.workKind || "航后";
  if (["航前", "三方航前"].includes(kind) && !item.departureFlightNo) return "航前请填写出港航班号";
  if (["航后", "三方航后"].includes(kind) && !item.flightNo) return "航后进港航班号无效，请填写进港航班号";
  if (["短停", "三方短停", "航后/航前"].includes(kind) && !item.flightNo && !item.departureFlightNo) return "进港或出港航班号至少填写一个";
  return "";
}

function maintenanceRowsFromRows(rows) {
  const originalRows = rows.map((row,index)=>({rowNumber:row.sourceRowNumber||index+1,cells:row.map(cell => String(cell ?? "").trim())})).filter(item=>item.cells.some(Boolean));
  const filtered=originalRows.map(item=>item.cells);
  if (!filtered.length) return { rows: [], skipped: 0 };
  const headers = filtered[0].map(normalizeHeader);
  const indexOf = names => headers.findIndex(header => names.includes(header));
  const map = {
    date: indexOf(["日期", "航班日期", "计划日期"]),
    flightNo: indexOf(["航班号", "进港航班号"]),
    departureFlightNo: indexOf(["出港航班号"]),
    aircraftNo: indexOf(["机号"]),
    aircraftType: indexOf(["机型"]),
    stand: indexOf(["机位"]),
    locationName: indexOf(["作业地点", "作业地点（青岛可以不填）", "作业地点(青岛可以不填)"]),
    plannedArrival: indexOf(["计划落地时间", "落地时间"]),
    plannedDeparture: indexOf(["计划起飞时间", "起飞时间"]),
    workKind: indexOf(["维修机会", "工作类型", "工作种类"]),
    cardNo: indexOf(["工卡编号", "工卡号"]),
    cardName: indexOf(["工卡名称", "工作标题"]),
    standardHours: indexOf(["标准工时"]),
    status: indexOf(["状态"]),
    remark: indexOf(["备注"])
  };
  const hasHeader = map.date >= 0 || map.flightNo >= 0 || map.departureFlightNo >= 0 || map.cardName >= 0;
  const missingHeaders = [["date", "日期"], ["aircraftNo", "机号"]]
    .filter(([key]) => map[key] < 0).map(([, label]) => label);
  if (map.flightNo < 0 && map.departureFlightNo < 0) missingHeaders.push("航班号（进港或出港）");
  if (hasHeader && missingHeaders.length) {
    throw new Error(`航班计划缺少列：${missingHeaders.join("、")}。请核对表头，未导入任何数据。`);
  }
  if (!hasHeader && !maintenanceImportDate(filtered[0][0])) {
    throw new Error("未识别到航班计划表头或有效日期。请使用包含日期、航班号、机号的导入格式，不能按固定列顺序导入此文件。");
  }
  let skipped = 0;
  const errors=[];
  const sourceRows = hasHeader ? filtered.slice(1) : filtered;
  const parsed = sourceRows.map((row, index) => {
    const item = hasHeader ? Object.fromEntries(Object.entries(map).map(([key, index]) => [key, index >= 0 ? row[index] : ""])) : {
      date: row[0], flightNo: row[1], aircraftNo: row[2], aircraftType: row[3], stand: row[4],
      plannedArrival: row[5], plannedDeparture: row[6], workKind: row[7], cardNo: row[8],
      cardName: row[9], standardHours: row[10], status: row[11], remark: row[12], departureFlightNo: row[13], locationName: row[14] || ""
    };
    const date = maintenanceImportDate(item.date) || String(item.date || '');
    const rowNumber=originalRows[index+(hasHeader?1:0)].rowNumber;
    const invalid=!maintenanceImportDate(item.date)||!item.aircraftNo?'日期或机号无效':maintenanceFlightNumberError(item);
    if(invalid)errors.push({rowNumber,detail:invalid});
    const providedFlightFields=Object.keys(item).filter(field=>hasHeader?map[field]>=0:item[field]!==undefined);
    return { ...item, providedFlightFields, rowNumber, date, standardHours: Number(item.standardHours || 0) || 0 };
  }).filter(Boolean);
  return { rows: parsed, skipped, errors };
}

function maintenanceImportDate(value) {
  const raw = excelSerialToDate(value) || String(value || "").trim();
  const match = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (!match) return "";
  const date = `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : "";
}

async function maintenanceRowsFromFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls") && !name.endsWith(".xlsx")) throw new Error("xls 格式请先另存为 xlsx 或 CSV");
  if (name.endsWith(".xlsx")) return maintenanceRowsFromRows(await parseXlsx(file));
  return maintenanceRowsFromRows(parseCsv(await file.text()));
}

function maintenanceSubtaskRowsFromRows(rows) {
  const filtered = rows.map((row,index) => ({row:row.map(cell => String(cell ?? "").trim()),rowNumber:row.sourceRowNumber || index+1})).filter(({row}) => row.some(Boolean));
  if (!filtered.length) return { rows: [], skipped: 0 };
  const headers = filtered[0].row.map(normalizeHeader);
  const indexOf = names => headers.findIndex(header => names.includes(header));
  const map = {
    date: indexOf(["日期", "航班日期", "计划日期"]),
    flightNo: indexOf(["进港航班号", "航班号"]),
    departureFlightNo: indexOf(["出港航班号"]),
    aircraftNo: indexOf(["机号"]),
    workKind: indexOf(["维修机会", "工作类型", "工作种类"]),
    locationName: indexOf(["作业地点", "作业地点（不输入默认为青岛）", "作业地点(不输入默认为青岛)"]),
    chapter: indexOf(["章节", "工卡编号", "工卡号"]),
    title: indexOf(["工作标题", "工卡名称", "标题"]),
    category: indexOf(["非例行类别", "工作类别", "类别"]),
    standardHours: indexOf(["标准工时"]),
    reportExplanation: indexOf(["工作描述", "工作内容及范围", "工作范围", "报工说明", "内容"]),
    priority: indexOf(["优先级"]),
    remark: indexOf(["备注"])
  };
  const required = [
    ["date", "日期"], ["aircraftNo", "机号"], ["workKind", "维修机会"],
    ["chapter", "章节"], ["title", "工作标题"], ["category", "非例行类别"]
  ];
  const missing = required.filter(([key]) => map[key] < 0).map(([, label]) => label);
  if (missing.length) throw new Error(`附加工作表缺少列：${missing.join("、")}。请核对表头，未导入任何数据。`);
  const parsed = filtered.slice(1).map(({row,rowNumber}) => {
    const item = Object.fromEntries(Object.entries(map).map(([key, column]) => [key, column >= 0 ? row[column] : ""]));
    const date = maintenanceImportDate(item.date);
    return { ...item, date:date || item.date, standardHours: Number(item.standardHours),rowNumber };
  });
  return { rows: parsed, skipped: 0 };
}

async function maintenanceSubtaskRowsFromFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls") && !name.endsWith(".xlsx")) throw new Error("xls 格式请先另存为 xlsx 或 CSV");
  if (name.endsWith(".xlsx")) return maintenanceSubtaskRowsFromRows(await parseXlsx(file));
  return maintenanceSubtaskRowsFromRows(parseCsv(await file.text()));
}

function maintenanceDispatchRowsFromRows(rows) {
  const headers = (rows[0] || []).map(normalizeHeader);
  const aliases = {date:['日期','航班日期'],flightNo:['航班号','进港航班号/出港航班号','航班号（进港/出港）'],workKind:['维修机会','维修机会类型'],releaseNames:['放行人员','放行人员（只能填一个人）'],mechanicNames:['维修人员','维修人员（xxx,xxx,xxx）'],releaseNumbers:['放行工号','放行工号（选填）'],mechanicNumbers:['维修工号','维修工号（选填）']};
  const columns = Object.fromEntries(Object.entries(aliases).map(([key,names])=>[key,headers.findIndex(h=>names.includes(h))]));
  const missing = ['date','flightNo','workKind','releaseNames','mechanicNames'].filter(key=>columns[key]<0);
  if (missing.length) throw new Error('请使用含日期、航班号、维修机会、放行人员、维修人员列的派工模板');
  return {rows:rows.slice(1).map((row,index)=>({row,index})).filter(({row})=>row.some(cell=>String(cell??'').trim())).map(({row,index})=>({...Object.fromEntries(Object.entries(columns).map(([key,col])=>[key,col<0?'':String(row[col]??'').trim()])),date:maintenanceImportDate(row[columns.date]) || String(row[columns.date]??''),rowNumber:row.sourceRowNumber || index+2})),skipped:0};
}

let maintenanceImportSession = null;
let maintenanceImportWorkbenchModule = null;
async function configureMaintenanceImportWorkbench(session) {
  session.capabilitiesPending = true;
  session.capabilitiesError = false;
  $('#maintenanceImportCheck').disabled = true;
  try {
    const capabilities = await apiRequest('/maintenance/import-capabilities');
    if (maintenanceImportSession !== session) return;
    if (['shadow','draft'].includes(capabilities.mode)) {
      maintenanceImportWorkbenchModule ||= await import('/maintenance-import-workbench.mjs');
      if (maintenanceImportSession !== session) return;
      session.workbench = maintenanceImportWorkbenchModule.createMaintenanceImportWorkbench({
        root: $('#maintenanceImportPreview'), api: apiRequest, escapeHtml, mode: capabilities.mode,
        fileLimitBytes: capabilities.fileLimitBytes,
        storageKey: `maintenance-import-batch:${state.user.id}`,
        download: maintenanceImportDownload, refresh: refreshMaintenance,
        onData: data => { session.rows = data.results; session.results = data.results; session.valid = true; },
        setBusy: busy => { session.busy = busy; $('#maintenanceUnifiedImportDialog').querySelectorAll('button,input,select,textarea').forEach(control => { control.disabled = busy; }); }
      });
    }
    maintenanceImportHelp();
  } catch (error) {
    if (maintenanceImportSession !== session) return;
    if (error.status === 404) {maintenanceImportHelp();return;}
    session.capabilitiesError = true;
    $('#maintenanceImportProgress').textContent = `导入配置加载失败：${error.message}。点击检查预览重试。`;
  } finally {
    session.capabilitiesPending = false;
    if (maintenanceImportSession === session) $('#maintenanceImportCheck').disabled = false;
  }
}

function maintenanceImportDownload(rows,name,xlsx=false) {
  const blob = xlsx ? buildXlsxWorkbook([{name:'导入模板',rows}]) : new Blob(['\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function openMaintenanceImportDialog() {
  if (!$('#maintenanceUnifiedImportDialog')) {
    document.body.insertAdjacentHTML('beforeend','<dialog id="maintenanceUnifiedImportDialog" class="maintenance-unified-import"><div class="dialog-body"><div class="dialog-head"><h2>导入</h2><button type="button" class="icon-btn" data-close="maintenanceUnifiedImportDialog">×</button></div><div class="form-grid"><label>导入类型<select id="maintenanceImportType"></select></label><label>文件<input id="maintenanceUnifiedImportFile" type="file" accept=".xlsx,.csv"></label></div><p id="maintenanceImportHelp"></p><div class="actions"><button type="button" class="btn secondary" id="maintenanceImportTemplate">下载 Excel 模板</button><button type="button" class="btn secondary" id="maintenanceImportErrors">下载结果</button></div><p id="maintenanceImportProgress" role="status" aria-live="polite"></p><div id="maintenanceImportPreview"></div><div class="form-actions"><button type="button" class="btn secondary" id="maintenanceImportCheck">检查预览</button><button type="button" class="btn" id="maintenanceImportConfirm" disabled>确认导入</button></div></div></dialog>');
    const dialog=$('#maintenanceUnifiedImportDialog');
    dialog.addEventListener('close',()=>flushMaintenancePendingRefresh());
    dialog.addEventListener('cancel',event=>{if(maintenanceImportSession?.busy)event.preventDefault();});
    const invalidate=()=>{maintenanceImportSession.workbench?.reset();maintenanceImportSession.rows=null;maintenanceImportSession.results=null;maintenanceImportSession.summary=null;maintenanceImportSession.valid=false;maintenanceImportSession.done=false;maintenanceImportSession.requestId=`import_${Date.now()}_${Math.random().toString(36).slice(2)}`;$('#maintenanceImportConfirm').disabled=true;$('#maintenanceImportPreview').textContent='';$('#maintenanceImportProgress').textContent='选择文件 → 检查预览 → 确认导入 → 查看结果';};
    $('#maintenanceImportType').addEventListener('change',()=>{if(maintenanceImportSession.rows && !confirm('切换类型将清除已校验结果，是否继续？')){$('#maintenanceImportType').value=maintenanceImportSession.type;return;}maintenanceImportSession.type=$('#maintenanceImportType').value;$('#maintenanceUnifiedImportFile').value='';invalidate();maintenanceImportHelp();});
    $('#maintenanceUnifiedImportFile').addEventListener('change',()=>{invalidate();maintenanceImportHelp();});
    $('#maintenanceImportTemplate').addEventListener('click',()=>{
      const type=$('#maintenanceImportType').value;
      if(type==='flights') {const a=document.createElement('a');a.href='/templates/flight-plan.xlsx';a.download='航班计划导入模板.xlsx';a.click();return;}
      if(type==='dispatch') {const a=document.createElement('a');a.href='/templates/routine-dispatch.xlsx';a.download='例行派工导入模板.xlsx';a.click();return;}
      if(type==='subtasks') {const a=document.createElement('a');a.href='/templates/additional-work.xlsx';a.download='附加工作导入模板.xlsx';a.click();return;}
      const rows=type==='dispatch' ? [['日期','航班号','维修机会','放行人员','维修人员','放行工号','维修工号'],['2026-10-09','MU1234/MU5678','短停','张三','李四,王五','','']] : type==='flights' ? [['日期','进港航班号','出港航班号','机号','机型','维修机会','作业地点']] : [['日期','进港航班号','出港航班号','机号','维修机会','章节','工作标题','非例行类别','标准工时']];
      maintenanceImportDownload(rows,`${type==='dispatch'?'例行派工':type==='flights'?'航班计划':'附加工作'}导入模板.xlsx`,true);
    });
    $('#maintenanceImportErrors').addEventListener('click',()=>{if(maintenanceImportSession.type==='subtasks' && maintenanceImportSession.workbench){maintenanceImportSession.workbench.exportResults();return;}maintenanceImportDownload([['行号','结果','说明'],...(maintenanceImportSession.results||[]).map(r=>[r.rowNumber,r.ok?'成功/通过':'失败',r.error||''])],'导入结果.csv');});
    $('#maintenanceImportCheck').addEventListener('click',()=>runMaintenanceImport(false));
    $('#maintenanceImportConfirm').addEventListener('click',()=>runMaintenanceImport(true));
  }
  const options=[];
  if(hasRbac('maintenance.opportunity.import'))options.push(['flights','航班计划'],['subtasks','附加工作']);
  if(hasRbac('maintenance.assignment.manage') && hasRbac('maintenance.dispatch.view'))options.push(['dispatch','例行派工']);
  if(!options.length)return;
  $('#maintenanceImportType').innerHTML=options.map(([value,label])=>`<option value="${value}">${label}</option>`).join('');
  state.maintenanceImportNotice='';
  maintenanceImportSession?.workbench?.dispose();
  maintenanceImportSession={type:options[0][0],rows:null,results:null,busy:false,done:false,valid:false,requestId:`import_${Date.now()}_${Math.random().toString(36).slice(2)}`};
  $('#maintenanceUnifiedImportFile').value='';$('#maintenanceImportPreview').textContent='';$('#maintenanceImportProgress').textContent='选择文件 → 检查预览 → 确认导入 → 查看结果';$('#maintenanceImportConfirm').textContent='确认导入';$('#maintenanceImportConfirm').disabled=true;
  maintenanceImportHelp();$('#maintenanceUnifiedImportDialog').showModal();
  if(hasRbac('maintenance.opportunity.import'))configureMaintenanceImportWorkbench(maintenanceImportSession);
}
function maintenanceImportHelp() {
  if(maintenanceImportSession?.type==='subtasks' && maintenanceImportSession.workbench){$('#maintenanceImportHelp').textContent=maintenanceImportSession.workbench.help;maintenanceImportSession.workbench.activate();return;}
  $('#maintenanceImportHelp').textContent=$('#maintenanceImportType').value==='dispatch' ? '仅导入未派工机会；放行必填一人，维修人员用逗号分隔。短停：进港/出港；航前：出港或/出港；航后：进港或/进港。放行与维修人员分别分工，成功条目保留，失败条目不修改。' : $('#maintenanceImportType').value==='subtasks' ? '新版模板在维修机会后增加作业地点列，未提供地点时默认按青岛匹配；左右地点筛选不会改变导入地点。章节每条必填。同一维修机会按章节、工作标题、非例行类别识别重复项目，重复上传不再次新增；工时不同时报错。检查不写入数据，确认时整批校验，不覆盖已有任务。' : '本类型独立处理，不清除已有派工。检查预览不写入数据，确认时再次校验。';
}
async function runMaintenanceImport(commit) {
  const session=maintenanceImportSession;if(session.busy || session.done || session.capabilitiesPending)return;
  if(session.capabilitiesError){await configureMaintenanceImportWorkbench(session);if(session.capabilitiesError)return;}
  if(session.type==='subtasks' && session.workbench)return session.workbench.run(commit);
  session.busy=true;
  const controls=[...$('#maintenanceUnifiedImportDialog').querySelectorAll('button,input,select')];controls.forEach(el=>el.disabled=true);
  try {
    if(!commit) {
      const file=$('#maintenanceUnifiedImportFile').files?.[0];if(!file)throw new Error('请先选择文件');
      if(file.size>10*1024*1024)throw new Error('文件不能超过10MB');
      if(!/\.(xlsx|csv)$/i.test(file.name))throw new Error('请使用 xlsx 或 CSV 文件');
      const parsed=session.type==='dispatch' ? maintenanceDispatchRowsFromRows(file.name.toLowerCase().endsWith('.xlsx')?await parseXlsx(file):parseCsv(await file.text())) : session.type==='flights'?await maintenanceRowsFromFile(file):await maintenanceSubtaskRowsFromFile(file);
      if(!parsed.rows.length)throw new Error('未识别到记录');
      session.rows=parsed.rows;
    }
    $('#maintenanceImportProgress').textContent=commit?'正在导入，请勿关闭或重复提交…':'正在校验…';
    const endpoint=session.type==='dispatch'?`dispatch-import/${commit?'commit':'preview'}`:session.type==='flights'?'flights/import':'subtasks/import';
    const data=await apiRequest(`/maintenance/${endpoint}`,{method:'POST',body:{rows:session.rows,validateOnly:!commit,requestId:session.requestId,...(commit&&session.type==="flights"?{previewToken:session.flightPreviewToken}:{})}});
    if(session.type==='dispatch') {
      session.results=data.results;
      if(!commit)session.rows=session.rows.map((row,index)=>({...row,matchedFlightId:data.results[index].flightId,expectedUpdatedAt:data.results[index].expectedUpdatedAt}));
      $('#maintenanceImportPreview').innerHTML=maintenanceDispatchImportFeedback(session.rows.length,data,commit);
      $('#maintenanceImportProgress').textContent=commit ? data.failed ? `${data.success}条已保存，${data.failed}条失败且保持原有数据。修改后只需重传失败项。` : `导入成功${data.success}条，匹配${data.success}条。` : data.failed ? data.success ? '存在异常，请按表格行号修改；可以确认导入通过项。' : '全部校验失败，请修改对应表格行后重新检查。' : '全部匹配，可以确认导入。';
      $('#maintenanceImportConfirm').textContent=`导入校验通过的 ${data.success} 条`;
    } else if(session.type==='flights') {
      session.valid=!!data.valid || commit;
      session.summary=data.summary;
      if(!commit)session.flightPreviewToken=data.previewToken;
      session.results=(data.errors||[]).map(item=>({...item,ok:false,error:item.detail}));
      $('#maintenanceImportPreview').innerHTML=maintenanceFlightImportFeedback(data.summary,data.errors||[],commit,data.changes);
      $('#maintenanceImportProgress').textContent=commit?'导入成功':data.valid?'全部通过，可以确认导入。':'存在异常，请修改对应表格行后重新检查。';
      $('#maintenanceImportConfirm').textContent='确认导入';
    } else {
      session.valid=!!data.valid || commit;session.summary=data.summary;
      session.results=(data.errors||[]).map(item=>({...item,ok:false,error:item.detail}));
      $('#maintenanceImportPreview').innerHTML=maintenanceSubtaskImportFeedback(data.summary,data.errors||[],commit);
      $('#maintenanceImportProgress').textContent=commit?'导入成功':data.valid?'全部匹配，可以确认导入。':'存在异常，请修改对应表格行后重新检查；本批次不会部分导入。';
      $('#maintenanceImportConfirm').textContent='确认导入';
    }
    if(commit){session.done=true;
      if(session.type==='flights') {state.maintenanceImportNotice=`航班计划导入成功。${maintenanceFlightImportSummary(data.summary,true)}`;closeDialog($('#maintenanceUnifiedImportDialog'));}
      if(session.type==='dispatch' && !data.failed) {state.maintenanceImportNotice=`例行派工导入成功${data.success}条，匹配${data.success}条。`;closeDialog($('#maintenanceUnifiedImportDialog'));}
      if(session.type==='subtasks') {state.maintenanceImportNotice=`附加工作导入成功。${maintenanceSubtaskImportSummary(data.summary,true)}`;closeDialog($('#maintenanceUnifiedImportDialog'));}
      try {await refreshMaintenance();} catch {
        if(session.type==='flights' || session.type==='subtasks' || (session.type==='dispatch' && !data.failed)){state.maintenanceImportNotice+=' 列表刷新失败，请稍后刷新页面。';renderMaintenance();}
        else $('#maintenanceImportProgress').textContent+='；导入结果已保存，列表刷新失败，请稍后刷新页面。';
      }
    }
  } catch(error) {$('#maintenanceImportProgress').textContent=error.message;
    if(session.type==='flights') {session.valid=false;session.results=(error.details||[]).map(item=>({...item,ok:false,error:item.detail}));$('#maintenanceImportPreview').innerHTML=maintenanceFlightImportFeedback(error.summary||session.summary, error.details||[],false);}
    else if(session.type==='subtasks') {session.valid=false;session.results=(error.details||[]).map(item=>({...item,ok:false,error:item.detail}));$('#maintenanceImportPreview').innerHTML=maintenanceSubtaskImportFeedback(error.summary||session.summary,error.details||[],false);}
    else if(!commit){session.rows=null;session.results=null;}
  }
  finally {session.busy=false;controls.forEach(el=>el.disabled=false);$('#maintenanceImportConfirm').disabled=session.done || !session.rows || (['flights','subtasks'].includes(session.type) && !session.valid) || (session.type==='dispatch' && !session.results?.some(r=>r.ok));}
}

function maintenanceFlightImportSummary(summary,committed=false) {
  if(!summary)return '';
  return `数据行 ${summary.dataRows} 条，航班总数 ${summary.total}，匹配已有 ${summary.matched}，${committed?'已更新':'需要更新'} ${summary.updated}，${committed?'新增':'预计新增'} ${summary.created}，异常 ${summary.abnormal}。`;
}
function maintenanceDispatchImportFeedback(total,data,committed=false) {
  const summary=committed ? `导入成功 ${data.success} 条，失败 ${data.failed} 条。` : `待导入 ${total} 条，匹配通过 ${data.success} 条，异常 ${data.failed} 条。`;
  return `<p>${escapeHtml(summary)}</p>${data.results.filter(item=>!item.ok).map(item=>`<div class="maintenance-import-row">第 ${escapeHtml(item.rowNumber)} 行：${escapeHtml(item.error||'校验失败')}</div>`).join('')}`;
}
function maintenanceSubtaskImportSummary(summary,committed=false) {
  if(!summary)return '';
  return `导入 ${summary.total} 条，匹配 ${summary.matched} 条，${committed?'新增':'预计新增'} ${summary.created} 条，重复跳过 ${summary.skipped} 条，异常 ${summary.abnormal} 条。`;
}
function maintenanceSubtaskImportFeedback(summary,errors,committed=false) {
  return `<p>${escapeHtml(maintenanceSubtaskImportSummary(summary,committed))}</p>${errors.map(item=>`<div class="maintenance-import-row">第 ${escapeHtml(item.rowNumber)} 行：${escapeHtml(item.detail||item.error||'校验失败')}</div>`).join('')}`;
}
function maintenanceFlightImportFeedback(summary,errors,committed=false,changes=[]) {
  const labels={flight_no:"进港航班号",departure_flight_no:"出港航班号",aircraft_no:"机号",aircraft_type:"机型",stand:"机位",
    planned_arrival:"落地时间",planned_departure:"起飞时间",work_kind:"维修机会"};
  const updates=changes.map(change=>`<div class="maintenance-import-row">第 ${escapeHtml(change.rowNumber)} 行 · ${escapeHtml(change.flightNo)} · ${change.fields.map(field=>
    `${escapeHtml(labels[field.key])} ${escapeHtml(field.before||"空")} → ${escapeHtml(field.after||"空")}`).join("，")}</div>`).join("");
  return `<p>${escapeHtml(maintenanceFlightImportSummary(summary,committed))}</p>${updates}${errors.map(item=>`<div class="maintenance-import-row">第 ${escapeHtml(item.rowNumber)} 行 · ${escapeHtml(item.field||"校验")}：${escapeHtml(item.detail||"校验失败")}</div>`).join("")}`;
}

async function refreshMaintenance() {
  if(state.maintenanceWorkflowController&&state.maintenanceWorkflowControllerUser!==state.user.id){state.maintenanceWorkflowController.destroy();state.maintenanceWorkflowController=null;}
  if(state.maintenanceTab==='workflows'&&state.maintenanceWorkflowController){await state.maintenanceWorkflowController.refresh();return;}
  if(state.maintenanceCorrectionController&&state.maintenanceCorrectionControllerUser!==state.user.id){state.maintenanceCorrectionController.destroy();state.maintenanceCorrectionController=null;}
  if(state.maintenanceTab==='corrections'&&state.maintenanceCorrectionController){await state.maintenanceCorrectionController.refresh();return;}
  if(state.maintenancePublicationController&&state.maintenancePublicationControllerUser!==state.user.id){state.maintenancePublicationController.destroy();state.maintenancePublicationController=null;}
  if(state.maintenanceTab==='publications'&&state.maintenancePublicationController){await state.maintenancePublicationController.refresh();return;}
  if(state.maintenanceStandardController&&state.maintenanceStandardControllerUser!==state.user.id){state.maintenanceStandardController.destroy();state.maintenanceStandardController=null;}
  if(state.maintenanceTab==='standards'&&state.maintenanceStandardController){await state.maintenanceStandardController.refresh();return;}
  if(state.maintenancePeriodController && state.maintenancePeriodControllerUser!==state.user.id){state.maintenancePeriodController.destroy();state.maintenancePeriodController=null;}
  if(state.maintenanceTab==='periods' && state.maintenancePeriodController){await state.maintenancePeriodController.refresh();return;}
  if(state.maintenanceReviewController && state.maintenanceReviewControllerUser!==state.user.id){state.maintenanceReviewController.destroy();state.maintenanceReviewController=null;}
  if(['reviews','standardReviews'].includes(state.maintenanceTab) && state.maintenanceReviewController&&state.maintenanceReviewControllerPurpose===(state.maintenanceTab==='standardReviews'?'STANDARD':'WORK')){await state.maintenanceReviewController.refresh();return;}
  if (state.maintenanceTab === "report") {
    await loadMaintenanceReportFresh();return;
  }
  await maintenanceService.load();
  renderMaintenance();
  for (const target of document.querySelectorAll(".maintenance-report-content [data-maint-audit-detail]")) loadMaintenanceNonroutineAudit(target.dataset.maintAuditDetail, target);
  for (const target of document.querySelectorAll(".maintenance-report-content [data-maint-opportunity-detail]")) loadMaintenanceOpportunityAudit(target.dataset.maintOpportunityDetail, target);
}

function maintenanceHasOpenEditor() {
  if(state.maintenanceRulesDirty||state.maintenanceRulesSaving)return true;
  if(state.maintenanceWorkflowController&&(state.maintenanceWorkflowController.isBusy()||state.maintenanceWorkflowController.hasUnsaved()))return true;
  return Boolean(state.maintenanceDispatchDraft || state.maintenanceReviewDraft || state.maintenanceArchiveDeleteDraft || state.maintenanceWorkReportDraft || state.maintenanceReleaseConfirmSubmitting || ["maintenanceUnifiedImportDialog", "maintenanceTaskDialog", "maintenanceDispatchDialog", "maintenanceReviewDialog", "maintenanceArchiveDeleteDialog", "maintenanceWorkReportDialog", "maintenanceReleaseConfirmDialog"].some(id => $( `#${id}` )?.open));
}

function showMaintenanceTabRefreshStatus(message) {
  const page = $("#maintenancePage");
  if (!page) return;
  let status = page.querySelector("[data-maint-tab-refresh-status]");
  if (!message) { status?.remove(); return; }
  if (!status) {
    status = document.createElement("p");
    status.className = "status-line";
    status.setAttribute("role", "status");
    status.setAttribute("data-maint-tab-refresh-status", "");
    page.prepend(status);
  }
  status.textContent = message;
}

async function refreshMaintenanceAfterTabSwitch() {
  const seq = ++state.maintenanceTabRefreshSequence;
  const userId = state.user?.id;
  const session = state.maintenanceTaskListSession;
  const tab = state.maintenanceTab;
  const current = () => seq === state.maintenanceTabRefreshSequence
    && userId === state.user?.id && session === state.maintenanceTaskListSession
    && state.activePage === "maintenancePage" && tab === state.maintenanceTab;
  showMaintenanceTabRefreshStatus("");
  for (let attempt = 0; attempt <= 2 && current(); attempt++) {
    try {
      await refreshMaintenance();
      if (current()) showMaintenanceTabRefreshStatus("");
      return;
    } catch (error) {
      if (!current() || error?.name === "AbortError") return;
      if (attempt === 2) {
        showMaintenanceTabRefreshStatus("维修页面暂未刷新成功，请重新进入当前页签或刷新页面。");
        return;
      }
      showMaintenanceTabRefreshStatus("正在重试读取维修页面…");
      await new Promise(resolve => setTimeout(resolve, 500 * (2 ** attempt)));
    }
  }
}

async function refreshMaintenanceFromSync(version = 0, retry = 0) {
  const nextVersion = Number(version || 0);
  if(typeof markMaintenanceReadDirty==="function"&&(!nextVersion||nextVersion>Number(state.maintenanceSyncVersion||0)))markMaintenanceReadDirty();
  // Home has its own snapshot version; loading the execution list must not consume its update.
  if ((state.activePage === "homePage" || state.homeMaintenanceState)
    && (!nextVersion || nextVersion > homeDataService.maintenanceVersion || state.homeMaintenanceState === "error")) {
    homeDataService.loadMaintenance(true).catch(() => {});
  }
  if (nextVersion && nextVersion <= Number(state.maintenanceSyncVersion || 0)) return;
  if (typeof handoverUi !== "undefined" && handoverActive() && ((handoverUi.view.mode === "detail" && handoverUi.detail?.handover?.id) || (handoverUi.view.mode === "list" && handoverUi.tab === "create" && handoverUi.editor && !handoverUi.editor.needsInit))) {
    refreshHandoverView();
  }
  if (maintenanceHasOpenEditor()) {
    state.maintenanceRefreshPending = true;
    return;
  }
  if (state.activePage !== "maintenancePage") {
    if (state.loadedData instanceof Set) {
      for (const key of state.loadedData) if (key.startsWith("maintenance:")) state.loadedData.delete(key);
    }
    return;
  }
  state.maintenanceRefreshPending = false;
  const userId = state.user?.id;
  const tab = state.maintenanceTab;
  try {
    await refreshMaintenance();
    if (state.user?.id === userId && state.maintenanceTab === tab && !["dispatch", "execute"].includes(tab)) {
      state.maintenanceSyncVersion = Math.max(nextVersion, state.maintenanceSyncVersion || 0);
    }
  } catch (error) {
    state.maintenanceRefreshPending = true;
    if (retry < 3 && !state.maintenanceSyncRetry) {
      const session = state.maintenanceTaskListSession;
      state.maintenanceSyncRetry = setTimeout(() => {
        state.maintenanceSyncRetry = null;
        if (state.maintenanceTaskListSession === session && state.user?.id === userId && state.activePage === "maintenancePage" && state.maintenanceTab === tab) {
          refreshMaintenanceFromSync(nextVersion, retry + 1).catch(() => {});
        }
      }, 500 * (2 ** retry));
    }
    throw error;
  }
}

function flushMaintenancePendingRefresh() {
  if (!state.maintenanceRefreshPending || maintenanceHasOpenEditor()) return;
  state.maintenanceRefreshPending = false;
  refreshMaintenance().catch(() => { state.maintenanceRefreshPending = true; });
}

function stopMaintenanceSync() {
  clearTimeout(state.maintenanceSyncRetry);
  state.maintenanceSyncRetry = null;
  if (state.maintenanceSyncTimer) clearInterval(state.maintenanceSyncTimer);
  state.maintenanceSyncTimer = null;
  if (state.maintenanceReconnectTimer) clearTimeout(state.maintenanceReconnectTimer);
  state.maintenanceReconnectTimer = null;
  state.maintenanceEventSource?.close();
  state.maintenanceEventSource = null;
  state.maintenanceSseConnected = false;
}

function startMaintenancePolling() {
  if (state.maintenanceSyncTimer) return;
  state.maintenanceSyncTimer = setInterval(async () => {
    try {
      const data = await maintenanceService.version();
      await refreshMaintenanceFromSync(data.version);
    } catch {}
  }, 15000);
}

function stopMaintenancePolling() {
  if (state.maintenanceSyncTimer) clearInterval(state.maintenanceSyncTimer);
  state.maintenanceSyncTimer = null;
}

function startMaintenanceSync() {
  if (!isLoggedIn() || !canView("maintenancePage")) {
    stopMaintenanceSync();
    return;
  }
  if (typeof EventSource === "undefined") {
    startMaintenancePolling();
    return;
  }
  if (state.maintenanceEventSource) return;
  const source = new EventSource(`${API_BASE_URL}/maintenance/events`);
  source.onopen = () => {
    if(state.maintenanceEventSource!==source)return;
    state.maintenanceSseConnected = true;
    stopMaintenancePolling();
  };
  source.addEventListener("maintenance", event => {
    if(state.maintenanceEventSource!==source)return;
    try {
      const data = JSON.parse(event.data || "{}");
      state.maintenanceSseConnected = true;
      stopMaintenancePolling();
      if(state.performanceAvailable||hasRbac('maintenance.hours.period.view'))void refreshPerformanceInbox();
      refreshMaintenanceFromSync(data.version).catch(() => {});
    } catch {}
  });
  source.addEventListener("access-revoked",()=>{
    if(state.maintenanceEventSource!==source)return;
    stopMaintenanceSync();
    handleAuthExpired("维修访问权限或登录状态已变化。");
  });
  source.onerror = () => {
    if(state.maintenanceEventSource!==source)return;
    source.close();
    if (state.maintenanceEventSource === source) state.maintenanceEventSource = null;
    state.maintenanceSseConnected = false;
    startMaintenancePolling();
    if (state.maintenanceReconnectTimer) clearTimeout(state.maintenanceReconnectTimer);
    state.maintenanceReconnectTimer = setTimeout(() => {
      state.maintenanceReconnectTimer = null;
      startMaintenanceSync();
    }, 3000);
  };
  state.maintenanceEventSource = source;
}

function ensureMaintenanceDialogs() {
  if (!$("#maintenanceTaskDialog")) {
    document.body.insertAdjacentHTML("beforeend", `<dialog id="maintenanceTaskDialog"><div id="maintenanceTaskDialogBody" class="dialog-body"></div></dialog>`);
    const dialog = $("#maintenanceTaskDialog");
    dialog.addEventListener('cancel', event => { if (maintenanceDialogCloseBlocked(dialog)) event.preventDefault(); });
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      dialog.nonroutineLoadToken = null;
      dialog.nonroutineOpener?.focus();
      dialog.nonroutineOpener = null;
      flushMaintenancePendingRefresh();
    });
  }
  if (!$("#maintenanceDispatchDialog")) {
    document.body.insertAdjacentHTML("beforeend", `<dialog id="maintenanceDispatchDialog"><div id="maintenanceDispatchDialogBody" class="dialog-body"></div></dialog>`);
    $("#maintenanceDispatchDialog").addEventListener("close", () => { state.maintenanceDispatchDraft = null; flushMaintenancePendingRefresh(); if(handoverUi.view.mode==="detail"&&handoverUi.detail?.handover?.status==="pending")refreshHandoverView({fromDispatch:$("#maintenanceDispatchDialog").dataset.handoverSaved==="true"}); });
  }
  if (!$("#maintenanceReviewDialog")) {
    document.body.insertAdjacentHTML("beforeend", `<dialog id="maintenanceReviewDialog" class="maintenance-review-dialog"><div id="maintenanceReviewDialogBody" class="dialog-body"></div></dialog>`);
    $("#maintenanceReviewDialog").addEventListener("close", () => { state.maintenanceReviewDraft = null; flushMaintenancePendingRefresh(); });
  }
  if (!$("#maintenanceArchiveDeleteDialog")) {
    document.body.insertAdjacentHTML("beforeend", `<dialog id="maintenanceArchiveDeleteDialog" class="maintenance-archive-delete-dialog"><div id="maintenanceArchiveDeleteDialogBody" class="dialog-body"></div></dialog>`);
    $("#maintenanceArchiveDeleteDialog").addEventListener("close", () => { state.maintenanceArchiveDeleteDraft = null; flushMaintenancePendingRefresh(); });
  }
  if (!$("#maintenanceWorkReportDialog")) {
    document.body.insertAdjacentHTML("beforeend", `<dialog id="maintenanceWorkReportDialog" class="maintenance-work-report-dialog"><div id="maintenanceWorkReportDialogBody" class="dialog-body"></div></dialog>`);
    const dialog = $("#maintenanceWorkReportDialog");
    dialog.addEventListener('cancel', event => { if (maintenanceDialogCloseBlocked(dialog)) event.preventDefault(); });
    dialog.addEventListener("close", () => {
      if (dialog.open) return;
      if (dialog.hasAttribute("data-routine-report")) {
        dialog.removeAttribute("data-routine-report");
        unlockMaintenanceDataDetailBackground();
      }
      clearMaintenanceWorkReportViewport();
      state.maintenanceWorkReportDraft = null;
      flushMaintenancePendingRefresh();
    });
    window.visualViewport?.addEventListener("resize", syncMaintenanceWorkReportViewport);
    window.visualViewport?.addEventListener("scroll", syncMaintenanceWorkReportViewport);
  }
  if (!$("#maintenanceReleaseConfirmDialog")) {
    document.body.insertAdjacentHTML("beforeend", `<dialog id="maintenanceReleaseConfirmDialog" class="maintenance-release-confirm-dialog"><div class="dialog-body maintenance-release-confirm-body" tabindex="-1"><div class="dialog-head"><h2>放行确认</h2><button class="icon-btn" data-close="maintenanceReleaseConfirmDialog" type="button" aria-label="关闭">×</button></div><div class="maintenance-release-flight-summary" data-maint-release-summary></div><p>确认已放行，上报架次？</p><div class="form-actions maintenance-release-confirm-actions"><button class="btn secondary" type="button" data-maint-release-no>否</button><button class="btn" type="button" data-maint-release-yes>是</button></div></div></dialog>`);
    const dialog = $("#maintenanceReleaseConfirmDialog");
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      if (state.maintenanceReleaseConfirmSubmitting) return;
      closeDialog(dialog);
    });
    dialog.addEventListener("close", () => { resetMaintenanceReleaseConfirmDialog(); flushMaintenancePendingRefresh(); });
  }
}

function clearMaintenanceWorkReportViewport() {
  const dialog = $("#maintenanceWorkReportDialog");
  if (!dialog) return;
  dialog.classList.remove("keyboard-visible");
  dialog.style.removeProperty("--maintenance-report-viewport-height");
  dialog.style.removeProperty("--maintenance-report-viewport-top");
}

function syncMaintenanceWorkReportViewport() {
  const dialog = $("#maintenanceWorkReportDialog");
  const viewport = window.visualViewport;
  if (!dialog?.open || !viewport) {
    clearMaintenanceWorkReportViewport();
    return;
  }
  const keyboardVisible = window.innerHeight - viewport.height > 120;
  dialog.classList.toggle("keyboard-visible", keyboardVisible);
  if (!keyboardVisible) {
    dialog.style.removeProperty("--maintenance-report-viewport-height");
    dialog.style.removeProperty("--maintenance-report-viewport-top");
    return;
  }
  dialog.style.setProperty("--maintenance-report-viewport-height", `${Math.round(viewport.height)}px`);
  dialog.style.setProperty("--maintenance-report-viewport-top", `${Math.round(viewport.offsetTop)}px`);
}

function setMaintenanceReleaseConfirmSubmitting(submitting) {
  state.maintenanceReleaseConfirmSubmitting = Boolean(submitting);
  const dialog = $("#maintenanceReleaseConfirmDialog");
  if (!dialog) return;
  const yes = dialog.querySelector("[data-maint-release-yes]");
  const no = dialog.querySelector("[data-maint-release-no]");
  const close = dialog.querySelector("[data-close='maintenanceReleaseConfirmDialog']");
  if (yes) {
    yes.disabled = state.maintenanceReleaseConfirmSubmitting;
    yes.textContent = state.maintenanceReleaseConfirmSubmitting ? "正在上报..." : "是";
  }
  if (no) no.disabled = state.maintenanceReleaseConfirmSubmitting;
  if (close) close.disabled = state.maintenanceReleaseConfirmSubmitting;
  dialog.toggleAttribute("aria-busy", state.maintenanceReleaseConfirmSubmitting);
}

function resetMaintenanceReleaseConfirmDialog() {
  state.maintenanceReleaseConfirmAssignmentId = "";
  state.maintenanceReleaseConfirmFlightId = "";
  state.maintenanceReleaseConfirmVersion = null;
  setMaintenanceReleaseConfirmSubmitting(false);
  const dialog = $("#maintenanceReleaseConfirmDialog");
  dialog?.querySelectorAll("button").forEach(button => button.blur());
}

function openMaintenanceReleaseConfirm(assignmentId, flightId = "") {
  ensureMaintenanceDialogs();
  const dialog = $("#maintenanceReleaseConfirmDialog");
  if (dialog.open) return;
  // A page restore or interrupted request must never carry a stale loading state
  // into a newly opened confirmation dialog.
  resetMaintenanceReleaseConfirmDialog();
  state.maintenanceReleaseConfirmAssignmentId = assignmentId;
  state.maintenanceReleaseConfirmFlightId = flightId;
  const flight = findMaintenanceFlight(flightId);
  state.maintenanceReleaseConfirmVersion = {
    expectedUpdatedAt: flight?.updatedAt,
    reportRevision: flight?.releaseReportRevision
  };
  const summary = dialog.querySelector("[data-maint-release-summary]");
  if (summary) {
    summary.textContent = flight
      ? `${maintenanceDisplayFlightNo(flight) || "-"} · ${flight.aircraftNo || "-"} · ${flight.aircraftType || "-"} · ${flight.workKind || flight.workType || "其他"}`
      : "";
    summary.hidden = !flight;
  }
  dialog.showModal();
  dialog.querySelector(".maintenance-release-confirm-body")?.focus({ preventScroll: true });
}

function optionList(options, value = "") {
  return options.map(item => `<option value="${escapeHtml(item)}" ${item === value ? "selected" : ""}>${escapeHtml(nonroutineCategoryLabel(item))}</option>`).join("");
}

function findMaintenanceFlight(id) {
  return (state.maintenanceFlights || []).find(item => item.id === id) || null;
}

function findMaintenanceSubtask(id) {
  for (const flight of state.maintenanceFlights || []) {
    const subtask = (flight.subtasks || []).find(item => item.id === id);
    if (subtask) return { flight, subtask };
  }
  return { flight: null, subtask: null };
}

function maintenanceFlightFormHtml(flight = {}) {
  const locations = state.maintenanceLocations || [];
  const initialName = flight.locationName || "青岛";
  const initialId = flight.locationId || locations.find(item => item.name === initialName)?.id || (initialName === "青岛" ? "maintenance-location-qingdao" : "");
  return `<div class="dialog-head"><h2>${flight.id ? "修改维修机会" : "新建维修机会"}</h2><button class="icon-btn" data-close="maintenanceTaskDialog" type="button">×</button></div>
    <form id="maintenanceFlightForm" class="entry-grid">
      <input id="maintFlightId" type="hidden" value="${escapeHtml(flight.id || "")}">
      <input id="maintFlightVersion" type="hidden" value="${escapeHtml(flight.updatedAt || flight.expectedUpdatedAt || "")}">
      <label class="maintenance-flight-date-field">日期<input id="maintDate" type="date" value="${escapeHtml(inputDateValue(flight.date || new Date()))}" required></label>
      <label>进港航班号<input id="maintFlightNo" value="${escapeHtml(flight.flightNo || "")}"></label>
      <label>出港航班号<input id="maintDepartureFlightNo" value="${escapeHtml(flight.departureFlightNo || "")}"></label>
      <label>机号<input id="maintAircraftNo" value="${escapeHtml(flight.aircraftNo || "")}" required></label>
      <label>机型<input id="maintAircraftType" list="maintAircraftCodes" value="${escapeHtml(flight.aircraftType || '')}" placeholder="填写真实机型代码"><datalist id="maintAircraftCodes">${[...new Set([...(state.maintenanceAircraftHours?.groups || []).flatMap(group => Array.isArray(group.codes) ? group.codes : []), ...aircraftTypes])].map(code => `<option value="${escapeHtml(code)}">`).join('')}</datalist></label>
      <label>机位<input id="maintStand" value="${escapeHtml(flight.stand || "")}"></label>
      <label>维修机会<select id="maintWorkKind">${optionList(maintenanceOpportunityOptions, flight.workKind || flight.workType || "航后")}</select></label>
      <label>计划落地时间<input id="maintArrival" type="text" inputmode="text" maxlength="8" placeholder="例如 1217、0238+" value="${escapeHtml(flight.plannedArrival ?? "")}" autocomplete="off"></label>
      <label>计划起飞时间<input id="maintDeparture" type="text" inputmode="text" maxlength="8" placeholder="例如 1345、-" value="${escapeHtml(flight.plannedDeparture ?? "")}" autocomplete="off"></label>
      <div class="maintenance-location-field"><label for="maintLocationName">作业地点</label><div class="maintenance-location-inline"><div class="maintenance-location-picker" id="maintLocationPicker"><input id="maintLocationName" role="combobox" aria-autocomplete="list" aria-controls="maintLocationChoices" aria-expanded="false" value="${escapeHtml(initialName)}" placeholder="搜索并选择作业地点" autocomplete="off" required><input id="maintLocationId" type="hidden" value="${escapeHtml(initialId)}"><button type="button" class="maintenance-location-toggle" data-maint-location-toggle aria-label="显示全部作业地点" title="显示全部作业地点">⌄</button><div id="maintLocationChoices" class="maintenance-location-choices" role="listbox" hidden>${locations.filter(item => item.status === "active").map(item => `<button type="button" role="option" data-maint-location-choice="${escapeHtml(item.id)}" data-maint-location-name="${escapeHtml(item.name)}">${escapeHtml(item.name)}</button>`).join("")}<div class="maintenance-location-empty" hidden>未找到地点${hasRbac("maintenance.rules.manage") ? ' · <button type="button" data-maint-manage-locations>管理地点</button>' : ""}</div></div></div>${hasRbac("maintenance.rules.manage") ? '<button class="maintenance-location-manage" type="button" data-maint-manage-locations>管理地点</button>' : ""}</div></div>
      <div class="status-line">航前填写出港航班号；航后填写进港航班号；短停、航后/航前至少填写一个。停场、热备机、附加、其他可不填航班号。</div>
      <input id="maintStatus" type="hidden" value="${escapeHtml(flight.status || "未派工")}">
      <input id="maintRemark" type="hidden" value="${escapeHtml(flight.remark || "")}">
      <div class="form-actions"><button class="btn secondary" type="button" data-close="maintenanceTaskDialog">取消</button><button class="btn" type="submit">保存</button></div>
    </form>`;
}

function showMaintenanceLocationChoices({ open = true, all = false } = {}) {
  const picker = $("#maintLocationPicker");
  const list = $("#maintLocationChoices");
  const input = $("#maintLocationName");
  if (!picker || !list || !input) return;
  const query = all ? "" : input.value.trim().toLocaleLowerCase();
  let matches = 0;
  for (const choice of list.querySelectorAll("[data-maint-location-choice]")) {
    choice.hidden = Boolean(query) && !choice.dataset.maintLocationName.toLocaleLowerCase().includes(query);
    if (!choice.hidden) matches++;
  }
  list.querySelector(".maintenance-location-empty").hidden = matches > 0;
  list.hidden = !open;
  input.setAttribute("aria-expanded", String(open));
  picker.classList.toggle("open", open);
  if (open) {
    const bounds = picker.getBoundingClientRect();
    const dialog = $("#maintenanceTaskDialogBody")?.getBoundingClientRect();
    picker.classList.toggle("drop-up", Boolean(dialog && dialog.bottom - bounds.bottom < 170 && bounds.top - dialog.top > 170));
  }
}

function maintenanceSubtaskFormHtml(flight, subtask = {}, locked = false) {
  const category = locked ? subtask.category : subtaskCategories.includes(subtask.category) ? subtask.category : "单项工作";
  const defaultChapter = (subtask.cardNo || "");
  const defaultHours = locked ? (subtask.standardHours ?? (!subtask.hourAssessment ? subtask.selectedRequestedHours : null) ?? "") : (subtask.standardHours || 0);
  return `<div class="dialog-head"><h2>${subtask.id ? "修改非例行" : "新增非例行"}</h2><button class="icon-btn" data-close="maintenanceTaskDialog" type="button" aria-label="关闭">×</button></div>
    <form id="maintenanceSubtaskForm" class="entry-grid nr-task-form">
      ${locked?'<input id="maintSubLocked" type="hidden" value="1">':''}
      <input id="maintSubSelectionId" type="hidden" value="${escapeHtml(subtask.selectionId || "")}">
      <input id="maintSubtaskId" type="hidden" value="${escapeHtml(subtask.id || "")}">
      <input id="maintSubtaskFlightId" type="hidden" value="${escapeHtml(flight.id || "")}">
      <div class="status-line">继承维修机会：${escapeHtml(flight.date || "-")} · ${escapeHtml(maintenanceDisplayFlightNo(flight) || "-")} · ${escapeHtml(flight.aircraftNo || "-")}</div>
      <input id="maintSubPriority" type="hidden" value="${escapeHtml(subtask.priority || "普通")}">
      <input id="maintSubStatus" type="hidden" value="${escapeHtml(subtask.status || "未派工")}">
      <label>工作类别<select id="maintSubCategory" ${locked?"disabled":""}>${optionList(locked?[category||""]:maintenanceLegacyCategories(subtask.category), category)}</select></label>
      <label>ATA章节<input id="maintSubChapter" ${locked?"readonly":""} value="${escapeHtml(locked ? (subtask.cardNo || "") : defaultChapter)}"></label>
      <label>工作标题<input id="maintSubTitle" ${locked?"readonly":""} value="${escapeHtml(subtask.title || "")}" required></label>
      <label>工作描述<textarea id="maintSubExplanation" ${locked?"readonly":""} placeholder="描述本项工作的具体内容和范围，作为标准核对及工时评议依据。">${escapeHtml(subtask.content || "")}</textarea></label>
      <label>${locked&&!subtask.hourAssessment&&subtask.selectedRequestedHours!=null&&subtask.standardHours==null?"申请工时（未计入有效工时）":locked?"标准工时":"工时（小时）"}<input id="maintSubHours" ${locked?"readonly":""} type="number" min="0" step="0.1" value="${escapeHtml(defaultHours)}"></label>
      <p class="status-line error" role="alert" data-maint-subtask-error hidden></p>
      <div class="form-actions"><button class="btn secondary" type="button" data-close="maintenanceTaskDialog">取消</button><button class="btn" type="submit">保存</button></div>
    </form>`;
}

function maintenanceFlightPayloadFromForm(validateLocation = false) {
  const editingId = $("#maintFlightId")?.value, expectedUpdatedAt = $("#maintFlightVersion")?.value;
  if(editingId&&!expectedUpdatedAt)throw new Error("维修机会读取版本缺失，请重新打开后编辑");
  const locationId = $("#maintLocationId")?.value || "";
  if (validateLocation && !locationId) throw new Error("请选择列表中的有效作业地点");
  return {
    ...(editingId?{expectedUpdatedAt}:{}),
    date: $("#maintDate").value,
    flightNo: $("#maintFlightNo").value.trim(),
    departureFlightNo: $("#maintDepartureFlightNo").value.trim(),
    aircraftNo: $("#maintAircraftNo").value.trim(),
    aircraftType: $("#maintAircraftType").value,
    stand: $("#maintStand").value.trim(),
    locationId,
    locationName: $("#maintLocationName").value.trim(),
    plannedArrival: $("#maintArrival").value.trim(),
    plannedDeparture: $("#maintDeparture").value.trim(),
    workKind: $("#maintWorkKind").value,
    status: $("#maintStatus").value,
    remark: $("#maintRemark").value.trim()
  };
}

function maintenanceSubtaskPayloadFromForm() {
  if($("#maintSubLocked")){
    const selectionId=$("#maintSubSelectionId").value;
    return {priority:$("#maintSubPriority").value,
      ...(!$("#maintSubtaskId").value&&selectionId?{selectionId}:{})};
  }
  return {
    chapter: $("#maintSubChapter").value.trim(),
    title: $("#maintSubTitle").value.trim(),
    category: $("#maintSubCategory").value,
    standardHours: Number($("#maintSubHours").value || 0),
    priority: $("#maintSubPriority").value,
    status: $("#maintSubStatus").value,
    reportExplanation: $("#maintSubExplanation").value.trim()
  };
}

function openMaintenanceFlightDialog(flight = {}) {
  ensureMaintenanceDialogs();
  $("#maintenanceTaskDialog").removeAttribute('data-maintenance-light-dismiss');
  $("#maintenanceTaskDialogBody").innerHTML = maintenanceFlightFormHtml(flight);
  $("#maintenanceTaskDialog").showModal();
}

function renderMaintenanceLocationManager() {
  $("#maintenanceTaskDialogBody").innerHTML = `<div class="dialog-head"><h2>管理作业地点</h2><button class="icon-btn" type="button" data-maint-location-back aria-label="返回维修机会">×</button></div>
    <div class="maintenance-location-manager"><form data-maint-location-create class="maintenance-location-editor"><input name="name" maxlength="80" required placeholder="新增地点名称"><button class="btn" type="submit">新增</button></form>
    ${(state.maintenanceLocations || []).map(item => `<form data-maint-location-edit="${escapeHtml(item.id)}" class="maintenance-location-editor"><input name="name" maxlength="80" value="${escapeHtml(item.name)}" aria-label="地点名称"><select name="status"><option value="active" ${item.status === "active" ? "selected" : ""}>启用</option><option value="inactive" ${item.status === "inactive" ? "selected" : ""}>停用</option></select><input name="reason" placeholder="变更原因" aria-label="变更原因"><button class="btn secondary" type="submit">保存</button><button class="btn secondary" type="button" data-maint-location-delete="${escapeHtml(item.id)}">删除</button></form>`).join("")}</div><div class="status-line error" data-maint-location-error></div><div class="form-actions"><button class="btn secondary" type="button" data-maint-location-back>返回登记</button></div>`;
}

async function openMaintenanceSubtaskDialog(flight, subtask = {}, opener = globalThis.document?.activeElement) {
  if(!hasRbac("maintenance.content.manage")){alert("当前账号没有维护工作内容权限");return;}
  if(!flight?.id){alert("维修机会已失效，请刷新后重试。");return;}
  ensureMaintenanceDialogs();
  const dialog=$("#maintenanceTaskDialog"),body=$("#maintenanceTaskDialogBody");
  if(dialog.open)return;
  dialog.setAttribute('data-maintenance-light-dismiss', '');
  dialog.nonroutineOpener = opener;
  const token=Symbol("nonroutine-options");dialog.nonroutineLoadToken=token;
  const isCurrent = () => dialog.open && dialog.nonroutineLoadToken === token;
  function status(message,failed=false){
    body.innerHTML=`<div class="dialog-head"><h2>${subtask.id?"修改非例行":"新增非例行"}</h2><button class="icon-btn" type="button" data-close="maintenanceTaskDialog" aria-label="关闭">×</button></div><p class="status-line ${failed?"error":""}" role="${failed?"alert":"status"}"></p>${failed?'<button class="btn secondary" type="button" data-maint-subtask-retry>重试</button>':""}`;
    body.querySelector("p").textContent=message;
    body.querySelector("[data-maint-subtask-retry]")?.addEventListener("click",load);
  }
  async function load(){
    status("正在读取非例行表单配置…");
    try{
      const options=await apiRequest("/maintenance/nonroutine-options");
      if(!isCurrent())return;
      if((options.sourceSelectionRequired||subtask.selectionId)&&!subtask.id){
        status("请选择已评议标准或新增未收录工作");
        body.insertAdjacentHTML('beforeend',`<div class="form-actions">
          <button class="btn" type="button" data-maint-choose-reviewed>从已评议数据库选择</button>
          <button class="btn secondary" type="button" data-maint-register-unlisted>新增未收录非例行工作</button>
        </div>`);
        const reviewed=body.querySelector('[data-maint-choose-reviewed]');
        const unlisted=body.querySelector('[data-maint-register-unlisted]');
        let openingPicker=false;
        async function choose(trigger,startUnlisted=false){
          if(openingPicker)return;
          openingPicker=true;
          reviewed.disabled=unlisted.disabled=true;
          try {
            const {openExecutionStandardPicker}=await import('./maintenance-standard-picker.mjs?v=equal-main-v1');
            if(!isCurrent())return;
            await openExecutionStandardPicker({
              parent:dialog,api:apiRequest,flightId:flight.id,original:{},escapeHtml,entryPoint:'dispatch',isCurrent,opener:trigger,startUnlisted,
              focusFallback:()=>body.querySelector('#maintenanceSubtaskForm button[type=submit]'),
              onBatchCreated(){
                dialog.close();
                refreshMaintenance().catch(error=>alert('工作已添加，请刷新列表：'+error.message));
                return true;
              },
              onRegistered(selected){
                if(!isCurrent())return false;
                body.innerHTML=maintenanceSubtaskFormHtml(flight,{selectionId:selected.selectionId,cardNo:selected.chapter,
                  title:selected.title,category:selected.category,allocationRole:selected.allocationRole??selected.standard?.allocationRole,content:selected.workScope,standardHours:selected.standard?.standardHours??null,
                  selectedRequestedHours:selected.requestedHours},true);
                return true;
              }
            });
          } catch(error) {
            if(isCurrent())body.querySelector('p').textContent=error.message;
          } finally {
            openingPicker=false;
            reviewed.disabled=unlisted.disabled=false;
          }
        }
        reviewed.onclick=()=>choose(reviewed);
        unlisted.onclick=()=>choose(unlisted,true);
      }else{
        if(subtask.id&&flight.summary){
          const detail=await maintenanceService.getFlight(flight.id);
          if(!isCurrent())return;
          subtask=detail.subtasks.find(item=>item.id===subtask.id);
          if(!subtask)throw Error('原非例行工作已不存在，请刷新。');
        }
        body.innerHTML=maintenanceSubtaskFormHtml(flight,subtask,options.sourceSelectionRequired||!!subtask.selectionId);
      }
    }catch(error){if(isCurrent())status(`无法打开非例行表单：${error.message}`,true);}
  }
  status("正在读取非例行表单配置…");dialog.showModal();
  return load();
}

async function openMaintenanceDispatchDialog(ownerType, ownerId, isCurrent = () => true) {
  ensureMaintenanceDialogs();
  await loadPersonnelDirectories(["maintenance_dispatch"]);
  if(!isCurrent())return false;
  const flight = ownerType === "flight" ? findMaintenanceFlight(ownerId) : findMaintenanceSubtask(ownerId).flight;
  const item = ownerType === "flight" ? flight : findMaintenanceSubtask(ownerId).subtask;
  if (!flight || !item) return false;
  const people = normalizePeople(state.maintenancePeople || []);
  const opportunity = flight.workKind || flight.workType || "其他";
  const availableRoles = ownerType === "subtask"
    ? maintenanceSubtaskRoles(item.category, item.allocationRole ?? item.selectionStandard?.allocationRole ?? item.hourAssessment?.allocationRole)
    : maintenanceRolesForOwner(ownerType, opportunity, item.category || "");
  const lockedRoles = maintenanceLockedDispatchRoles(flight, ownerType);
  const selections = new Map(availableRoles.map(role => [role, new Set()]));
  const selectionOrder = new Map(availableRoles.map(role => [role, new Map()]));
  let nextOrder = 0;
  (item.assignments || []).forEach(row => {
    const role = normalizeMaintenanceRoleForMenu(row.role, availableRoles);
    const selected = selections.get(role);
    if (!selected || selected.has(row.personId)) return;
    if (role === "放行") {
      selected.clear();
      selectionOrder.get(role).clear();
    }
    selected.add(row.personId);
    selectionOrder.get(role).set(row.personId, nextOrder++);
  });
  const persistedAssignments = (item.assignments || []).map(row => ({
    id: row.id, personId: row.personId, role: normalizeMaintenanceRoleForMenu(row.role, availableRoles)
  }));
  const incompatible = ownerType === "flight" ? (item.assignments || []).filter(row => !normalizeMaintenanceRoleForMenu(row.role, availableRoles)) : [];
  const editablePeople = new Set(people.map(person => person.id));
  state.maintenanceDispatchDraft = {
    people,
    availableRoles,
    singleMain: ownerType === "subtask" && item.category === "拖机" && availableRoles[0] === "主做",
    lockedRoles,
    persistedAssignments,
    incompatible,
    originalEditableAssignments: persistedAssignments.filter(row =>
      selections.get(row.role)?.has(row.personId) && !lockedRoles.has(row.role) && editablePeople.has(row.personId)
    ),
    selections,
    selectionOrder,
    nextOrder,
    activeRole: availableRoles.find(role => !lockedRoles.has(role) && selections.get(role)?.size) || availableRoles.find(role => !lockedRoles.has(role)) || availableRoles[0],
    team: "",
    search: "",
    composing: false
  };
  const categoryOptions = personnelSelectionOptionsHtml(people);
  const context = `${maintenanceDisplayFlightNo(flight) || "-"} · ${flight.aircraftNo || "-"} · ${ownerType === "flight" ? opportunity : (item.title || "非例行")}`;
  $("#maintenanceDispatchDialogBody").innerHTML = `<div class="dialog-head maintenance-dispatch-head"><h2>派工 <small>${escapeHtml(context)}</small></h2><button class="icon-btn" data-close="maintenanceDispatchDialog" type="button">×</button></div>
    <form id="maintenanceDispatchForm" class="entry-grid">
      <input id="maintDispatchOwnerType" type="hidden" value="${escapeHtml(ownerType)}">
      <input id="maintDispatchOwnerId" type="hidden" value="${escapeHtml(ownerId)}">
      <input id="maintDispatchExpectedUpdatedAt" type="hidden" value="${escapeHtml(flight.updatedAt || "")}">
      ${incompatible.length ? `<div class="status-line error" role="alert">以下派工不适用于${escapeHtml(opportunity)}：${incompatible.map(row => escapeHtml(row.role + " · " + row.userName)).join("、")}
        ${maintenanceReportTypeSubmitted(flight,"routine") ? "请按报工复核流程处理。" : '<label><input type="checkbox" id="maintRemoveIncompatible"> 保存时取消不适用派工</label>'}</div>` : ""}
      <div id="maintenanceDispatchConflict" class="status-line error" hidden>航班已被其他人更新。<button class="link-btn" type="button" data-maint-dispatch-refresh>刷新最新派工</button></div>
      <div id="maintenanceRoleGroups" class="maintenance-role-groups ${ownerType === "subtask" ? "subtask-role-groups" : ""}"></div>
      <div class="maintenance-picker-tools"><select id="maintDispatchTeam" aria-label="人员分类">${categoryOptions}</select><input id="maintDispatchSearch" class="search" type="search" placeholder="姓名 / 工号" aria-label="搜索姓名或工号" autocomplete="off"><span id="maintDispatchSelectedCount" class="maintenance-selected-count">已选 0 人</span></div>
      <div id="maintenancePeoplePicker" class="maintenance-people-picker"></div>
      <div class="form-actions"><button class="btn secondary" type="button" data-close="maintenanceDispatchDialog">取消</button><button class="btn" type="submit">${lockedRoles.size ? "保存未提报派工" : "保存派工"}</button></div>
    </form>`;
  renderMaintenanceDispatchPicker();
  $("#maintenanceDispatchDialog").dataset.handoverSaved="";
  $("#maintenanceDispatchDialog").showModal();
  return true;
}

// All roles come from the current opportunity's existing menu keys, not a fixed
// four-role list. Future menu roles inherit this interaction without new branches.
function maintenanceWorkUsesPicker(draft) {
  return ["routine", "nonroutine-create"].includes(draft?.reportType);
}

function maintenancePickerRoles(draft, work = false) {
  const scope = work ? maintenanceWorkActiveContext()?.key : "dispatch";
  const available = work ? maintenanceWorkActiveContext()?.roles || [] : draft.availableRoles;
  if (draft.pickerScope !== scope) { draft.pickerScope = scope; draft.pickerRoles = [draft.activeRole]; }
  draft.pickerRoles = (draft.pickerRoles || [draft.activeRole]).filter(role => available.includes(role));
  if (!draft.pickerRoles.length && available.length) draft.pickerRoles = [available.includes(draft.activeRole) ? draft.activeRole : available[0]];
  return draft.pickerRoles;
}

function maintenancePickerChoose(draft, role, toggle, work = false) {
  const roles = maintenancePickerRoles(draft, work);
  draft.pickerRoles = !toggle ? [role] : roles.includes(role) ? (roles.length > 1 ? roles.filter(item => item !== role) : roles) : [...roles, role];
  draft.activeRole = draft.pickerRoles[0];
}

function maintenancePickerPersonState(draft, id, work = false) {
  const roles = maintenancePickerRoles(draft, work);
  const n = roles.filter(role => draft.selections.get(work ? maintenanceWorkSelectionKey(role) : role)?.has(id)).length;
  return { full: n > 0 && n === roles.length, partial: n > 0 && n < roles.length };
}

function maintenancePickerApply(draft, id, work = false) {
  const roles = maintenancePickerRoles(draft, work);
  // Validate the whole batch before mutating any association. Original server
  // qualification checks remain authoritative at the original save boundary.
  if (roles.some(role => work ? !maintenanceWorkRoleEditable(role) : draft.lockedRoles?.has(role))) {
    alert("所选工种包含已锁定或不可编辑内容，请先调整工种选择。");
    return;
  }
  const remove = maintenancePickerPersonState(draft, id, work).full;
  for (const role of roles) {
    const key = work ? maintenanceWorkSelectionKey(role) : role;
    if (!draft.selections.has(key) || !draft.selectionOrder.has(key)) return;
  }
  for (const role of roles) {
    const key = work ? maintenanceWorkSelectionKey(role) : role;
    const selected = draft.selections.get(key), order = draft.selectionOrder.get(key);
    if (remove) { selected.delete(id); order.delete(id); }
    else if (!selected.has(id)) {
      if (role === "放行") { selected.clear(); order.clear(); }
      selected.add(id); order.set(id, draft.nextOrder++);
    }
  }
}

// Keep original association order; measure complete candidates including the
// hidden-person count before choosing how many names to show.
function maintenancePickerFitNames(names, width, measure) {
  if (!names.length) return { text: "未分配", suffix: "" };
  const full = names.join("、");
  if (measure(full) <= width) return { text: full, suffix: "" };
  for (let count = names.length - 1; count >= 1; count--) {
    const text = names.slice(0, count).join("、"), suffix = `+${names.length - count}`;
    if (measure(text + suffix) <= width) return { text, suffix };
  }
  // CSS may ellipsize this first name, while the count stays a separate,
  // non-shrinking item. A single long name has no hidden-person count.
  return { text: names[0], suffix: names.length > 1 ? `+${names.length - 1}` : "" };
}

function syncMaintenancePickerNames() {
  let layout = syncMaintenancePickerNames.layout;
  if (!layout) {
    const probe = document.createElement("span");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText = "position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;white-space:pre;width:max-content;";
    document.body.append(probe);
    layout = { probe, targets: new Set(), frame: 0 };
    syncMaintenancePickerNames.layout = layout;
    layout.update = () => {
      layout.frame = 0;
      for (const target of layout.targets) {
        if (!target.isConnected) { layout.observer?.unobserve(target); layout.targets.delete(target); continue; }
        const width = target.getBoundingClientRect().width;
        if (!width) continue; // Closed dialogs are measured when they become visible.
        const style = getComputedStyle(target);
        for (const key of ["font", "letterSpacing", "fontKerning", "fontVariationSettings", "fontFeatureSettings"]) layout.probe.style[key] = style[key];
        const names = JSON.parse(target.dataset.maintPickerNames);
        const fitted = maintenancePickerFitNames(names, width, text => {
          layout.probe.textContent = text;
          return layout.probe.getBoundingClientRect().width;
        });
        target.querySelector(".maintenance-picker-name-text").textContent = fitted.text;
        target.querySelector(".maintenance-picker-name-count").textContent = fitted.suffix;
      }
    };
    layout.schedule = () => { if (!layout.frame) layout.frame = requestAnimationFrame(layout.update); };
    layout.observer = new ResizeObserver(layout.schedule);
    document.fonts?.ready.then(layout.schedule);
    document.fonts?.addEventListener("loadingdone", layout.schedule);
  }
  // Each render replaces nodes. Release detached targets and share one observer
  // across dispatch, routine reporting and new nonroutine reporting.
  for (const target of layout.targets) {
    if (!target.isConnected) { layout.observer.unobserve(target); layout.targets.delete(target); }
  }
  for (const target of document.querySelectorAll("[data-maint-picker-names]")) {
    if (!layout.targets.has(target)) { layout.targets.add(target); layout.observer.observe(target); }
  }
  layout.schedule();
}

function maintenancePickerCard(draft, role, ids, peopleById, work = false, locked = false) {
  const active = maintenancePickerRoles(draft, work).includes(role);
  const names = ids.map(id => peopleById.get(id)?.name || id);
  const singleMain = work ? maintenanceWorkActiveContext()?.category === "拖机" && role === "主做" : draft.singleMain;
  const attr = work ? "data-maint-work-role" : "data-maint-role-group";
  if (singleMain) return `<div class="maintenance-picker-card active ${locked ? "locked" : ""}"><div class="maintenance-picker-main"><strong>工作人员</strong><small>${ids.length} 人</small><em data-maint-picker-names="${escapeHtml(JSON.stringify(names))}" title="${escapeHtml(names.join('、'))}"><span class="maintenance-picker-name-text">${escapeHtml(names[0] || "未分配")}</span><span class="maintenance-picker-name-count">${names.length > 1 ? `+${names.length - 1}` : ""}</span></em></div></div>`;
  return `<div class="maintenance-picker-card ${active ? "active" : ""} ${locked ? "locked" : ""}"><button type="button" class="maintenance-picker-main" ${attr}="${escapeHtml(role)}" aria-pressed="${active}" title="${escapeHtml(role + (locked ? '（已锁定）' : '') + '：' + names.join('、'))}"><strong>${escapeHtml(role)}</strong><small>${ids.length} 人</small><em data-maint-picker-names="${escapeHtml(JSON.stringify(names))}" title="${escapeHtml(names.join('、'))}"><span class="maintenance-picker-name-text">${escapeHtml(names[0] || "未分配")}</span><span class="maintenance-picker-name-count">${names.length > 1 ? `+${names.length - 1}` : ""}</span></em></button><button type="button" class="maintenance-picker-toggle" data-maint-picker-toggle="${escapeHtml(role)}" data-picker-work="${work}" aria-pressed="${active}" aria-label="${escapeHtml(active ? '从多选中移除' + role : '将' + role + '加入多选')}" ${active && maintenancePickerRoles(draft, work).length === 1 ? 'disabled' : ''}>${active ? '✓' : '＋'}</button></div>`;
}

function maintenancePickerIndeterminate(container, draft, work = false) {
  container?.querySelectorAll(work ? '[data-maint-work-person]' : '[data-maint-person]').forEach(input => {
    input.indeterminate = maintenancePickerPersonState(draft, work ? input.dataset.maintWorkPerson : input.dataset.maintPerson, work).partial;
  });
}

function maintenanceDispatchPersonRow(person, selected) {
  const draft = state.maintenanceDispatchDraft;
  const role = draft?.activeRole || "";
  selected = maintenancePickerPersonState(draft, person.id).full;
  const inputId = `maint-person-${role}-${person.id}`;
  const department = person.department && person.department !== "未设置" ? person.department : (person.team || "未设置");
  const inputType = "checkbox";
  const inputName = role === "放行" ? ' name="maintenance-release-person"' : "";
  const locked = draft?.lockedRoles?.has(role);
  return `<div class="maintenance-person-row ${selected ? "selected" : ""} ${locked ? "locked" : ""}"><input id="${escapeHtml(inputId)}" type="${inputType}"${inputName} data-maint-person="${escapeHtml(person.id)}" data-maint-role-category="${escapeHtml(role)}" ${selected ? "checked" : ""} ${locked ? "disabled" : ""}><label class="maintenance-person-info" for="${escapeHtml(inputId)}"><strong>${escapeHtml(person.name)}${personnelCadreBadgeHtml(person)}</strong><small>${escapeHtml(department)}</small></label><span class="maintenance-person-role">${locked ? "已提报" : escapeHtml(role)}</span></div>`;
}

function renderMaintenanceDispatchRoleGroups() {
  const draft = state.maintenanceDispatchDraft;
  const container = $("#maintenanceRoleGroups");
  if (!draft || !container) return;
  const peopleById = new Map(draft.people.map(person => [person.id, person]));
  container.innerHTML = draft.availableRoles.map(role => {
    const selectedIds = [...(draft.selections.get(role) || [])];
    const names = selectedIds.map(id => peopleById.get(id)?.name).filter(Boolean);
    return maintenancePickerCard(draft, role, selectedIds, peopleById, false, draft.lockedRoles?.has(role));
  }).join("");
  syncMaintenancePickerNames();
}

function renderMaintenanceDispatchPicker() {
  const draft = state.maintenanceDispatchDraft;
  const picker = $("#maintenancePeoplePicker");
  if (!draft || !picker) return;
  const activeSelection = draft.selections.get(draft.activeRole) || new Set();
  const activeOrder = draft.selectionOrder.get(draft.activeRole) || new Map();
  const selected = draft.people.filter(person => activeSelection.has(person.id) && personnelSelectionMatches(person, draft.team)).sort((a, b) => (activeOrder.get(a.id) ?? 0) - (activeOrder.get(b.id) ?? 0));
  const term = draft.search.trim().toLocaleLowerCase("zh-CN");
  const candidates = draft.people.filter(person => {
    if (activeSelection.has(person.id)) return false;
    const teamMatches = personnelSelectionMatches(person, draft.team);
    const searchable = [person.name, person.employeeNo, person.username, person.id]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase("zh-CN");
    return teamMatches && (!term || searchable.includes(term));
  }).sort((a, b) => (a.team || "").localeCompare(b.team || "", "zh-CN") || a.name.localeCompare(b.name, "zh-CN"));
  picker.innerHTML = [...selected.map(person => maintenanceDispatchPersonRow(person, true)), ...candidates.map(person => maintenanceDispatchPersonRow(person, false))].join("") || `<div class="status-line">${draft.people.length ? "没有匹配人员。" : "当前维修数据范围内没有可派工人员，请管理员检查维修数据范围及人员组织配置。"}</div>`;
  const count = $("#maintDispatchSelectedCount");
  const selectedPairs = draft.availableRoles.flatMap(role => [...(draft.selections.get(role) || [])].map(personId => ({ role, personId })));
  if (count) count.textContent = `已选 ${new Set(selectedPairs.map(row => row.personId)).size} 人 · ${new Set(selectedPairs.map(row => row.role)).size} 工种`;
  maintenancePickerIndeterminate(picker, draft);
  renderMaintenanceDispatchRoleGroups();
}

function maintenanceAssignmentsFromForm() {
  const draft = state.maintenanceDispatchDraft;
  if (!draft) return [];
  return draft.availableRoles.flatMap(role => {
    const order = draft.selectionOrder.get(role) || new Map();
    return [...(draft.selections.get(role) || [])]
      .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
      .map(personId => ({ personId, role }));
  });
}

function maintenanceTemporaryReportContext(raw = {}, index = 0) {
  const clientId = String(raw.clientId || `draft-${Date.now()}-${index}-${Math.random().toString(16).slice(2)}`);
  return {
    key: `temporary:${clientId}`,
    clientId,
    ownerType: "subtask",
    ownerId: "",
    testRunPersonIds:raw.testRunPersonIds||[],testRunWorkDate:raw.testRunWorkDate||"",
    selectionId:raw.selectionId||"",
    aircraftGroupId:raw.aircraftGroupId||"",
    aircraftGroupName:raw.aircraftGroupName||"",
    remark:raw.remark||"",
    chapter: String(raw.chapter || raw.cardNo || ""),
    label: String(raw.title || ""),
    category: raw.selectionId || raw.sourceFingerprint || raw.manualManaged ? String(raw.category || "") : subtaskCategories.includes(raw.category) ? raw.category : "其他",
    sourceFingerprint: raw.sourceFingerprint || "",
    importedUnlisted: raw.importedUnlisted === true,
    manualManaged:raw.manualManaged===true||raw.sourceKind==='MANUAL',sourceKind:raw.sourceKind||'',
    standardSnapshot: raw.standardSnapshot || null,
    allocationRole:raw.allocationRole??raw.standardSnapshot?.allocationRole??null,
    reportExplanation: String(raw.reportExplanation || raw.content || ""),
    roles: maintenanceSubtaskRoles(raw.category,raw.allocationRole??raw.standardSnapshot?.allocationRole),
    entries: Array.isArray(raw.entries) ? raw.entries : [],
    standardHours: raw.standardHours ?? "",
    temporary: true
  };
}

function initializeMaintenanceWorkSelections(contexts) {
  const selections = new Map();
  const selectionOrder = new Map();
  contexts.forEach(context => context.roles.forEach(role => {
    const key = `${context.key}|${role}`;
    selections.set(key, new Set());
    selectionOrder.set(key, new Map());
  }));
  let nextOrder = 0;
  contexts.forEach(context => (context.entries || []).forEach(item => {
    const role = context.ownerType === "subtask" ? (maintenanceRoleAliases[item.role] || item.role) : item.role;
    const key = `${context.key}|${role}`;
    if (!selections.has(key)) return;
    selections.get(key).add(item.personId);
    selectionOrder.get(key).set(item.personId, nextOrder++);
  }));
  return { selections, selectionOrder, nextOrder };
}

let maintenanceWorkReportRequest=0;
async function openMaintenanceWorkReportDialog(flightId, reportType = "routine") {
  ensureMaintenanceDialogs();
  const request=++maintenanceWorkReportRequest, user=state.user, page=state.activePage, tab=state.maintenanceTab;
  const current=()=>request===maintenanceWorkReportRequest&&user?.id===state.user?.id&&page===state.activePage&&tab===state.maintenanceTab;
  let report;
  try{({report}=await maintenanceService.getReports(flightId));}
  catch(error){if(!current())return;throw error;}
  if(!current())return;
  if (["nonroutine","nonroutine-create"].includes(reportType)&&["待复核","已确认"].includes(report.flight?.status)){
    await refreshMaintenance().catch(()=>{});
    throw new Error("该维修机会已进入复核或归档；遗漏的非例行工作请由有权复核人员补录。");
  }
  if (!report.canSubmit || (reportType === "routine" && report.canRoutine === false)) throw new Error("当前账号不是该维修机会的可报工参与人");
  const contexts = [];
  if (reportType === "routine") {
    if ((report.routine.dispatchedEntries || []).some(row => !report.routine.roles.includes(row.role)))
      throw new Error("派工工种与维修机会类别不匹配，请联系派工人员核对并取消不适用派工后再报工");
    const releasePersonId = report.release?.personId || "";
    const releasePerson = (report.people || []).find(person => person.id === releasePersonId);
    const releaseEntry = releasePersonId ? [{
      id: report.release.id,
      role: "放行",
      personId: releasePersonId,
      userName: releasePerson?.name || report.release?.userName || "",
      team: releasePerson?.team || report.release?.team || ""
    }] : [];
    contexts.push({
      key: `flight:${flightId}`,
      ownerType: "flight",
      ownerId: flightId,
      label: "例行",
      roles: ["放行", ...report.routine.roles.filter(role => role !== "放行")],
      entries: [...releaseEntry, ...(report.routine.locked ? report.routine.entries : report.routine.dispatchedEntries || [])],
      standardHours: 0
    });
  } else if (reportType === "finalize") {
    contexts.push({
      key: `flight:${flightId}`,
      ownerType: "flight",
      ownerId: flightId,
      label: "例行",
      roles: (report.routine.roles || []).filter(role => role !== "放行"),
      entries: (report.routine.entries || []).filter(item => item.role !== "放行"),
      standardHours: 0
    });
  }
  if (["nonroutine", "finalize"].includes(reportType) || reportType === "nonroutine-create" && (report.nonroutine.manualDraftSubmissionReady || report.nonroutine.importedDraftSubmissionReady && report.nonroutine.draft?.items?.some(item=>item.sourceFingerprint))) (report.nonroutine.items || []).forEach(item => contexts.push({
    key: `subtask:${item.id}`,
    ownerType: "subtask",
    ownerId: item.id,
    testRunPersonIds:item.testRunPersonIds||[],testRunWorkDate:item.testRunWorkDate||"",
    selectionId:item.selectionId||"",
    standardScopeReviewRequired:item.standardScopeReviewRequired===true,
    remark:item.remark||"",
    selectionDefinitionHours:item.selectedRequestedHours,
    chapter: item.chapter || "",
    label: item.title || "",
    category: item.selectionId || item.hourAssessment || report.nonroutine.sourceSelectionRequired ? item.category : subtaskCategories.includes(item.category) ? item.category : "其他",
    hourAssessment: item.hourAssessment || null,
    standardSnapshot: item.hourAssessment?.standard || item.selectionStandard || null,
    reportExplanation: item.reportExplanation || "",
    allocationRole:item.allocationRole??item.selectionStandard?.allocationRole??item.hourAssessment?.allocationRole??item.hourAssessment?.standard?.allocationRole??null,
    roles: maintenanceSubtaskRoles(item.category,item.allocationRole??item.selectionStandard?.allocationRole??item.hourAssessment?.allocationRole??item.hourAssessment?.standard?.allocationRole),
    entries: item.entries || [],
    standardHours: item.standardHours ?? (!item.hourAssessment ? item.selectedRequestedHours : null) ?? "",
    temporary: false
  }));
  if (["nonroutine-create","nonroutine"].includes(reportType)) {
    (report.nonroutine.draft?.items || []).forEach((item, index) => contexts.push(maintenanceTemporaryReportContext(item, index)));
    if (!contexts.length&&!report.nonroutine.sourceSelectionRequired) contexts.push(maintenanceTemporaryReportContext(report.nonroutine.manualDraftSubmissionReady?{manualManaged:true,category:''}:{}, 0));
  }
  const { selections, selectionOrder, nextOrder } = initializeMaintenanceWorkSelections(contexts);
  const isCreateNonroutine = reportType === "nonroutine-create";
  state.maintenanceTestRunAuxOnly=report.nonroutine?.testRunAuxOnly===true;
  state.maintenanceWorkReportDraft = {
    report,
    reportType,
    people: normalizePeople(report.people || []),
    contexts,
    selections,
    selectionOrder,
    nextOrder,
    activeContextKey: contexts[0]?.key || "",
    activeRole: contexts[0]?.roles?.[0] || "",
    team: "",
    search: "",
    feedback: reportType === "nonroutine" || isCreateNonroutine ? "" : report.routine.feedback || "",
    draftVersion: reportType === "routine" ? report.routine.draft?.version ?? 0 : report.nonroutine.draft?.version ?? 0,
    nonroutineRevision: report.nonroutine?.revision || "",
    releasePersonId: report.release?.personId || "",
    releaseEditable: reportType === "routine" && Boolean(report.releaseEditable),
    lockedRelease: report.progress?.batches?.release?.entries?.[0] || report.release || null,
    deletedSubtaskIds: new Set(),
    deletedDraftIds: new Set(),
    composing: false,
    busy: false,
    reason: "",
    message: ""
  };
  if (nonroutineRosterDiff(state.maintenanceWorkReportDraft).length) {
    state.maintenanceWorkReportDraft.message = "原草稿与当前派工名单不同，请核对人员后再保存或提交。";
  }
  renderMaintenanceWorkReportDialog();
  const dialog = $("#maintenanceWorkReportDialog");
  dialog.toggleAttribute('data-maintenance-light-dismiss', ['nonroutine', 'nonroutine-create'].includes(reportType));
  dialog.showModal();
  if (reportType === "routine") {
    dialog.setAttribute("data-routine-report", "");
    lockMaintenanceDataDetailBackground();
  }
  syncMaintenanceWorkReportViewport();
  if(report.nonroutine.sourceSelectionRequired&&(
    reportType==="nonroutine-create"&&!report.nonroutine.draft?.items?.length ||
    reportType==="nonroutine"&&!contexts.length
  ))await openMaintenanceWorkStandardPicker({add:true});
}

async function openMaintenanceWorkStandardPicker({add=false}={}){
  const current=state.maintenanceWorkReportDraft;
  const parent=$('#maintenanceWorkReportDialog');
  if(current?.report.nonroutine.sourceSelectionRequired&&add){
    if(["待复核","已确认"].includes(current.report.flight?.status)){current.message="该维修机会已进入复核或归档，请由有权复核人员补录。";renderMaintenanceWorkReportDialog();return;}
    if(current.busy||!hasRbac('maintenance.standard.view')||!hasRbac('maintenance.nonroutine.create.own'))return;
    current.busy=true;
    current.loadingStandard=true;
    const isCurrent=()=>parent.open&&state.maintenanceWorkReportDraft===current;
    try{
      const {openExecutionStandardPicker}=await import('./maintenance-standard-picker.mjs?v=equal-main-v1');
      if(!isCurrent())return;
      await openExecutionStandardPicker({parent,api:apiRequest,
        flightId:current.report.flight.id,original:{},escapeHtml,entryPoint:'execute',isCurrent,existingIds:current.contexts.filter(item=>item.category!=="试车").map(item=>item.standardSnapshot?.id).filter(Boolean),
        focusFallback:()=>parent.querySelector('[data-maint-select-new-nonroutine]'),onRegistered(value){
          if(!isCurrent())return false;
          const projects=Array.isArray(value)?value:[value];
          for(const project of projects){
            if(current.contexts.some(item=>item.selectionId===project.selectionId))continue;
            const item=maintenanceTemporaryReportContext({clientId:project.selectionId,selectionId:project.selectionId,category:project.category,
              chapter:project.chapter,title:project.title,reportExplanation:project.workScope,standardHours:project.requestedHours,
              standardSnapshot:project.standard,allocationRole:project.allocationRole??project.standard?.allocationRole,manualManaged:true},current.contexts.length);
            current.contexts.push(item);
            for(const role of item.roles){current.selections.set(`${item.key}|${role}`,new Set());current.selectionOrder.set(`${item.key}|${role}`,new Map());}
            current.activeContextKey=item.key;current.activeRole=item.roles[0]||'';
          }
          current.message=projects[0].standard?`已选用 ${projects.length} 项标准工作。尚未保存或提报。`:'已登记并选用，正式报工后进入评议。';
          renderMaintenanceWorkReportDialog();return true;
        }});
    }catch(error){current.message=error.message;}
    finally{if(isCurrent()){current.loadingStandard=false;current.busy=false;if(current.message)renderMaintenanceWorkReportDialog();}}
    return;
  }
  const draft=state.maintenanceWorkReportDraft,context=maintenanceWorkActiveContext();
  if(!draft||draft.busy||!hasRbac('maintenance.standard.view')||!context?.temporary||!(context.manualManaged?draft.report.nonroutine.manualDraftSubmissionReady:context.sourceFingerprint&&draft.report.nonroutine.importedDraftSubmissionReady))return;
  draft.busy=true;draft.loadingStandard=true;draft.message='正在读取标准…';renderMaintenanceWorkReportDialog();
  const isCurrent=()=>parent.open&&state.maintenanceWorkReportDraft===draft;
  try{const module=await import('./maintenance-standard-picker.mjs?v=equal-main-v1');
    if(!isCurrent())return;
    await module.openExecutionStandardPicker({parent,api:apiRequest,isCurrent,focusFallback:()=>parent.querySelector('[data-maint-work-standard]'),flightId:draft.report.flight.id,unlistedLabel:context.sourceFingerprint&&!context.manualManaged?'继续完善当前未收录草稿':undefined,original:{category:context.category,chapter:context.chapter,title:context.label,reportExplanation:context.reportExplanation},escapeHtml,
      async onSelect(selected){if(state.maintenanceWorkReportDraft!==draft||!draft.contexts.includes(context))throw new Error('原报工上下文已变化，请重新打开');
        const result=await apiRequest(`/maintenance/flights/${encodeURIComponent(draft.report.flight.id)}/standards/match`,{method:'POST',body:{standardId:selected.id,standardVersion:selected.version}});
        if(result.status!=='MATCHED')throw new Error('该标准已失效或不适用于原维修机会机型；筛选不代表适用性审批，请核对或新增未收录申请。');
        if(state.maintenanceWorkReportDraft!==draft||!draft.contexts.includes(context))return false;
        const standard=result.standard,allowed=maintenanceSubtaskRoles(standard.category,standard.allocationRole),removed=(context.roles||[]).filter(role=>!allowed.includes(role)).reduce((sum,role)=>sum+(draft.selections.get(`${context.key}|${role}`)?.size||0),0);if(removed&&!window.confirm(`所选标准的类别会移除不适用工种中的${removed}个人员选择，是否继续？`))return false;draft.activeContextKey=context.key;setMaintenanceWorkContextCategory(context,standard.category,standard.allocationRole??"");Object.assign(context,{standardSnapshot:standard,chapter:standard.chapter,label:standard.title,reportExplanation:standard.workScope,standardHours:standard.standardHours});draft.message='已选择标准，尚未保存或正式提报。';renderMaintenanceWorkReportDialog();return true;
      },onUnlisted(){if(state.maintenanceWorkReportDraft!==draft||!draft.contexts.includes(context))return false;
        if(context.sourceFingerprint&&!context.manualManaged){context.standardSnapshot=null;draft.message='继续完善当前原导入草稿；正式提报时重新匹配，仍有标准候选时须先核对选择。';renderMaintenanceWorkReportDialog();return true;}
        const empty=!context.label&&!context.chapter&&!context.reportExplanation&&!context.standardSnapshot&&!maintenanceWorkReportEntries(context).length;
        if(!empty){const next=maintenanceTemporaryReportContext({manualManaged:true,category:''},draft.contexts.length);draft.contexts.push(next);for(const role of next.roles){draft.selections.set(`${next.key}|${role}`,new Set());draft.selectionOrder.set(`${next.key}|${role}`,new Map());}draft.activeContextKey=next.key;draft.activeRole=next.roles[0]||'';}
        draft.message='请填写未收录申请五项并选择参与人员；保存草稿不会启动评议或入账。';renderMaintenanceWorkReportDialog();return true;
      }});
  }catch(error){draft.message=error.message;}finally{if(isCurrent()){draft.loadingStandard=false;draft.busy=false;renderMaintenanceWorkReportDialog();}}
}

function maintenanceWorkActiveContext() {
  const draft = state.maintenanceWorkReportDraft;
  return draft?.contexts.find(item => item.key === draft.activeContextKey) || null;
}

function setMaintenanceWorkContextCategory(context, category, allocationRole) {
  const draft = state.maintenanceWorkReportDraft;
  if (!draft || !context) return false;
  const nextRole=category==="拖机"?(allocationRole || (allocationRole===undefined && context.category===category ? context.allocationRole : null) || "主做"):null;
  if (context.category === category && context.allocationRole === nextRole) return false;
  context.category = category;
  context.allocationRole=nextRole;
  const roles = maintenanceSubtaskRoles(category,context.allocationRole);
  for (const role of context.roles || []) {
    if (roles.includes(role)) continue;
    draft.selections.delete(`${context.key}|${role}`);
    draft.selectionOrder.delete(`${context.key}|${role}`);
  }
  for (const role of roles) {
    const key = `${context.key}|${role}`;
    if (!draft.selections.has(key)) draft.selections.set(key, new Set());
    if (!draft.selectionOrder.has(key)) draft.selectionOrder.set(key, new Map());
  }
  context.roles = roles;
  draft.activeRole = roles.includes(draft.activeRole) ? draft.activeRole : roles[0];
  return true;
}

function maintenanceWorkSelectionKey(role = state.maintenanceWorkReportDraft?.activeRole || "") {
  const draft = state.maintenanceWorkReportDraft;
  return `${draft?.activeContextKey || ""}|${role}`;
}

function maintenanceWorkReportRoleGroups() {
  const draft = state.maintenanceWorkReportDraft;
  if (!draft) return "";
  const context = maintenanceWorkActiveContext();
  if (!context) return "";
  const peopleById = new Map(draft.people.map(person => [person.id, person]));
  return context.roles.map(role => {
    const ids = [...(draft.selections.get(`${context.key}|${role}`) || [])];
    const names = ids.map(id => peopleById.get(id)?.name).filter(Boolean);
    const submitted = draft.report.routine?.roleStatuses?.[role] === "已提报";
    const submittedClass = submitted ? `submitted ${role === "放行" ? "release" : "routine"}` : "";
    if (maintenanceWorkUsesPicker(draft) || (context.category === "拖机" && role === "主做")) return maintenancePickerCard(draft, role, ids, peopleById, true, !maintenanceWorkRoleEditable(role));
    return `<button class="maintenance-work-role ${draft.activeRole === role ? "active" : ""} ${submittedClass}" type="button" data-maint-work-role="${escapeHtml(role)}"><span><strong>${escapeHtml(role)}</strong><small>${submitted ? "已提报" : `${ids.length} 人`}</small></span><em>${escapeHtml(names.slice(0, 3).join("、"))}${names.length > 3 ? ` +${names.length - 3}` : ""}</em></button>`;
  }).join("");
}

function maintenanceWorkRoleEditable(role = state.maintenanceWorkReportDraft?.activeRole) {
  const draft = state.maintenanceWorkReportDraft;
  if (!draft) return false;
  if (draft.reportType === "finalize" && role === "放行") return false;
  if (draft.reportType === "routine" && role === "放行") return draft.releaseEditable;
  if (draft.reportType === "routine" && (draft.report.routine.locked || draft.report.routine?.roleStatuses?.[role] === "已提报")) return false;
  return true;
}

function maintenanceWorkReportPersonRow(person, selected) {
  const draft = state.maintenanceWorkReportDraft;
  const role = draft?.activeRole || "";
  if (maintenanceWorkUsesPicker(draft)) selected = maintenancePickerPersonState(draft, person.id, true).full;
  const contextId = String(draft?.activeContextKey || "context").replace(/[^a-zA-Z0-9_-]/g, "-");
  const id = `maint-work-person-${contextId}-${role}-${person.id}`;
  const isRelease = !maintenanceWorkUsesPicker(draft) && role === "放行";
  const editable = maintenanceWorkRoleEditable();
  return `<div class="maintenance-person-row ${selected ? "selected" : ""} ${editable ? "" : "locked"}"><input id="${escapeHtml(id)}" type="${isRelease ? "radio" : "checkbox"}" ${isRelease ? `name="maint-final-release-${escapeHtml(contextId)}"` : ""} data-maint-work-person="${escapeHtml(person.id)}" ${selected ? "checked" : ""} ${editable ? "" : "disabled"}><label class="maintenance-person-info" for="${escapeHtml(id)}"><strong>${escapeHtml(person.name)}${personnelCadreBadgeHtml(person)}</strong><small>${escapeHtml(isCadrePerson(person) ? person.department || "未设置" : personnelSelectionLabel(person))}</small></label><span class="maintenance-person-role">${escapeHtml(role)}</span></div>`;
}

function renderMaintenanceWorkReportPicker() {
  const draft = state.maintenanceWorkReportDraft;
  if (!draft) return "";
  if (!draft.activeRole) return '<div class="status-line">当前维修机会没有非放行工种。</div>';
  const key = maintenanceWorkSelectionKey();
  const selectedIds = draft.selections.get(key) || new Set();
  const order = draft.selectionOrder.get(key) || new Map();
  const term = draft.search.trim().toLocaleLowerCase("zh-CN");
  const selected = draft.people.filter(person => selectedIds.has(person.id) && personnelSelectionMatches(person, draft.team)).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  const candidates = draft.people.filter(person => {
    if (selectedIds.has(person.id)) return false;
    const teamMatch = personnelSelectionMatches(person, draft.team);
    const searchable = [person.name, person.employeeNo, person.username, person.id]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase("zh-CN");
    return teamMatch && (!term || searchable.includes(term));
  }).sort((a, b) => String(a.team || "").localeCompare(String(b.team || ""), "zh-CN") || a.name.localeCompare(b.name, "zh-CN"));
  return [...selected.map(person => maintenanceWorkReportPersonRow(person, true)), ...candidates.map(person => maintenanceWorkReportPersonRow(person, false))].join("") || '<div class="status-line">没有匹配人员。</div>';
}

function refreshMaintenanceWorkReportPicker() {
  const picker = $("#maintenanceWorkReportPicker");
  if (picker) picker.innerHTML = renderMaintenanceWorkReportPicker();
  if (maintenanceWorkUsesPicker(state.maintenanceWorkReportDraft)) maintenancePickerIndeterminate(picker, state.maintenanceWorkReportDraft, true);
}

function testRunInputHtml(item,people,fallbackDate,attr,disabled=false){
  const ids=item.testRunPersonIds||[],date=item.testRunWorkDate||fallbackDate||'';
  const lock=disabled?'disabled':'';
  const pick=(index,label)=>`<label>${label}<select ${attr(index)} ${lock}><option value="">${index===0?'请选择':'可不选'}</option>${people.map(p=>`<option value="${escapeHtml(p.id)}" ${ids[index]===p.id?'selected':''}>${escapeHtml((p.name||p.userName||'')+((p.employeeNo||p.team)?' · '+(p.employeeNo||p.team):''))}</option>`).join('')}</select></label>`;
  return `<fieldset class="maintenance-temporary-fields"><legend>试车架次（独立，不计工时）</legend><label>实际作业日期<input type="date" ${attr('date')} ${lock} value="${escapeHtml(date)}"></label>${pick(0,'试车人 1')}${pick(1,'试车人 2（可选）')}<p class="status-line">每条确认记录独立计 1 架次；两人各 0.5。辅助人员在下方工时分区填写。</p></fieldset>`;
}
function changeTestRunInput(item,slot,value){
  if(!item)return;if(slot==='date'){item.testRunWorkDate=value;return;}
  item.testRunPersonIds=[...(item.testRunPersonIds||[])];
  item.testRunPersonIds[Number(slot)]=value;
}
document.addEventListener('change',event=>{
 const target=event.target;
 if(target?.matches?.('[data-maint-test-run]'))changeTestRunInput(maintenanceWorkActiveContext(),target.dataset.maintTestRun,target.value);
 if(target?.matches?.('[data-maint-review-test-run]'))changeTestRunInput(state.maintenanceReviewDraft?.newSubtasks.find(item=>item.ownerId===target.dataset.maintReviewNewId),target.dataset.maintReviewTestRun,target.value);
});
function renderMaintenanceWorkReportDialog() {
  const draft = state.maintenanceWorkReportDraft;
  const body = $("#maintenanceWorkReportDialogBody");
  if (!draft || !body) return;
  const categoryOptions = personnelSelectionOptionsHtml(draft.people, draft.team);
  const context = maintenanceWorkActiveContext();
  const total = [...draft.selections.values()].reduce((sum, ids) => sum + ids.size, 0);
  const { flight } = draft.report;
  const isCreateNonroutine = draft.reportType === "nonroutine-create";
  const importedSubmissionPending = draft.contexts.some(item=>item.sourceFingerprint&&item.sourceKind!=='MANUAL')&&draft.report.nonroutine.importedDraftSubmissionReady!==true || draft.contexts.some(item=>item.manualManaged)&&draft.report.nonroutine.manualDraftSubmissionReady!==true;
  const lockedStandard = Boolean(context?.standardSnapshot || context?.selectionId || draft.report.nonroutine.sourceSelectionRequired);
  const availableCategories = lockedStandard ? [context?.category||""] : context?.sourceFingerprint || context?.manualManaged || context?.hourAssessment ? [...new Set([...activeNonroutineCategories,context?.category].filter(Boolean))] : maintenanceLegacyCategories(context?.temporary?"":context?.category);

  const title = importedSubmissionPending ? "非例行草稿" : draft.reportType === "routine" ? "例行报工" : draft.reportType === "nonroutine" ? "非例行报工" : isCreateNonroutine ? "新增非例行并报工" : "报工确认";
  const showContextTabs = draft.contexts.length > 1 || isCreateNonroutine || draft.reportType === "nonroutine";
  const contextTabs = showContextTabs ? `<div class="maintenance-report-contexts">${draft.contexts.map((item, index) => {
    const createLabel = isCreateNonroutine ? `单项${index + 1}` : item.label || `单项${index + 1}`;
    const removable = (["finalize", "nonroutine"].includes(draft.reportType) && item.ownerType === "subtask" && hasRbac("maintenance.nonroutine.delete.own")) || (isCreateNonroutine && draft.contexts.length > 1 && hasRbac("maintenance.nonroutine.delete.own"));
    const deleteAttribute = isCreateNonroutine ? `data-maint-remove-temp-nonroutine="${escapeHtml(item.key)}"` : `data-maint-delete-report-subtask="${escapeHtml(item.key)}"`;
    return `<div class="maintenance-report-context-wrap"><button type="button" class="maintenance-report-context ${item.key === draft.activeContextKey ? "active" : ""}" data-maint-work-context="${escapeHtml(item.key)}"><strong>${escapeHtml(createLabel)}</strong>${!isCreateNonroutine && item.ownerType === "subtask" ? `<small>${item.standardHours!==null&&item.standardHours!==undefined&&item.standardHours!=='' ? `${escapeHtml(item.standardHours)}h` : "未填写工时"}</small>` : ""}</button>${removable ? `<button class="maintenance-report-context-delete" type="button" ${deleteAttribute} title="删除当前单项" aria-label="删除${escapeHtml(createLabel)}">×</button>` : ""}</div>`;
  }).join("")}</div>` : "";
  const activeFeedback = context?.ownerType === "subtask"
    ? lockedStandard ? `<label class="maintenance-work-feedback">工作描述<textarea rows="2" data-maint-temp-field="reportExplanation" readonly>${escapeHtml(context.reportExplanation||"")}</textarea></label>`
    : `<label class="maintenance-work-feedback">${isCreateNonroutine ? "工作描述" : "非例行报工说明"}<textarea rows="${isCreateNonroutine ? 4 : 2}" data-maint-temp-field="reportExplanation" ${context.standardSnapshot ? "readonly" : ""} placeholder="描述本项工作的具体内容和范围，作为标准核对及工时评议依据。">${escapeHtml(context.reportExplanation || "")}</textarea></label>`
    : ["routine", "finalize"].includes(draft.reportType)
      ? `<label class="maintenance-work-feedback">例行报工说明<textarea id="maintWorkReportFeedback" rows="2" ${draft.reportType === "routine" && draft.report.routine.locked ? "readonly" : ""} placeholder="填写例行反馈说明（可选）">${escapeHtml(draft.feedback)}</textarea></label>`
      : "";
  let temporaryFields = "";
  if (context?.ownerType === "subtask") {
    const chapterField = `<label class="maintenance-temp-chapter">${isCreateNonroutine ? "ATA章节" : "章节"}<input data-maint-temp-field="chapter" ${lockedStandard ? "readonly" : ""} value="${escapeHtml(context.chapter || "")}" placeholder="${isCreateNonroutine ? "请输入ATA章节" : "填写章节"}"></label>`;
    const categoryField = `<label class="maintenance-temp-category">${isCreateNonroutine ? "工作类别" : "类别"}<select data-maint-temp-field="category" ${lockedStandard ? "disabled" : ""}>${context.sourceFingerprint || context.manualManaged ? '<option value="">请选择类别</option>' : ""}${optionList(availableCategories, lockedStandard || context.sourceFingerprint || context.manualManaged || context.hourAssessment ? context.category : subtaskCategories.includes(context.category) ? context.category : "其他")}</select></label>`;
    const hoursField = `<label class="maintenance-temp-hours">${isCreateNonroutine ? "提报工时（小时）" : "工时"}<input type="number" min="${lockedStandard ? "0" : "0.1"}" step="0.1" data-maint-temp-field="standardHours" ${lockedStandard || context.hourAssessment?.pending ? "readonly" : ""} value="${escapeHtml(context.standardHours ?? "")}" placeholder="${isCreateNonroutine ? "请输入提报工时" : "小时"}"></label>`;
    const titleField = `<label class="maintenance-temp-title">${isCreateNonroutine ? "工作标题" : "标题"}<input data-maint-temp-field="title" ${lockedStandard ? "readonly" : ""} value="${escapeHtml(context.label)}" placeholder="${isCreateNonroutine ? "请输入工作标题" : "填写标题"}"></label>`;
    temporaryFields = isCreateNonroutine
      ? `<div class="maintenance-temporary-fields nr-report-fields">${categoryField}${chapterField}${titleField}${activeFeedback}${hoursField}</div>`
      : `<div class="maintenance-temporary-fields">${chapterField}${categoryField}${hoursField}${titleField}</div>`;
  }
  const lockedRelease = draft.reportType === "finalize" && draft.lockedRelease
    ? `<div class="maintenance-locked-release"><strong>放行（已锁定）</strong><span>${escapeHtml(draft.lockedRelease.userName || "-")} · ${escapeHtml(draft.lockedRelease.team || "未设置")}</span></div>`
    : "";
  const routineChanges = draft.reportType === "routine" ? maintenanceRoutineAssignmentChanges() : null;
  const nrChanged = nonroutineRosterDiff(draft).length > 0;
  const rosterChanged = routineChanges && (routineChanges.added.length || routineChanges.removedAssignmentIds.length);
  body.innerHTML = `<div class="dialog-head maintenance-dispatch-head"><h2>${title} <small>${escapeHtml(maintenanceDisplayFlightNo(flight))} · ${escapeHtml(flight.aircraftNo)} · ${escapeHtml(flight.aircraftType || "-")} · ${escapeHtml(flight.opportunity)}</small></h2><button class="icon-btn" data-close="maintenanceWorkReportDialog" type="button">×</button></div>
    <form id="maintenanceWorkReportForm" class="entry-grid ${context?.sourceFingerprint || context?.manualManaged ? "maintenance-imported-draft" : ""}">
      ${draft.reportType === "routine" && flight.routineHoursRule && !(flight.routineHoursRule.baseHours > 0) ? '<p class="status-line">此机型／维修机会未配置标准工时，可保存草稿，请联系管理员配置后再提交。</p>' : ""}
      ${draft.reportType === "routine" && draft.report.routine.legacyRosterDiffers ? '<p class="status-line" role="status">旧草稿人员与正式名单不同，已按正式名单显示，请重新核对。</p>' : ""}
      ${contextTabs}
      ${draft.report.nonroutine.sourceSelectionRequired&&["nonroutine","nonroutine-create"].includes(draft.reportType)&&hasRbac("maintenance.nonroutine.create.own")&&hasRbac("maintenance.standard.view")?`<button class="btn secondary" type="button" data-maint-select-new-nonroutine ${draft.busy?'disabled':''}>从已评议数据库选择</button>`:''}
      ${!draft.report.nonroutine.sourceSelectionRequired&&["nonroutine", "finalize", "nonroutine-create"].includes(draft.reportType) && !(draft.reportType==='finalize'&&draft.report.nonroutine.manualDraftSubmissionReady) && hasRbac("maintenance.nonroutine.create.own") ? `<button class="btn secondary maintenance-add-temp-report" type="button" data-maint-add-temp-nonroutine>${isCreateNonroutine ? "新增" : "增加临时非例行"}</button>` : ""}
      ${context?.standardScopeReviewRequired?'<p role="status">新版标准的适用范围已变化，请人工核对原报工及新版范围。</p>':''}
      ${context?.aircraftGroupName&&context.selectionId?`<p>提报机型组 ${escapeHtml(context.aircraftGroupName)}</p>`:''}
      ${context?.temporary&&!context?.selectionId&&!context?.standardSnapshot&&draft.report.nonroutine.aircraftGroups?`<label>适用机型组<select data-maint-temp-field="aircraftGroupId" required><option value="">请选择机型组</option>${draft.report.nonroutine.aircraftGroups.map(group=>`<option value="${escapeHtml(group.id)}" ${group.id===context.aircraftGroupId?'selected':''}>${escapeHtml(group.name)}</option>`).join('')}</select></label>${draft.report.nonroutine.aircraftGroups.length===0?'<p>没有可用机型组，请联系维护人员。</p>':context.aircraftGroupId&&draft.report.nonroutine.suggestedAircraftGroupId&&context.aircraftGroupId!==draft.report.nonroutine.suggestedAircraftGroupId?'<p>所选组与当前机会识别组不同，请评议时核对。</p>':''}`:''}
      ${context?.sourceFingerprint && !context?.manualManaged ? `<p class="status-line">${!context.standardSnapshot ? "未收录 · Excel预录入 · 草稿" : `已收录 · Excel预录入 · 标准V${escapeHtml(context.standardSnapshot?.version || "")}`}${importedSubmissionPending ? " · 可保存或删除，正式报工功能尚未开放" : ""}</p>` : ""}
      ${context?.hourAssessment?.reviewPending ? '<p class="status-line">待评议</p>' : ""}
      ${context?.sourceFingerprint&&!context.manualManaged?`<button class="btn secondary" type="button" data-maint-work-standard ${draft.busy||!hasRbac('maintenance.standard.view')||!draft.report.nonroutine.importedDraftSubmissionReady?'disabled':''}>选标准 / 继续完善当前草稿</button>`:''}
      ${context?.manualManaged&&!context.selectionId&&!draft.report.nonroutine.sourceSelectionRequired?`<p class="status-line">${context.standardSnapshot?`已收录 · 手工草稿 · 标准V${escapeHtml(context.standardSnapshot.version)}`:'未收录 · 手工草稿 · 正式提报后才启动评议，保存不入账。'}</p><button class="btn secondary" type="button" data-maint-work-standard ${draft.busy||!hasRbac('maintenance.standard.view')||!draft.report.nonroutine.manualDraftSubmissionReady?'disabled':''}>选标准 / 新增未收录工作</button>`:''}
      ${temporaryFields}
      ${context?.ownerType==='subtask'&&context.category==='试车'&&(draft.report.nonroutine.testRunSortiesEnabled||context.testRunPersonIds?.length)?testRunInputHtml(context,draft.people,draft.report.flight.date,(slot)=>'data-maint-test-run="'+slot+'"',draft.reportType==='finalize'):''}
      ${draft.report.dispatchDraftReviewTypes?.includes(draft.reportType === "routine" ? "routine" : "nonroutine") ? '<p class="status-line" role="status">派工人员已调整，请核对当前报工草稿中的作业人员。</p>' : ""}
      ${lockedRelease}
      <div class="maintenance-work-role-groups">${maintenanceWorkReportRoleGroups() || '<div class="status-line">当前没有需要选择人员的工种。</div>'}</div>
      ${context ? `<div class="maintenance-picker-tools"><select id="maintWorkReportTeam" aria-label="人员分类">${categoryOptions}</select><span class="maintenance-selected-count">已选 ${total} 人次</span><input id="maintWorkReportSearch" class="search" type="search" value="${escapeHtml(draft.search)}" placeholder="姓名 / 工号" aria-label="搜索姓名或工号" autocomplete="off"></div><div id="maintenanceWorkReportPicker" class="maintenance-people-picker">${renderMaintenanceWorkReportPicker()}</div>` : ""}
      ${isCreateNonroutine && context?.ownerType === "subtask" ? "" : activeFeedback}
      <div class="maintenance-review-message ${draft.message ? "show" : ""}" role="status" aria-live="polite">${escapeHtml(draft.message)}</div>
<div class="form-actions maintenance-work-report-actions">${isCreateNonroutine && Number(draft.draftVersion || 0) > 0 && hasRbac("maintenance.nonroutine.delete.own") ? `<button class="btn danger secondary" type="button" data-maint-work-delete-draft ${draft.busy ? "disabled" : ""}>删除草稿</button>` : ""}<button class="btn secondary" type="button" data-close="maintenanceWorkReportDialog">取消</button>${isCreateNonroutine ? `<button class="btn secondary" type="button" data-maint-work-save-draft ${draft.busy ? "disabled" : ""}>${nrChanged ? "保存并更新人员" : "暂存"}</button>` : draft.reportType === "routine" ? `<button class="btn secondary" type="button" data-maint-work-save-routine ${draft.busy || (draft.report.routine.locked && !rosterChanged) ? "disabled" : ""}>${rosterChanged ? "保存并更新人员" : "暂存"}</button>` : draft.reportType === "nonroutine" ? `<button class="btn secondary" type="button" data-maint-work-save-nonroutine ${draft.busy ? "disabled" : ""}>${nrChanged ? "保存并更新人员" : "暂存"}</button>` : draft.reportType === "finalize" ? `<button class="btn secondary" type="button" data-maint-work-save-confirmation ${draft.busy ? "disabled" : ""}>保存</button>` : ""}<button class="btn" type="button" data-maint-work-submit ${draft.busy || importedSubmissionPending || (draft.reportType === "routine" && draft.report.routine.locked) ? "disabled" : ""}>${importedSubmissionPending ? "正式报工（待开放）" : draft.reportType === "finalize" ? "确认并提交复核" : draft.reportType === "routine" ? "提交" : "提交并锁定"}</button></div>
    </form>`;
  if (maintenanceWorkUsesPicker(draft)) {
    maintenancePickerIndeterminate($("#maintenanceWorkReportPicker"), draft, true);
  }
  if (maintenanceWorkUsesPicker(draft) || context?.category === "拖机") syncMaintenancePickerNames();
}

function maintenanceWorkReportEntries(context = maintenanceWorkActiveContext(), { includeRelease = false } = {}) {
  const draft = state.maintenanceWorkReportDraft;
  if (!draft || !context) return [];
  return context.roles.filter(role => includeRelease || role !== "放行").flatMap(role => [...(draft.selections.get(`${context.key}|${role}`) || [])].map(personId => ({ role, personId })));
}

function maintenanceRoutineAssignmentChanges() {
  const draft = state.maintenanceWorkReportDraft;
  const context = draft.contexts.find(item => item.ownerType === "flight");
  if (!context) return { added:[], removedAssignmentIds:[] };
  const chosen = maintenanceWorkReportEntries(context, {includeRelease:true});
  const original = context.entries;
  const matches = (a,b) => a.role === b.role && a.personId === b.personId;
  return {
    added: chosen.filter(row => !original.some(item => matches(row, item))),
    removedAssignmentIds: original.filter(row => !chosen.some(item => matches(row, item))).map(row => row.id)
  };
}

function confirmMaintenanceRoutineAssignments(changes, submit) {
  const draft = state.maintenanceWorkReportDraft;
  if (!maintenanceWorkReleaseUserId()) {
    draft.message = "放行必须且只能选择一人。";
    renderMaintenanceWorkReportDialog();
    return false;
  }
  const names = new Map(draft.people.map(person => [person.id, person.name]));
  const removed = draft.contexts[0].entries.filter(row => changes.removedAssignmentIds.includes(row.id));
  const lines = [
    ...removed.map(row => `${row.role} · 移除 ${row.userName || names.get(row.personId) || row.personId}`),
    ...changes.added.map(row => `${row.role} · 新增 ${names.get(row.personId) || row.personId}`)
  ];
  if (!lines.length) return !submit || window.confirm("确认例行报工人员填写完整。");
  return window.confirm([`确认更新正式人员名单${submit ? "并提交例行报工" : ""}？`, ...lines].join("\n"));
}

function maintenanceWorkReleaseUserId() {
  const draft = state.maintenanceWorkReportDraft;
  const context = draft?.contexts.find(item => item.ownerType === "flight");
  return context ? [...(draft.selections.get(`${context.key}|放行`) || [])][0] || "" : "";
}

function maintenanceNonroutinePayload({ preserveIncomplete = false } = {}) {
  const draft = state.maintenanceWorkReportDraft;
  return draft.contexts.filter(context => context.ownerType === "subtask").map(context => ({
    id: context.temporary ? "" : context.ownerId,
    clientId: context.clientId || "",
    temporary: !!context.temporary,
    ...(context.selectionId?{selectionId:context.selectionId}:{}),
    ...(context.aircraftGroupId&&!context.selectionId&&!context.standardSnapshot?{aircraftGroupId:context.aircraftGroupId}:{}),
    ...((!context.selectionId&&(context.manualManaged||context.sourceFingerprint))?{manualManaged:context.manualManaged===true,standardId:context.standardSnapshot?.id||'',standardVersion:context.standardSnapshot?.version??null}:{}),
    chapter: context.chapter || "",
    title: context.label,
    category: context.selectionId || draft.report.nonroutine.sourceSelectionRequired || context.sourceFingerprint || context.manualManaged || context.hourAssessment ? context.category : subtaskCategories.includes(context.category) ? context.category : "其他",
    standardHours: context.selectionId && !context.hourAssessment
      ? (context.temporary ? (context.standardHours === '' ? null : context.standardHours) : context.selectionDefinitionHours ?? null)
      : preserveIncomplete ? context.standardHours : context.standardHours === '' ? null : Number(context.standardHours),
    reportExplanation: context.reportExplanation || "",
    ...(context.category==="拖机"&&context.allocationRole?{allocationRole:context.allocationRole}:{}),
    remark: context.remark || "",
    ...(context.category==='试车'&&(draft.report.nonroutine.testRunSortiesEnabled||context.testRunPersonIds?.length)?{testRunPersonIds:(context.testRunPersonIds||[]).filter(Boolean),testRunWorkDate:context.testRunWorkDate||draft.report.flight.date}:{}),
    entries: maintenanceWorkReportEntries(context)
  }));
}

function nonroutineRosterDiff(draft) {
  if (!["nonroutine","nonroutine-create"].includes(draft.reportType)) return [];
  const names = new Map(draft.people.map(person=>[person.id,person.name]));
  const lines = [];
  for (const context of draft.contexts) {
    const item = context.temporary
      ? draft.report.nonroutine.draft?.items?.find(row=>row.clientId===context.clientId)
      : draft.report.nonroutine.items.find(row=>row.id===context.ownerId);
    const before = item?.dispatchedEntries || item?.entries || [];
    const after = maintenanceWorkReportEntries(context);
    const changes = (a,b,verb) => a.filter(row=>!b.some(other=>other.role===row.role && other.personId===row.personId))
      .map(row=>verb+" "+row.role+" · "+(row.userName || names.get(row.personId) || "人员待核对"));
    const delta = [...changes(before,after,"移除"),...changes(after,before,"新增")];
    if (delta.length) lines.push([context.label || "未命名工作",...delta].join("\n"));
  }
  return lines;
}

function confirmNonroutineRoster(draft,submit=false) {
  const changes = nonroutineRosterDiff(draft);
  return !changes.length || window.confirm([
    submit ? "确认更新人员并提交整批非例行报工？" : "确认更新非例行人员？",
    ...changes, "保存后将同步更新相关人员的执行任务。"
  ].join("\n\n"));
}

function nonroutineRosterRequest(draft) {
  return {syncRoster:true,revision:draft.nonroutineRevision,deletedDraftIds:[...draft.deletedDraftIds],
    deletedSubtaskIds:[...draft.deletedSubtaskIds]};
}

function showMaintenanceWorkNotice(message) {
  const panel=$("#maintenancePanel");
  if(!panel)return;
  let notice=$("#maintenanceWorkNotice");
  if(!notice){
    notice=document.createElement("p");
    notice.id="maintenanceWorkNotice";
    notice.className="status-line maintenance-work-notice";
    notice.setAttribute("role","status");
    notice.setAttribute("aria-live","polite");
    notice.setAttribute("aria-atomic","true");
    panel.before(notice);
  }
  notice.textContent=message;
}

async function saveMaintenanceNonroutineDraft() {
  const draft = state.maintenanceWorkReportDraft;
  if (!draft || draft.reportType !== "nonroutine-create" || draft.busy) return;
  if (!confirmNonroutineRoster(draft)) return;
  draft.busy = true;
  draft.message = "正在保存共享草稿，请勿重复点击。";
  renderMaintenanceWorkReportDialog();
  try {
    const items = maintenanceNonroutinePayload({preserveIncomplete:true});
    const changes = nonroutineRosterRequest(draft);
    const mixed = draft.report.nonroutine.manualDraftSubmissionReady && items.some(item=>!item.temporary);
    const result = mixed
      ? await maintenanceService.submitReport(draft.report.flight.id,"nonroutine",{
          mode:"save",...changes,items,draftVersion:draft.draftVersion
        })
      : await maintenanceService.saveNonroutineDraft(draft.report.flight.id,{
          ...changes,items:items.filter(item=>item.temporary),version:draft.draftVersion
        });
    showMaintenanceWorkNotice(result.needsRoutineDispatch?"草稿已保存。人员已更新，请联系管理端补派例行报工人员。":"共享草稿已保存，尚未正式提报。");
    draft.draftVersion = result.draft?.version ?? draft.draftVersion;
    closeDialog($("#maintenanceWorkReportDialog"));
    await refreshMaintenance();
  } catch (error) {
    draft.busy = false;
    draft.message = error.message;
    renderMaintenanceWorkReportDialog();
  }
}

async function deleteMaintenanceNonroutineDraft() {
  const draft = state.maintenanceWorkReportDraft;
  if (!draft || draft.reportType !== "nonroutine-create" || draft.busy || Number(draft.draftVersion || 0) <= 0) return;
  if (!confirm("确定删除整份非例行共享草稿吗？删除后其他派工人员也无法继续查看。")) return;
  draft.busy = true;
  draft.message = "正在删除共享草稿...";
  renderMaintenanceWorkReportDialog();
  try {
    await maintenanceService.deleteNonroutineDraft(draft.report.flight.id, draft.draftVersion);
    closeDialog($("#maintenanceWorkReportDialog"));
    await refreshMaintenance();
  } catch (error) {
    draft.busy = false;
    draft.message = error.message;
    renderMaintenanceWorkReportDialog();
  }
}

async function saveMaintenanceRoutineDraft() {
  const draft = state.maintenanceWorkReportDraft;
  if (!draft || draft.reportType !== "routine" || draft.busy) return;
  draft.feedback = $("#maintWorkReportFeedback")?.value ?? draft.feedback ?? "";
  const assignmentChanges = maintenanceRoutineAssignmentChanges();
  if (!confirmMaintenanceRoutineAssignments(assignmentChanges, false)) return;
  draft.busy = true;
  draft.message = "正在保存例行草稿，请勿重复点击。";
  renderMaintenanceWorkReportDialog();
  try {
    await maintenanceService.saveRoutineDraft(draft.report.flight.id, {
      assignmentChanges,
      expectedUpdatedAt:draft.report.flight.updatedAt,
      reportRevision: draft.report.routine.reportRevision,
      feedback: draft.feedback,
      version: draft.draftVersion
    });
    showMaintenanceWorkNotice("例行草稿已保存，尚未正式提报。");
    closeDialog($("#maintenanceWorkReportDialog"));
    await refreshMaintenance();
  } catch (error) {
    draft.busy = false;
    draft.message = error.message;
    renderMaintenanceWorkReportDialog();
  }
}

async function saveMaintenanceNonroutineReport() {
  const draft = state.maintenanceWorkReportDraft;
  if (!draft || draft.reportType !== "nonroutine" || draft.busy) return;
  if (!confirmNonroutineRoster(draft)) return;
  draft.busy = true;
  draft.message = "正在保存非例行草稿，请勿重复点击。";
  renderMaintenanceWorkReportDialog();
  try {
    const result = await maintenanceService.submitReport(draft.report.flight.id, "nonroutine", {
      mode: "save",
      ...nonroutineRosterRequest(draft),
      items: maintenanceNonroutinePayload({ preserveIncomplete: true }),
      draftVersion:draft.draftVersion
    });
    showMaintenanceWorkNotice(result.needsRoutineDispatch?"草稿已保存。人员已更新，请联系管理端补派例行报工人员。":"非例行草稿已保存，尚未正式提报。");
    closeDialog($("#maintenanceWorkReportDialog"));
    await refreshMaintenance();
  } catch (error) {
    draft.busy = false;
    draft.message = error.message;
    renderMaintenanceWorkReportDialog();
  }
}

async function submitMaintenanceWorkReport() {
  const draft = state.maintenanceWorkReportDraft;
  if (!draft || draft.busy) return;
  if(draft.report.nonroutine?.sourceSelectionRequired&&["nonroutine","nonroutine-create"].includes(draft.reportType)&&!draft.contexts.length){
    draft.message="请先选择已评议标准或新增未收录工作。";renderMaintenanceWorkReportDialog();return;
  }
  draft.feedback = $("#maintWorkReportFeedback")?.value ?? draft.feedback ?? "";
  const assignmentChanges = draft.reportType === "routine" ? maintenanceRoutineAssignmentChanges() : null;
  if (["nonroutine","nonroutine-create"].includes(draft.reportType) && !confirmNonroutineRoster(draft,true)) return;
  if (assignmentChanges && !confirmMaintenanceRoutineAssignments(assignmentChanges, true)) return;
  draft.releasePersonId = maintenanceWorkReleaseUserId() || draft.releasePersonId;
  draft.busy = true;
  draft.message = draft.reportType === "finalize" ? "正在提交复核，请勿重复点击。" : "正在提交报工，请勿重复点击。";
  renderMaintenanceWorkReportDialog();
  try {
    let notice="例行已提报。";
    if (draft.reportType === "routine") await maintenanceService.submitReport(draft.report.flight.id, "routine", {
      assignmentChanges,
      feedback: draft.feedback,
      version: draft.report.progress?.batches?.routine?.version ?? null,
      draftVersion: draft.draftVersion
    });
    else if (["nonroutine", "nonroutine-create"].includes(draft.reportType)) {
      const result = await maintenanceService.submitReport(draft.report.flight.id, "nonroutine", {
        mode: "submit",
        ...nonroutineRosterRequest(draft),
        items: maintenanceNonroutinePayload(),
        version: draft.report.progress?.batches?.nonroutine?.version ?? null,
        draftVersion: draft.draftVersion
      });
      notice=result.needsRoutineDispatch?"非例行已提报。人员已更新，请联系管理端补派例行报工人员。":"非例行已提报。";
    } else {const {flight}=await maintenanceService.finalizeReports(draft.report.flight.id, { routineEntries: draft.contexts.find(item => item.ownerType === "flight") ? maintenanceWorkReportEntries(draft.contexts.find(item => item.ownerType === "flight")) : [], nonroutineItems: maintenanceNonroutinePayload(), deletedSubtaskIds: [...draft.deletedSubtaskIds], feedback: draft.feedback });
      notice=flight?.status==="待复核"?"已提交，待复核。":flight?.status==="已确认"?"任务已确认，绩效结算以工时账期为准。":"报工确认已提交，请在任务列表核对状态。";
    }
    showMaintenanceWorkNotice(notice);
    closeDialog($("#maintenanceWorkReportDialog"));
    await refreshMaintenance();
  } catch (error) {
    draft.busy = false;
    draft.message = error.message;
    renderMaintenanceWorkReportDialog();
  }
}

async function saveMaintenanceReportConfirmation() {
  const draft = state.maintenanceWorkReportDraft;
  if (!draft || draft.reportType !== "finalize" || draft.busy) return;
  draft.feedback = $("#maintWorkReportFeedback")?.value ?? draft.feedback ?? "";
  draft.releasePersonId = maintenanceWorkReleaseUserId() || draft.releasePersonId;
  draft.busy = true;
  draft.message = "正在保存报工确认内容...";
  renderMaintenanceWorkReportDialog();
  try {
    await maintenanceService.saveReportConfirmation(draft.report.flight.id, {
      releasePersonId: draft.releasePersonId,
      routineEntries: draft.contexts.find(item => item.ownerType === "flight") ? maintenanceWorkReportEntries(draft.contexts.find(item => item.ownerType === "flight")) : [],
      nonroutineItems: maintenanceNonroutinePayload(),
      deletedSubtaskIds: [...draft.deletedSubtaskIds],
      feedback: draft.feedback
    });
    closeDialog($("#maintenanceWorkReportDialog"));
    await refreshMaintenance();
  } catch (error) {
    draft.busy = false;
    draft.message = error.message;
    renderMaintenanceWorkReportDialog();
  }
}

function maintenanceReviewTaskKey(task) {
  return `${task.ownerType}:${task.ownerId}`;
}

function maintenanceReviewTaskDraft(task) {
  const selections = new Map(task.roles.map(item => [item.role, new Set()]));
  (task.assignments || []).forEach(item => {
    if (!selections.has(item.role)) selections.set(item.role, new Set());
    selections.get(item.role).add(item.personId);
  });
  return { ...task, selections, changed: false };
}

function maintenanceArchiveRoleTemplates(tasks = []) {
  const source = tasks.find(task => task.ownerType === "subtask")?.roles || [];
  const ratios = new Map(source.map(item => [item.role, Number(item.ratio || 0)]));
  return ["主做", "检验", "辅助"].map(role => ({
    role,
    metricType: "hours",
    ratio: ratios.get(role) || (role === "主做" ? 0.4 : 0.3)
  }));
}

function maintenanceArchivedSubtaskDraft(tasks = []) {
  const ownerId = `new-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return maintenanceReviewTaskDraft({
    ownerType: "subtask",
    ownerId,
    isNew: true,
    chapter: "",
    title: "",
    category: "工卡指令",
    standardHours: "",
    reportExplanation: "",
    baseHours: 0,
    baseHoursSource: "归档补录",
    subtitle: "新增非例行",
    status: "新增",
    editable: true,
    roles: maintenanceArchiveRoleTemplates(tasks),
    assignments: []
  });
}

function setMaintenanceReviewSubtaskCategory(task, category) {
  if (!task || task.category === category) return false;
  task.category = category;
  const roleNames = maintenanceSubtaskRoles(category);
  const templates = maintenanceArchiveRoleTemplates(state.maintenanceReviewDraft?.tasks || []).filter(item => roleNames.includes(item.role));
  task.roles = templates;
  for (const role of [...task.selections.keys()]) if (!roleNames.includes(role)) task.selections.delete(role);
  for (const role of roleNames) if (!task.selections.has(role)) task.selections.set(role, new Set());
  if (state.maintenanceReviewDraft?.activeTaskKey === maintenanceReviewTaskKey(task) && !roleNames.includes(state.maintenanceReviewDraft.activeRole)) {
    state.maintenanceReviewDraft.activeRole = roleNames[0];
  }
  return true;
}

async function openMaintenanceReviewDialog(flightId, focusKey = "") {
  ensureMaintenanceDialogs();
  const { review } = await maintenanceService.getReview(flightId);
  state.maintenanceTestRunAuxOnly=review.testRunAuxOnly===true;
  state.maintenanceReviewDraft = {
    review,
    tasks: review.tasks.map(maintenanceReviewTaskDraft),
    routineElectronicSigned: review.flight.routineElectronicSigned ?? null,
    nonroutineElectronicSigned: review.flight.nonroutineElectronicSigned ?? null,
    newSubtasks: [],
    canEdit: review.canEditEntireTree !== false && hasRbac("maintenance.review.submit") && (!review.flight.requiresChangeReason || hasRbac("maintenance.archive.modify")),
    activeTaskKey: "",
    activeRole: "",
    team: "",
    search: "",
    composing: false,
    busy: false,
    reason: "",
    message: ""
  };
  renderMaintenanceReviewDialog();
  $("#maintenanceReviewDialog").showModal();
  requestAnimationFrame(() => document.querySelector(`[data-maint-review-task="${CSS.escape(focusKey)}"]`)?.scrollIntoView({ block: "start" }));
}

function maintenanceReviewPerson(task, role, personId) {
  return (task.assignments || []).find(item => item.role === role && item.personId === personId) || null;
}

function maintenanceReviewCalculatedHours(task, role, personId = "") {
  if (role === "放行") return 0;
  if (task.hourAssessment) {
    if (task.hourAssessment.pending||task.hourAssessment.cancelled) return null;
    const saved=maintenanceReviewPerson(task,role,personId);
    return !task.changed && saved && Number.isFinite(saved.reportedHours) ? saved.reportedHours : null;
  }
  if (task.ownerType === "flight") {
    const saved = maintenanceReviewPerson(task, role, personId);
    // Stored results are authoritative, including historical rounding/adjustments.
    if (!task.changed && saved && Number.isFinite(saved.reportedHours)) return saved.reportedHours;
    const roles = task.roles.filter(item => item.role !== "放行");
    const totalCents = Math.round(Number(task.baseHours || 0) * 100);
    const weighted = roles.map(item => totalCents * Math.round(Number(item.ratio || 0) * 1000));
    const budgets = weighted.map(value => Math.floor(value / 1000));
    const order = weighted.map((value, index) => ({ index, remainder: value % 1000 }))
      .sort((left, right) => right.remainder - left.remainder || left.index - right.index);
    const target = Math.round(weighted.reduce((sum, value) => sum + value, 0) / 1000);
    for (let left = target - budgets.reduce((sum, value) => sum + value, 0), index = 0; left > 0; left--, index++) budgets[order[index].index]++;
    const roleIndex = roles.findIndex(item => item.role === role);
    const people = [...(task.selections.get(role) || [])].sort((left, right) => String(left).localeCompare(String(right)));
    const personIndex = people.indexOf(personId);
    if (roleIndex < 0 || personIndex < 0) return 0;
    return (Math.floor(budgets[roleIndex] / people.length) + (personIndex < budgets[roleIndex] % people.length ? 1 : 0)) / 100;
  }
  const count = task.selections.get(role)?.size || 0;
  const ratio = Number(task.roles.find(item => item.role === role)?.ratio || 0);
  return count ? Number(((Number(task.baseHours || 0) * ratio) / count).toFixed(2)) : 0;
}

function maintenanceReviewRoleHtml(task, roleInfo, peopleById) {
  const draft = state.maintenanceReviewDraft;
  const role = roleInfo.role;
  const selected = [...(task.selections.get(role) || [])];
  const partialScope = draft.review?.canEditEntireTree === false;
  const peopleCount = partialScope ? `当前可见 ${selected.length} 人` : `${selected.length} 人`;
  const isSortie = roleInfo.metricType === "sorties" || role === "放行";
  const active = draft.activeTaskKey === maintenanceReviewTaskKey(task) && draft.activeRole === role;
  const people = selected.map(personId => {
    const person = peopleById.get(personId) || { name: "未知人员", team: "未设置" };
    const saved = maintenanceReviewPerson(task, role, personId);
    const feedbackState = saved ? (saved.feedback === "后台复核调整" ? "后台复核调整" : saved.status || "-") : "后台复核调整";
    const reportTime = saved?.submittedAt ? ` · ${formatDisplayDate(saved.submittedAt)}` : "";
    const hours = isSortie ? null : maintenanceReviewCalculatedHours(task, role, personId);
    const resultText = isSortie
      ? (!saved || Number(saved.reportedSorties || 0) > 0 ? "1架次" : "待上报")
      : hours === null ? task.hourAssessment?.voidInfo?"已作废":task.hourAssessment?.cancelled ? "评议已取消 · 未入账" : task.hourAssessment?.syncPending ? "已认定 · 待同步" : task.hourAssessment?.pending ? "审核中 · 未入账" : "保存后核算" : `${escapeHtml(hours)}h${saved?.allocationRole && saved.allocationRole!==role ? `<small>核算角色：${escapeHtml(saved.allocationRole)}</small>` : ""}`;
    return `<div class="maintenance-review-person"><span><strong>${escapeHtml(person.name)}</strong><small>${escapeHtml(person.team || "未设置")}</small></span><span class="maintenance-review-feedback">${escapeHtml(feedbackState)}${escapeHtml(reportTime)}</span><b>${resultText}</b></div>`;
   }).join("") || `<div class="status-line compact">${partialScope ? "当前范围无可见人员" : "暂无人员"}</div>`;
  return `<section class="maintenance-review-role ${active ? "active" : ""}">
    <div class="maintenance-review-role-head"><div><strong>${escapeHtml(role)}</strong><span>${isSortie ? `架次 · ${peopleCount}` : `${task.hourAssessment?.sourceKind === "REVIEW" && !task.hourAssessment.pending && !task.hourAssessment.cancelled ? "按终审核实角色" : task.hourAssessment?.strategy === "EQUAL" ? "按人员均分（去重）" : task.hourAssessment?.strategy === "UNDECIDED" ? "策略待定" : `比例 ${escapeHtml(roleInfo.ratio)}`} · ${peopleCount}`}</span></div>${task.editable && draft.canEdit ? `<button class="link-btn" type="button" data-maint-review-edit-role="${escapeHtml(role)}" data-maint-review-task-key="${escapeHtml(maintenanceReviewTaskKey(task))}">${active ? "收起" : "调整人员"}</button>` : ""}</div>
    ${people}${active ? maintenanceReviewPickerHtml(task, role, peopleById) : ""}
  </section>`;
}

function maintenanceReviewPickerHtml(task, role, peopleById) {
  const draft = state.maintenanceReviewDraft;
  const selected = task.selections.get(role) || new Set();
  const term = draft.search.trim().toLocaleLowerCase("zh-CN");
  const people = [...draft.review.people].filter(person => {
    if (!personnelSelectionMatches(person, draft.team)) return false;
    if (selected.has(person.id)) return true;
    return !term || String(person.name || "").toLocaleLowerCase("zh-CN").includes(term);
  }).sort((a, b) => Number(selected.has(b.id)) - Number(selected.has(a.id)) || String(a.team || "").localeCompare(String(b.team || ""), "zh-CN") || String(a.name || "").localeCompare(String(b.name || ""), "zh-CN"));
  const categoryOptions = personnelSelectionOptionsHtml(draft.review.people, draft.team);
  const inputType = "checkbox";
  const inputName = role === "放行" ? ` name="review-release-${escapeHtml(task.ownerId)}"` : "";
  return `<div class="maintenance-review-picker">
    <div class="maintenance-picker-tools"><select data-maint-review-team aria-label="人员分类">${categoryOptions}</select><input class="search" data-maint-review-search value="${escapeHtml(draft.search)}" placeholder="搜索姓名" autocomplete="off"><span class="maintenance-selected-count">已选 ${selected.size} 人</span></div>
    <div class="maintenance-review-candidates">${people.map(person => `<label class="maintenance-person-row ${selected.has(person.id) ? "selected" : ""}"><input type="${inputType}"${inputName} data-maint-review-person="${escapeHtml(person.id)}" data-maint-review-role="${escapeHtml(role)}" data-maint-review-owner="${escapeHtml(maintenanceReviewTaskKey(task))}" ${selected.has(person.id) ? "checked" : ""}><span class="maintenance-person-info"><strong>${escapeHtml(person.name)}${personnelCadreBadgeHtml(person)}</strong><small>${escapeHtml(isCadrePerson(person) ? person.department || "未设置" : personnelSelectionLabel(person))}</small></span><span class="maintenance-person-role">${escapeHtml(role)}</span></label>`).join("") || '<div class="status-line">没有匹配人员。</div>'}</div>
  </div>`;
}

function maintenanceArchivedNewSubtaskHtml(task, peopleById, index) {
  const locked=Boolean(task.selectionId);
  return `<article class="maintenance-review-task maintenance-review-new-task" data-maint-review-task="${escapeHtml(maintenanceReviewTaskKey(task))}">
    <div class="maintenance-review-task-head"><div><strong>新增非例行 ${index + 1}</strong><span>${state.maintenanceReviewDraft?.review.flight.requiresChangeReason ? "归档补录" : "待复核补录"}</span></div><button class="icon-btn maintenance-review-remove-new" type="button" data-maint-review-remove-new="${escapeHtml(task.ownerId)}" aria-label="删除该新增项目" title="删除">×</button></div>
    <div class="maintenance-review-new-fields">
      <label>章节<input ${locked?"readonly":""} value="${escapeHtml(task.chapter || "")}" data-maint-review-new-field="chapter" data-maint-review-new-id="${escapeHtml(task.ownerId)}"></label>
      <label>标题<input ${locked?"readonly":""} value="${escapeHtml(task.title || "")}" data-maint-review-new-field="title" data-maint-review-new-id="${escapeHtml(task.ownerId)}" required></label>
      <label>类别<select ${locked?"disabled":""} data-maint-review-new-field="category" data-maint-review-new-id="${escapeHtml(task.ownerId)}">${(locked?[task.category]:maintenanceLegacyCategories()).map(category=>`<option value="${escapeHtml(category)}" ${category===task.category?"selected":""}>${escapeHtml(nonroutineCategoryLabel(category))}</option>`).join("")}</select></label>
      ${task.category==="拖机"?`<label>冻结分配工种<input readonly value="${escapeHtml(task.allocationRole||"主做")}"></label>`:""}
      ${locked?`<label>标准工时<input readonly value="${escapeHtml(task.standardHours??"")}"></label>`:`<label>标准工时<input type="number" min="0.1" step="0.1" value="${escapeHtml(task.standardHours || "")}" data-maint-review-new-field="standardHours" data-maint-review-new-id="${escapeHtml(task.ownerId)}" required></label>`}
      <label class="maintenance-review-new-explanation">${locked?"工作描述":"报工说明"}<textarea ${locked?"readonly":""} rows="2" data-maint-review-new-field="reportExplanation" data-maint-review-new-id="${escapeHtml(task.ownerId)}" placeholder="描述本项工作的具体内容和范围，作为标准核对及工时评议依据。">${escapeHtml(task.reportExplanation || "")}</textarea></label>
    </div>
    ${task.category==='试车'&&state.maintenanceReviewDraft?.review.testRunSortiesEnabled?testRunInputHtml(task,[...peopleById.values()],state.maintenanceReviewDraft?.review.flight.date,(slot)=>'data-maint-review-test-run="'+slot+'" data-maint-review-new-id="'+escapeHtml(task.ownerId)+'"'):''}
    <div class="maintenance-review-roles">${task.roles.map(role => maintenanceReviewRoleHtml(task, role, peopleById)).join("")}</div>
  </article>`;
}

function renderMaintenanceReviewDialog() {
  const draft = state.maintenanceReviewDraft;
  const body = $("#maintenanceReviewDialogBody");
  if (!draft || !body) return;
  const previousScrollTop = body.querySelector(".maintenance-review-tree")?.scrollTop || 0;
  const { flight } = draft.review;
  const hasNonroutine = draft.tasks.some(task => task.ownerType === "subtask") || draft.newSubtasks.length > 0;
  if (!hasNonroutine) draft.nonroutineElectronicSigned = null;
  const signatureFields = [["routineElectronicSigned", "例行"], ...(hasNonroutine ? [["nonroutineElectronicSigned", "非例行"]] : [])];
  const signaturesHtml = `<section class="maintenance-review-signatures">${signatureFields.map(([key, label]) => `<fieldset data-review-signature-group="${key}" ${!draft.canEdit || draft.busy ? "disabled" : ""}><legend>${label}签署方式${!flight.requiresChangeReason ? "（确认时必选）" : ""}</legend><div class="maintenance-signature-row"><span class="maintenance-signature-title" aria-hidden="true">${label}：</span><div class="maintenance-signature-options">${[true, false].map(value => `<label><input type="radio" name="${key}" value="${value}" data-review-signature="${key}" ${draft[key] === value ? "checked" : ""}><span>${value ? "电签" : "纸签"}</span></label>`).join("")}</div>${draft[key] == null && (flight.requiresChangeReason || !draft.canEdit) ? "<small>未记录</small>" : ""}</div></fieldset>`).join("")}</section>`;
  const peopleById = new Map(draft.review.people.map(person => [person.id, person]));
  body.innerHTML = `<div class="dialog-head maintenance-review-head"><h2>任务树复核 <small>${escapeHtml(maintenanceDisplayFlightNo(flight))} · ${escapeHtml(flight.aircraftNo)} · ${escapeHtml(flight.opportunity)} · ${escapeHtml(flight.locationName || "青岛")}</small></h2><button class="icon-btn" data-close="maintenanceReviewDialog" type="button">×</button></div>
    ${draft.review.canEditEntireTree === false ? '<p class="status-line">当前范围仅可查看部分人员，整棵任务树请交由有完整范围的负责人复核。</p>' : ''}
    <div class="maintenance-review-summary"><span>机型 ${escapeHtml(flight.aircraftType || "-")}</span><span>机位 ${escapeHtml(flight.stand || "-")}</span><span>${escapeHtml(flight.date || "-")}</span>${(flight.requiresChangeReason || flight.status === "待复核") && draft.canEdit ? `<button class="btn secondary maintenance-review-add-new" type="button" data-maint-review-add-new ${draft.busy ? "disabled" : ""}>新增非例行</button>` : ""}</div>
    <div class="maintenance-review-tree">${draft.tasks.map((task, index) => `<article class="maintenance-review-task" data-maint-review-task="${escapeHtml(maintenanceReviewTaskKey(task))}">
      <div class="maintenance-review-task-head"><div><strong>${index === 0 ? "主任务 · " : "非例行 · "}${escapeHtml(task.title)}</strong><span>${escapeHtml(task.subtitle)} · ${escapeHtml(task.baseHoursSource)} · ${task.hourAssessment?.voidInfo?"已作废":task.hourAssessment?.cancelled ? "评议已取消 · 未入账" : task.hourAssessment?.syncPending ? `认定 ${escapeHtml(task.hourAssessment.recognized.recognizedHours)}h（待同步，未入账）` : task.hourAssessment?.pending ? `申请 ${escapeHtml(task.hourAssessment.requestedHours)}h（仅参考，未入账）` : `基础 ${escapeHtml(task.baseHours)}h`}</span></div><div class="actions"><span class="status-badge ${task.status === "已确认" ? "ok" : task.status === "待复核" ? "warn" : task.status === "已提报" ? "submitted" : ""}">${escapeHtml(task.status)}</span>${index > 0 && draft.canEdit ? `<button class="link-btn danger-text" type="button" data-maint-review-delete-subtask="${escapeHtml(task.ownerId)}">删除</button>` : ""}</div></div>
      ${!task.editable ? `<div class="maintenance-review-blocked">当前任务尚未完成，仅展示派工与反馈数据。</div>` : ""}
      <div class="maintenance-review-roles">${task.testRunPeople?.length?`<p class="status-line">试车架次 · ${escapeHtml(task.testRunWorkDate||'')} · ${task.testRunPeople.map(row=>escapeHtml(row.name)+' '+(Number(row.halfUnits)/2)+' 架次').join(' / ')} · ${task.testRunSortieStatus==='CONFIRMED'?'已确认':task.testRunSortieStatus==='VOID'?'已冲销':'待确认'}</p>`:''}${task.roles.map(role => maintenanceReviewRoleHtml(task, role, peopleById)).join("")}</div>
    </article>`).join("")}${draft.newSubtasks.map((task, index) => maintenanceArchivedNewSubtaskHtml(task, peopleById, index)).join("")}</div>
    ${flight.requiresChangeReason || draft.newSubtasks.length ? `<label class="maintenance-review-reason"><strong>${flight.requiresChangeReason ? "修改原因" : "补录原因（已完成工作漏报）"}</strong><textarea data-maint-review-reason rows="2" placeholder="请填写本次${flight.requiresChangeReason ? "修改" : "补录"}原因" ${!draft.canEdit || draft.busy ? "disabled" : ""}>${escapeHtml(draft.reason || "")}</textarea></label>` : ""}
    <div class="maintenance-review-message ${draft.message ? "show" : ""}" role="status" aria-live="polite">${escapeHtml(draft.message)}</div>
    ${signaturesHtml}
    <div class="form-actions maintenance-review-actions ${flight.requiresChangeReason ? "archive-mode" : ""}"><button class="btn secondary" type="button" data-close="maintenanceReviewDialog">取消</button>${draft.canEdit ? `<button class="btn" type="button" data-maint-review-save ${draft.busy ? "disabled" : ""}>${flight.requiresChangeReason ? "保存归档修改" : "保存"}</button>${flight.requiresChangeReason ? "" : `<button class="btn" type="button" data-maint-review-confirm ${draft.busy ? "disabled" : ""}>确认整棵任务树</button>`}` : ""}</div>`;
  const tree = body.querySelector(".maintenance-review-tree");
  if (tree) tree.scrollTop = previousScrollTop;
}

function maintenanceReviewPayload() {
  const draft = state.maintenanceReviewDraft;
  return draft.tasks.map(task => ({
    ownerType: task.ownerType,
    ownerId: task.ownerId,
    assignments: [...task.selections.entries()].flatMap(([role, ids]) => [...ids].map(personId => ({ personId, role })))
  }));
}

function maintenanceReviewNewSubtaskPayload() {
  const draft = state.maintenanceReviewDraft;
  return draft.newSubtasks.map(task => ({
    clientId: task.ownerId,
    ...(task.category==='试车'&&(draft.review.testRunSortiesEnabled||task.testRunPersonIds?.length)?{testRunPersonIds:(task.testRunPersonIds||[]).filter(Boolean),testRunWorkDate:task.testRunWorkDate||draft.review.flight.date}:{}),
    ...(task.selectionId?{selectionId:task.selectionId}:{
      chapter: String(task.chapter || "").trim(),
      title: String(task.title || "").trim(),
      category: task.category || "工卡指令",
      ...(task.category==="拖机"?{allocationRole:task.allocationRole||"主做"}:{}),
      standardHours: Number(task.standardHours || 0),
      reportExplanation: String(task.reportExplanation || "").trim()
    }),
    assignments: [...task.selections.entries()].flatMap(([role, ids]) => [...ids].map(personId => ({ personId, role })))
  }));
}

async function submitMaintenanceReview(mode) {
  const draft = state.maintenanceReviewDraft;
  if (!draft || draft.busy) return;
  if (!draft.canEdit) return;
  if (mode === "confirm") {
    const required = [["routineElectronicSigned", "例行签署方式"]];
    if (draft.tasks.some(task => task.ownerType === "subtask") || draft.newSubtasks.length) required.push(["nonroutineElectronicSigned", "非例行签署方式"]);
    const missing = required.find(([key]) => typeof draft[key] !== "boolean");
    if (missing) {
      draft.message = `请选择${missing[1]}`;
      renderMaintenanceReviewDialog();
      const group = document.querySelector(`[data-review-signature-group="${missing[0]}"]`);
      group?.scrollIntoView({ block: "nearest" });
      group?.querySelector("input")?.focus({ preventScroll: true });
      return;
    }
  }
  if ((draft.review.flight.requiresChangeReason || draft.newSubtasks.length) && !String(draft.reason || "").trim()) {
    draft.message = draft.review.flight.requiresChangeReason ? "修改已确认数据必须填写修改原因" : "补录非例行必须填写补录原因";
    renderMaintenanceReviewDialog();
    requestAnimationFrame(() => {
      const input = $("#maintenanceReviewDialogBody")?.querySelector("[data-maint-review-reason]");
      input?.focus();
      input?.scrollIntoView({ block: "nearest" });
    });
    return;
  }
  for (let index = 0; index < draft.newSubtasks.length; index++) {
    const task = draft.newSubtasks[index];
    if (!String(task.title || "").trim() || !task.selectionId && !(Number(task.standardHours || 0) > 0) || ![...task.selections.values()].some(selected => selected.size)) {
      draft.message = `新增非例行 ${index + 1} 必须选定工作并至少选择一名人员`;
      renderMaintenanceReviewDialog();
      requestAnimationFrame(() => document.querySelector(`[data-maint-review-task="${CSS.escape(maintenanceReviewTaskKey(task))}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" }));
      return;
    }
  }
  draft.busy = true;
  draft.message = mode === "confirm" ? "正在复核确认，请勿重复点击。" : "正在保存，请勿重复点击。";
  renderMaintenanceReviewDialog();
  try {
    const { review } = await maintenanceService.saveReview(draft.review.flight.id, mode, maintenanceReviewPayload(), draft.reason || "", maintenanceReviewNewSubtaskPayload(), { routineElectronicSigned: draft.routineElectronicSigned, nonroutineElectronicSigned: draft.nonroutineElectronicSigned });
    if (mode === "confirm") {
      showMaintenanceWorkNotice(review.flight.status==="已确认"?"任务已确认，绩效结算以工时账期为准。":"复核已提交，请在任务列表核对状态。");
      closeDialog($("#maintenanceReviewDialog"));
      await refreshMaintenance();
      return;
    }
    if (review.flight.requiresChangeReason) {
      closeDialog($("#maintenanceReviewDialog"));
      await refreshMaintenance();
      return;
    }
    state.maintenanceReviewDraft = { ...draft, review, routineElectronicSigned: review.flight.routineElectronicSigned, nonroutineElectronicSigned: review.flight.nonroutineElectronicSigned, tasks: review.tasks.map(maintenanceReviewTaskDraft), newSubtasks: [], activeTaskKey: "", activeRole: "", team: "", search: "", reason: "", busy: false, message: "已保存，任务状态保持不变。" };
    renderMaintenanceReviewDialog();
    await refreshMaintenance();
  } catch (error) {
    draft.busy = false;
    draft.message = error.message;
    renderMaintenanceReviewDialog();
  }
}

function renderMaintenanceArchiveDeleteDialog() {
  const draft = state.maintenanceArchiveDeleteDraft;
  const body = $("#maintenanceArchiveDeleteDialogBody");
  if (!draft || !body) return;
  const status = draft.flight.status === "已确认" || draft.flight.archivedAt ? "已确认" : "待复核";
  const isSubtask = draft.targetType === "subtask";
  const objectLabel = isSubtask ? "非例行" : "维修机会";
  body.innerHTML = `<div class="dialog-head"><h2>删除${status}${objectLabel}</h2><button class="icon-btn" data-close="maintenanceArchiveDeleteDialog" type="button">×</button></div>
    <div class="maintenance-archive-delete-summary"><strong>${escapeHtml(maintenanceDisplayFlightNo(draft.flight) || "-")} · ${escapeHtml(draft.flight.aircraftNo || "-")}</strong><span>${escapeHtml(draft.flight.date || "-")} · ${escapeHtml(draft.flight.workKind || draft.flight.workType || "其他")}</span></div>
    ${isSubtask ? `<div class="maintenance-archive-delete-summary"><strong>${escapeHtml(draft.subtask?.title || "未命名非例行")}</strong><span>${escapeHtml(nonroutineCategoryLabel(draft.subtask?.category || "其他"))} · ${escapeHtml(draft.subtask?.standardHours || 0)}h</span></div>` : ""}
    <p class="maintenance-archive-delete-warning">${isSubtask ? "仅该非例行及其派工、反馈和工时数据将永久移除；同一维修机会的其他内容不受影响，审计记录会保留。" : "删除后维修机会、非例行、工时及架次等关联数据将永久移除，审计记录会保留。"}</p>
    <label class="maintenance-archive-delete-reason">删除原因<textarea rows="4" data-maint-archive-delete-reason placeholder="请填写删除原因">${escapeHtml(draft.reason || "")}</textarea></label>
    <div class="maintenance-review-message ${draft.message ? "show" : ""}">${escapeHtml(draft.message)}</div>
    <div class="form-actions maintenance-archive-delete-actions"><button class="btn secondary" type="button" data-close="maintenanceArchiveDeleteDialog">取消</button><button class="btn danger" type="button" data-maint-archive-delete-submit ${draft.busy ? "disabled" : ""}>${draft.busy ? "正在删除..." : "确认删除"}</button></div>`;
}

function openMaintenanceArchiveDeleteDialog(targetType, targetId) {
  const found = targetType === "subtask" ? findMaintenanceSubtask(targetId) : null;
  const flight = targetType === "subtask" ? found?.flight : findMaintenanceFlight(targetId);
  const subtask = targetType === "subtask" ? found?.subtask : null;
  const confirmed = flight?.status === "已确认" || Boolean(flight?.archivedAt);
  const allowed = targetType === "subtask" ? hasRbac("maintenance.content.manage") : hasRbac("maintenance.opportunity.delete");
  if (!flight || (confirmed && !hasRbac("maintenance.archive.modify")) || !allowed) return;
  ensureMaintenanceDialogs();
  state.maintenanceArchiveDeleteDraft = { targetType, flight, subtask, reason: "", busy: false, message: "" };
  renderMaintenanceArchiveDeleteDialog();
  $("#maintenanceArchiveDeleteDialog").showModal();
}

async function submitMaintenanceArchiveDelete() {
  const draft = state.maintenanceArchiveDeleteDraft;
  if (!draft || draft.busy) return;
  if (!String(draft.reason || "").trim()) {
    const status = draft.flight.status === "已确认" || draft.flight.archivedAt ? "已确认" : "待复核";
    draft.message = `删除${status}数据必须填写删除原因`;
    renderMaintenanceArchiveDeleteDialog();
    requestAnimationFrame(() => $("#maintenanceArchiveDeleteDialogBody")?.querySelector("[data-maint-archive-delete-reason]")?.focus());
    return;
  }
  draft.busy = true;
  draft.message = "";
  renderMaintenanceArchiveDeleteDialog();
  try {
    if (draft.targetType === "subtask") {
      await maintenanceService.removeSubtask(draft.subtask.id, draft.reason.trim());
    } else {
      await maintenanceService.removeFlight(draft.flight.id, draft.reason.trim());
    }
    closeDialog($("#maintenanceArchiveDeleteDialog"));
    await refreshMaintenance();
  } catch (error) {
    draft.busy = false;
    draft.message = error.message;
    renderMaintenanceArchiveDeleteDialog();
  }
}

function importRecipientPeople() {
  const people = normalizePeople(state.infoPeople || []);
  const byId = new Map(people.map(person => [person.id, person]));
  return Array.from(byId.values());
}

function isFullRecipientRecord(record, people) {
  const recipientIds = new Set((record.recipients || []).map(person => person.id));
  const settingPeople = normalizePeople(state.infoPeople || []);
  const settingIds = settingPeople.map(person => person.id).filter(Boolean);
  if (!settingIds.length) return false;
  return settingIds.every(id => recipientIds.has(id));
}

function shouldRepairImportedRead(record, people) {
  if (record.importedRead || record.importedReadComplete || record.sourceSet === "batchImport") return true;
  const admin = people.find(person => person.id === "54002010" || person.username === "54002010");
  return Boolean(admin) && record.createdBy === admin.id &&
    record.publisherId === admin.id &&
    isFullRecipientRecord(record, people);
}

function repairImportedReadReceipts() {
  const people = importRecipientPeople();
  if (!people.length) return;
  const receipts = receiptService.list();
  const now = new Date().toISOString();
  let recordsChanged = false;
  let receiptsChanged = false;
  const nextRecords = state.records.map(record => {
    const shouldRepair = shouldRepairImportedRead(record, people);
    if (!shouldRepair) return record;
    const recipientMap = new Map((record.recipients || []).map(person => [person.id, person]));
    people.forEach(person => {
      if (!recipientMap.has(person.id)) {
        recipientMap.set(person.id, person);
        recordsChanged = true;
      }
      const receipt = receipts.find(item => item.recordId === record.id && item.userId === person.id);
      if (receipt) {
        if (!receipt.readAt || receipt.isOverdue) {
          receipt.readAt = receipt.readAt || now;
          receipt.isOverdue = false;
          receiptsChanged = true;
        }
      } else {
        receipts.push({ recordId: record.id, userId: person.id, readAt: now, isOverdue: false, remindCount: 0, lastRemindedAt: "" });
        receiptsChanged = true;
      }
    });
    if (!record.importedRead) recordsChanged = true;
    return { ...record, importedRead: true, sourceSet: record.sourceSet || "batchImport", recipients: Array.from(recipientMap.values()) };
  });
  if (recordsChanged) {
    state.records = nextRecords;
    recordService.saveAll(nextRecords);
  }
  if (receiptsChanged) receiptService.saveAll(receipts);
}

async function inflateBytes(bytes) {
  if (!("DecompressionStream" in window)) throw new Error("当前浏览器不支持直接解析 xlsx");
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function readZipEntries(buffer) {
  const data = new Uint8Array(buffer), view = new DataView(buffer);
  let eocd = -1;
  for (let index = data.length - 22; index >= 0; index--) {
    if (view.getUint32(index, true) === 0x06054b50) { eocd = index; break; }
  }
  if (eocd < 0) throw new Error("未识别到 xlsx 结构");
  const total = view.getUint16(eocd + 10, true), cdOffset = view.getUint32(eocd + 16, true), decoder = new TextDecoder(), files = {};
  let offset = cdOffset;
  for (let count = 0; count < total; count++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true), size = view.getUint32(offset + 20, true), nameLength = view.getUint16(offset + 28, true), extraLength = view.getUint16(offset + 30, true), commentLength = view.getUint16(offset + 32, true), localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(data.slice(offset + 46, offset + 46 + nameLength));
    const localNameLength = view.getUint16(localOffset + 26, true), localExtraLength = view.getUint16(localOffset + 28, true), start = localOffset + 30 + localNameLength + localExtraLength, raw = data.slice(start, start + size);
    files[name] = method === 0 ? raw : method === 8 ? await inflateBytes(raw) : raw;
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

const builtinXlsxFormats = {
  0: "General",
  1: "0",
  2: "0.00",
  3: "#,##0",
  4: "#,##0.00",
  9: "0%",
  10: "0.00%",
  14: "m/d/yy",
  15: "d-mmm-yy",
  16: "d-mmm",
  17: "mmm-yy",
  18: "h:mm AM/PM",
  19: "h:mm:ss AM/PM",
  20: "h:mm",
  21: "h:mm:ss",
  22: "m/d/yy h:mm",
  37: "#,##0 ;(#,##0)",
  38: "#,##0 ;[Red](#,##0)",
  39: "#,##0.00;(#,##0.00)",
  40: "#,##0.00;[Red](#,##0.00)",
  45: "mm:ss",
  46: "[h]:mm:ss",
  47: "mmss.0",
  49: "@"
};

function parseXlsxStyles(files, decoder, parser) {
  const result = { styleFormats: [] };
  const file = files["xl/styles.xml"];
  if (!file) return result;
  const xml = parser.parseFromString(decoder.decode(file), "application/xml");
  const customFormats = {};
  xmlElements(xml, "numFmt").forEach(node => {
    const id = Number(node.getAttribute("numFmtId"));
    if (Number.isFinite(id)) customFormats[id] = node.getAttribute("formatCode") || "";
  });
  const cellXfs = xmlElements(xml, "cellXfs")[0];
  if (!cellXfs) return result;
  xmlElements(cellXfs, "xf").forEach(node => {
    const id = Number(node.getAttribute("numFmtId"));
    result.styleFormats.push(customFormats[id] || builtinXlsxFormats[id] || "");
  });
  return result;
}

function excelFormatSection(format) {
  return String(format || "General").split(";")[0] || "General";
}

function stripExcelFormatLiterals(format) {
  return excelFormatSection(format)
    .replace(/"[^"]*"/g, "")
    .replace(/\\./g, "")
    .replace(/_.?/g, "")
    .replace(/\*.?/g, "")
    .replace(/\[[^\]]+\]/g, "")
    .toLowerCase();
}

function isExcelTextFormat(format) {
  return stripExcelFormatLiterals(format).trim() === "@";
}

function isExcelPercentFormat(format) {
  return stripExcelFormatLiterals(format).includes("%");
}

function isExcelTimeFormat(format) {
  const raw = excelFormatSection(format).toLowerCase();
  const clean = stripExcelFormatLiterals(format);
  return /\[[hms]+\]/.test(raw) || /h+/.test(clean) || /s+/.test(clean) || /m{1,2}:/.test(clean);
}

function isExcelDateFormat(format) {
  const clean = stripExcelFormatLiterals(format);
  return /y+/.test(clean) || /d+/.test(clean) || /m+[\/-]d+/.test(clean) || /d+[\/-]m+/.test(clean);
}

function excelDecimalPlaces(format) {
  const clean = stripExcelFormatLiterals(format).replace(/%/g, "");
  const match = clean.match(/\.([0#]+)/);
  return match ? match[1].length : 0;
}

function xlsxSerialToDate(serial, date1904 = false) {
  const number = Number(serial);
  if (!Number.isFinite(number)) return null;
  const whole = Math.floor(number);
  const fraction = number - whole;
  const base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  return new Date(base + whole * 86400000 + Math.round(fraction * 86400000));
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function formatExcelDateTime(serial, format, date1904) {
  const date = xlsxSerialToDate(serial, date1904);
  if (!date) return String(serial ?? "");
  const raw = excelFormatSection(format).toLowerCase();
  const hasDate = isExcelDateFormat(format);
  const hasTime = isExcelTimeFormat(format);
  const year = date.getUTCFullYear();
  const month = pad2(date.getUTCMonth() + 1);
  const day = pad2(date.getUTCDate());
  const hours = pad2(date.getUTCHours());
  const minutes = pad2(date.getUTCMinutes());
  const seconds = pad2(date.getUTCSeconds());
  if (/\[h+\]/.test(raw)) {
    const totalHours = Math.floor(Number(serial) * 24);
    return raw.includes("ss") ? `${totalHours}:${minutes}:${seconds}` : `${totalHours}:${minutes}`;
  }
  if (hasDate && hasTime) return raw.includes("ss") ? `${year}-${month}-${day} ${hours}:${minutes}:${seconds}` : `${year}-${month}-${day} ${hours}:${minutes}`;
  if (hasTime && !hasDate) return raw.includes("ss") ? `${hours}:${minutes}:${seconds}` : `${hours}:${minutes}`;
  return `${year}-${month}-${day}`;
}

function formatExcelNumber(rawValue, format, date1904) {
  const raw = String(rawValue ?? "");
  const number = Number(raw);
  if (!format || stripExcelFormatLiterals(format).toLowerCase() === "general" || !Number.isFinite(number)) return raw;
  if (isExcelTextFormat(format)) return raw;
  if (isExcelDateFormat(format) || isExcelTimeFormat(format)) return formatExcelDateTime(number, format, date1904);
  if (isExcelPercentFormat(format)) return `${(number * 100).toFixed(excelDecimalPlaces(format))}%`;
  const clean = stripExcelFormatLiterals(format);
  if (/^0+$/.test(clean) && number >= 0 && Number.isInteger(number)) return String(number).padStart(clean.length, "0");
  if (/[0#]/.test(clean)) {
    const decimals = excelDecimalPlaces(format);
    return number.toLocaleString("zh-CN", {
      useGrouping: clean.includes(","),
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }
  return raw;
}

function inlineXlsxText(cell) {
  const inline = xmlElements(cell, "is")[0];
  return inline ? inline.textContent || "" : "";
}

function xlsxCellDisplayValue(cell, shared, styles, date1904) {
  const type = cell.getAttribute("t");
  const valueNode = xmlElements(cell, "v")[0];
  const rawValue = valueNode ? valueNode.textContent || "" : inlineXlsxText(cell);
  if (!rawValue && type !== "inlineStr") return "";
  if (type === "s") return shared[Number(rawValue)] || "";
  if (type === "inlineStr") return rawValue;
  if (type === "b") return rawValue === "1" ? "TRUE" : "FALSE";
  if (type === "str" || type === "e") return rawValue;
  const styleIndex = Number(cell.getAttribute("s"));
  const format = Number.isFinite(styleIndex) ? styles.styleFormats[styleIndex] || "" : "";
  return formatExcelNumber(rawValue, format, date1904);
}

function parseSheetRows(sheetFile, shared, decoder, parser, styles = { styleFormats: [] }, date1904 = false) {
  const sheet = parser.parseFromString(decoder.decode(sheetFile), "application/xml"), rows = [];
  xmlElements(sheet, "row").forEach(rowNode => {
    const row = [];
    xmlElements(rowNode, "c").forEach(cell => {
      const ref = cell.getAttribute("r") || "", column = (ref.match(/[A-Z]+/) || ["A"])[0].split("").reduce((sum, char) => sum * 26 + char.charCodeAt(0) - 64, 0) - 1;
      row[column] = xlsxCellDisplayValue(cell, shared, styles, date1904);
    });
    const values = row.map(value => value || "");
    values.sourceRowNumber = Number(rowNode.getAttribute("r")) || rows.length + 1;
    rows.push(values);
  });
  return rows;
}

async function parseXlsxWorkbook(file) {
  const files = await readZipEntries(await file.arrayBuffer()), decoder = new TextDecoder(), parser = new DOMParser(), shared = [];
  const styles = parseXlsxStyles(files, decoder, parser);
  if (files["xl/sharedStrings.xml"]) {
    const sharedXml = parser.parseFromString(decoder.decode(files["xl/sharedStrings.xml"]), "application/xml");
    xmlElements(sharedXml, "si").forEach(item => shared.push(item.textContent || ""));
  }
  const workbookFile = files["xl/workbook.xml"];
  if (!workbookFile) {
    const fallback = files["xl/worksheets/sheet1.xml"];
    if (!fallback) throw new Error("未找到第一张工作表");
    return [{ name: "Sheet1", rows: parseSheetRows(fallback, shared, decoder, parser, styles, false) }];
  }
  const workbook = parser.parseFromString(decoder.decode(workbookFile), "application/xml");
  const workbookPr = xmlElements(workbook, "workbookPr")[0];
  const date1904 = ["1", "true"].includes(String(workbookPr?.getAttribute("date1904") || "").toLowerCase());
  const rels = relsMap(files["xl/_rels/workbook.xml.rels"] ? decoder.decode(files["xl/_rels/workbook.xml.rels"]) : "");
  const sheets = xmlElements(workbook, "sheet").map((sheet, index) => {
    const relId = sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") || sheet.getAttribute("r:id");
    const target = rels[relId] || `worksheets/sheet${index + 1}.xml`;
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`.replace("xl//", "xl/");
    const sheetFile = files[path];
    return sheetFile ? { name: sheet.getAttribute("name") || `Sheet${index + 1}`, rows: parseSheetRows(sheetFile, shared, decoder, parser, styles, date1904) } : null;
  }).filter(Boolean);
  if (!sheets.length) throw new Error("未找到可预览的工作表");
  return sheets;
}

async function parseXlsx(file) {
  const sheets = await parseXlsxWorkbook(file);
  return sheets[0]?.rows || [];
}

function authorizationProjectRowsFromRows(rows) {
  const populated = rows.filter(row => row.some(cell => String(cell ?? "").trim()));
  if (!populated.length) return [];
  const headers = populated[0].map(normalizeHeader);
  const required = ["项目代码", "项目名称", "项目分类", "三方公司", "修改原因"];
  const missing = required.filter(header => !headers.includes(header));
  if (missing.length) throw new Error(`模板缺少列：${missing.join("、")}`);
  return populated.slice(1).map((row, index) => ({
    rowNumber: Number(row.sourceRowNumber) || index + 2,
    projectCode: String(row[headers.indexOf("项目代码")] ?? "").trim(),
    projectName: String(row[headers.indexOf("项目名称")] ?? "").trim(),
    category: String(row[headers.indexOf("项目分类")] ?? "").trim(),
    thirdPartyCompany: String(row[headers.indexOf("三方公司")] ?? "").trim(),
    reason: String(row[headers.indexOf("修改原因")] ?? "").trim()
  }));
}

async function importAuthorizationProjectFile(file) {
  if (!file) return;
  state.authorizationProjectImportResult = "正在校验并导入授权项目…";
  renderPersonnelPage();
  try {
    if (!file.name.toLowerCase().endsWith(".xlsx")) throw new Error("请使用 xlsx 格式文件");
    const rows = authorizationProjectRowsFromRows(await parseXlsx(file));
    if (!rows.length) throw new Error("Excel中没有可导入的授权项目");
    const result = await apiRequest("/personnel/authorization-projects/import", { method: "POST", body: { rows } });
    state.authorizationProjectImportResult = `导入完成：新增 ${result.created} 项，更新 ${result.updated} 项，未变化 ${result.unchanged} 项。`;
    await refreshAuthorizationProjects(1);
  } catch (error) {
    const issues = (error.details || []).slice(0, 8).map(item => `第${item.rowNumber}行：${item.detail}`).join("；");
    state.authorizationProjectImportResult = `${error.message}${issues ? `。${issues}` : ""}`;
  }
  renderPersonnelPage();
}

function peopleFromRows(rows) {
  const filtered = rows.filter(row => row.some(cell => String(cell || "").trim()));
  if (filtered.length < 2) return { people: [], skipped: 0 };
  const headers = filtered[0].map(normalizeHeader);
  const indexOf = names => headers.findIndex(header => names.includes(header));
  const idIndex = indexOf(["工号", "员工号", "人员工号"]);
  const nameIndex = indexOf(["姓名", "人员", "名字"]);
  const teamIndex = indexOf(["班组", "小组", "组别"]);
  let skipped = 0;
  const people = filtered.slice(1).map(row => {
    const id = String(row[idIndex] || "").trim();
    const name = String(row[nameIndex] || "").trim();
    const team = String(row[teamIndex] || "").trim();
    if (idIndex < 0 || nameIndex < 0 || teamIndex < 0 || !/^\d{8}$/.test(id) || !name || !team) {
      skipped++;
      return null;
    }
    return { id, name, department: "未设置", team };
  }).filter(Boolean);
  return { people: normalizePeople(people), skipped };
}

function userRowsFromRows(rows) {
 const filtered=rows.map(row=>row.map(cell=>String(cell ?? "").trim())).filter(row=>row.some(Boolean));
 if(!filtered.length)return {rows:[],skipped:0};
 const headers=filtered[0].map(normalizeHeader);
 if(!headers.includes("员工工号") || !headers.includes("登录账号"))throw new Error("必须包含员工工号和登录账号列");
 if(headers.includes("数据范围"))throw new Error("请改用六个分模块范围列，旧数据范围列不再支持");
 return {rows:filtered.slice(1).map((row,index)=>({rowNumber:index+2,...Object.fromEntries(headers.map((h,i)=>[h,row[i] || ""]))})),skipped:0};
}

async function userRowsFromFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls") && !name.endsWith(".xlsx")) throw new Error("xls 格式请先另存为 xlsx 或 CSV");
  if (name.endsWith(".xlsx")) return userRowsFromRows(await parseXlsx(file));
  return userRowsFromRows(parseCsv(await file.text()));
}

async function importUserFile() {
  const input = $("#userImportFile"), result = $("#userImportResult"), file = input?.files?.[0];
  if (!file) {
    result.textContent = "请选择账户 Excel 或 CSV 文件。";
    return;
  }
  try {
    const parsed = await userRowsFromFile(file);
    if (!parsed.rows.length) {
      result.textContent = "文件中没有可开通的账户记录。";
      return;
    }
    const response = await userService.importRows(parsed.rows);
    await renderAll();
    const next = $("#userImportResult");
    if (next) next.textContent = `账户开通完成：新增 ${response.created} 个，更新 ${response.updated} 个。`;
  } catch (error) {
    const issues = (error.details || []).slice(0, 5).map(item => `第 ${item.rowNumber} 行：${item.detail}`).join(" ");
    result.textContent = `${error.message}${issues ? ` ${issues}` : ""}`;
  }
}

document.addEventListener("change", event => {
  if (event.target.id !== "userImportFile") return;
  const filename = $("#userImportFilename");
  const name = event.target.files?.[0]?.name || "";
  filename.textContent = name;
  filename.title = name;
});

async function stagePersonnelImport(type) {
  const input = $(`#personnelImportFile-${type}`), result = $(`#personnelImportResult-${type}`), file = input?.files?.[0];
  if (!file) {
    if (result) result.textContent = "请选择 Excel 文件。";
    return;
  }
  try {
    if (!file.name.toLowerCase().endsWith(".xlsx")) throw new Error("请使用 xlsx 格式文件");
    if (result) result.textContent = "正在检查文件...";
    const rows = await parseXlsx(file);
    const batch = await personnelService.stageImport(type, file.name, rows);
    state.personnelImportBatches = hasRbac("personnel.import.view") ? await personnelService.imports() : [batch, ...state.personnelImportBatches];
    renderPersonnelPage();
    const next = $(`#personnelImportResult-${type}`);
    if (next) {
      const issuePreview = (batch.issues || []).map(issue => `第 ${issue.rowNumber} 行：${issue.detail}`).join("\n");
      next.style.whiteSpace = "pre-wrap";
      next.textContent = `已暂存 ${batch.summary.total} 行，错误 ${batch.summary.errors}，警告 ${batch.summary.warnings}。${batch.summary.errors ? "请修复文件后重新导入。" : "可在导入历史中确认生效。"}${issuePreview ? ` ${issuePreview}` : ""}`;
    }
  } catch (error) {
    if (result) result.textContent = error.message;
  }
}

async function importPeopleFile() {
  const input = $("#peopleImportFile"), result = $("#peopleImportResult"), file = input?.files?.[0];
  if (!file) { result.textContent = "请选择人员 Excel 或 CSV 文件。"; return; }
  const name = file.name.toLowerCase();
  let rows = [];
  try {
    if (name.endsWith(".xlsx")) rows = await parseXlsx(file);
    else if (name.endsWith(".xls")) { result.textContent = "xls 格式请先另存为 xlsx 或 CSV。"; return; }
    else rows = parseCsv(await file.text());
  } catch (error) {
    result.textContent = `${error.message}。可将 Excel 另存为 CSV 后导入。`;
    return;
  }
  const parsed = peopleFromRows(rows);
  if (!parsed.people.length) {
    result.textContent = "未找到有效人员，请检查列名：工号、姓名、班组。";
    return;
  }
  state.settings = await settingsService.save({ ...state.settings, people: parsed.people });
  await renderAll();
  $("#peopleImportResult").textContent = `已导入 ${parsed.people.length} 人，跳过 ${parsed.skipped} 行。`;
}

async function importBatchRecords() {
  if (!hasRbac("info.create")) return;
  const file = $("#settingsBatchImportFile")?.files?.[0];
  const result = $("#settingsBatchImportResult");
  if (!file) {
    result.textContent = "请选择 Excel 或 CSV 文件。";
    return;
  }
  let parsed;
  try {
    parsed = await batchRowsFromFile(file);
  } catch (error) {
    result.textContent = `${error.message}。可将文件另存为 xlsx 或 CSV 后导入。`;
    return;
  }
  const rows = parsed.rows;
  if (!rows.length) {
    result.textContent = "未识别到有效信息，请检查列名：日期、类别、标题、原文、发布者。";
    return;
  }
  const importResult = await recordService.importRows(rows);
  await renderAll();
  const nextResult = $("#settingsBatchImportResult");
  if (nextResult) nextResult.textContent = `已导入 ${importResult.created} 条，跳过 ${parsed.skipped + importResult.skipped} 行，生成已读回执 ${importResult.receiptCount} 人次。`;
}

document.addEventListener("click", event => {
  const menu = document.querySelector(".maintenance-opportunity-menu[open]");
  if (menu && !menu.contains(event.target)) menu.open = false;
}, true);

document.addEventListener("click", async event => {
  const locationMenu = event.target.closest(".maintenance-location-menu");
  for (const menu of document.querySelectorAll(".maintenance-location-menu[open]")) {
    if (menu !== locationMenu) menu.open = false;
  }
  const locationPicker = event.target.closest("#maintLocationPicker");
  if (!locationPicker) showMaintenanceLocationChoices({ open: false });
  const locationChoice = event.target.closest("[data-maint-location-choice]");
  if (locationChoice) {
    $("#maintLocationName").value = locationChoice.dataset.maintLocationName;
    $("#maintLocationId").value = locationChoice.dataset.maintLocationChoice;
    showMaintenanceLocationChoices({ open: false });
    return;
  }
  if (event.target.closest("[data-maint-location-toggle]")) {
    showMaintenanceLocationChoices({ open: $("#maintLocationChoices").hidden, all: true });
    return;
  }
  if (event.target.id === "maintLocationName") {
    showMaintenanceLocationChoices({ open: true, all: true });
    return;
  }
  const remarkAction = event.target.closest("[data-maint-remark-edit], [data-maint-remark-view]");
  if (remarkAction) {
    event.preventDefault();
    event.stopPropagation();
    clearTimeout(state.maintenanceDispatchClickTimer);
    openMaintenanceRemark(remarkAction.dataset.maintRemarkEdit || remarkAction.dataset.maintRemarkView, Boolean(remarkAction.dataset.maintRemarkEdit));
    return;
  }
  const maintenanceDataMonthLabel = event.target.closest(".maintenance-data-month");
  if (maintenanceDataMonthLabel) {
    const input = maintenanceDataMonthLabel.querySelector("#maintenanceDataMonth");
    if (input && event.target !== input) {
      event.preventDefault();
      input.focus({ preventScroll: true });
      if (typeof input.showPicker === "function") {
        try {
          input.showPicker();
        } catch {}
      }
      return;
    }
  }
  const maintenanceDateLabel = event.target.closest(".maintenance-date-filter");
  if (maintenanceDateLabel) {
    const directInput = event.target.closest("input[type='date']");
    if (directInput) return;
    const input = maintenanceDateLabel.querySelector("#maintenanceStartDateFilter");
    if (input) {
      event.preventDefault();
      input.focus({ preventScroll: true });
      if (typeof input.showPicker === "function") {
        try {
          input.showPicker();
        } catch {
          input.click();
        }
      } else {
        input.click();
      }
      return;
    }
  }
  const opportunitySelectAll = event.target.closest("[data-maint-opportunity-all]");
  if (opportunitySelectAll) {
    const allSelected = maintenanceOpportunityOptions.every(item => state.maintenanceOpportunityFilters?.has(item));
    state.maintenanceOpportunityFilters = new Set(allSelected ? [] : maintenanceOpportunityOptions);
    await refreshMaintenance();
    return;
  }
  const activeStatusMenu = event.target.closest("[data-maint-status-menu]");
  document.querySelectorAll("[data-maint-status-menu][open]").forEach(menu => {
    if (menu !== activeStatusMenu) menu.open = false;
  });
  const close = event.target.closest("[data-close]");
  if (close?.dataset.close) {
    const dialog = document.getElementById(close.dataset.close);
    if (dialog?.tagName === "DIALOG" && !maintenanceDialogCloseBlocked(dialog)) closeDialog(dialog);
  }
  const more = event.target.closest("[data-more]");
  if (more) {
    const wrap = more.closest(".more-wrap");
    const shouldOpen = !wrap.classList.contains("open");
    closeOpenMenus(wrap);
    wrap.classList.toggle("open", shouldOpen);
    wrap.closest(".card")?.classList.toggle("menu-open", shouldOpen);
    if (shouldOpen) positionOpenMenu(wrap);
    event.stopPropagation();
  } else if (!event.target.closest(".more-wrap")) {
    closeOpenMenus();
  }
  const maintenanceTab = event.target.closest("[data-maint-tab]");
  if (maintenanceTab) {
    if(maintenanceTab.dataset.maintTab!==state.maintenanceTab&&!canLeaveCorrectionWorkbench())return;
    if(maintenanceTab.dataset.maintTab!==state.maintenanceTab&&state.maintenanceStandardController){
      if(state.maintenanceStandardController.isBusy())return;
      if(state.maintenanceStandardController.hasUnsaved()&&!confirm('切换模块会放弃尚未保存的标准内容，是否继续？'))return;
    }
    if(maintenanceTab.dataset.maintTab!==state.maintenanceTab && state.maintenancePeriodController){
      if(state.maintenancePeriodController.isBusy())return;
      if(state.maintenancePeriodController.hasUnsaved()&&!confirm('切换模块会放弃尚未保存的账期内容，是否继续？'))return;
    }
    if(maintenanceTab.dataset.maintTab!==state.maintenanceTab&&state.maintenancePublicationController){
      if(state.maintenancePublicationController.isBusy())return;
      if(state.maintenancePublicationController.hasUnsaved()&&!confirm('切换模块会放弃尚未提交的准入或发布内容，是否继续？'))return;
    }
    if(maintenanceTab.dataset.maintTab!==state.maintenanceTab && state.maintenanceReviewController){
      if(state.maintenanceReviewController.isBusy())return;
      if(state.maintenanceReviewController.hasUnsaved()&&!confirm('切换模块会放弃尚未提交的内容，是否继续？'))return;
    }
    if (maintenanceTab.dataset.maintTab !== state.maintenanceTab) {
      state.maintenanceFlights = [];
      state.maintenanceNextCursor = "";
      state.maintenanceDispatchCounts = null;
      clearTimeout(state.maintenanceDispatchClickTimer);
      state.maintenanceDispatchClickTimer = null;
      state.maintenanceDispatchOpenFlightId = "";
      state.maintenanceDispatchOpenNonroutineIds.clear();
      state.maintenanceExecuteOpenFlightId = "";
      state.maintenanceExecuteOpenDate = "";
      state.maintenanceFeedbackOpenId = "";
    }
    state.maintenanceTab = maintenanceTab.dataset.maintTab;
    if (state.maintenanceTab === "dispatch") {
      ensureMaintenanceDispatchStatusDefaults();
      renderMaintenance();
    }
    refreshMaintenanceAfterTabSwitch();
    return;
  }
  const maintenanceReportView = event.target.closest("[data-maint-report-view]");
  if (maintenanceReportView) {
    state.maintenanceReportView = maintenanceReportView.dataset.maintReportView || "dashboard";
    if (state.maintenanceReportView !== "nonroutine" && ["未派工", "已派工"].includes(state.maintenanceReportStatus)) state.maintenanceReportStatus = "已确认";
    state.maintenanceReportPage = 1;
    state.maintenanceReportSort = state.maintenanceReportView === "people" ? "totalHours:desc" : ["opportunities", "nonroutine"].includes(state.maintenanceReportView) ? "date:desc" : "";
    await refreshMaintenance();
    return;
  }
  const maintenanceReportPage = event.target.closest("[data-maint-report-page]");
  if (maintenanceReportPage && !maintenanceReportPage.disabled) {
    state.maintenanceReportPage = Number(maintenanceReportPage.dataset.maintReportPage || 1);
    await refreshMaintenance();
    return;
  }
  const maintenanceReportPerson = event.target.closest("[data-maint-report-person]");
  if (maintenanceReportPerson) {
    await openMaintenanceReportPersonDetails(maintenanceReportPerson.dataset.maintReportPerson, maintenanceReportPerson.dataset.personName);
    return;
  }
  const nonroutineReportRow = event.target.closest("[data-maint-report-nonroutine]");
  if (nonroutineReportRow) {
    if(!state.maintenanceReport||state.maintenanceReportLoading)return;
    const id = nonroutineReportRow.dataset.maintReportNonroutine;
    if (state.maintenanceReportOpenNonroutineIds.has(id)) state.maintenanceReportOpenNonroutineIds.delete(id);
    else {state.maintenanceReportOpenNonroutineIds.add(id);state.maintenanceReportNonroutineDetails.delete(id);}
    const content = document.querySelector(".maintenance-report-content");
    if (content) {
      content.innerHTML = maintenanceReportBody(state.maintenanceReport, "nonroutine");
      const target = [...content.querySelectorAll("[data-maint-audit-detail]")].find(item => item.dataset.maintAuditDetail === id);
      if (target && !state.maintenanceReportNonroutineDetails.has(id)) loadMaintenanceNonroutineAudit(id, target);
    }
    return;
  }
  const opportunityReportRow = event.target.closest("[data-maint-report-opportunity]");
  if (opportunityReportRow) {
    if(!state.maintenanceReport||state.maintenanceReportLoading)return;
    const id = opportunityReportRow.dataset.maintReportOpportunity;
    if (state.maintenanceReportOpenOpportunityIds.has(id)) state.maintenanceReportOpenOpportunityIds.delete(id);
    else {state.maintenanceReportOpenOpportunityIds.add(id);state.maintenanceReportOpportunityDetails.delete(id);}
    const content = document.querySelector(".maintenance-report-content");
    if (content) {
      content.innerHTML = maintenanceReportBody(state.maintenanceReport, "opportunities");
      const target = [...content.querySelectorAll("[data-maint-opportunity-detail]")].find(item => item.dataset.maintOpportunityDetail === id);
      if (target && !state.maintenanceReportOpportunityDetails.has(id)) loadMaintenanceOpportunityAudit(id, target);
    }
    return;
  }
  const personalHourGroup = event.target.closest("[data-maint-hour-group-toggle]");
  if (personalHourGroup) {
    const expanded = personalHourGroup.getAttribute("aria-expanded") === "true";
    const detail = document.getElementById(personalHourGroup.getAttribute("aria-controls") || "");
    personalHourGroup.setAttribute("aria-expanded", String(!expanded));
    personalHourGroup.setAttribute("aria-label", `${expanded ? "展开" : "收起"}${personalHourGroup.getAttribute("aria-label")?.replace(/^(展开|收起)/, "") || "维修机会"}`);
    if (detail) detail.hidden = expanded;
    return;
  }
  const personalNonroutine = event.target.closest("[data-maint-nonroutine-audit]");
  if (personalNonroutine) {
    const next = personalNonroutine.nextElementSibling;
    if (next?.classList.contains("maintenance-personal-audit-detail")) {
      next.remove();
      personalNonroutine.setAttribute("aria-expanded", "false");
    } else {
      const detail = document.createElement("div");
      detail.className = "maintenance-personal-audit-detail";
  const removeAssignmentButton = event.target.closest("[data-maint-assignment-remove]");
  if (removeAssignmentButton) {
    removeAssignmentButton.disabled = true;
    try {
      const id = removeAssignmentButton.dataset.maintAssignmentRemove;
      const ownerType = $("#maintDispatchOwnerType").value, ownerId = $("#maintDispatchOwnerId").value;
      const { impact } = await maintenanceService.previewAssignmentRemoval(id, $("#maintDispatchExpectedUpdatedAt").value);
      const draftNotice = impact.drafts.length ? `已有 ${impact.drafts.length} 份草稿保留原样，后续报工须重新核对人员。` : "无已有报工草稿。";
      const reason = prompt(`删除派工：${impact.assignment.name} · ${impact.assignment.role}\n${draftNotice}\n请填写删除原因：`);
      if (reason === null) return;
      if (!reason.trim()) throw new Error("请填写删除原因");
      if (!confirm(`确认只删除 ${impact.assignment.name} 的“${impact.assignment.role}”关联？\n${impact.notice}\n本窗口尚未保存的选择将放弃。`)) return;
      await maintenanceService.removeAssignment(id, { expectedUpdatedAt: impact.expectedUpdatedAt, confirmation: impact.confirmation, reason: reason.trim() });
      closeDialog($("#maintenanceDispatchDialog"));
      await refreshMaintenance();
      await openMaintenanceDispatchDialog(ownerType, ownerId);
    } catch (error) { alert(error.message); }
    finally { removeAssignmentButton.disabled = false; }
    return;
  }
      detail.textContent = "正在读取...";
      personalNonroutine.after(detail);
      personalNonroutine.setAttribute("aria-expanded", "true");
      loadMaintenanceNonroutineAudit(personalNonroutine.dataset.maintNonroutineAudit, detail);
    }
    return;
  }
  if (event.target.closest("[data-maint-report-export]")) {
    openMaintenanceReportExportDialog();
    return;
  }
  const maintenanceDataView = event.target.closest("[data-maint-data-view]");
  if (maintenanceDataView) {
    mgmtInvalidate(true);
    state.maintenanceDataView = maintenanceDataView.dataset.maintDataView || "personal";
    normalizeManagementView();
    await refreshMaintenance();
    return;
  }
  const maintenanceDataRange = event.target.closest("[data-maint-data-range]");
  if (maintenanceDataRange) {
    state.maintenanceDataRange = maintenanceDataRange.dataset.maintDataRange === "month" ? "month" : "half";
    refreshMaintenance();
    return;
  }
  const maintenanceCompositionPeriod = event.target.closest("[data-maint-composition-period]");
  if (maintenanceCompositionPeriod) {
    state.maintenanceCompositionPeriod = maintenanceCompositionPeriod.dataset.maintCompositionPeriod === "month" ? "month" : "day";
    renderMaintenance();
    return;
  }
  const maintenanceDataChart = event.target.closest("[data-maint-data-chart]");
  if (maintenanceDataChart) {
    state.maintenanceDataChartView = maintenanceDataChart.dataset.maintDataChart === "trend" ? "trend" : "composition";
    renderMaintenance();
    return;
  }
  const weightInfo = event.target.closest("[data-weight-info]");
  if (weightInfo) {
    openPersonalWeightInfo(weightInfo.dataset.weightInfo);
    return;
  }
  const maintenancePersonalDetail = event.target.closest("[data-maint-personal-detail]");
  if (maintenancePersonalDetail) {
    openMaintenanceDataDetails(maintenancePersonalDetail);
    return;
  }
  const executeFlightToggle = event.target.closest("[data-maint-execute-toggle]");
  if (executeFlightToggle) {
    const flightId = executeFlightToggle.dataset.maintExecuteToggle;
    const opening = state.maintenanceExecuteOpenFlightId !== flightId;
    state.maintenanceExecuteOpenFlightId = opening ? flightId : "";
    state.maintenanceFeedbackOpenId = "";
    renderMaintenance();
    if (opening) {
      try {
        await hydrateMaintenanceFlight(flightId);
        renderMaintenance();
      } catch (error) {
        state.maintenanceExecuteOpenFlightId = "";
        renderMaintenance();
        alert(`读取维修机会失败：${error.message}`);
      }
    }
    return;
  }
  const executeDateToggle = event.target.closest("[data-maint-execute-date]");
  if (executeDateToggle) {
    const date = executeDateToggle.dataset.maintExecuteDate || "";
    state.maintenanceExecuteOpenDate = state.maintenanceExecuteOpenDate === date ? "" : date;
    state.maintenanceExecuteOpenFlightId = "";
    state.maintenanceFeedbackOpenId = "";
    renderMaintenance();
    return;
  }
  if (event.target.closest("[data-maint-execute-time-sort]")) {
    state.maintenanceExecuteTimeSort = state.maintenanceExecuteTimeSort === "asc" ? "desc" : "asc";
    renderMaintenance();
    return;
  }
  if (event.target.closest("[data-maint-import]")) {
    openMaintenanceImportDialog();
    return;
  }
  if (event.target.closest("[data-maint-subtask-import]")) {
    $("#maintenanceSubtaskImportFile")?.click();
    return;
  }
  const maintenanceLoadMore = event.target.closest("[data-maint-load-more]");
  if (maintenanceLoadMore) {
    maintenanceLoadMore.disabled = true;
    try {
      await maintenanceService.loadMore();
      renderMaintenance();
    } catch (error) {
      maintenanceLoadMore.disabled = false;
      alert(`继续加载失败：${error.message}`);
    }
    return;
  }
  if (event.target.closest("[data-maint-create-flight]")) {
    openMaintenanceFlightDialog();
    return;
  }
  if (event.target.closest("[data-maint-manage-locations]")) {
    const id = $("#maintFlightId")?.value || "";
    state.maintenanceLocationFormBackup = { ...(id ? findMaintenanceFlight(id) || { id } : {}), ...maintenanceFlightPayloadFromForm(), id };
    renderMaintenanceLocationManager();
    return;
  }
  if (event.target.closest("[data-maint-location-back]")) {
    $("#maintenanceTaskDialogBody").innerHTML = maintenanceFlightFormHtml(state.maintenanceLocationFormBackup || {});
    state.maintenanceLocationFormBackup = null;
    return;
  }
  const deleteLocation = event.target.closest("[data-maint-location-delete]");
  if (deleteLocation) {
    if (!window.confirm("确认删除该地点？已使用的地点无法删除。")) return;
    try {
      const response = await apiRequest(`/maintenance/locations/${encodeURIComponent(deleteLocation.dataset.maintLocationDelete)}`, { method: "DELETE" });
      state.maintenanceLocations = response.locations || [];
      renderMaintenanceLocationManager();
    } catch (error) { const target = document.querySelector("[data-maint-location-error]"); if (target) target.textContent = error.message; }
    return;
  }
  const addonButton = event.target.closest("[data-maint-add-subtask]");
  if (addonButton) {
    event.preventDefault();
    const flight = findMaintenanceFlight(addonButton.dataset.maintAddSubtask);
    if (flight) await openMaintenanceSubtaskDialog(flight, {}, addonButton);
    else alert("维修机会已失效，请刷新后重试。");
    return;
  }
  const nonroutineToggle = event.target.closest("[data-maint-toggle-subtasks]");
  if (nonroutineToggle) {
    event.preventDefault();
    const flightId = nonroutineToggle.dataset.maintToggleSubtasks;
    if (state.maintenanceDispatchOpenNonroutineIds.has(flightId)) {
      state.maintenanceDispatchOpenNonroutineIds.delete(flightId);
    } else {
      state.maintenanceDispatchOpenNonroutineIds.add(flightId);
    }
    renderMaintenance();
    return;
  }
  if (event.target.closest("[data-maint-dispatch-refresh]")) {
    const ownerType = $("#maintDispatchOwnerType")?.value || "flight";
    const ownerId = $("#maintDispatchOwnerId")?.value || "";
    closeDialog($("#maintenanceDispatchDialog"));
    try {
      await refreshMaintenance();
      await openMaintenanceDispatchDialog(ownerType, ownerId);
    } catch (error) {
      alert(`刷新派工信息失败：${error.message}`);
    }
    return;
  }
  const dispatchButton = event.target.closest("[data-maint-dispatch]");
  if (dispatchButton) {
    const [ownerType, ownerId] = dispatchButton.dataset.maintDispatch.split(":");
    (async () => {
      try { if (ownerType === "flight") await hydrateMaintenanceFlight(ownerId); } catch {}
      openMaintenanceDispatchDialog(ownerType, ownerId);
      if (ownerType === "flight" && !findMaintenanceFlight(ownerId)) alert("该维修机会不在你的派工管理范围。");
    })();
    return;
  }
  const reviewButton = event.target.closest("[data-maint-review]");
  if (reviewButton) {
    openMaintenanceReviewDialog(reviewButton.dataset.maintReview, reviewButton.dataset.maintReviewFocus || "").catch(error => alert(error.message));
    return;
  }
  const reportButton = event.target.closest("[data-maint-report]");
  if (reportButton) {
    openMaintenanceWorkReportDialog(reportButton.dataset.maintReport, reportButton.dataset.reportType || "routine").catch(error => alert(error.message));
    return;
  }
  const deleteReportSubtask = event.target.closest("[data-maint-delete-report-subtask]");
  if (deleteReportSubtask && state.maintenanceWorkReportDraft) {
    const draft = state.maintenanceWorkReportDraft;
    const key = deleteReportSubtask.dataset.maintDeleteReportSubtask;
    const index = draft.contexts.findIndex(item => item.key === key && item.ownerType === "subtask");
    if (index < 0) return;
    const context = draft.contexts[index];
    const scopeLabel = draft.reportType === "nonroutine" ? "本次非例行报工" : "本次报工确认";
    if (!confirm(`确定从${scopeLabel}中删除非例行“${context.label || "未命名"}”吗？\n点击保存或确认提交后生效。`)) return;
    if (!context.temporary && context.ownerId) draft.deletedSubtaskIds.add(context.ownerId);
    if (context.temporary) draft.deletedDraftIds.add(context.clientId);
    draft.contexts.splice(index, 1);
    context.roles.forEach(role => {
      draft.selections.delete(`${context.key}|${role}`);
      draft.selectionOrder.delete(`${context.key}|${role}`);
    });
    if (draft.activeContextKey === key) {
      const next = draft.contexts[Math.min(index, draft.contexts.length - 1)] || draft.contexts[0];
      draft.activeContextKey = next?.key || "";
      draft.activeRole = next?.roles?.[0] || "";
    }
    draft.message = "已标记删除，点击保存或确认提交后生效";
    renderMaintenanceWorkReportDialog();
    return;
  }
  const workContextButton = event.target.closest("[data-maint-work-context]");
  if (workContextButton && state.maintenanceWorkReportDraft) {
    const draft = state.maintenanceWorkReportDraft;
    const context = draft.contexts.find(item => item.key === workContextButton.dataset.maintWorkContext);
    if (!context) return;
    draft.activeContextKey = context.key;
    draft.activeRole = context.roles[0] || "";
    draft.team = "";
    draft.search = "";
    renderMaintenanceWorkReportDialog();
    return;
  }
  if(event.target.closest('[data-maint-select-new-nonroutine]')){await openMaintenanceWorkStandardPicker({add:true});return;}
  if(event.target.closest('[data-maint-work-standard]')){await openMaintenanceWorkStandardPicker();return;}
  if (event.target.closest("[data-maint-add-temp-nonroutine]") && state.maintenanceWorkReportDraft) {
    const draft = state.maintenanceWorkReportDraft;
    const context = maintenanceTemporaryReportContext({
      title: draft.reportType === "nonroutine-create" || draft.report.nonroutine.manualDraftSubmissionReady ? "" : "临时非例行",
      category: draft.report.nonroutine.manualDraftSubmissionReady?"":"其他",
      manualManaged:draft.report.nonroutine.manualDraftSubmissionReady===true,
      standardHours: draft.reportType === "nonroutine-create" || draft.report.nonroutine.manualDraftSubmissionReady ? "" : 1
    }, draft.contexts.length);
    const key = context.key;
    draft.contexts.push(context);
    for (const role of context.roles) {
      draft.selections.set(`${key}|${role}`, new Set());
      draft.selectionOrder.set(`${key}|${role}`, new Map());
    }
    draft.activeContextKey = key;
    draft.activeRole = context.roles[0] || "";
    draft.team = "";
    draft.search = "";
    renderMaintenanceWorkReportDialog();
    return;
  }
  const removeTempNonroutine = event.target.closest("[data-maint-remove-temp-nonroutine]");
  if (removeTempNonroutine && state.maintenanceWorkReportDraft) {
    const draft = state.maintenanceWorkReportDraft;
    if (draft.contexts.length <= 1) {
      draft.message = "至少保留一个单项";
      renderMaintenanceWorkReportDialog();
      return;
    }
    const key = removeTempNonroutine.dataset.maintRemoveTempNonroutine;
    const index = draft.contexts.findIndex(item => item.key === key && item.temporary);
    if (index < 0) return;
    const [removed] = draft.contexts.splice(index, 1);
    draft.deletedDraftIds.add(removed.clientId);
    removed.roles.forEach(role => {
      draft.selections.delete(`${removed.key}|${role}`);
      draft.selectionOrder.delete(`${removed.key}|${role}`);
    });
    const next = draft.contexts[Math.min(index, draft.contexts.length - 1)];
    draft.activeContextKey = next.key;
    draft.activeRole = next.roles[0] || "";
    draft.team = "";
    draft.search = "";
    renderMaintenanceWorkReportDialog();
    return;
  }
  const pickerToggle = event.target.closest("[data-maint-picker-toggle]");
  if (pickerToggle) {
    event.stopPropagation();
    const work = pickerToggle.dataset.pickerWork === "true";
    const draft = work ? state.maintenanceWorkReportDraft : state.maintenanceDispatchDraft;
    if (draft) {
      maintenancePickerChoose(draft, pickerToggle.dataset.maintPickerToggle, true, work);
      if (work) renderMaintenanceWorkReportDialog(); else renderMaintenanceDispatchPicker();
    }
    return;
  }
  const workRoleButton = event.target.closest("[data-maint-work-role]");
  if (workRoleButton && state.maintenanceWorkReportDraft) {
    if (maintenanceWorkUsesPicker(state.maintenanceWorkReportDraft)) maintenancePickerChoose(state.maintenanceWorkReportDraft, workRoleButton.dataset.maintWorkRole, false, true);
    else state.maintenanceWorkReportDraft.activeRole = workRoleButton.dataset.maintWorkRole;
    renderMaintenanceWorkReportDialog();
    return;
  }
  if (event.target.closest("[data-maint-work-submit]")) {
    submitMaintenanceWorkReport();
    return;
  }
  if (event.target.closest("[data-maint-work-save-draft]")) {
    saveMaintenanceNonroutineDraft();
    return;
  }
  if (event.target.closest("[data-maint-work-delete-draft]")) {
    deleteMaintenanceNonroutineDraft();
    return;
  }
  if (event.target.closest("[data-maint-work-save-routine]")) {
    saveMaintenanceRoutineDraft();
    return;
  }
  if (event.target.closest("[data-maint-work-save-nonroutine]")) {
    saveMaintenanceNonroutineReport();
    return;
  }
  if (event.target.closest("[data-maint-work-save-confirmation]")) {
    saveMaintenanceReportConfirmation();
    return;
  }
  const reviewRoleButton = event.target.closest("[data-maint-review-edit-role]");
  if (reviewRoleButton && state.maintenanceReviewDraft) {
    const same = state.maintenanceReviewDraft.activeTaskKey === reviewRoleButton.dataset.maintReviewTaskKey && state.maintenanceReviewDraft.activeRole === reviewRoleButton.dataset.maintReviewEditRole;
    state.maintenanceReviewDraft.activeTaskKey = same ? "" : reviewRoleButton.dataset.maintReviewTaskKey;
    state.maintenanceReviewDraft.activeRole = same ? "" : reviewRoleButton.dataset.maintReviewEditRole;
    state.maintenanceReviewDraft.team = "";
    state.maintenanceReviewDraft.search = "";
    renderMaintenanceReviewDialog();
    if (!same) requestAnimationFrame(() => {
      $("#maintenanceReviewDialogBody")?.querySelector(".maintenance-review-role.active")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
    return;
  }
  if (event.target.closest("[data-maint-review-add-new]") && state.maintenanceReviewDraft?.canEdit) {
    const draft = state.maintenanceReviewDraft;
    const opener=event.target.closest("[data-maint-review-add-new]");
    const addTask=value=>{
      for(const project of Array.isArray(value)?value:[value]){
        const task=maintenanceArchivedSubtaskDraft(draft.tasks);
        if(project){
          if(draft.newSubtasks.some(item=>item.selectionId===project.selectionId))continue;
          task.standardId=project.standard?.id;
          Object.assign(task,{selectionId:project.selectionId,chapter:project.chapter,title:project.title,category:project.category,
            standardHours:project.requestedHours,reportExplanation:project.workScope});
          task.allocationRole=project?.allocationRole??project?.standard?.allocationRole??task.allocationRole;
          const roleNames=maintenanceSubtaskRoles(task.category,task.allocationRole);
          task.roles=roleNames.map(role=>maintenanceArchiveRoleTemplates(draft.tasks).find(item=>item.role===role)||{role,metricType:"hours"});
          task.selections=new Map(task.roles.map(item=>[item.role,new Set()]));
        }
        draft.newSubtasks.push(task);
        draft.activeTaskKey=maintenanceReviewTaskKey(task);
        draft.activeRole=task.roles[0]?.role||"";
      }
      draft.team="";draft.search="";
      renderMaintenanceReviewDialog();
      requestAnimationFrame(()=>document.querySelector(`[data-maint-review-task="${CSS.escape(draft.activeTaskKey)}"]`)?.scrollIntoView({block:"start",behavior:"smooth"}));
      return true;
    };
    if(draft.review.sourceSelectionRequired){
      const parent=$("#maintenanceReviewDialog");
      try{
        const {openExecutionStandardPicker}=await import('./maintenance-standard-picker.mjs?v=equal-main-v1');
        await openExecutionStandardPicker({parent,api:apiRequest,flightId:draft.review.flight.id,original:{},escapeHtml,
          entryPoint:'review',existingIds:draft.newSubtasks.filter(task=>task.category!=="试车").map(task=>task.standardId).filter(Boolean),opener,isCurrent:()=>parent.open&&state.maintenanceReviewDraft===draft,onRegistered:addTask});
      }catch(error){draft.message=error.message;renderMaintenanceReviewDialog();}
    }else addTask();
    return;
  }
  const removeReviewNew = event.target.closest("[data-maint-review-remove-new]");
  if (removeReviewNew && state.maintenanceReviewDraft?.canEdit) {
    const draft = state.maintenanceReviewDraft;
    draft.newSubtasks = draft.newSubtasks.filter(item => item.ownerId !== removeReviewNew.dataset.maintReviewRemoveNew);
    if (draft.activeTaskKey === `subtask:${removeReviewNew.dataset.maintReviewRemoveNew}`) {
      draft.activeTaskKey = "";
      draft.activeRole = "";
    }
    renderMaintenanceReviewDialog();
    return;
  }
  if (event.target.closest("[data-maint-review-save]")) {
    submitMaintenanceReview("save");
    return;
  }
  if (event.target.closest("[data-maint-review-confirm]")) {
    submitMaintenanceReview("confirm");
    return;
  }
  const reviewDeleteSubtask = event.target.closest("[data-maint-review-delete-subtask]");
  if (reviewDeleteSubtask) {
    const subtaskId = reviewDeleteSubtask.dataset.maintReviewDeleteSubtask;
    closeDialog($("#maintenanceReviewDialog"));
    openMaintenanceArchiveDeleteDialog("subtask", subtaskId);
    return;
  }
  const maintenanceRoleGroup = event.target.closest("[data-maint-role-group]");
  if (maintenanceRoleGroup && state.maintenanceDispatchDraft) {
    maintenancePickerChoose(state.maintenanceDispatchDraft, maintenanceRoleGroup.dataset.maintRoleGroup, false);
    renderMaintenanceDispatchPicker();
    return;
  }
  const clearMaintenanceRole = event.target.closest("[data-maint-clear-role]");
  if (clearMaintenanceRole && state.maintenanceDispatchDraft) {
    const role = clearMaintenanceRole.dataset.maintClearRole;
    if (state.maintenanceDispatchDraft.lockedRoles?.has(role)) return;
    state.maintenanceDispatchDraft.selections.get(role)?.clear();
    state.maintenanceDispatchDraft.selectionOrder.get(role)?.clear();
    renderMaintenanceDispatchPicker();
    return;
  }
  const deleteFlight = event.target.closest("[data-maint-delete-flight]");
  if (deleteFlight) {
    if (deleteFlight.dataset.maintDeleteProtected === "true") {
      openMaintenanceArchiveDeleteDialog("flight", deleteFlight.dataset.maintDeleteFlight);
      return;
    }
    (async () => {
      if (!confirm("确定删除该维修机会及其非例行吗？")) return;
      await maintenanceService.removeFlight(deleteFlight.dataset.maintDeleteFlight);
      await refreshMaintenance();
    })().catch(error => alert(error.message));
    return;
  }
  if (event.target.closest("[data-maint-archive-delete-submit]")) {
    submitMaintenanceArchiveDelete();
    return;
  }
  const deleteSubtask = event.target.closest("[data-maint-delete-subtask]");
  if (deleteSubtask) {
    if (deleteSubtask.dataset.maintDeleteProtected === "true") {
      openMaintenanceArchiveDeleteDialog("subtask", deleteSubtask.dataset.maintDeleteSubtask);
      return;
    }
    (async () => {
      if (!confirm("确定删除该非例行吗？")) return;
      await maintenanceService.removeSubtask(deleteSubtask.dataset.maintDeleteSubtask);
      await refreshMaintenance();
    })().catch(error => alert(error.message));
    return;
  }
  const releaseConfirm = event.target.closest("[data-maint-release-confirm]");
  if (releaseConfirm) {
    openMaintenanceReleaseConfirm(releaseConfirm.dataset.maintReleaseConfirm, releaseConfirm.dataset.maintFlightId || "");
    return;
  }
  if (event.target.closest("[data-maint-release-no]")) {
    closeDialog($("#maintenanceReleaseConfirmDialog"));
    return;
  }
  const releaseYes = event.target.closest("[data-maint-release-yes]");
  if (releaseYes) {
    (async () => {
      if (state.maintenanceReleaseConfirmSubmitting) return;
      const assignmentId = state.maintenanceReleaseConfirmAssignmentId;
      if (!assignmentId) return;
      setMaintenanceReleaseConfirmSubmitting(true);
      try {
        await maintenanceService.assignmentAction(assignmentId, "complete", { feedback: "", ...state.maintenanceReleaseConfirmVersion });
        setMaintenanceReleaseConfirmSubmitting(false);
        closeDialog($("#maintenanceReleaseConfirmDialog"));
        await refreshMaintenance();
      } catch (error) {
        setMaintenanceReleaseConfirmSubmitting(false);
        alert(error.message);
      }
    })().catch(error => {
      setMaintenanceReleaseConfirmSubmitting(false);
      alert(error.message);
    });
    return;
  }
  const toggleMaintenanceFeedback = event.target.closest("[data-maint-toggle-feedback]");
  if (toggleMaintenanceFeedback) {
    const assignmentId = toggleMaintenanceFeedback.dataset.maintToggleFeedback;
    state.maintenanceFeedbackOpenId = state.maintenanceFeedbackOpenId === assignmentId ? "" : assignmentId;
    renderMaintenance();
    return;
  }
  const cancelMaintenanceFeedback = event.target.closest("[data-maint-cancel-feedback]");
  if (cancelMaintenanceFeedback) {
    const assignmentId = cancelMaintenanceFeedback.dataset.maintCancelFeedback;
    delete state.maintenanceFeedbackDrafts[assignmentId];
    if (state.maintenanceFeedbackOpenId === assignmentId) state.maintenanceFeedbackOpenId = "";
    renderMaintenance();
    return;
  }
  const submitMaintenanceFeedback = event.target.closest("[data-maint-submit-feedback]");
  if (submitMaintenanceFeedback) {
    (async () => {
      const assignmentId = submitMaintenanceFeedback.dataset.maintSubmitFeedback;
      submitMaintenanceFeedback.disabled = true;
      submitMaintenanceFeedback.textContent = "正在提交...";
      await maintenanceService.assignmentAction(assignmentId, "complete", { feedback: state.maintenanceFeedbackDrafts[assignmentId] || "" });
      delete state.maintenanceFeedbackDrafts[assignmentId];
      if (state.maintenanceFeedbackOpenId === assignmentId) state.maintenanceFeedbackOpenId = "";
      await refreshMaintenance();
    })().catch(error => {
      submitMaintenanceFeedback.disabled = false;
      submitMaintenanceFeedback.textContent = "完成反馈";
      alert(error.message);
    });
    return;
  }
  if (event.target.closest('[data-aircraft-add], [data-aircraft-remove]')) {
    const draft = readMaintenanceAircraftHours();
    const remove = event.target.closest('[data-aircraft-remove]');
    if (remove) {
      if (!(await confirmDialog('删除此机型组？保存时会核对受影响的未报工航班，历史工时不变。'))) return;
      draft.groups = draft.groups.filter(group => group.id !== remove.dataset.aircraftRemove);
    } else {
      draft.groups.push({ id: `aircraft-${Date.now()}-${Math.random().toString(36).slice(2)}`, name: '', codes: '', enabled: true, hours: {} });
    }
    state.maintenanceAircraftHoursDraft = draft;state.maintenanceRulesDirty=true;
    $('#maintenanceAircraftMatrix').innerHTML = renderMaintenanceAircraftHours();
    return;
  }
  if (event.target.closest("[data-maint-save-rules]")) {
    if(state.maintenanceRulesSaving)return;
    const ruleAccountId=state.user.id;state.maintenanceRulesSaving=true;
    (async () => {
      if(!state.maintenanceRuleVersion)throw new Error("请重新加载工时规则后再保存。");
      const ruleVersion=structuredClone(state.maintenanceRuleVersion);
      const inputs = $$("[data-maint-rule]");
      const invalidInput = inputs.find(input => !Number.isFinite(Number(input.value)) || Number(input.value) < 0);
      if (invalidInput) {
        invalidInput.focus();
        throw new Error("工时和分配比例不能为负数。");
      }
      const routineInputs = inputs.filter(input => input.dataset.ruleType === "routineRatio");
      const invalidPrecision = routineInputs.find(input => Math.abs(Number(input.value) * 1000 - Math.round(Number(input.value) * 1000)) > 1e-8);
      if (invalidPrecision) {
        invalidPrecision.closest("details")?.setAttribute("open", "");
        invalidPrecision.focus();
        throw new Error("例行工种比例最多保留3位小数。");
      }
      for (const opportunity of maintenanceOpportunityOptions.filter(item => item !== "停场")) {
        const categoryInputs = routineInputs.filter(input => input.dataset.ruleOpportunity === opportunity);
        const total = categoryInputs.reduce((sum, input) => sum + Number(input.value || 0), 0);
        if (!categoryInputs.length || Math.abs(total - 1) > 0.0005) {
          const category = $$('[data-maint-rule-group]').find(item => item.dataset.maintRuleGroup === `routine:${opportunity}`);
          category?.setAttribute("open", "");
          category?.closest(".maintenance-rule-group")?.setAttribute("open", "");
          categoryInputs[0]?.focus();
          throw new Error(`${opportunity}例行工种比例合计必须为1，当前为${maintenanceRatioLabel(total)}。`);
        }
      }
      const combinationInputs = inputs.filter(input => input.dataset.ruleType === "nonroutineCombinationRatio");
      const combinationNames = ["主做+检验+辅助", "主做+检验", "主做+辅助", "检验+辅助", "主做", "检验", "辅助"];
      for (const category of NONROUTINE_COMBINATION_CATEGORIES) for (const combination of combinationNames) {
        const roles = combination.split("+");
        const fields = combinationInputs.filter(input => input.dataset.ruleCombination === combination && input.dataset.ruleCategory === category);
        const total = fields.reduce((sum, input) => sum + Number(input.value || 0), 0);
        const invalid = fields.find(input => !Number.isFinite(Number(input.value)) || Number(input.value) < 0 || Number(input.value) > 1
          || Math.abs(Number(input.value) * 100 - Math.round(Number(input.value) * 100)) > 1e-8);
        if (fields.length !== roles.length || invalid || Math.abs(total - 1) > 1e-8) {
          const group = $$('[data-maint-rule-group]').find(item => item.dataset.maintRuleGroup === `nonroutine:${category}:${combination}`);
          group?.setAttribute("open", "");
          group?.closest(".maintenance-rule-group")?.setAttribute("open", "");
          (invalid || fields[0])?.focus();
          throw new Error(`${combination.replaceAll("+", "＋")}比例必须完整、最多两位小数且合计为1。`);
        }
      }
      const rules = inputs.map(input => ({
        id: input.dataset.maintRule,
        rule_type: input.dataset.ruleType,
        name: input.dataset.ruleName,
        opportunity: input.dataset.ruleOpportunity || undefined,
        category: input.dataset.ruleCategory || undefined,
        combination: input.dataset.ruleCombination || undefined,
        role: input.dataset.ruleRole || undefined,
        value: input.dataset.ruleType==="nonroutineUnlistedHours" && input.value==="" ? "" : Number(input.value || 0)
      }));
      const aircraftHours = readMaintenanceAircraftHours();
      const preview = await apiRequest('/maintenance/rules/aircraft-preview', { method: 'POST', body: { aircraftHours } });
      const nonroutine=preview.nonroutine;
      const groupSummary=nonroutine?.groups?.map(group=>`${group.name}  新增 ${group.added.join('、')||'无'}  移除 ${group.removed.join('、')||'无'}`).join('\n');
      const flightSummary=preview.affected.slice(0,15).map(flight=>`${flight.date} ${flight.flightNo||'-'} ${flight.aircraftType||'未填机型'} ${flight.opportunity}`).join('\n');
      if(preview.affectedCount || groupSummary){
        const message=[preview.affectedCount?`影响 ${preview.affectedCount} 个未报工机会。\n${flightSummary}`:'',
          groupSummary?`请复核非例行范围。涉及 ${nonroutine.standardVersions} 个标准版本、${nonroutine.openSelections} 项开放选择。\n${groupSummary}\n已发布标准增加组成员时须评议修订。已有工时快照不变。`:''].filter(Boolean).join('\n');
        if(!(await confirmDialog(message+'\n确认保存？')))return;
      }
      if(state.user.id!==ruleAccountId)return;
      const reason = await inputDialogPrompt('请填写本次工时规则修改原因（首次配置也须说明）：');
      if (!reason?.trim()||state.user.id!==ruleAccountId) return;
      await maintenanceService.saveRules(rules, { ruleVersion, aircraftHours, reason, confirmation: preview.confirmation });
      if(state.user.id!==ruleAccountId)return;
      state.maintenanceRulesDirty=false;state.maintenanceRulesSaving=false;
      await refreshMaintenance();
      alert("规则已保存。");
    })().catch(error => {if(state.user.id===ruleAccountId)alert(error.message);}).finally(()=>{if(state.user.id===ruleAccountId)state.maintenanceRulesSaving=false;});
    return;
  }
  const confirmHour = event.target.closest("[data-maint-confirm-hour]");
  if (confirmHour) {
    (async () => {
      await maintenanceService.confirmHour(confirmHour.dataset.maintConfirmHour);
      await refreshMaintenance();
    })().catch(error => alert(error.message));
    return;
  }
  const confirmSortie = event.target.closest("[data-maint-confirm-sortie]");
  if (confirmSortie) {
    (async () => {
      await maintenanceService.confirmSortie(confirmSortie.dataset.maintConfirmSortie);
      await refreshMaintenance();
    })().catch(error => alert(error.message));
    return;
  }
  const adjustHour = event.target.closest("[data-maint-adjust-hour]");
  if (adjustHour) {
    (async () => {
      const value = await inputDialogPrompt("请输入调整后工时", "");
      if (value === null) return;
      await maintenanceService.adjustHour(adjustHour.dataset.maintAdjustHour, Number(value || 0));
      await refreshMaintenance();
    })().catch(error => alert(error.message));
    return;
  }
  if (event.target.closest("[data-maint-export]")) {
    window.open(maintenanceService.exportUrl(), "_blank", "noopener");
    return;
  }
  const dispatchCard = event.target.closest("[data-maint-dispatch-card]");
  if (dispatchCard && !event.target.closest("button,input,select,textarea,a,label")) {
    const flightId = dispatchCard.dataset.maintDispatchCard;
    clearTimeout(state.maintenanceDispatchClickTimer);
    state.maintenanceDispatchClickTimer = setTimeout(async () => {
      state.maintenanceDispatchClickTimer = null;
      const opening = state.maintenanceDispatchOpenFlightId !== flightId;
      state.maintenanceDispatchOpenFlightId = opening ? flightId : "";
      if (opening) state.maintenanceDispatchOpenNonroutineIds.add(flightId);
      else state.maintenanceDispatchOpenNonroutineIds.delete(flightId);
      renderMaintenance();
      if (opening) {
        try {
          await hydrateMaintenanceFlight(flightId);
          renderMaintenance();
        } catch (error) {
          state.maintenanceDispatchOpenFlightId = "";
          state.maintenanceDispatchOpenNonroutineIds.delete(flightId);
          renderMaintenance();
          alert(`读取维修机会失败：${error.message}`);
        }
      }
    }, 220);
    return;
  }
  if (!event.target.closest(".subpage-menu-wrap")) closeSubpageMenu();
});

document.addEventListener("dblclick", async event => {
  if (event.target.closest("button,input,select,textarea,a,summary,label")) return;
  const card = event.target.closest("[data-maint-edit-target]");
  if (!card) return;
  clearTimeout(state.maintenanceDispatchClickTimer);
  state.maintenanceDispatchClickTimer = null;
  const [ownerType, ownerId] = card.dataset.maintEditTarget.split(":");
  if (ownerType === "flight") {
    const flight = findMaintenanceFlight(ownerId);
    if (flight) openMaintenanceFlightDialog(flight);
    return;
  }
  const { flight, subtask } = findMaintenanceSubtask(ownerId);
  if (flight && subtask) await openMaintenanceSubtaskDialog(flight, subtask);
});

document.addEventListener("click", event => {
  if (event.target instanceof HTMLDialogElement && !event.target.hasAttribute('data-maintenance-light-dismiss')) closeDialog(event.target);
  if (!event.target.closest?.(".home-profile-wrap")) {
    const menu = $("#homeProfileMenu");
    if (menu) menu.hidden = true;
  }
});

async function performLogout() {
  if(!canLeaveCorrectionWorkbench())return;
  mgmtInvalidate(true);
  state.maintenanceWorkflowController?.destroy();state.maintenanceWorkflowController=null;state.maintenanceWorkflowControllerUser=null;
  document.querySelector('[data-workflow-workbench]')?.remove();
  state.maintenanceCorrectionController?.destroy();state.maintenanceCorrectionController=null;state.maintenanceCorrectionControllerUser=null;
  document.querySelector('[data-correction-workbench]')?.remove();
  stopActionTaskRealtime();
  stopMaintenanceSync();
  stopInfoSync();infoRealtime.cursor='';infoRealtime.newIds.clear();
  await authService.logout();
  invalidateMaintenanceList();
  state.user = emptyUser();
  state.loadedData = new Set();
  await navigate(ROUTES.login, { replace: true });
}

$$(".top-tab").forEach(tab => tab.addEventListener("click", () => showPage(tab.dataset.page)));
$$(".subtab").forEach(tab => tab.addEventListener("click", () => showSubpage(tab.dataset.subpage)));
if (bottomReserveObserver) {
 const navEl = $("#bottomNav"), pagerEl = $("#pager");
 if (navEl) bottomReserveObserver.observe(navEl);
 if (pagerEl) bottomReserveObserver.observe(pagerEl);
}
window.addEventListener("resize", updateBottomReserve);
window.addEventListener("orientationchange", updateBottomReserve);
$$("#bottomNav .bottom-nav-item").forEach(item => item.addEventListener("click", () => {
  if (item.dataset.page === "__more__") {
    openBottomMoreSheet();
    return;
  }
  closeBottomMoreSheet();
  showPage(item.dataset.page);
}));
$$("[data-bottom-more-close]").forEach(el => el.addEventListener("click", closeBottomMoreSheet));
$("#bottomMoreItems").addEventListener("click", event => {
  const button = event.target.closest("[data-bottom-more-page]");
  if (!button) return;
  closeBottomMoreSheet();
  showPage(button.dataset.bottomMorePage);
});
$$("[data-home-nav]").forEach(button => button.addEventListener("click", () => showPage(button.dataset.homeNav)));
$("#homeInfoMetrics").addEventListener("click", event => {
  const button = event.target.closest("[data-home-info-filter]");
  if (!button || button.disabled) return;
  openInfoFromHome(button.dataset.homeInfoFilter);
});
$("#homeAttendanceMetrics").addEventListener("click", event => {
  const button = event.target.closest("[data-home-attendance-action]");
  if (!button) return;
  openPersonalAttendance(apiRequest,button.dataset.homeAttendanceAction,()=>{homeDataService.loadAttendance(true);loadHomeActionTasks();},openHomeAttendanceDay);
});
$("#homeMaintenanceToggle").addEventListener("click", () => {
  if (!hasRbac("maintenance.execute.view")) return;
  state.homeMaintenanceExpanded = !state.homeMaintenanceExpanded;
  if (state.homeMaintenanceExpanded && state.homeMaintenanceState !== "ready") {
    homeDataService.loadMaintenance(true).catch(() => {});
  }
  renderHome();
});
$("#homeMaintenanceList").addEventListener("click", event => {
  const retry = event.target.closest("[data-home-maint-retry]");
  if (retry) {
    homeDataService.loadMaintenance(true).catch(() => {});
    return;
  }
  const item = event.target.closest("[data-home-maint-goto]");
  if (item) gotoMaintenanceFromHome(item.dataset.homeMaintGoto).catch(error => alert(error.message || "打开维修机会失败"));
});
$("#homeProfileBtn").addEventListener("click", event => {
  event.stopPropagation();
  const menu = $("#homeProfileMenu");
  if (!menu) return;
  menu.hidden = !menu.hidden;
  $("#homeProfileBtn").setAttribute("aria-expanded", menu.hidden ? "false" : "true");
});
$("#homeChangePasswordBtn").addEventListener("click", () => {
  $("#homeProfileMenu").hidden = true;
  openChangePasswordDialog();
});
$("#homeLogoutBtn").addEventListener("click", async () => {
  $("#homeProfileMenu").hidden = true;
  await performLogout();
});
$("#subpageMenuBtn").addEventListener("click", event => {
  event.stopPropagation();
  toggleSubpageMenu();
});
$("#loginBtn").addEventListener("click", () => showLoginPage());
$("#accountPasswordBtn").addEventListener("click", openChangePasswordDialog);
$("#logoutBtn").addEventListener("click", () => {
  performLogout().catch(() => {});
});
$("#openEntryBtn").addEventListener("click", () => openRecordForm());
$("#openFixedBtn").addEventListener("click", () => openFixedForm());

$("#loginForm").addEventListener("submit", event => {
  event.preventDefault();
  performLogin();
});

$("#changePasswordForm").addEventListener("submit", event => {
  event.preventDefault();
  submitChangePassword();
});

$("#loginForm").addEventListener("keydown", event => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  performLogin();
});

$("#entryForm").addEventListener("submit", async event => {
  event.preventDefault();
  const submitButton = event.submitter || $("#entryForm .form-actions .btn:not(.secondary)");
  const originalText = submitButton?.textContent || "保存";
  try {
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "正在保存...";
    }
    const id = $("#entryId").value;
    const existing = state.records.find(record => record.id === id);
    const payload = entryPayload(existing);
    const queuedFiles = collectQueuedFiles(state.recordFiles, $("#recordFiles"));
    if(queuedFiles.some(file=>file.size>10*1024*1024))throw new Error('单个附件不能超过 10MiB（约10MB），请移除超限附件后重试');
    let saved;
    if (id) saved = await recordService.update(id, payload);
    else saved = await recordService.create(payload);
    try {
      await uploadFiles("record", saved.id, queuedFiles, text => {
        if (submitButton) submitButton.textContent = text;
      });
    } catch (uploadError) {
      $("#entryDialog").close();
      resetRecordForm();
      await renderAll();
      alert(`信息已保存，附件上传失败：${uploadError.message}`);
      return;
    }
    $("#entryDialog").close();
    resetRecordForm();
    await renderAll();
  } catch (error) {
    if (isAuthExpired(error)) await handleAuthExpired("发布/保存失败：登录状态已失效。");
    else alert(`发布/保存失败：${error.message}`);
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = originalText;
    }
  }
});

$("#fixedForm").addEventListener("submit", async event => {
  event.preventDefault();
  const submitButton = event.submitter || $("#fixedForm .form-actions .btn:not(.secondary)");
  const originalText = submitButton?.textContent || "保存";
  try {
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "正在保存...";
    }
    const id = $("#fixedId").value;
    const existing = state.fixedProjects.find(project => project.id === id);
    const queuedFiles = collectQueuedFiles(state.fixedFiles, $("#fixedFiles"));
    const payload = { ata: $("#fixedAta").value, title: $("#fixedTitle").value.trim(), contentHtml: sanitizeRichHtml($("#fixedContent").innerHTML), references: $("#fixedReferences").value.trim(), attachments: existing?.attachments || [] };
    const saved = id ? await fixedProjectService.update(id, payload) : await fixedProjectService.create(payload);
    await uploadFiles("fixedProject", saved.id, queuedFiles, text => {
      if (submitButton) submitButton.textContent = text;
    });
    $("#fixedDialog").close();
    resetFixedForm();
    await renderAll();
  } catch (error) {
    alert(`保存固化项目失败：${error.message}`);
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = originalText;
    }
  }
});

$("#monthSelect").addEventListener("change", () => {
  clearAllDeferredReclassify();
  state.activeMonth = $("#monthSelect").value;
  state.page = 1;
  renderRecords();
});
$("#categoryChips").addEventListener("click", event => {
  const button = event.target.closest("[data-category]");
  if (!button) return;
  clearAllDeferredReclassify();
  const category = button.dataset.category;
  if (category === "全部") state.selectedCategories.clear();
  else if (state.selectedCategories.has(category)) state.selectedCategories.delete(category);
  else state.selectedCategories.add(category);
  state.page = 1;
  renderRecords();
});
$("#statusChips").addEventListener("click", event => {
  const button = event.target.closest("[data-status]");
  if (!button) return;
  clearAllDeferredReclassify();
  state.statusFilter = button.dataset.status;
  if (state.statusFilter === "全部") state.activeMonth = "全部";
  state.page = 1;
  renderRecords();
});
$("#pageSizeSelect").addEventListener("change", () => { clearAllDeferredReclassify(); state.pageSize = Number($("#pageSizeSelect").value) || 15; state.page = 1; renderRecords(); });
$("#pageButtons").addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button || button.disabled) return;
  clearAllDeferredReclassify();
  if (button.dataset.page) state.page = Number(button.dataset.page);
  if (button.dataset.pageAction === "prev") state.page = Math.max(1, state.page - 1);
  if (button.dataset.pageAction === "next") state.page += 1;
  renderRecords();
});
$("#searchInput").addEventListener("input", () => { clearAllDeferredReclassify(); state.page = 1; renderRecords(); });
$("#fixedSearch").addEventListener("input", renderFixedProjects);
$("#fixedAtaFilter").addEventListener("change", renderFixedProjects);
$("#recipientSearch").addEventListener("input", () => renderRecipientPicker());
$("#recipientTeamFilter").addEventListener("change", () => renderRecipientPicker());
$("#recipientOptions").addEventListener("change", event => {
  const input = event.target.closest("input[data-recipient]");
  if (!input) return;
  state.allRecipientsInScope = false;
  if (input.checked) state.selectedRecipientIds.add(input.dataset.recipient);
  else state.selectedRecipientIds.delete(input.dataset.recipient);
  syncRecipientSelectionCount();
});
$("#recipientToggle").addEventListener("click", toggleRecipientSelection);
$("#entryOriginalResize").addEventListener("pointerdown", event => {
  if (document.activeElement === $("#entryOriginal")) event.preventDefault();
});
$("#entryOriginalResize").addEventListener("click", () => {
  const input = $("#entryOriginal");
  const start = input.selectionStart, end = input.selectionEnd, direction = input.selectionDirection;
  const scrollTop = input.scrollTop;
  setOriginalExpanded(!$("#entryForm").classList.contains("original-expanded"));
  input.setSelectionRange(start, end, direction);
  input.scrollTop = scrollTop;
});
$("#entryDate").closest("label").addEventListener("click", event => {
  const input = $("#entryDate");
  if (event.target === input) return;
  input.focus({ preventScroll: true });
  if (typeof input.showPicker === "function") {
    try { input.showPicker(); } catch {}
  }
});
$("#entryDate").addEventListener("change", () => {
  const input = $("#entryDate");
  input.blur();
  const body = $("#entryDialog .dialog-body");
  if (body) {
    body.setAttribute("tabindex", "-1");
    body.focus({ preventScroll: true });
  }
});

$("#cards").addEventListener("click", async event => {
  try {
    const article = event.target.closest("[data-record-id]");
    const record = article ? state.records.find(item => item.id === article.dataset.recordId) : null;
    if (!record) return;
    const panelButton = event.target.closest("[data-toggle-panel]");
    if (panelButton) {
      const box = article.querySelector(".original-panel");
      const willCollapse = !box.hidden;
      box.hidden = willCollapse;
      panelButton.textContent = box.hidden ? "展开原文" : "收起原文";
      const metricsRow = article.querySelector(".metrics-row");
      if (metricsRow) metricsRow.hidden = willCollapse;
      if (willCollapse && state.deferFilterRecordIds.has(record.id)) {
        clearDeferredReclassify(record.id);
        if (state.statusFilter === "未读") {
          renderRecords();
          return;
        }
        refreshRecordCard(article, record);
      }
      const slot = article.querySelector(".attachment-slot");
      if (!box.hidden && slot) slot.innerHTML = renderAttachments(record, "record");
      if (!box.hidden && canTrackPersonalRead(record)) {
        await markRecordReadFromCard(article, record);
      }
    }
    if (event.target.closest("[data-favorite]")) { await favoriteService.toggle(record.id); renderRecords(); return; }
    if (event.target.closest("[data-edit-record]") && canEditRecord(record)) { openRecordForm(record); return; }
    if (event.target.closest("[data-void-record]") && canVoidRecord(record) && confirm("确定将这条信息标记为作废吗？作废后发布者和接收者将不可见，且不参与阅读统计。")) { await recordService.void(record.id); await renderAll(); return; }
    if (event.target.closest("[data-restore-record]") && canRestoreRecord(record) && confirm("确定恢复这条信息为已发布吗？恢复后将按新发布信息重新流转，原已读记录不再有效。")) { await recordService.restore(record.id); await renderAll(); return; }
    if (event.target.closest("[data-delete-record]") && canDeleteRecord(record) && confirm("确定删除这条信息吗？")) { await recordService.remove(record.id); await renderAll(); return; }
    if (event.target.closest("[data-feedback-record]") && canManageFeedbackRecord(record)) { openFeedback(record); return; }
    if (event.target.closest("[data-remind-record]")) {
      if (!canManageFeedbackRecord(record)) return;
      const unread = feedbackRows(record).filter(row => !row.receipt?.readAt).map(row => row.person.id);
      await receiptService.remind(record, unread);
      alert(`已记录催办 ${unread.length} 人。`);
      await renderAll();
      return;
    }
    if (event.target.closest("[data-export-record]") && canManageFeedbackRecord(record)) exportFeedback(record);
  } catch (error) {
    if (isAuthExpired(error)) await handleAuthExpired("操作失败：登录状态已失效。");
    else alert(`操作失败：${error.message}`);
  }
});

$("#fixedList").addEventListener("click", async event => {
  const article = event.target.closest("[data-fixed-id]");
  const project = article ? state.fixedProjects.find(item => item.id === article.dataset.fixedId) : null;
  if (!project) return;
  const panel = event.target.closest("[data-toggle-panel]");
  if (panel) {
    const box = article.querySelector(".fixed-panel");
    box.hidden = !box.hidden;
    panel.textContent = box.hidden ? "展开" : "收起";
  }
  if (event.target.closest("[data-edit-fixed]")) openFixedForm(project);
  if (event.target.closest("[data-delete-fixed]") && confirm("确定删除这个固化项目吗？")) { await fixedProjectService.remove(project.id); await renderAll(); }
  if (event.target.closest("[data-print-fixed]")) printFixed(project);
});

document.addEventListener("toggle", event => {
  const details = event.target.closest?.("[data-maint-rule-group]");
  if (!details) return;
  const key = details.dataset.maintRuleGroup;
  if (details.open) state.maintenanceRuleGroupsOpen.add(key);
  else state.maintenanceRuleGroupsOpen.delete(key);
  localStorage.setItem(
    MAINTENANCE_RULE_GROUPS_STORAGE_KEY,
    JSON.stringify([...state.maintenanceRuleGroupsOpen])
  );
}, true);

document.addEventListener("click", async event => {
  if (event.target.closest("[data-personnel-retry]")) { await renderAll(); return; }
  const importPage = event.target.closest("[data-import-history-page]");
  if (importPage) {
    state.personnelImportPage = Number(importPage.dataset.importHistoryPage);
    await renderAll(); return;
  }
  const personnelTab = event.target.closest("[data-personnel-tab]");
  if (personnelTab) {
    invalidatePersonnelSearch();
    state.personnelTab = personnelTab.dataset.personnelTab;
    state.activePersonnelDetail = null;
    state.expandedAuthorizationCategory = "";
    resetPersonnelQualifications();
    await renderAll({force:false});
    return;
  }
  const settingsTab = event.target.closest("[data-settings-tab]");
  if (settingsTab) {
    state.settingsTab = settingsTab.dataset.settingsTab;
    state.activePersonnelDetail = null;
    state.expandedAuthorizationCategory = "";
    renderSettings();
    return;
  }
  if (event.target.closest("[data-create-role]")) {
    openRoleDialog();
    return;
  }
  const editRole = event.target.closest("[data-edit-role]");
  if (editRole) {
    const role = (state.rbacCatalog.roles || []).find(item => item.id === editRole.dataset.editRole);
    if (role) openRoleDialog(role);
    return;
  }
  const deleteRole = event.target.closest("[data-delete-role]");
  if (deleteRole) {
    const role = (state.rbacCatalog.roles || []).find(item => item.id === deleteRole.dataset.deleteRole);
    if (!role) return;
    if (!confirm(role.assignedUserCount
      ? `角色“${role.name}”仍有 ${role.assignedUserCount} 个账户使用。继续检查删除条件吗？`
      : `确定删除角色“${role.name}”吗？`)) return;
    try {
      await rbacService.removeRole(role.id);
      state.rbacCatalog = await rbacService.catalog();
      renderSettings();
    } catch (error) { alert(error.message); }
    return;
  }
  const personnelDetail = event.target.closest("[data-personnel-detail]");
  if (personnelDetail) {
    if (state.activePersonnelDetail?.person?.id === personnelDetail.dataset.personnelDetail) {
      state.activePersonnelDetail = null; state.expandedAuthorizationCategory = ""; resetPersonnelQualifications(); renderPersonnelPage(); return;
    }
    try {
      state.activePersonnelDetail = await personnelService.detail(personnelDetail.dataset.personnelDetail);
      try { state.activePersonnelOrgHistory = (await apiRequest(`/personnel/${encodeURIComponent(personnelDetail.dataset.personnelDetail)}/organization-history`)).history || []; } catch { state.activePersonnelOrgHistory = []; }
      state.personnelDetailTab = "basic"; state.expandedAuthorizationCategory = ""; resetPersonnelQualifications();
      try { state.activePersonnelDetail.changes = hasRbac("personnel.audit.view") ? await personnelService.changes(personnelDetail.dataset.personnelDetail) : []; }
      catch { state.activePersonnelDetail.changes = []; }
      renderPersonnelPage();
    } catch (error) { alert(error.message); }
    return;
  }
  const detailTab = event.target.closest("[data-personnel-detail-tab]");
  if (detailTab) {
    const leavingAuthorizations = state.personnelDetailTab === "authorizations" && detailTab.dataset.personnelDetailTab !== "authorizations";
    state.personnelDetailTab = detailTab.dataset.personnelDetailTab;
    if (leavingAuthorizations) state.expandedAuthorizationCategory = "";
    const type = qualificationTabType(state.personnelDetailTab);
    if (type === "authorization") renderPersonnelPage();
    else if (type) await loadPersonnelQualifications(type, { keepFilters: state.personnelQualifications.type === type });
    else renderPersonnelPage();
    return;
  }
  const authorizationCategory = event.target.closest("[data-authorization-category-toggle]");
  if (authorizationCategory) {
    const category = authorizationCategory.dataset.authorizationCategoryToggle;
    if (!Number(state.activePersonnelDetail?.authorizationCategoryCounts?.[category] || 0)) return;
    if (state.expandedAuthorizationCategory === category) { state.expandedAuthorizationCategory = ""; state.expandedThirdPartyCompany = ""; renderPersonnelPage(); return; }
    const reopeningSameCategory = state.personnelQualifications.type === "authorization" && state.personnelQualifications.category === category;
    state.expandedAuthorizationCategory = category;
    state.expandedThirdPartyCompany = "";
    if (!reopeningSameCategory) { resetPersonnelQualifications("authorization"); state.personnelQualifications.category = category; }
    await loadPersonnelQualifications("authorization", { keepFilters: true });
    return;
  }
  const thirdPartyCompany = event.target.closest("[data-third-party-company-toggle]");
  if (thirdPartyCompany) {
    const company = thirdPartyCompany.dataset.thirdPartyCompanyToggle;
    state.expandedThirdPartyCompany = state.expandedThirdPartyCompany === company ? "" : company;
    renderPersonnelPage();
    return;
  }
  const qualificationPage = event.target.closest("[data-personnel-qualification-page]");
  if (qualificationPage) { await loadPersonnelQualifications(state.personnelQualifications.type, { page: Number(qualificationPage.dataset.personnelQualificationPage), keepFilters: true }); return; }
  if (event.target.closest("[data-personnel-qualification-retry]")) { await loadPersonnelQualifications(state.personnelQualifications.type, { keepFilters: true }); return; }
  const editPersonnel = event.target.closest("[data-edit-personnel]");
  if (editPersonnel) {
    const person = state.activePersonnelDetail?.person?.id === editPersonnel.dataset.editPersonnel
      ? state.activePersonnelDetail.person
      : state.personnel.find(item => item.id === editPersonnel.dataset.editPersonnel);
    openPersonnelDialog(person);
    return;
  }
  const editQualification = event.target.closest("[data-edit-qualification]");
  if (editQualification) {
    const [kind, recordId] = editQualification.dataset.editQualification.split(":");
    openQualificationDialog(kind, qualificationRecord(kind, recordId));
    return;
  }
  const voidQualification = event.target.closest("[data-void-qualification]");
  if (voidQualification) {
    const [kind, recordId] = voidQualification.dataset.voidQualification.split(":");
    const reason = await inputDialogPrompt("请填写作废原因。作废后记录不再参与人员能力统计，但会保留审计历史。", "");
    if (!reason) return;
    try {
      await personnelService.voidQualification(state.activePersonnelDetail.person.id, kind, recordId, reason);
      await reloadActivePersonnelDetail();
    } catch (error) { alert(error.message); }
    return;
  }
  if (event.target.closest("[data-close-personnel-detail]")) {
    state.activePersonnelDetail = null;
    state.expandedAuthorizationCategory = "";
    resetPersonnelQualifications();
    renderPersonnelPage();
    return;
  }
  if (event.target.closest("[data-personnel-clear-filters]")) {
    invalidatePersonnelSearch();
    state.personnelSearch = "";
    state.personnelFilters = { department: "", homeTeam: "", employmentStatus: "", accountStatus: "" };
    state.personnelPage = 1;
    await refreshPersonnel();
    renderPersonnelPage();
    return;
  }
  const personnelPageButton = event.target.closest("[data-personnel-page]");
  if (personnelPageButton) {
    invalidatePersonnelSearch();
    state.personnelPage += personnelPageButton.dataset.personnelPage === "next" ? 1 : -1;
    await refreshPersonnel({ keepDetail: true });
    renderPersonnelPage();
    return;
  }
  const personnelImport = event.target.closest("[data-personnel-import]");
  if (personnelImport) {
    await stagePersonnelImport(personnelImport.dataset.personnelImport);
    return;
  }
  const processImport=event.target.closest("[data-process-import]");
  if(processImport){await openImportWorkspace(processImport.dataset.processImport);return;}
  const confirmPersonnelImport = event.target.closest("[data-confirm-personnel-import]");
  if (confirmPersonnelImport) {
    const batch=state.personnelImportBatches.find(b=>b.id===confirmPersonnelImport.dataset.confirmPersonnelImport);
    if(batch?.importType==="authorization"||batch?.summary?.workspaceRevision){await openImportWorkspace(batch.id);return;}
    const replacing=batch?.importType==="authorization", preview=batch?.summary?.replacement;
    if(replacing&&!preview){alert("缺少授权替换预览，请重新上传检查");return;}
    const message=replacing?`将替换所列人员全部授权，包含其所有授权单位。\n涉及 ${preview.personCount} 人；旧授权 ${preview.oldCount} 条；新授权 ${preview.newCount} 条；旧清单中不再保留 ${preview.removedCount} 条。\n文件未出现的人员保持不变。请确认上传的是这些人员的完整授权清单。`:"确认让这个导入批次生效吗？数据将写入航线运行中心人员主数据库。";
    if(!confirm(message))return;
    try {
      const confirmedResult = await personnelService.confirmImport(confirmPersonnelImport.dataset.confirmPersonnelImport,replacing);
      if (confirmedResult.capabilitySync === "pending") alert(`主数据已成功写入；能力看板正在等待刷新。\n${confirmedResult.capabilitySyncMessage || "系统将自动重试。"}`);
      await refreshPersonnel();
      state.personnelImportBatches = hasRbac("personnel.import.view") ? await personnelService.imports() : state.personnelImportBatches.map(batch => batch.id === confirmPersonnelImport.dataset.confirmPersonnelImport ? { ...batch, status: "confirmed" } : batch);
      state.settings = await settingsService.get();
      renderPersonnelPage();
    } catch (error) { alert([error.message, ...(error.details || []).map(issue => `第 ${issue.rowNumber} 行：${issue.detail}`)].join("\n")); }
    return;
  }
  const cancelPersonnelImport = event.target.closest("[data-cancel-personnel-import]");
  if (cancelPersonnelImport) {
    if (!confirm("确定取消这个尚未生效的导入批次吗？")) return;
    try {
      await personnelService.cancelImport(cancelPersonnelImport.dataset.cancelPersonnelImport);
      state.personnelImportBatches = hasRbac("personnel.import.view") ? await personnelService.imports() : state.personnelImportBatches.map(batch => batch.id === cancelPersonnelImport.dataset.cancelPersonnelImport ? { ...batch, status: "cancelled" } : batch);
      renderPersonnelPage();
    } catch (error) { alert(error.message); }
    return;
  }
  const feedbackRecordId = $("#feedbackDialog")?.dataset.recordId;
  const feedbackRecord = feedbackRecordId ? state.records.find(item => item.id === feedbackRecordId) : null;
  if (event.target.closest("[data-feedback-select-all]") && feedbackRecord) {
    $("#feedbackBody").querySelectorAll("input[data-feedback-user]").forEach(input => { input.checked = true; });
    return;
  }
  if (event.target.closest("[data-feedback-clear]") && feedbackRecord) {
    $("#feedbackBody").querySelectorAll("input[data-feedback-user]").forEach(input => { input.checked = false; });
    return;
  }
  if (event.target.closest("[data-feedback-bulk]") && feedbackRecord) {
    try {
      const userIds = Array.from($("#feedbackBody").querySelectorAll("input[data-feedback-user]:checked")).map(input => input.dataset.feedbackUser);
      const status = $("#feedbackBulkStatus")?.value || "已读";
      if (!userIds.length) {
        alert("请先选择需要修改的接收者。");
        return;
      }
      await receiptService.updateStatusBatch(feedbackRecord.id, userIds, status);
      renderRecords();
      renderStats();
      openFeedback(feedbackRecord);
    } catch (error) {
      alert(`修改失败：${error.message}`);
    }
    return;
  }

  const attachment = event.target.closest("[data-attachment]");
  if (attachment) {
    event.preventDefault();
    const file = findAttachment(attachment.dataset.attachment, attachment.dataset.ownerType, attachment.dataset.ownerId);
    if (!file) {
      alert("未找到附件内容。请重新上传该附件。");
      return;
    }
    try { await (await attachmentViewerReady).open(file); }
    catch (error) { alert(`无法打开附件预览：${error.message}`); }
  }
  const sheetTab = event.target.closest("[data-sheet-tab]");
  if (sheetTab) {
    const viewer = $("#viewerContent");
    const index = sheetTab.dataset.sheetTab;
    viewer.querySelectorAll(".sheet-tab").forEach(tab => tab.classList.toggle("active", tab.dataset.sheetTab === index));
    viewer.querySelectorAll(".sheet-panel").forEach(panel => { panel.hidden = panel.dataset.sheetPanel !== index; });
  }
  const remove = event.target.closest("[data-remove-attachment]");
  if (remove && confirm("确定移除这个附件吗？")) {
    const attachmentId = remove.dataset.removeAttachment;
    const ownerType = remove.dataset.ownerType;
    const ownerId = remove.dataset.ownerId;
    await apiRequest(`/attachments/${encodeURIComponent(attachmentId)}`, { method: "DELETE" });
    const owner = removeAttachmentFromState(attachmentId, ownerType, ownerId);
    if (ownerType === "record") {
      if ($("#entryId")?.value === ownerId) renderExistingRecordAttachments(owner);
      renderRecords();
    } else if (ownerType === "fixedProject") {
      renderFixedProjects();
    } else {
      await renderAll();
    }
  }
  if (event.target.id === "saveSettingsBtn") await saveSettingsFromForm();
  if (event.target.id === "settingsBatchImportBtn") importBatchRecords();
  if (event.target.id === "openUserCreateBtn") {
    try {
      await loadPersonnelDirectories(["accounts"]);
      openUserDialog();
    } catch (error) {
      alert(error.message);
    }
  }
  if (event.target.id === "userImportBtn") await importUserFile();
  const viewPerms = event.target.closest("[data-view-perms]");
  if (viewPerms) { void showEffectivePermissions(viewPerms.dataset.viewPerms, viewPerms.dataset.viewPermsName); return; }
  const editUser = event.target.closest("[data-edit-user]");
  if (editUser) {
    const user = state.users.find(item => item.id === editUser.dataset.editUser);
    if (user) openUserDialog(user);
  }
  const resetUser = event.target.closest("[data-reset-user]");
  if (resetUser) {
    const user = state.users.find(item => item.id === resetUser.dataset.resetUser);
    if (!user) return;
    const password = await inputDialogPrompt(`请输入 ${user.name || user.username} 的新密码`, "123456");
    if (!password) return;
    await userService.resetPassword(user.id, password);
    alert("密码已重置。");
  }
  const deleteUser = event.target.closest("[data-delete-user]");
  if (deleteUser) {
    const user = state.users.find(item => item.id === deleteUser.dataset.deleteUser);
    if (!user) return;
    if (!confirm(`确定停用账号 ${user.username} 吗？账号将无法登录，但历史接收、阅读、收藏和业务关系会保留。`)) return;
    await userService.remove(user.id);
    await renderAll();
  }
  const toggleUser = event.target.closest("[data-toggle-user]");
  if (toggleUser) {
    const user = state.users.find(item => item.id === toggleUser.dataset.toggleUser);
    if (!user) return;
    const nextStatus = user.status === "disabled" ? "active" : "disabled";
    if (!confirm(`确定${nextStatus === "disabled" ? "停用" : "启用"}账号 ${user.username} 吗？`)) return;
    await userService.update(user.id, { ...user, status: nextStatus });
    if (state.user?.id === user.id) state.user = await authService.current();
    await renderAll();
  }
  if (event.target.id === "exportStatsExcelBtn") exportStatsExcel();
  if (event.target.id === "exportStatsCsvBtn") exportStatsCsv();
  if (event.target.id === "clearStatsDatesBtn") {
    state.statsStartDate = "";
    state.statsEndDate = "";
    renderStats();
  }
});

document.addEventListener("input", event => {
  if(state.activePage==='maintenancePage'&&state.maintenanceTab==='hours'&&event.target.matches('[data-maint-rule], [data-aircraft-name], [data-aircraft-codes], [data-aircraft-enabled], [data-aircraft-hours]'))state.maintenanceRulesDirty=true;
  if (event.target.id === "maintLocationName") {
    $("#maintLocationId").value = "";
    showMaintenanceLocationChoices({ open: true });
    return;
  }
  if (event.target.id === "userUsername") {
    scheduleUserAvailabilityCheck();
    return;
  }
  if (event.target.id === "personnelSearch") {
    state.personnelSearch = event.target.value;
    if (!event.isComposing && !state.personnelSearchComposing) schedulePersonnelSearch();
    return;
  }
  if (event.target.id === "maintWorkReportFeedback") {
    if (state.maintenanceWorkReportDraft) state.maintenanceWorkReportDraft.feedback = event.target.value;
    return;
  }
  if (event.target.matches("[data-maint-review-search]")) {
    const draft = state.maintenanceReviewDraft;
    if (!draft) return;
    draft.search = event.target.value;
    if (event.isComposing || draft.composing) return;
    renderMaintenanceReviewDialog();
    const input = $("[data-maint-review-search]");
    input?.focus();
    input?.setSelectionRange(draft.search.length, draft.search.length);
    return;
  }
  const maintenanceFeedbackInput = event.target.closest("[data-maint-feedback-input]");
  if (maintenanceFeedbackInput) {
    state.maintenanceFeedbackDrafts[maintenanceFeedbackInput.dataset.maintFeedbackInput] = maintenanceFeedbackInput.value;
    return;
  }
  if (event.target.id === "statsSearch") {
    state.statsSearch = event.target.value;
    if (event.isComposing || state.statsSearchComposing) return;
    scheduleStatsSearchRender(event.target);
  }
  if (event.target.id === "maintenanceSearch") {
    state.maintenanceSearch = event.target.value;
    refreshMaintenance();
  }
  if (event.target.id === "maintenanceFlightSearch") {
    state.maintenanceFlightSearch = event.target.value;
    if (event.isComposing || state.maintenanceFlightSearchComposing) return;
    scheduleMaintenanceFlightSearchRender();
  }
  if (event.target.id === "maintenanceReportSearch") {
    state.maintenanceReportSearch = event.target.value;
    if (event.isComposing || state.maintenanceReportSearchComposing) return;
    clearTimeout(state.maintenanceReportSearchTimer);
    state.maintenanceReportSearchTimer = setTimeout(() => {
      state.maintenanceReportPage = 1;
      refreshMaintenanceReportContent().catch(error => alert(error.message));
    }, 280);
  }
  if (event.target.id === "maintDispatchSearch") {
    const draft = state.maintenanceDispatchDraft;
    if (!draft) return;
    draft.search = event.target.value;
    if (event.isComposing || draft.composing) return;
    renderMaintenanceDispatchPicker();
    return;
  }
  if (event.target.id === "maintWorkReportSearch") {
    const draft = state.maintenanceWorkReportDraft;
    if (!draft) return;
    draft.search = event.target.value;
    if (event.isComposing || draft.composing) return;
    refreshMaintenanceWorkReportPicker();
    return;
  }
  if (event.target.matches("[data-maint-temp-field]")) {
    const context = maintenanceWorkActiveContext();
    if (!context) return;
    const field = event.target.dataset.maintTempField;
    if(field==="remark"){context.remark=event.target.value;return;}
    if(field==="aircraftGroupId"){if(context.aircraftGroupId!==event.target.value){context.aircraftGroupId=event.target.value;renderMaintenanceWorkReportDialog();}return;}
    if(context.selectionId||state.maintenanceWorkReportDraft.report.nonroutine.sourceSelectionRequired||context.standardSnapshot)return;
    if (field === "chapter") context.chapter = event.target.value;
    else if (field === "title") context.label = event.target.value;
    else if (field === "category") {
      if (setMaintenanceWorkContextCategory(context, event.target.value)) renderMaintenanceWorkReportDialog();
    }
    else if (field === "standardHours") context.standardHours = event.target.value;
    else if (field === "reportExplanation") context.reportExplanation = event.target.value;
    return;
  }
  if (event.target.matches("[data-maint-review-reason]")) {
    if (state.maintenanceReviewDraft) state.maintenanceReviewDraft.reason = event.target.value;
    return;
  }
  if (event.target.matches("[data-maint-review-new-field]")) {
    const draft = state.maintenanceReviewDraft;
    const task = draft?.newSubtasks.find(item => item.ownerId === event.target.dataset.maintReviewNewId);
    if (!task) return;
    const field = event.target.dataset.maintReviewNewField;
    if (field === "category") {
      if (setMaintenanceReviewSubtaskCategory(task, event.target.value)) renderMaintenanceReviewDialog();
    } else task[field] = event.target.value;
    if (field === "standardHours") task.baseHours = Number(event.target.value || 0);
    task.changed = true;
    return;
  }
  if (event.target.matches("[data-maint-archive-delete-reason]")) {
    if (state.maintenanceArchiveDeleteDraft) state.maintenanceArchiveDeleteDraft.reason = event.target.value;
    return;
  }
});

document.addEventListener("compositionstart", event => {
  if (event.target.id !== "personnelSearch") return;
  state.personnelSearchComposing = true;
  clearTimeout(state.personnelSearchTimer);
});

document.addEventListener("compositionend", event => {
  if (event.target.id !== "personnelSearch") return;
  state.personnelSearchComposing = false;
  state.personnelSearch = event.target.value;
  schedulePersonnelSearch();
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    const openLocationMenus = [...document.querySelectorAll(".maintenance-location-menu[open]")];
    const openPicker = $("#maintLocationChoices") && !$("#maintLocationChoices").hidden;
    if (openLocationMenus.length || openPicker) {
      event.preventDefault();
      for (const menu of openLocationMenus) menu.open = false;
      if (openPicker) { showMaintenanceLocationChoices({ open: false }); $("#maintLocationName")?.focus(); }
      return;
    }
  }
  if (event.target.id === "maintLocationName" && event.key === "ArrowDown") {
    event.preventDefault();
    showMaintenanceLocationChoices({ open: true, all: true });
    $("#maintLocationChoices")?.querySelector("[data-maint-location-choice]:not([hidden])")?.focus();
    return;
  }
  if (event.target.matches("[data-maint-location-choice]") && ["ArrowDown", "ArrowUp"].includes(event.key)) {
    event.preventDefault();
    const choices = [...$("#maintLocationChoices").querySelectorAll("[data-maint-location-choice]:not([hidden])")];
    const next = Math.max(0, Math.min(choices.length - 1, choices.indexOf(event.target) + (event.key === "ArrowDown" ? 1 : -1)));
    choices[next]?.focus();
    return;
  }
  if (event.target.id !== "personnelSearch" || event.key !== "Enter" || event.isComposing || state.personnelSearchComposing) return;
  event.preventDefault();
  runPersonnelSearch();
});

document.addEventListener("compositionstart", event => {
  if (event.target.matches("[data-maint-review-search]")) {
    if (state.maintenanceReviewDraft) state.maintenanceReviewDraft.composing = true;
    return;
  }
  if (event.target.id === "maintDispatchSearch") {
    if (state.maintenanceDispatchDraft) state.maintenanceDispatchDraft.composing = true;
    return;
  }
  if (event.target.id === "maintWorkReportSearch") {
    if (state.maintenanceWorkReportDraft) state.maintenanceWorkReportDraft.composing = true;
    return;
  }
  if (event.target.id === "maintenanceFlightSearch") {
    state.maintenanceFlightSearchComposing = true;
    if (state.maintenanceFlightSearchTimer) {
      clearTimeout(state.maintenanceFlightSearchTimer);
      state.maintenanceFlightSearchTimer = null;
    }
    return;
  }
  if (event.target.id === "maintenanceReportSearch") {
    state.maintenanceReportSearchComposing = true;
    clearTimeout(state.maintenanceReportSearchTimer);
    return;
  }
  if (event.target.id !== "statsSearch") return;
  state.statsSearchComposing = true;
  if (state.statsSearchTimer) {
    clearTimeout(state.statsSearchTimer);
    state.statsSearchTimer = null;
  }
});

document.addEventListener("compositionend", event => {
  if (event.target.matches("[data-maint-review-search]")) {
    const draft = state.maintenanceReviewDraft;
    if (!draft) return;
    draft.composing = false;
    draft.search = event.target.value;
    renderMaintenanceReviewDialog();
    const input = $("[data-maint-review-search]");
    input?.focus();
    input?.setSelectionRange(draft.search.length, draft.search.length);
    return;
  }
  if (event.target.id === "maintDispatchSearch") {
    const draft = state.maintenanceDispatchDraft;
    if (!draft) return;
    draft.composing = false;
    draft.search = event.target.value;
    renderMaintenanceDispatchPicker();
    return;
  }
  if (event.target.id === "maintWorkReportSearch") {
    const draft = state.maintenanceWorkReportDraft;
    if (!draft) return;
    draft.composing = false;
    draft.search = event.target.value;
    refreshMaintenanceWorkReportPicker();
    return;
  }
  if (event.target.id === "maintenanceReportSearch") {
    state.maintenanceReportSearchComposing = false;
    state.maintenanceReportSearch = event.target.value;
    state.maintenanceReportPage = 1;
    refreshMaintenanceReportContent().catch(error => alert(error.message));
    return;
  }
  if (event.target.id === "maintenanceFlightSearch") {
    state.maintenanceFlightSearchComposing = false;
    state.maintenanceFlightSearch = event.target.value;
    scheduleMaintenanceFlightSearchRender();
    return;
  }
  if (event.target.id !== "statsSearch") return;
  state.statsSearchComposing = false;
  state.statsSearch = event.target.value;
  scheduleStatsSearchRender(event.target);
});

document.addEventListener("submit", event => {
  if (event.target.matches("[data-maint-location-create], [data-maint-location-edit]")) {
    event.preventDefault();
    (async () => {
      const form = event.target;
      const editId = form.dataset.maintLocationEdit || "";
      const body = { name: form.elements.name.value.trim() };
      if (editId) { body.status = form.elements.status.value; body.reason = form.elements.reason.value.trim(); }
      const response = await apiRequest(editId ? `/maintenance/locations/${encodeURIComponent(editId)}` : "/maintenance/locations", { method: editId ? "PUT" : "POST", body });
      state.maintenanceLocations = response.locations || [];
      renderMaintenanceLocationManager();
    })().catch(error => { const target = document.querySelector("[data-maint-location-error]"); if (target) target.textContent = error.message; });
    return;
  }
  if (event.target.id === "maintenanceFlightForm") {
    event.preventDefault();
    (async () => {
      const id = $("#maintFlightId").value;
      const payload = maintenanceFlightPayloadFromForm(true);
      const numberError = maintenanceFlightNumberError(payload);
      if (numberError) throw new Error(numberError);
      let result;
      try {
        result = id ? await maintenanceService.updateFlight(id, payload) : await maintenanceService.createFlight(payload);
      } catch (error) {
        if (!id || error.code !== "maintenance_category_confirmation" || !error.summary?.token) throw error;
        if (!event.target.isConnected || !$("#maintenanceTaskDialog").open || !confirm(error.message)) return;
        result = await maintenanceService.updateFlight(id, {...payload, categoryChangeToken:error.summary.token});
      }
      if (!id && result?.flight?.id) $("#maintFlightId").value = result.flight.id;
      if (payload.departureFlightNo && result?.flight?.departureFlightNo !== payload.departureFlightNo) {
        throw new Error("服务端未保存出港航班号，请更新本地服务后重试");
      }
      $("#maintenanceTaskDialog").close();
      await refreshMaintenance();
    })().catch(error => alert(error.message));
    return;
  }
  if (event.target.id === "maintenanceSubtaskForm") {
    event.preventDefault();
    const form=event.target,dialog=$("#maintenanceTaskDialog");
    if(dialog.savingNonroutine)return;
    const controls=dialog.querySelectorAll('button[type="submit"], [data-close="maintenanceTaskDialog"]');
    const message=form.querySelector('[data-maint-subtask-error]');
    dialog.savingNonroutine=true;
    controls.forEach(control=>{control.disabled=true;});
    message.hidden=true;
    (async () => {
      const id = $("#maintSubtaskId").value;
      const flightId = $("#maintSubtaskFlightId").value;
      const payload = maintenanceSubtaskPayloadFromForm();
      if (id) await maintenanceService.updateSubtask(id, payload);
      else await maintenanceService.createSubtask(flightId, payload);
      dialog.close();
    })().catch(error=>{
      message.textContent=error.message;
      message.hidden=false;
    }).finally(()=>{
      dialog.savingNonroutine=false;
      controls.forEach(control=>{control.disabled=false;});
    }).then(()=>{if(!message.hidden)return;return refreshMaintenance();}).catch(error=>alert(error.message));
    return;
  }
  if (event.target.id === "maintenanceDispatchForm") {
    event.preventDefault();
    (async () => {
      const draft = state.maintenanceDispatchDraft;
      if (!draft) return;
      const selected = maintenanceAssignmentsFromForm();
      const matches = (left, right) => left.role === right.role && left.personId === right.personId;
      const assignments = selected.filter(row => !draft.persistedAssignments.some(saved => matches(saved, row)));
      const removedAssignmentIds = draft.originalEditableAssignments
        .filter(row => !selected.some(item => matches(row, item))).map(row => row.id);
      if (draft.incompatible?.length && $("#maintRemoveIncompatible")?.checked) {
        if (!confirm("确认取消以下不适用派工？\n" + draft.incompatible.map(row => row.role + " · " + row.userName).join("\n"))) return;
        removedAssignmentIds.push(...draft.incompatible.map(row => row.id));
      }
      const { flight } = await maintenanceService.dispatch(
        $("#maintDispatchOwnerType").value,
        $("#maintDispatchOwnerId").value,
        assignments,
        $("#maintDispatchExpectedUpdatedAt").value,
        removedAssignmentIds
      );
      if (flight?.dispatchDraftReviewRequired) alert("派工已保存。现有报工草稿已保留，请报工人员重新核对名单。");
      $("#maintenanceDispatchDialog").dataset.handoverSaved="true";
      closeDialog($("#maintenanceDispatchDialog"));
      try{await refreshMaintenance();}catch(error){alert(`派工已保存，维修数据刷新失败：${error.message}`);}
    })().catch(error => {
      if (error.status === 409 && error.code === "maintenance_dispatch_stale") {
        const conflict = $("#maintenanceDispatchConflict");
        if (conflict) conflict.hidden = false;
      }
      alert(error.message);
    });
    return;
  }
  if (event.target.id === "manualPersonnelForm") {
    event.preventDefault();
    (async () => {
      const result = $("#manualPersonnelResult");
      try {
        const payload = {
          employeeNo: $("#manualEmployeeNo").value.trim(),
          name: $("#manualPersonName").value.trim(),
          ...(hasRbac("personnel.organization.manage")?organizationSelection("manual"):{}),
          position: $("#manualPosition").value.trim(),
          ...(hasRbac("personnel.actual_grade.manage") && $("#manualActualGrade") ? { actualGrade: $("#manualActualGrade").value.trim() } : {}),
          isInstructor: $("#manualIsInstructor").checked,
          employmentStatus: $("#manualEmploymentStatus").value
        };
        if (!payload.employeeNo || !payload.name) throw new Error("工号和姓名为必填项");
        if (!/^\d{8}$/.test(payload.employeeNo)) throw new Error("工号必须为8位数字");
        const person = await personnelService.create(payload);
        await refreshPersonnel();
        event.target.reset();
        if (result) result.textContent = `已新增：${person.employeeNo} · ${person.name}`;
      } catch (error) {
        if (result) result.textContent = error.message;
      }
    })();
    return;
  }
  if (event.target.id === "roleForm") {
    event.preventDefault();
    (async () => {
      try {
        const id = $("#roleId").value;
        const payload = {
          name: $("#roleName").value.trim(),
          description: $("#roleDescription").value.trim(),
          permissions: selectedChecks("rolePermissions")
        };
        if (!payload.permissions.length) throw new Error("请至少选择一项权限");
        // B7-3 权限修改前后对比（V1.1 §6）：保存前显示新增/移除的权限变更
        const existingRole = (state.rbacCatalog?.roles || []).find(r => r.id === id);
        const oldPerms = new Set(existingRole?.permissions || []);
        const newPerms = new Set(payload.permissions);
        const added = [...newPerms].filter(code => !oldPerms.has(code));
        const removed = [...oldPerms].filter(code => !newPerms.has(code));
        const explicitlyRemoved = new Set(existingRole?.excludedPermissions || []);
        const restored = added.filter(code => explicitlyRemoved.has(code));
        if (existingRole?.systemRole && existingRole.code !== "system_admin") {
          payload.expectedPermissions = [...oldPerms];
          payload.permissionChangeReason = $("#rolePermissionChangeReason")?.value.trim() || "";
          if ((removed.length || restored.length) && !payload.permissionChangeReason) throw new Error("请填写撤权或恢复原因");
        }
        if (added.length || removed.length) {
          const permName = code => (state.rbacCatalog?.permissions || []).find(p => p.code === code)?.name || code;
          const diffParts = [];
          if (added.length) diffParts.push(`新增 ${added.length} 项：\n${added.map(c => `  + ${permName(c)}`).join("\n")}`);
          if (removed.length) diffParts.push(`移除 ${removed.length} 项：\n${removed.map(c => `  - ${permName(c)}`).join("\n")}`);
          if (existingRole?.systemRole && removed.length) {
            const alternate = removed.filter(code => existingRole.otherRoleGrantCounts?.[code]);
            diffParts.push("本角色移除的权限不会自动补回。");
            if (alternate.length) diffParts.push("其他角色仍有授权（实际可见范围另行校验）：\n" +
              alternate.map(code => "  " + permName(code) + "：" + existingRole.otherRoleGrantCounts[code] + " 个账号").join("\n"));
          }
          if (restored.length) diffParts.push("将恢复 " + restored.length + " 项此前明确撤销的权限。");
          const impactCount = existingRole?.assignedUserCount || 0;
          if (!confirm(`权限变更预览：\n\n${diffParts.join("\n\n")}\n\n影响 ${impactCount} 个已分配账户（保存后需重新登录）。\n\n确认保存？`)) return;
        }
        const result = id ? await rbacService.updateRole(id, payload) : await rbacService.createRole(payload);
        $("#roleDialog").close();
        if (result.sessionRevoked) {
          await handleAuthExpired("当前账户的角色权限已更新，请重新登录。");
          return;
        }
        await renderAll();
      } catch (error) { alert(error.message); }
    })();
    return;
  }
  if (event.target.id === "personnelForm") {
    event.preventDefault();
    (async () => {
      try {
        const personId = $("#personId").value;
        const payload = personnelPayloadFromForm();
        if (!payload.reason) throw new Error("请填写修改原因");
        await personnelService.update(personId, payload);
        $("#personnelDialog").close();
        await refreshPersonnel({ keepDetail: true });
        state.activePersonnelDetail = await personnelService.detail(personId);
  try { state.activePersonnelOrgHistory = (await apiRequest(`/personnel/${encodeURIComponent(personId)}/organization-history`)).history || []; } catch { state.activePersonnelOrgHistory = []; }
        state.activePersonnelDetail.changes = hasRbac("personnel.audit.view") ? await personnelService.changes(personId) : [];
        renderPersonnelPage();
      } catch (error) { alert(error.message); }
    })();
    return;
  }
  if (event.target.id === "qualificationForm") {
    event.preventDefault();
    (async () => {
      try {
        const kind = $("#qualificationKind").value, recordId = $("#qualificationRecordId").value;
        const payload = { reason: $("#qualificationReason").value.trim() };
        $$('[data-qualification-field]').forEach(input => { payload[input.dataset.qualificationField] = input.value.trim(); });
        if (!payload.reason) throw new Error("请填写修改原因");
        await personnelService.updateQualification(state.activePersonnelDetail.person.id, kind, recordId, payload);
        $("#personnelDialog").close();
        await reloadActivePersonnelDetail();
      } catch (error) { alert(error.message); }
    })();
    return;
  }
  if (event.target.id !== "userForm") return;
  event.preventDefault();
  (async () => {
    try {
      const id = $("#userId").value;
      const payload = userPayloadFromForm();
      if (!payload.personId) throw new Error("请选择关联人员");
      if (!payload.roles.length) throw new Error("请至少选择一个 RBAC 角色");
      if (!payload.scopes.length) throw new Error("请至少选择一个数据范围");
      if (!id && !(await checkUserAvailability())) return;
      if (id) await userService.update(id, payload);
      else await userService.create(payload);
      $("#userDialog").close();
      if (state.user?.id === id) state.user = await authService.current();
      await renderAll();
    } catch (error) {
      if (!$("#userId")?.value && error.status === 409) {
        const personConflict = /人员.*关联|关联.*人员/.test(error.message || "");
        setUserAvailabilityUi({
          usernameMessage: personConflict ? "请重新选择关联人员" : error.message,
          personMessage: personConflict ? "该人员已关联登录账号，无法重复注册" : "该人员可注册"
        });
        return;
      }
      alert(error.message);
    }
  })();
});

document.addEventListener("change", async event => {
  if (event.target.id === "userPersonId") {
    syncUserPersonSelection();
    return;
  }
  if (event.target.matches("[data-personnel-qualification-status]")) {
    state.personnelQualifications.status = event.target.value;
    state.personnelQualifications.page = 1;
    await loadPersonnelQualifications("authorization", { keepFilters: true });
    return;
  }
  if (event.target.matches("[data-personnel-qualification-page-size]")) {
    state.personnelQualifications.pageSize = Number(event.target.value) || 20;
    state.personnelQualifications.page = 1;
    await loadPersonnelQualifications(state.personnelQualifications.type, { keepFilters: true });
    return;
  }
  if (event.target.matches("[data-personnel-filter]")) {
    invalidatePersonnelSearch();
    state.personnelFilters[event.target.dataset.personnelFilter] = event.target.value;
    state.personnelPage = 1;
    await refreshPersonnel();
    renderPersonnelPage();
    return;
  }
  if (event.target.id === "personnelPageSize") {
    invalidatePersonnelSearch();
    state.personnelPageSize = Number(event.target.value) || 20;
    state.personnelPage = 1;
    await refreshPersonnel();
    renderPersonnelPage();
    return;
  }
  const signature = event.target.closest("[data-review-signature]");
  if (signature) {
    const draft = state.maintenanceReviewDraft;
    const key = signature.dataset.reviewSignature;
    if (draft?.canEdit && !draft.busy && ["routineElectronicSigned", "nonroutineElectronicSigned"].includes(key)) {
      draft[key] = signature.value === "true";
      signature.closest("fieldset")?.querySelector("small")?.remove();
    }
    return;
  }
  if (event.target.matches("[data-maint-temp-field]")) {
    const context = maintenanceWorkActiveContext();
    if (!context) return;
    const field = event.target.dataset.maintTempField;
    if(field==="remark"){context.remark=event.target.value;return;}
    if(field==="aircraftGroupId"){if(context.aircraftGroupId!==event.target.value){context.aircraftGroupId=event.target.value;renderMaintenanceWorkReportDialog();}return;}
    if(context.selectionId||state.maintenanceWorkReportDraft.report.nonroutine.sourceSelectionRequired||context.standardSnapshot)return;
    if (field === "chapter") context.chapter = event.target.value;
    else if (field === "title") context.label = event.target.value;
    else if (field === "category") {
      if (setMaintenanceWorkContextCategory(context, event.target.value)) renderMaintenanceWorkReportDialog();
    }
    else if (field === "standardHours") context.standardHours = event.target.value;
    else if (field === "reportExplanation") context.reportExplanation = event.target.value;
    return;
  }
  if (event.target.id === "maintWorkReportTeam") {
    if (state.maintenanceWorkReportDraft) {
      state.maintenanceWorkReportDraft.team = event.target.value;
      refreshMaintenanceWorkReportPicker();
    }
    return;
  }
  const workReportPerson = event.target.closest("[data-maint-work-person]");
  if (workReportPerson) {
    const draft = state.maintenanceWorkReportDraft;
    if (!draft) return;
    if (maintenanceWorkUsesPicker(draft)) {
      maintenancePickerApply(draft, workReportPerson.dataset.maintWorkPerson, true);
      renderMaintenanceWorkReportDialog();
      return;
    }
    const key = maintenanceWorkSelectionKey();
    const selected = draft.selections.get(key);
    const order = draft.selectionOrder.get(key);
    const userId = workReportPerson.dataset.maintWorkPerson;
    if (!selected || !order) return;
    if (workReportPerson.checked) {
      if (draft.activeRole === "放行") {
        selected.clear();
        order.clear();
      }
      selected.add(userId);
      if (!order.has(userId)) order.set(userId, draft.nextOrder++);
    } else {
      selected.delete(userId);
      order.delete(userId);
    }
    renderMaintenanceWorkReportDialog();
    return;
  }
  if (event.target.matches("[data-maint-review-team]")) {
    if (state.maintenanceReviewDraft) {
      state.maintenanceReviewDraft.team = event.target.value;
      renderMaintenanceReviewDialog();
    }
    return;
  }
  const reviewPerson = event.target.closest("[data-maint-review-person]");
  if (reviewPerson) {
    const draft = state.maintenanceReviewDraft;
    const task = [...(draft?.tasks || []), ...(draft?.newSubtasks || [])].find(item => maintenanceReviewTaskKey(item) === reviewPerson.dataset.maintReviewOwner);
    const selected = task?.selections.get(reviewPerson.dataset.maintReviewRole);
    if (!task || !selected) return;
    if (reviewPerson.checked) {
      if (reviewPerson.dataset.maintReviewRole === "放行") selected.clear();
      selected.add(reviewPerson.dataset.maintReviewPerson);
    } else selected.delete(reviewPerson.dataset.maintReviewPerson);
    task.changed = true;
    renderMaintenanceReviewDialog();
    return;
  }
  if (event.target.id === "maintDispatchTeam") {
    if (state.maintenanceDispatchDraft) {
      state.maintenanceDispatchDraft.team = event.target.value;
      renderMaintenanceDispatchPicker();
    }
    return;
  }
  const maintenancePerson = event.target.closest("[data-maint-person]");
  if (maintenancePerson) {
    const draft = state.maintenanceDispatchDraft;
    if (!draft) return;
    maintenancePickerApply(draft, maintenancePerson.dataset.maintPerson);
    renderMaintenanceDispatchPicker();
    return;
  }
  if (event.target.matches("[data-maint-location-option]")) {
    const kind = event.target.dataset.maintLocationOption;
    const side = event.target.closest(".maintenance-dispatch-column-left") ? "left" : "right";
    const selected = kind === "report" ? state.maintenanceReportLocations : kind === "left" ? state.maintenanceLeftLocations : state.maintenanceRightLocations;
    if (event.target.checked) selected.add(event.target.value);
    else selected.delete(event.target.value);
    if (kind === "report") state.maintenanceReportPage = 1;
    await refreshMaintenance();
    requestAnimationFrame(() => { const selector = kind === "report" ? ".maintenance-report-location-filter .maintenance-location-menu" : `.maintenance-dispatch-column-${side} .maintenance-location-menu`; const menu = document.querySelector(selector); if (menu) menu.open = true; });
    return;
  }
  if (event.target.matches("[data-maint-execute-location]")) {
    state.maintenanceExecuteLocation = event.target.value;
    await refreshMaintenance();
    return;
  }
  const maintenanceReportFilter = event.target.closest("[data-maint-report-filter]");
  if (maintenanceReportFilter) {
    const key = maintenanceReportFilter.dataset.maintReportFilter;
    const stateKeys = {
      dateFrom: "maintenanceReportDateFrom",
      dateTo: "maintenanceReportDateTo",
      team: "maintenanceReportTeam",
      userId: "maintenanceReportUserId",
      opportunity: "maintenanceReportOpportunity",
      nonroutineCategory: "maintenanceReportNonroutineCategory",
      workType: "maintenanceReportWorkType",
      status: "maintenanceReportStatus",
      signature: "maintenanceReportSignature",
      sort: "maintenanceReportSort"
    };
    if (stateKeys[key]) state[stateKeys[key]] = maintenanceReportFilter.value;
    if (key === "dateFrom" && state.maintenanceReportDateFrom > state.maintenanceReportDateTo) state.maintenanceReportDateTo = state.maintenanceReportDateFrom;
    if (key === "dateTo" && state.maintenanceReportDateTo < state.maintenanceReportDateFrom) state.maintenanceReportDateFrom = state.maintenanceReportDateTo;
    if (key === "team") {
      const selectedPerson = (state.maintenanceReportOptions?.people || []).find(person => person.personId === state.maintenanceReportUserId);
      if (selectedPerson && state.maintenanceReportTeam && !selectedPerson.teams?.includes(state.maintenanceReportTeam)) state.maintenanceReportUserId = "";
    }
    if (key === "status" && state.maintenanceReportStatus !== "已确认") state.maintenanceReportSignature = "all";
    state.maintenanceReportPage = 1;
    await refreshMaintenance();
    return;
  }
  if (event.target.id === "maintenanceStartDateFilter") {
    state.maintenanceStartDate = event.target.value;
    if (state.maintenanceStartDate && state.maintenanceEndDate && state.maintenanceStartDate > state.maintenanceEndDate) {
      state.maintenanceEndDate = state.maintenanceStartDate;
    }
    await refreshMaintenance();
    return;
  }
  if (event.target.id === "maintenanceEndDateFilter") {
    state.maintenanceEndDate = event.target.value;
    if (state.maintenanceStartDate && state.maintenanceEndDate && state.maintenanceEndDate < state.maintenanceStartDate) {
      state.maintenanceStartDate = state.maintenanceEndDate;
    }
    await refreshMaintenance();
    return;
  }
  const maintenanceOpportunityOption = event.target.closest("[data-maint-opportunity-option]");
  if (maintenanceOpportunityOption) {
    const selected = state.maintenanceOpportunityFilters instanceof Set
      ? state.maintenanceOpportunityFilters
      : new Set(maintenanceOpportunityOptions);
    const opportunity = maintenanceOpportunityOption.value;
    if (maintenanceOpportunityOption.checked) selected.add(opportunity);
    else selected.delete(opportunity);
    state.maintenanceOpportunityFilters = selected;
    await refreshMaintenance();
    return;
  }
  const maintenanceStatusOption = event.target.closest("[data-maint-status-option]");
  if (maintenanceStatusOption) {
    const side = maintenanceStatusOption.dataset.maintStatusOption;
    const selectedStatuses = side === "left" ? state.maintenanceLeftStatuses : state.maintenanceRightStatuses;
    const status = maintenanceStatusOption.value;
    if (maintenanceStatusOption.checked) selectedStatuses.add(status);
    else if (selectedStatuses.size > 1) selectedStatuses.delete(status);
    else {
      maintenanceStatusOption.checked = true;
      return;
    }
    renderMaintenance();
    requestAnimationFrame(() => {
      const menu = document.querySelector(`[data-maint-status-menu="${CSS.escape(side)}"]`);
      if (menu) menu.open = true;
    });
    return;
  }
  const maintenanceSortFilter = event.target.closest("[data-maint-sort-filter]");
  if (maintenanceSortFilter) {
    if (maintenanceSortFilter.dataset.maintSortFilter === "left") state.maintenanceLeftSort = maintenanceSortFilter.value;
    else state.maintenanceRightSort = maintenanceSortFilter.value;
    renderMaintenance();
    return;
  }
  if (event.target.id === "maintenanceImportFile") {
    (async () => {
      const file = event.target.files?.[0];
      if (!file) return;
      const parsed = await maintenanceRowsFromFile(file);
      if (!parsed.rows.length) return alert("未识别到有效航班计划，请检查列名。");
      const result = await maintenanceService.importRows(parsed.rows);
      await refreshMaintenance();
      alert(`导入完成：新增维修机会 ${result.created} 条，非例行 ${result.subCreated || 0} 条，跳过 ${result.skipped + parsed.skipped} 行。`);
      event.target.value = "";
    })().catch(error => alert(error.message));
    return;
  }
  if (event.target.id === "maintenanceSubtaskImportFile") {
    (async () => {
      const file = event.target.files?.[0];
      if (!file) return;
      const parsed = await maintenanceSubtaskRowsFromFile(file);
      if (!parsed.rows.length) return alert("未识别到有效附加工作，请检查列名和表格内容。");
      const result = await maintenanceService.importSubtasks(parsed.rows);
      await refreshMaintenance();
      alert(`导入完成：新增附加工作 ${result.created} 条，匹配维修机会 ${result.matchedFlights} 个。`);
      event.target.value = "";
    })().catch(error => {
      event.target.value = "";
      alert(error.message);
    });
    return;
  }
  if (event.target.id === "maintenanceMonth" || event.target.id === "maintenanceDataMonth") {
    state.maintenanceMonth = event.target.value;
    refreshMaintenance();
    return;
  }
  if (event.target.id === "userRoleFilter") {
    state.userRoleFilter = event.target.value;
    refreshUserAccountRows();
    return;
  }
  if (event.target.id === "userSelectAll") {
    $$("[data-user-select]:not(:disabled)").forEach(input => {
      input.checked = event.target.checked;
      if (input.checked) state.selectedUserIds.add(input.dataset.userSelect);
      else state.selectedUserIds.delete(input.dataset.userSelect);
    });
    syncUserSelectionUi();
    return;
  }
  const userSelect = event.target.closest("[data-user-select]");
  if (userSelect) {
    if (userSelect.checked) state.selectedUserIds.add(userSelect.dataset.userSelect);
    else state.selectedUserIds.delete(userSelect.dataset.userSelect);
    syncUserSelectionUi();
    return;
  }
  const feedbackStatus = event.target.closest("select[data-feedback-status]");
  if (feedbackStatus) {
    (async () => {
      try {
        const recordId = $("#feedbackDialog")?.dataset.recordId;
        const record = recordId ? state.records.find(item => item.id === recordId) : null;
        if (!record) return;
        await receiptService.updateStatus(record.id, feedbackStatus.dataset.feedbackStatus, feedbackStatus.value);
        renderRecords();
        renderStats();
        openFeedback(record);
      } catch (error) {
        alert(`修改失败：${error.message}`);
      }
    })();
    return;
  }
  if (event.target.id === "statsTeamSelect") {
    state.statsTeam = event.target.value;
    renderStats();
  }
  if (event.target.id === "statsStartDate") {
    state.statsStartDate = event.target.value;
    renderStats();
  }
  if (event.target.id === "statsEndDate") {
    state.statsEndDate = event.target.value;
    renderStats();
  }
});

$$(".editor-tools [data-cmd]").forEach(button => button.addEventListener("click", () => {
  $("#fixedContent").focus();
  document.execCommand(button.dataset.cmd, false, null);
}));
$("#fontColorSelect").addEventListener("change", event => {
  if (!event.target.value) return;
  $("#fixedContent").focus();
  document.execCommand("foreColor", false, event.target.value);
  event.target.value = "";
});
$("#highlightColorSelect").addEventListener("change", event => {
  if (!event.target.value) return;
  $("#fixedContent").focus();
  const command = document.queryCommandSupported?.("hiliteColor") ? "hiliteColor" : "backColor";
  document.execCommand(command, false, event.target.value);
  event.target.value = "";
});

setupDrop($("#recordDrop"), $("#recordFiles"), state.recordFiles, $("#recordPending"));
setupDrop($("#fixedDrop"), $("#fixedFiles"), state.fixedFiles, $("#fixedPending"));
renderFixedAtaOptions();
window.addEventListener("popstate", event => {
  if(Date.now()<(window.__suppressRouteGuard||0))return;
  restoreHomeMaintenanceHistory(event).then(handled=>handled||guardRoute()).catch(error => {
    document.body.innerHTML = `<main class="wrap" style="padding:24px"><div class="data-panel"><h1>页面切换失败</h1><p class="status-line">${escapeHtml(error.message)}</p></div></main>`;
  });
});

async function init() {
  setAppMode("booting");
  if (location.protocol === "file:") {
    try {
      const response = await fetch(`${LOCAL_APP_URL}api/health`, { cache: "no-store" });
      if (response.ok) {
        location.replace(LOCAL_APP_URL);
        return;
      }
    } catch {}
    document.body.innerHTML = `<main class="wrap" style="padding:24px"><div class="data-panel"><h1>请使用本地服务地址访问</h1><p>当前是通过文件方式打开，只适合查看源码页面；登录、收藏、发布、阅读回执和附件预览请使用 <a class="link-btn" href="${LOCAL_APP_URL}">${LOCAL_APP_URL}</a>。</p><p class="status-line">如果打不开，请先启动 MUC 本地服务。</p></div></main>`;
    return;
  }
  try {
    maintenanceAllocationCategories=await import("./maintenance-allocation-categories.mjs?v=20261222-category-closure-p3");
    subtaskCategories=maintenanceAllocationCategories.NONROUTINE_CATEGORIES;
    activeNonroutineCategories=maintenanceAllocationCategories.ACTIVE_NONROUTINE_CATEGORIES;
    NONROUTINE_COMBINATION_CATEGORIES=maintenanceAllocationCategories.NONROUTINE_COMBINATION_CATEGORIES;
    if (!Object.values(ROUTES).includes(location.pathname)) setRoute(ROUTES.login, true);
    try {
      state.user = await authService.current();
    } catch (error) {
      if (!isAuthExpired(error)) throw error;
      await navigate(ROUTES.login, { replace: true });
      return;
    }
    if (state.user.mustChangePassword) {
      setAppMode("locked");
      $("#loginPage").hidden = false;
      setLoginBusy(false, "首次登录或密码重置后，请先修改密码。");
      openChangePasswordDialog();
      return;
    }
    if (isLoggedIn()) { prefetchAttendanceModules(); await navigate(ROUTES.dashboard, { replace: true }); }
    else await navigate(ROUTES.login, { replace: true });
  } catch (error) {
    document.body.innerHTML = `<main class="wrap" style="padding:24px"><div class="data-panel"><h1>无法连接后端服务</h1><p>正式版前端只调用后端 API。请先启动后端服务，或配置 <code>window.MUC_API_BASE_URL</code> 指向可用接口。</p><p class="status-line">${escapeHtml(error.message)}</p></div></main>`;
  }
}

init();

// 登录后即静默预取考勤模块（约25KB gzip），首次点击"考勤管理"时不再出现三级模块加载瀑布。
function prefetchAttendanceModules() {
  if (!isLoggedIn() || !hasRbac("attendance.read")) return;
  try { import("/attendance.mjs?v=2").catch(() => {}); } catch {}
}

let homeDayJumpSequence=0;
async function openHomeAttendanceDay(target){
 const identity=state.user?.id,seq=++homeDayJumpSequence;
 if(!identity||target.personId!==state.user.personId||!hasRbac('attendance.read'))throw Error('当前账号无权查看该人员考勤');
 const ui=await offsetUi();if(seq!==homeDayJumpSequence||state.user?.id!==identity)return;ui.closeOffsetSheets();
 pendingHomeDayTarget={identity,target};await showPage('attendancePage');
}
async function renderAttendancePage() {
  const active=()=>isLoggedIn() && state.activePage==='attendancePage' && hasRbac('attendance.read');
  if(!active())return;
  const host=document.getElementById('attendanceHost');
  try {
    attendanceImport ||= import('/attendance.mjs?v=2');
    const module=await attendanceImport;
    if(!active())return;
    attendanceModule ||= module.createAttendanceModule({host,api:apiRequest,hasPermission:hasRbac,isActive:active,onAuthExpired:()=>handleAuthExpired('登录状态已失效，请重新登录。')});
    const pending=pendingHomeDayTarget;pendingHomeDayTarget=null;
    if(pending&&pending.identity===state.user?.id)await attendanceModule.openPersonDay(pending.target);else attendanceModule.setActive(true);
  } catch(error) { attendanceImport=null;host.textContent='考勤页面加载失败：'+error.message; }
}

window.addEventListener('attendance-offset-policy-saved',()=>{homeDataService.loadAttendance(true);});


function openUserBatchDialog() {
  if ($("#userBatchForm")?.dataset.busy) return;
  const targets=state.users.filter(user=>state.selectedUserIds.has(user.id) && user.id!==SUPER_ACCOUNT_ID && !user.personDeleted);
  if (!targets.length) return;
  const dialog=$("#userDialog");
  $("#userDialogBody").innerHTML=`<div class="dialog-head"><h2>批量设置 ${targets.length} 个账号</h2><button type="button" class="icon-btn" data-close="userDialog">×</button></div><div class="user-batch-targets">${targets.map(user=>escapeHtml(`${user.name} · ${user.employeeNo||"—"}`)).join("；")}</div><form id="userBatchForm" class="entry-grid">
    ${hasRbac("accounts.roles.assign")?`<label class="login-check"><input id="batchChangeRoles" type="checkbox">修改角色</label><section id="batchRolesPanel" hidden><label>修改方式<select id="batchRoleMode"><option value="append">追加角色</option><option value="replace">替换全部角色</option></select></label><p class="status-line">替换会移除原角色；至少保留一个合法角色，基础角色可独立多选。</p>${checkedGroup("batchRoles",state.rbacCatalog.roles.filter(role=>role.code!=="system_admin").map(role=>[role.code,role.name]))}</section>`:""}
    ${hasRbac("accounts.scopes.assign")?`<label class="login-check"><input id="batchChangeScopes" type="checkbox">修改数据权限</label><section id="batchScopesPanel" hidden>${renderModuleScopes([])}</section>`:""}
    <p id="userBatchError" role="alert" class="danger-text"></p><div class="form-actions"><button type="button" class="btn secondary" data-close="userDialog">取消</button><button type="submit" class="btn">预览变更</button></div></form>`;
  dialog.dataset.batchIds=JSON.stringify(targets.map(user=>user.id));
  $$("#batchScopesPanel fieldset").forEach(fieldset=>{const module=fieldset.querySelector("[data-module-scopes]").dataset.moduleScopes;fieldset.querySelector("legend").insertAdjacentHTML("afterbegin",`<input type="checkbox" data-batch-module="${module}" aria-label="修改此模块"> `);fieldset.querySelectorAll("input:not([data-batch-module]),select,button").forEach(el=>el.disabled=true);});
  dialog.showModal();
}
function updateUserSearch(event) {
  const input = event.target;
  if (input.id !== "userSearch" || event.isComposing || state.userSearch === input.value) return;
  state.userSearch = input.value;
  refreshUserAccountRows();
}

document.addEventListener("input", updateUserSearch);
document.addEventListener("compositionend", updateUserSearch);
document.addEventListener("click",event=>{
  if(event.target.closest("#openUserBatchBtn"))openUserBatchDialog();
});
document.addEventListener("change",event=>{
  if(event.target.id==="batchChangeRoles")$("#batchRolesPanel").hidden=!event.target.checked;
  if(event.target.id==="batchChangeScopes")$("#batchScopesPanel").hidden=!event.target.checked;
  if(event.target.matches("[data-batch-module]")){
    const fieldset=event.target.closest("fieldset");
    fieldset.querySelectorAll("input:not([data-batch-module]),select,button").forEach(el=>el.disabled=!event.target.checked);
    fieldset.querySelectorAll("[data-scope-row]").forEach(row=>{row.querySelector("[data-scope-org]").disabled=!event.target.checked || !["specified_teams","specified_groups"].includes(row.querySelector("[data-scope-type]").value);});
  }
});
document.addEventListener("submit",async event=>{
  if(event.target.id!=="userBatchForm")return;
  event.preventDefault();const form=event.target;if(form.dataset.busy)return;
  const error=$("#userBatchError"), payload={accountIds:JSON.parse($("#userDialog").dataset.batchIds)};
  if($("#batchChangeRoles")?.checked){payload.roleMode=$("#batchRoleMode").value;payload.roles=selectedChecks("batchRoles");if(!payload.roles.length){error.textContent="请选择至少一个角色";return;}}
  if($("#batchChangeScopes")?.checked){payload.moduleScopes={};const scopes=readModuleScopes();$$("[data-batch-module]:checked").forEach(el=>payload.moduleScopes[el.dataset.batchModule]=scopes.filter(scope=>scope.module===el.dataset.batchModule));if(!Object.keys(payload.moduleScopes).length){error.textContent="请选择要修改的模块";return;}}
  if(!payload.roles && !payload.moduleScopes){error.textContent="请至少选择一项修改内容";return;}
  const roles=payload.roles?.map(code=>state.rbacCatalog.roles.find(role=>role.code===code)?.name||code).join("、");
  const scopeSummary=payload.moduleScopes?Object.entries(payload.moduleScopes).map(([module,scopes])=>`${scopeModuleLabels[module]}：${scopes.map(scope=>`${scopeLabels[scope.scopeType]}${scope.scopeId?" · "+organizationLabel(state.organizations.find(org=>org.id===scope.scopeId)||{}):""}，${scope.validFrom||"不限开始"} 至 ${scope.validTo||"不限结束"}${scope.grantReason?"，原因："+scope.grantReason:""}`).join("；")}`).join("\n"):"";
  if(!confirm(`确认修改 ${payload.accountIds.length} 个账号？\n${roles?`${payload.roleMode==="append"?"追加角色":"替换全部原角色"}：${roles}\n`:""}${scopeSummary}\n未选择的配置保持原状。`))return;
  form.dataset.busy="true";const buttons=[...$("#userDialog").querySelectorAll("button")];buttons.forEach(button=>button.disabled=true);error.textContent="";
  try {await apiRequest("/admin/accounts/bulk-access",{method:"POST",body:payload});}
  catch(failure){error.textContent=failure.message;delete form.dataset.busy;buttons.forEach(button=>button.disabled=false);return;}
  $("#userDialog").close();state.selectedUserIds.clear();
  try{state.users=await userService.list();renderSettings();alert("批量设置已保存");}catch(failure){alert(`已保存，列表刷新失败：${failure.message}`);}
});

document.addEventListener("cancel",event=>{if(event.target.id==="userDialog" && $("#userBatchForm")?.dataset.busy)event.preventDefault();},true);
