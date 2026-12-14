// 航班计划自动同步提醒：定时读取同步状态，需要人处理或知悉时在页面底部显示一条提醒。只读，不含任何业务操作。
(function (global) {
  "use strict";

  // 状态 → 提醒文字。同步功能没启用或没有告警时返回空串。
  function describe(status) {
    if (!status || status.enabled !== true || typeof status.alert !== "string") return "";
    return status.alert.trim();
  }

  // fetchStatus：() => Promise<状态>，失败（没登录、没权限、网络抖动）时保持现状，不弹提醒。
  // 每条提醒可以点「知道了」收起，同一条提醒不再出现，直到提醒文字变了或刷新页面。
  function createNotice({ fetchStatus, root, intervalMs = 60000, delayMs = 3000, setTimer = setTimeout, clearTimer = clearTimeout }) {
    const doc = root.ownerDocument;
    let element = null, textNode = null, shown = "", dismissed = "", timer = null, stopped = false;

    function hide() {
      if (element) element.remove();
      element = null;
      shown = "";
    }

    function show(text) {
      if (!element) {
        element = doc.createElement("div");
        element.id = "flightSyncNotice";
        element.setAttribute("role", "alert");
        element.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483000;max-width:min(720px,92vw);box-sizing:border-box;padding:12px 16px;border-radius:8px;background:#B45309;color:#fff;font:14px/1.5 system-ui,-apple-system,'Segoe UI','Microsoft YaHei',sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25);display:flex;gap:12px;align-items:center";
        textNode = doc.createElement("span");
        const button = doc.createElement("button");
        button.type = "button";
        button.textContent = "知道了";
        button.style.cssText = "flex:none;border:1px solid rgba(255,255,255,.7);background:transparent;color:#fff;border-radius:6px;padding:4px 10px;font:inherit;cursor:pointer";
        button.addEventListener("click", () => { dismissed = shown; hide(); });
        element.append(textNode, button);
        root.appendChild(element);
      }
      textNode.textContent = text;
      shown = text;
    }

    async function refresh() {
      if (stopped) return "";
      let status;
      try { status = await fetchStatus(); } catch { return ""; }
      const text = describe(status);
      if (!text || text === dismissed) hide();
      else show(text);
      return text;
    }

    const kickoff = setTimer(() => { refresh(); timer = setTimer(refresh, intervalMs); }, delayMs);
    return {
      refresh,
      stop() { stopped = true; clearTimer(kickoff); clearTimer(timer); }
    };
  }

  global.flightSyncNotice = { describe, createNotice };
  if (typeof document !== "undefined" && typeof fetch === "function") {
    createNotice({
      fetchStatus: () => fetch("/api/maintenance/flight-sync/status", { credentials: "same-origin", headers: { Accept: "application/json" } })
        .then(response => { if (!response.ok) throw new Error(String(response.status)); return response.json(); }),
      root: document.body
    });
  }
})(typeof window !== "undefined" ? window : globalThis);
