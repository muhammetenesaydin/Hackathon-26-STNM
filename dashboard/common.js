// Panel ve herkese açık harita arasında paylaşılan yardımcılar
const API = location.origin;
const SEV = {
  critical: { tr: "Kritik", color: "#d92d20" },
  high: { tr: "Yüksek", color: "#f04f23" },
  medium: { tr: "Orta", color: "#f5a524" },
  low: { tr: "Düşük", color: "#4f7cff" },
};
const STATUS_TR = { active: "Aktif", verified: "Doğrulandı", dismissed: "Reddedildi", expired: "Arşivlendi" };

async function api(path, opts = {}) {
  const res = await fetch(API + path, {
    headers: { "content-type": "application/json" },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || res.statusText);
  return res.json();
}

function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${Math.round(s)} sn önce`;
  if (s < 3600) return `${Math.round(s / 60)} dk önce`;
  if (s < 86400) return `${Math.round(s / 3600)} sa önce`;
  return new Date(iso).toLocaleString("tr-TR");
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function riskIcon(r) {
  const c = SEV[r.severity]?.color || "#888";
  const faded = r.status === "dismissed" || r.status === "expired";
  const ring = r.status === "verified" ? "box-shadow:0 0 0 3px #12b76a;" : "";
  return L.divIcon({
    className: "",
    iconSize: [26, 26],
    html: `<div style="width:26px;height:26px;border-radius:50%;background:${c};opacity:${faded ? 0.35 : 1};
      border:2px solid #fff;${ring}display:flex;align-items:center;justify-content:center;
      color:#fff;font:700 11px system-ui">${r.report_count > 1 ? r.report_count : "!"}</div>`,
  });
}

function connectWS(onEvent, onState) {
  let ws;
  const open = () => {
    ws = new WebSocket(API.replace(/^http/, "ws") + "/ws");
    ws.onopen = () => onState?.(true);
    ws.onclose = () => { onState?.(false); setTimeout(open, 2000); };
    ws.onmessage = (m) => { const e = JSON.parse(m.data); onEvent(e.type, e.data); };
  };
  open();
  setInterval(() => ws?.readyState === 1 && ws.send("ping"), 25000);
}
