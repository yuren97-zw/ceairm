// 本机的假对象存储，配合真实 SDK 的 Domain 选项使用（把请求指到本机，不校验签名）。
// files 是「对象名 → 内容」；totalOverride 用来伪造对象总大小；setDeny(状态码) 让之后的所有请求都返回该状态，模拟密钥失效、无权限。
import http from "node:http";

export function fakeCosServer(files, { totalOverride = {} } = {}) {
  const seen = [];
  let deny = 0;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://cos.invalid");
    if (deny) {
      seen.push({ denied: deny });
      res.writeHead(deny, { "Content-Type": "application/xml" });
      res.end("<Error><Code>AccessDenied</Code><Message>Access Denied.</Message></Error>");
      return;
    }
    if (url.pathname === "/") {
      const prefix = url.searchParams.get("prefix") || "", marker = url.searchParams.get("marker") || "", max = Number(url.searchParams.get("max-keys")) || 1000;
      seen.push({ prefix, marker, max });
      const keys = [...files.keys()].filter(key => key.startsWith(prefix) && key > marker).sort();
      const page = keys.slice(0, max), truncated = keys.length > max;
      res.writeHead(200, { "Content-Type": "application/xml" });
      res.end(`<ListBucketResult><Name>flight-sync-1</Name><Prefix>${prefix}</Prefix><Marker>${marker}</Marker><MaxKeys>${max}</MaxKeys><IsTruncated>${truncated}</IsTruncated>${truncated ? `<NextMarker>${page[page.length - 1]}</NextMarker>` : ""}${page.map(key => `<Contents><Key>${key}</Key><Size>${files.get(key).length}</Size><LastModified>2026-12-14T01:00:00.000Z</LastModified></Contents>`).join("")}</ListBucketResult>`);
      return;
    }
    const key = decodeURIComponent(url.pathname.slice(1));
    seen.push({ key, range: req.headers.range || "" });
    if (!files.has(key)) {
      res.writeHead(404, { "Content-Type": "application/xml" });
      res.end("<Error><Code>NoSuchKey</Code><Message>The specified key does not exist.</Message></Error>");
      return;
    }
    const data = files.get(key);
    res.writeHead(206, { "Content-Type": "application/octet-stream", "Content-Range": `bytes 0-${data.length - 1}/${totalOverride[key] ?? data.length}` });
    res.end(data);
  });
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port, seen, setDeny(code) { deny = code; } })));
}
