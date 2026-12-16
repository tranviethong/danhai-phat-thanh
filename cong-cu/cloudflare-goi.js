/* Cloudflare Worker "goi-phat-thanh": trang quản trị gọi sau khi cán bộ gửi xong, để GitHub làm ngay thay vì chờ lịch 5 phút.
   Chỉ bấm chạy được đúng một việc (nhan-tep.yml) và chỉ khi trong hàng chờ có lệnh chưa làm, nên không cần đăng nhập.
   Khóa GitHub đặt trong Settings > Variables and Secrets của Worker, loại Secret, tên GH_TOKEN. KHÔNG ghi khóa vào tệp này. */
const CHO = "https://firestore.googleapis.com/v1/projects/chuyendoisodanhai/databases/(default)/documents/radio?pageSize=300&mask.fieldPaths=du";
const DA_LAM = "https://tranviethong.github.io/danhai-phat-thanh/da-nhan.json";
const CHAY = "https://api.github.com/repos/tranviethong/danhai-phat-thanh/actions/workflows/nhan-tep.yml/dispatches";
const TRANG = ["https://chuyendoiso.danhai.id.vn", "https://chuyendoisodanhai.web.app"];

export default {
  async fetch(q, env) {
    const o = q.headers.get("Origin") || "", dau = { "Access-Control-Allow-Origin": TRANG.includes(o) ? o : TRANG[0], "Vary": "Origin", "Content-Type": "application/json; charset=utf-8" };
    const tra = (s, d) => new Response(JSON.stringify(d), { status: s, headers: dau });
    if (q.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...dau, "Access-Control-Allow-Methods": "POST" } });
    if (q.method !== "POST") return tra(200, { ok: true, khoa: !!env.GH_TOKEN });   // mở bằng trình duyệt để xem đã đặt khóa chưa
    try {
      const [cho, lam] = await Promise.all([fetch(CHO).then(r => r.json()), fetch(DA_LAM + "?t=" + Date.now()).then(r => r.ok ? r.json() : {})]);
      if (!(cho.documents || []).some(d => d.fields?.du?.booleanValue && !lam[d.name.split("/").pop()])) return tra(200, { ok: true, viec: 0 });
      const r = await fetch(CHAY, { method: "POST", headers: { "Authorization": "Bearer " + env.GH_TOKEN, "Accept": "application/vnd.github+json", "User-Agent": "danhai-phat-thanh", "X-GitHub-Api-Version": "2022-11-28" }, body: JSON.stringify({ ref: "gh-pages" }) });
      return r.ok ? tra(200, { ok: true, viec: 1 }) : tra(502, { ok: false, github: r.status });
    } catch { return tra(502, { ok: false }); }
  }
};
