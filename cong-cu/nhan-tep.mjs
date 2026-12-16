/* Chạy trên GitHub Actions (.github/workflows/nhan-tep.yml), thư mục hiện tại là bản sao kho này.
   Đọc hàng chờ công khai `radio` trên Firestore do trang quản trị ghi (chỉ người được phân quyền ghi được), làm lệnh đưa lên, sửa, gỡ rồi đẩy lại kho.
   - danh-sach.json: danh sách đang đăng. tep = <mã>.mp3 để nhận ra chương trình, duong = chỗ của tệp, nang = số byte.
   - da-nhan.json: lệnh đã làm { mã lệnh: { luc, loi?, go? } }, trang quản trị đọc để dọn hàng chờ hoặc hiện lý do lỗi.
   - Không có khóa bí mật nào: đẩy kho bằng quyền GitHub tự cấp cho mỗi lần chạy.
   Bản gốc của mã này: Web/phat-thanh/github trên Drive của dự án. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const CHO = process.env.PT_CHO || "https://firestore.googleapis.com/v1/projects/chuyendoisodanhai/databases/(default)/documents/radio";
const TAM = fs.mkdtempSync(path.join(os.tmpdir(), "pt-"));
const HONG = m => Object.assign(new Error(m), { hong: true });   // lệnh hỏng: báo cho người gửi. Lỗi khác: lần chạy sau thử lại
const chay = (f, ...a) => execFileSync(f, a, { encoding: "utf8", maxBuffer: 1e8, stdio: ["ignore", "pipe", "pipe"] }).trim();
const git = (...a) => chay("git", "-c", "user.name=Phat thanh Dan Hai", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com", ...a);
const doc = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { if (e.code === "ENOENT") return d; throw e; } };
const lay = async u => { for (let i = 0; ; i++) try { const r = await fetch(u, { signal: AbortSignal.timeout(60000) }); if (r.status === 404) return null; if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); } catch (e) { if (i > 1) throw e; } };
const ngayVN = s => s.split("-").reverse().join("/");
const duong = (ten, ngay, tep) => `chuong-trinh/${ngay.slice(0, 7)}/${ngay}_${ten.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "chuong-trinh"}_${tep.slice(0, 4)}.mp3`;
const moDau = ds => `# Chương trình phát thanh xã Đan Hải

Tệp tiếng cho trang nghe https://chuyendoiso.danhai.id.vn/phat-thanh, xếp theo tháng trong thư mục [chuong-trinh](chuong-trinh).
**Không thêm, đổi tên hay xóa tệp ở đây**: làm ở trang quản trị, tab Phát thanh, kho này tự cập nhật.

| Ngày | Chương trình | Thời lượng | Tệp |
|---|---|---|---|
${ds.map(x => `| ${ngayVN(x.ngay)} | ${x.ten.replace(/[|\[\]<>*_\`\\]/g, " ")} | ${Math.max(1, Math.round(x.giay / 60))} phút | [Mở](${x.duong}) |`).join("\n")}
`;

/* Nén còn 48 kbps, 1 kênh: 15 phút khoảng 5 MB */
let coNen = false;
function nen(vao, ra) {
  if (!coNen) { try { chay("ffmpeg", "-version"); } catch { chay("sudo", "apt-get", "update", "-qq"); chay("sudo", "apt-get", "install", "-y", "-qq", "--no-install-recommends", "ffmpeg"); } coNen = true; }
  try { chay("ffmpeg", "-v", "error", "-y", "-protocol_whitelist", "file", "-i", vao, "-map", "0:a:0", "-map_metadata", "-1", "-ac", "1", "-ar", "32000", "-b:a", "48k", ra); const g = Math.round(Number(chay("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", ra))); if (g > 0) return g; } catch (e) { console.log(String(e.stderr || e.message).slice(0, 300)); }
  throw HONG("không đọc được âm thanh trong tệp này, hãy xuất lại dạng MP3");
}
const trung = x => HONG(`tệp này đã có trên web rồi: ${x.ten}, ngày ${ngayVN(x.ngay)}. Muốn đổi tên, ngày thì bấm “Sửa” ở chương trình đó`);
async function them(x, ds) {
  const n = Number(x.n), size = Number(x.size), khuc = [];
  if (!["mp3", "m4a", "wav", "wma"].includes(x.ext)) throw HONG("loại tệp không dùng được");
  if (!(n >= 1 && n <= 50)) throw HONG("tệp gửi lên không đúng");
  for (let i = 0; i < n; i++) { const d = await lay(`${CHO}/${x.id}/parts/${i}`); if (!d) throw HONG("tệp gửi lên bị thiếu phần, hãy gửi lại"); khuc.push(Buffer.from(d.fields?.b?.bytesValue || "", "base64")); }
  const b = Buffer.concat(khuc); if (b.length !== size) throw HONG("tệp gửi lên bị thiếu, hãy gửi lại");
  const ma = crypto.createHash("sha1").update(b).digest("hex").slice(0, 12), tep = ma + ".mp3", cu = ds.find(y => y.tep === tep || y.goc === ma); if (cu) throw trung(cu);
  const vao = path.join(TAM, "vao." + x.ext), ra = path.join(TAM, "ra.mp3"); fs.writeFileSync(vao, b);
  const giay = nen(vao, ra), d = duong(x.ten, x.ngay, tep);
  fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(ra, d); git("add", "--sparse", "--", d);
  ds.push({ ten: x.ten, ngay: x.ngay, giay, tep, duong: d, nang: fs.statSync(d).size });
}
/* Tệp cũ không tải về máy chạy, chỉ đổi tên, gỡ trong chỉ mục của git */
const bo = d => git("rm", "-q", "--cached", "--sparse", "--", d);
function sua(x, ds) {
  const c = ds.find(y => y.tep === x.tep); if (!c) throw HONG("không còn chương trình này");
  const d = duong(x.ten, x.ngay, c.tep);
  if (d !== c.duong) { const sha = git("ls-files", "-s", "--", c.duong).split(/\s+/)[1]; if (!sha) throw new Error("không thấy tệp " + c.duong); git("update-index", "--add", "--cacheinfo", `100644,${sha},${d}`); bo(c.duong); }
  Object.assign(c, { ten: x.ten, ngay: x.ngay, duong: d });
}
function go(x, ds) { const i = ds.findIndex(y => y.tep === x.tep); if (i < 0) throw HONG("không còn chương trình này"); bo(ds[i].duong); ds.splice(i, 1); }

async function hangCho() {
  const ds = []; let trang = "";
  do { const r = await lay(`${CHO}?pageSize=300${trang && "&pageToken=" + encodeURIComponent(trang)}`) || {}; ds.push(...(r.documents || [])); trang = r.nextPageToken || ""; } while (trang);
  return ds.map(d => ({ id: d.name.split("/").pop(), ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, Object.values(v)[0]])) }));
}
let cho; try { cho = await hangCho(); } catch (e) { console.log("Chưa đọc được hàng chờ, lần sau thử lại: " + e.message); process.exit(0); }
const ds = doc("danh-sach.json", []), nhan = doc("da-nhan.json", {});
const viec = cho.filter(x => x.du === true && !nhan[x.id] && /^[A-Za-z0-9]+$/.test(x.id)).sort((a, b) => String(a.at).localeCompare(String(b.at)));
if (!viec.length) { console.log("Không có việc mới."); process.exit(0); }
const con = new Set(cho.map(x => x.id)); for (const [id, v] of Object.entries(nhan)) if (!con.has(id) && Date.now() - v.luc > 30 * 864e5) delete nhan[id];
for (const x of viec) {
  const kq = { luc: Date.now() }, viecGi = { them: "Đưa lên", sua: "Sửa", go: "Gỡ" }[x.act];
  try {
    x.ten = String(x.ten || "").normalize("NFC").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 150);
    if (!/^\d{4}-\d\d-\d\d$/.test(x.ngay) || !x.ten) throw HONG("thiếu tên hoặc ngày");
    if (x.act === "them") await them(x, ds); else if (x.act === "sua") sua(x, ds); else if (x.act === "go") { go(x, ds); kq.go = x.tep; } else throw HONG("lệnh không đúng");
    console.log(`${viecGi}: ${x.ten} (${x.ngay})`);
  } catch (e) { if (!e.hong) throw e; kq.loi = e.message; console.log(`${viecGi} không được: ${x.ten}: ${e.message}`); }
  nhan[x.id] = kq;
}
ds.sort((a, b) => b.ngay.localeCompare(a.ngay) || a.ten.localeCompare(b.ten, "vi"));
fs.writeFileSync("danh-sach.json", JSON.stringify(ds)); fs.writeFileSync("da-nhan.json", JSON.stringify(nhan)); fs.writeFileSync("README.md", moDau(ds));
git("add", "--", "danh-sach.json", "da-nhan.json", "README.md"); git("commit", "-q", "-m", `Cập nhật ${ds.length} chương trình`); git("push", "-q", "origin", "HEAD:gh-pages");
fs.rmSync(TAM, { recursive: true, force: true });
console.log(`Đã đăng: ${ds.length} chương trình, ${Math.round(ds.reduce((t, x) => t + (x.nang || 0), 0) / 1e6)} MB`);
