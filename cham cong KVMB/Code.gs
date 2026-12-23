/**
 * MÁY CHỦ CHẤM CÔNG KVMB — Google Apps Script
 * ------------------------------------------------------------
 * Gắn vào file Google Sheets "Cham_cong_KVMB_App_2026"
 * (Tiện ích mở rộng ▸ Apps Script trong chính file đó).
 *
 * App chấm công (cham-cong/index.html) gọi vào đây để:
 *   - GET  ?action=config        → danh sách nhân sự, địa điểm, tham số
 *   - GET  ?action=homNay&ten=…  → bản ghi hôm nay của 1 người
 *   - POST {action:"cham", …}    → ghi giờ VÀO / RA (+ ảnh khuôn mặt) vào "Nhật ký chấm công"
 *   - POST {action:"donTu", …}   → ghi đơn xin nghỉ / sửa công ca vào "Đơn từ app"
 *
 *   - POST {action:"admin", …}   → CHỈ ADMIN: thêm dự án / sửa toạ độ trong "Danh mục dự án"
 *
 * Bảng chấm công tháng theo mẫu gửi HCNS, mã NV tự cấp, cảnh báo trùng tên: xem phần cuối file (16/12/2026).
 *
 * Khi HCNS chọn "Đã duyệt" ở cột H sheet "Đơn từ app", hàm onEdit tự ghi đơn vào Nhật ký.
 *
 * MÃ BÍ MẬT KHÔNG ĐỂ TRONG CODE (code có thể đẩy lên GitHub). Đặt trong Apps Script:
 *   ⚙ Cài đặt dự án ▸ Thuộc tính tập lệnh ▸ thêm 2 thuộc tính:
 *     MA_KET_NOI = mã chung, gửi cho nhân sự cùng link app
 *     MA_ADMIN   = mã quản trị, CHỈ admin biết (dùng để thêm dự án / sửa toạ độ trên app)
 *
 * GIỜ CHẤM LẤY THEO ĐỒNG HỒ MÁY CHỦ GOOGLE (giờ Việt Nam), không lấy giờ điện thoại.
 */

// ====== CẤU HÌNH ======
function ma_(ten) {
  var v = PropertiesService.getScriptProperties().getProperty(ten);
  if (!v) throw new Error('Chưa đặt thuộc tính tập lệnh ' + ten + ' (⚙ Cài đặt dự án ▸ Thuộc tính tập lệnh).');
  return v;
}
var TZ = 'Asia/Ho_Chi_Minh';
// Địa chỉ app trên GitHub Pages (đổi nếu đổi tên thư mục trên GitHub)
var LINK_APP = 'https://thientk2016.github.io/kvmb-demo/cham%20cong%20KVMB/';

var SH_CAUHINH = 'Cấu hình';
var SH_NS = 'Danh mục NS';
var SH_DUAN = 'Danh mục dự án';
var SH_NHATKY = 'Nhật ký chấm công';
var SH_PIN = 'App - PIN';
var SH_DONTU = 'Đơn từ app';

// Nhật ký chấm công — dữ liệu từ dòng 3. G, H, K là công thức MAP ở dòng 3, tự áp cho mọi dòng: KHÔNG ghi vào.
var NK_DONG_DAU = 3;
var C = { STT: 1, NGAY: 2, TEN: 3, PHONG: 4, VAO: 5, RA: 6, DIADIEM: 9, GHICHU: 10,
          CONG_HCNS: 12, LOAI: 13, PHEP: 14, ANH_VAO: 15, ANH_RA: 16 };

// ====== ĐIỂM VÀO HTTP ======
function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    if (p.key !== ma_('MA_KET_NOI')) return traVe_({ ok: false, loi: 'Sai mã kết nối.' });
    if (p.action === 'config') return traVe_(layCauHinh_());
    if (p.action === 'homNay') return traVe_(banGhiHomNay_(p.ten));
    return traVe_({ ok: false, loi: 'Thiếu action.' });
  } catch (err) {
    return traVe_({ ok: false, loi: String(err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var d = JSON.parse(e.postData.contents || '{}');
    if (d.key !== ma_('MA_KET_NOI')) return traVe_({ ok: false, loi: 'Sai mã kết nối.' });
    if (d.action === 'admin') {
      if (String(d.maAdmin || '') !== ma_('MA_ADMIN')) { Utilities.sleep(1500); return traVe_({ ok: false, loi: 'Sai mã quản trị.' }); }
      lock.waitLock(20000);
      return traVe_(quanTri_(d));
    }
    lock.waitLock(20000); // tránh 2 người chấm cùng lúc ghi đè dòng của nhau
    if (d.action === 'cham') return traVe_(chamCong_(d));
    if (d.action === 'donTu') return traVe_(ghiDonTu_(d));
    return traVe_({ ok: false, loi: 'action không hợp lệ.' });
  } catch (err) {
    return traVe_({ ok: false, loi: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

function traVe_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ====== ĐỌC DANH MỤC ======
function docThamSo_() {
  var v = SpreadsheetApp.getActive().getSheetByName(SH_CAUHINH).getRange('B2:B11').getValues().map(function (r) { return r[0]; });
  return {
    gioVao: gioTxt_(v[0]), gioRa: gioTxt_(v[1]), nghiTrua: Number(v[2]),
    mocSang: gioTxt_(v[3]), mocChieu: gioTxt_(v[4]), vaoChieuMuonNhat: gioTxt_(v[5]), raThuBay: gioTxt_(v[6]),
    gioCong: Number(v[7]),
    batBuocAnh: String(v[8]).trim().toLowerCase() !== 'không',
    thuMucAnh: String(v[9] || '').trim()
  };
}

function layCauHinh_() {
  var ts = docThamSo_();
  delete ts.thuMucAnh;
  return {
    ok: true,
    cauHinh: ts,
    nhanSu: docNhanSu_().map(function (n) {
      return { ten: n.ten, viTri: n.viTri, phong: n.phong, ghiChu: n.ghiChu, canPin: !!n.pin, gioVao: n.gioVao, gioRa: n.gioRa };
    }),
    diaDiem: docDiaDiem_(),
    gioMayChu: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss')
  };
}

function docNhanSu_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(SH_NS);
  var v = sh.getRange(3, 1, Math.max(1, sh.getLastRow() - 2), 10).getValues(); // I,J = giờ vào/ra riêng (11/12/2026)
  var pins = {};
  var shPin = ss.getSheetByName(SH_PIN);
  if (shPin && shPin.getLastRow() > 1) {
    shPin.getRange(2, 1, shPin.getLastRow() - 1, 2).getValues().forEach(function (r) {
      if (r[0]) pins[chuan_(r[0])] = String(r[1] || '').trim();
    });
  }
  return v.filter(function (r) { return r[1] && String(r[4]).indexOf('Đang làm') === 0; })
    .map(function (r) {
      return { ten: String(r[1]).trim(), viTri: r[2], phong: r[3], ghiChu: r[5] || '', pin: pins[chuan_(r[1])] || '',
               gioVao: r[8] === '' ? '' : gioTxt_(r[8]), gioRa: r[9] === '' ? '' : gioTxt_(r[9]) };
    });
}

function timNhanSu_(ten) {
  return docNhanSu_().filter(function (n) { return chuan_(n.ten) === chuan_(ten); })[0] || null;
}

function docDiaDiem_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SH_DUAN);
  var v = sh.getRange(3, 1, Math.max(1, sh.getLastRow() - 2), 7).getValues();
  return v.map(function (r, i) { r.dong = i + 3; return r; }).filter(function (r) { return r[1]; }).map(function (r) {
    return {
      dong: r.dong, ten: String(r[1]).trim(), diaChi: r[2] || '', phuong: r[3] || '',
      lat: r[4] === '' ? null : Number(r[4]), lng: r[5] === '' ? null : Number(r[5]),
      banKinh: Number(r[6]) || 300
    };
  });
}

// ====== CHẤM CÔNG ======
function chamCong_(d) {
  var ns = timNhanSu_(d.ten);
  if (!ns) return { ok: false, loi: 'Không tìm thấy "' + d.ten + '" trong Danh mục NS (hoặc không còn "Đang làm việc").' };
  if (ns.pin && String(d.pin || '').trim() !== ns.pin) return { ok: false, loi: 'Sai mã PIN.' };
  if (d.loai !== 'vao' && d.loai !== 'ra') return { ok: false, loi: 'Loại chấm phải là vao/ra.' };
  var ts = docThamSo_();
  if (ts.batBuocAnh && !d.anh) return { ok: false, loi: 'Cần chụp ảnh khuôn mặt khi chấm công.' };

  var now = new Date();
  var ngayStr = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  var gioTxt = Utilities.formatDate(now, TZ, 'HH:mm');
  var gioNum = phutTuGio_(gioTxt) / 1440; // giá trị giờ kiểu Sheets (phần của ngày)

  var vt = xacDinhViTri_(d.lat, d.lng, d.doChinhXac);
  var sh = SpreadsheetApp.getActive().getSheetByName(SH_NHATKY);
  var canhBao = [];

  var dong = timDong_(sh, ngayStr, ns.ten);
  var moi = !dong;
  if (moi) dong = taoDong_(sh, ngayStr, ns);

  var cur = sh.getRange(dong, C.VAO, 1, 2).getValues()[0];
  var viTriCu = String(sh.getRange(dong, C.DIADIEM).getValue() || '');

  if (d.loai === 'vao') {
    if (cur[0] !== '' && cur[0] !== null) {
      return { ok: true, trung: true, thongBao: 'Hôm nay bạn đã chấm VÀO lúc ' + dinhDangGio_(cur[0]) + ' — giữ giờ vào đầu tiên.', gio: dinhDangGio_(cur[0]) };
    }
    sh.getRange(dong, C.VAO).setValue(gioNum).setNumberFormat('hh:mm');
    sh.getRange(dong, C.DIADIEM).setValue(viTriCu ? viTriCu + '; vào: ' + vt.moTa : vt.moTa);
  } else {
    sh.getRange(dong, C.RA).setValue(gioNum).setNumberFormat('hh:mm'); // RA: luôn lấy lần chấm muộn nhất
    if (viTriCu.indexOf(vt.moTa) < 0) sh.getRange(dong, C.DIADIEM).setValue(viTriCu ? viTriCu + '; ra: ' + vt.moTa : 'ra: ' + vt.moTa);
    if (cur[0] === '' || cur[0] === null) canhBao.push('Chưa có giờ VÀO hôm nay — gửi đơn "Quên chấm vào ca" trong tab Xin nghỉ / Sửa công.');
  }

  if (d.anh) {
    try {
      var lechPhut = d.anhLuc ? Math.round((now.getTime() - Number(d.anhLuc)) / 60000) : null;
      if (lechPhut !== null && Math.abs(lechPhut) > 5) {
        canhBao.push('Ảnh không chụp ngay lúc chấm (lệch ' + lechPhut + ' phút) — HCNS sẽ kiểm tra.');
        var gc0 = String(sh.getRange(dong, C.GHICHU).getValue() || '');
        sh.getRange(dong, C.GHICHU).setValue((gc0 ? gc0 + '; ' : '') + '⚠ Ảnh ' + (d.loai === 'vao' ? 'vào' : 'ra') + ' chụp lệch ' + lechPhut + ' phút so với lúc chấm');
      }
      var moTaAnh = [
        'Chấm công KVMB — ' + (d.loai === 'vao' ? 'VÀO' : 'RA'),
        'Họ tên: ' + ns.ten + ' (' + ns.phong + ')',
        'Giờ máy chủ: ' + Utilities.formatDate(now, TZ, 'dd/MM/yyyy HH:mm:ss'),
        'Ảnh chụp lúc (theo điện thoại): ' + (d.anhLuc ? Utilities.formatDate(new Date(Number(d.anhLuc)), TZ, 'dd/MM/yyyy HH:mm:ss') : 'không rõ'),
        'Vị trí: ' + vt.moTa,
        'Nhật ký chấm công: dòng ' + dong,
        'Thiết bị: ' + String(d.thietBi || '').slice(0, 200)
      ].join('\n');
      var url = luuAnh_(d.anh, ngayStr, gioTxt, ns.ten, d.loai, ts.thuMucAnh, moTaAnh);
      sh.getRange(dong, d.loai === 'vao' ? C.ANH_VAO : C.ANH_RA).setFormula('=HYPERLINK("' + url + '","' + gioTxt + '")');
    } catch (err) {
      canhBao.push('Đã ghi giờ nhưng chưa lưu được ảnh: ' + err);
    }
  }

  if (vt.ngoaiPhamVi) canhBao.push('Vị trí ngoài phạm vi dự án — HCNS sẽ kiểm tra, có thể KHÔNG được tính công nếu không có quản lý xác nhận.');

  return { ok: true, dong: dong, loai: d.loai, gio: gioTxt, ngay: ngayStr, diaDiem: vt.moTa, ngoaiPhamVi: vt.ngoaiPhamVi, canhBao: canhBao };
}

/** Tạo dòng mới ngay sau dòng cuối có Họ tên (cột C). Trả về số dòng. */
function taoDong_(sh, ngayStr, ns) {
  var dong = NK_DONG_DAU;
  var soDong = sh.getLastRow() - NK_DONG_DAU + 1;
  if (soDong > 0) {
    var colC = sh.getRange(NK_DONG_DAU, C.TEN, soDong, 1).getValues();
    for (var i = colC.length - 1; i >= 0; i--) {
      if (String(colC[i][0]).trim() !== '') { dong = NK_DONG_DAU + i + 1; break; }
    }
  }
  if (dong > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 500);
  var p = ngayStr.split('-');
  // ghi ngày dạng số ngày (như Sheets lưu), không phụ thuộc múi giờ của dự án Apps Script
  var soNgay = (Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])) - Date.UTC(1899, 11, 30)) / 86400000;
  sh.getRange(dong, C.STT, 1, 4).setValues([[dong - NK_DONG_DAU + 1, soNgay, ns.ten, ns.phong]]);
  sh.getRange(dong, C.NGAY).setNumberFormat('dd/mm/yyyy');
  return dong;
}

function timDong_(sh, ngayStr, ten) {
  var last = sh.getLastRow();
  if (last < NK_DONG_DAU) return null;
  var v = sh.getRange(NK_DONG_DAU, C.NGAY, last - NK_DONG_DAU + 1, 2).getValues(); // B, C
  var key = chuan_(ten);
  for (var i = v.length - 1; i >= 0; i--) {
    var b = v[i][0];
    if (!(b instanceof Date)) continue;
    if (Utilities.formatDate(b, TZ, 'yyyy-MM-dd') === ngayStr && chuan_(v[i][1]) === key) return NK_DONG_DAU + i;
  }
  return null;
}

function banGhiHomNay_(ten) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SH_NHATKY);
  var ngayStr = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  var dong = timDong_(sh, ngayStr, ten || '');
  var tuan = bayNgay_(sh, ten || '');
  if (!dong) return { ok: true, coBanGhi: false, ngay: ngayStr, tuan: tuan };
  var r = sh.getRange(dong, C.VAO, 1, 7).getDisplayValues()[0]; // E..K
  return { ok: true, coBanGhi: true, ngay: ngayStr, vao: r[0], ra: r[1], gioCong: r[2], trangThai: r[3], diaDiem: r[4], ghiChu: r[5], cong: r[6], tuan: tuan };
}

/** 7 ngày gần nhất (kể cả hôm nay) của 1 người — mới nhất trước (23/12/2026). Ngày không có bản ghi vẫn trả về để app hiện "Không chấm". */
function bayNgay_(sh, ten) {
  var ds = [];
  for (var i = 0; i < 7; i++) ds.push(Utilities.formatDate(new Date(Date.now() - i * 86400000), TZ, 'yyyy-MM-dd'));
  var theoNgay = {};
  var last = sh.getLastRow();
  if (ten && last >= NK_DONG_DAU) {
    var n = last - NK_DONG_DAU + 1;
    var bc = sh.getRange(NK_DONG_DAU, C.NGAY, n, 2).getValues();          // B, C
    var ek = sh.getRange(NK_DONG_DAU, C.VAO, n, 9).getDisplayValues();     // E..M
    for (var k = 0; k < n; k++) {
      if (String(bc[k][1]).trim() !== ten) continue;
      var b = bc[k][0];
      var nd = b instanceof Date ? Utilities.formatDate(b, TZ, 'yyyy-MM-dd') : String(b);
      if (ds.indexOf(nd) < 0) continue;
      var e = ek[k];
      theoNgay[nd] = { vao: e[0], ra: e[1], gioCong: e[2], trangThai: e[3], cong: e[7] !== '' ? e[7] : e[6], loai: e[8] };
    }
  }
  return ds.map(function (d) { var x = theoNgay[d] || {}; x.ngay = d; x.coBanGhi = !!theoNgay[d]; return x; });
}

// ====== ẢNH ======
function luuAnh_(dataUrl, ngayStr, gioTxt, ten, loai, thuMucId, moTa) {
  var m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(dataUrl);
  if (!m) throw new Error('Ảnh không đúng định dạng');
  var bytes = Utilities.base64Decode(m[2]);
  if (bytes.length > 3 * 1024 * 1024) throw new Error('Ảnh quá lớn');
  // 02_01_PHONG_HCNS / 06 Du lieu lam viec / Chấm công / 2026 / Tháng 12
  var goc = layThuMucAnh_(thuMucId);
  var folder = thuMucCon_(thuMucCon_(goc, ngayStr.slice(0, 4)), 'Tháng ' + ngayStr.slice(5, 7));
  var tenFile = ngayStr + '_' + gioTxt.replace(':', 'h') + '_' + ten + '_' + (loai === 'vao' ? 'VAO' : 'RA') + '.jpg';
  var file = folder.createFile(Utilities.newBlob(bytes, m[1], tenFile));
  file.setDescription(moTa || ''); // thông tin đối chiếu, xem ở Drive ▸ chuột phải ảnh ▸ Thông tin tệp
  return file.getUrl();
}

/** Thư mục gốc lưu ảnh: ID ở Cấu hình!B11; để trống = thư mục đang chứa file chấm công này. */
function layThuMucAnh_(id) {
  if (id) return DriveApp.getFolderById(id);
  return DriveApp.getFileById(SpreadsheetApp.getActive().getId()).getParents().next();
}

function thuMucCon_(cha, ten) {
  var it = cha.getFoldersByName(ten);
  return it.hasNext() ? it.next() : cha.createFolder(ten);
}

// ====== ĐỊNH VỊ ======
function xacDinhViTri_(lat, lng, acc) {
  if (lat === undefined || lat === null || lat === '') return { moTa: '⚠ Không có định vị', ngoaiPhamVi: true };
  lat = Number(lat); lng = Number(lng);
  var ds = docDiaDiem_().filter(function (x) { return x.lat !== null && !isNaN(x.lat); });
  var gan = null;
  ds.forEach(function (x) {
    var k = khoangCach_(lat, lng, x.lat, x.lng);
    if (!gan || k < gan.k) gan = { ten: x.ten, k: k, bk: x.banKinh };
  });
  var toaDo = ' (' + lat.toFixed(5) + ',' + lng.toFixed(5) + (acc ? ' ±' + Math.round(acc) + 'm' : '') + ')';
  if (gan && gan.k <= gan.bk) return { moTa: gan.ten + toaDo, ngoaiPhamVi: false };
  return { moTa: '⚠ Ngoài phạm vi dự án' + (gan ? ' — gần nhất: ' + gan.ten + ' ' + Math.round(gan.k) + 'm' : '') + toaDo, ngoaiPhamVi: true };
}

function khoangCach_(a1, o1, a2, o2) {
  var R = 6371000, rad = Math.PI / 180;
  var da = (a2 - a1) * rad, dO = (o2 - o1) * rad;
  var h = Math.sin(da / 2) * Math.sin(da / 2) + Math.cos(a1 * rad) * Math.cos(a2 * rad) * Math.sin(dO / 2) * Math.sin(dO / 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ====== QUẢN TRỊ DỰ ÁN (chỉ admin) ======
/**
 * d.op = 'kiemTra' → chỉ xác nhận mã đúng, trả danh sách dự án.
 * d.op = 'luu'     → d.dong (số dòng, bỏ trống = thêm mới), d.ten, d.diaChi, d.phuong, d.lat, d.lng, d.banKinh, d.nguon
 */
function quanTri_(d) {
  if (d.op === 'kiemTra') return { ok: true, diaDiem: docDiaDiem_() };
  if (d.op === 'dsDon') return { ok: true, don: docDonCho_() };
  if (d.op === 'duyetDon') return duyetDon_(d);
  if (d.op !== 'luu') return { ok: false, loi: 'op không hợp lệ.' };

  var ten = String(d.ten || '').trim();
  if (!ten) return { ok: false, loi: 'Thiếu tên dự án.' };
  var lat = Number(d.lat), lng = Number(d.lng), bk = Number(d.banKinh) || 300;
  // khung toạ độ Việt Nam — bắt lỗi dán ngược vĩ độ/kinh độ
  if (!(lat >= 8 && lat <= 24 && lng >= 102 && lng <= 110)) return { ok: false, loi: 'Toạ độ không nằm trong Việt Nam — kiểm tra lại (Vĩ độ ~21, Kinh độ ~105).' };
  if (!(bk >= 50 && bk <= 2000)) return { ok: false, loi: 'Bán kính phải từ 50 đến 2000 m.' };

  var sh = SpreadsheetApp.getActive().getSheetByName(SH_DUAN);
  var ds = docDiaDiem_();
  var dong = Number(d.dong) || 0;
  if (dong) {
    if (!ds.some(function (x) { return x.dong === dong; })) return { ok: false, loi: 'Không thấy dự án ở dòng ' + dong + '.' };
  } else {
    if (ds.some(function (x) { return chuan_(x.ten) === chuan_(ten); })) return { ok: false, loi: 'Đã có dự án tên "' + ten + '" — chọn dự án đó để sửa.' };
    dong = sh.getLastRow() + 1;
    sh.getRange(dong, 1).setValue(ds.length + 1);
  }
  var ghiChu = 'Admin cập nhật qua app ' + Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy HH:mm') +
    (d.nguon === 'gps' ? ' — lấy GPS tại chỗ' + (d.doChinhXac ? ' ±' + Math.round(d.doChinhXac) + 'm' : '') : ' — nhập tay');
  sh.getRange(dong, 2, 1, 7).setValues([[ten, String(d.diaChi || ''), String(d.phuong || ''), lat, lng, bk, ghiChu]]);
  return { ok: true, dong: dong, thongBao: 'Đã lưu "' + ten + '" (dòng ' + dong + ').', diaDiem: docDiaDiem_() };
}

// ====== DUYỆT ĐƠN TRÊN APP (chỉ admin) — 12/12/2026 ======
/** Danh sách đơn trong "Đơn từ app": đơn chờ duyệt + 15 đơn xử lý gần nhất. */
function docDonCho_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SH_DONTU);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, 10).getDisplayValues();
  var ds = v.map(function (r, i) {
    return { dong: i + 2, guiLuc: r[0], ten: r[1], phong: r[2], ngay: r[3], loai: r[4], gio: r[5], lyDo: r[6],
             trangThai: r[7] || 'Chờ duyệt', ghiChu: r[8], daGhi: r[9] };
  }).filter(function (x) { return x.ten; });
  var cho = ds.filter(function (x) { return x.trangThai !== 'Đã duyệt' && x.trangThai !== 'Từ chối'; });
  var xong = ds.filter(function (x) { return x.trangThai === 'Đã duyệt' || x.trangThai === 'Từ chối'; }).slice(-15).reverse();
  return cho.concat(xong);
}

/** d.dong, d.ketQua ('Đã duyệt' | 'Từ chối'), d.ghiChu (tuỳ chọn). Duyệt → ghi luôn vào Nhật ký như khi HCNS chọn trên Sheet. */
function duyetDon_(d) {
  var kq = String(d.ketQua || '');
  if (kq !== 'Đã duyệt' && kq !== 'Từ chối') return { ok: false, loi: 'Kết quả phải là Đã duyệt / Từ chối.' };
  var sh = SpreadsheetApp.getActive().getSheetByName(SH_DONTU);
  var dong = Number(d.dong) || 0;
  if (dong < 2 || dong > sh.getLastRow()) return { ok: false, loi: 'Không thấy đơn ở dòng ' + dong + '.' };
  var r = sh.getRange(dong, 1, 1, 10).getValues()[0];
  if (r[7] === 'Đã duyệt' || r[7] === 'Từ chối') return { ok: false, loi: 'Đơn này đã được xử lý (' + r[7] + ').', don: docDonCho_() };
  var luc = Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy HH:mm');
  var gc = String(d.ghiChu || '').trim();
  sh.getRange(dong, 8, 1, 2).setValues([[kq, (gc ? gc + ' — ' : '') + kq + ' qua app lúc ' + luc]]);
  var thongBao = kq === 'Từ chối' ? 'Đã từ chối đơn của ' + r[1] + '.' : '';
  if (kq === 'Đã duyệt' && !r[9]) {
    try {
      var dongNK = apDungDon_(r[1], r[3], r[4], r[5], r[6]);
      sh.getRange(dong, 10).setValue('✓ dòng ' + dongNK);
      thongBao = 'Đã duyệt đơn của ' + r[1] + ' — ghi vào Nhật ký dòng ' + dongNK + '.';
    } catch (err) {
      sh.getRange(dong, 10).setValue('Lỗi: ' + err.message);
      thongBao = 'Đã duyệt nhưng CHƯA ghi được vào Nhật ký: ' + err.message;
    }
  }
  return { ok: true, thongBao: thongBao, don: docDonCho_() };
}

// ====== ĐƠN TỪ (mẫu 5 dòng) ======
function ghiDonTu_(d) {
  var ns = timNhanSu_(d.ten);
  if (!ns) return { ok: false, loi: 'Không tìm thấy nhân sự.' };
  if (ns.pin && String(d.pin || '').trim() !== ns.pin) return { ok: false, loi: 'Sai mã PIN.' };
  var thieu = ['ngayApDung', 'loaiDon', 'gioDeNghi', 'lyDo'].filter(function (k) { return !String(d[k] || '').trim(); });
  if (thieu.length) return { ok: false, loi: 'Thiếu dòng bắt buộc (mẫu 5 dòng).' };
  if (d.loaiDon === 'Quên chấm cả vào và ra' &&
      !(/vào\s*\d{1,2}[:h]\d{2}/i.test(d.gioDeNghi) && /ra\s*\d{1,2}[:h]\d{2}/i.test(d.gioDeNghi)))
    return { ok: false, loi: 'Ghi đủ cả giờ vào và giờ ra, ví dụ: Vào 08:30 – Ra 17:30.' };
  var sh = SpreadsheetApp.getActive().getSheetByName(SH_DONTU);
  sh.appendRow([
    Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy HH:mm'), ns.ten, ns.phong,
    "'" + d.ngayApDung, d.loaiDon, d.gioDeNghi, d.lyDo, 'Chờ duyệt', '', ''
  ]);
  return { ok: true, thongBao: 'Đã gửi đơn. Khi HCNS duyệt, đơn sẽ tự ghi vào Nhật ký chấm công.' };
}

/**
 * Trình kích hoạt đơn giản: HCNS chọn "Đã duyệt" ở cột H sheet "Đơn từ app"
 * → ghi đơn vào Nhật ký chấm công (đúng người, đúng ngày áp dụng).
 */
function onEdit(e) {
  if (!e || !e.range) return;
  var sh = e.range.getSheet(), ten = sh.getName();
  if (ten === SH_NS) { try { suaDanhMucNS_(e); } catch (x) {} return; }
  if (ten === SH_BANGCONG) {
    var r = e.range.getRow(), c = e.range.getColumn();
    if (c <= 3 && e.range.getLastColumn() >= 3 && r <= 6 && e.range.getLastRow() >= 5) capNhatBangCong();
    return;
  }
  if (sh.getName() !== SH_DONTU || e.range.getColumn() !== 8 || e.range.getRow() < 2) return;
  if (String(e.range.getValue()) !== 'Đã duyệt') return;
  var dong = e.range.getRow();
  var r = sh.getRange(dong, 1, 1, 10).getValues()[0];
  if (r[9]) return; // đã ghi rồi
  try {
    var kq = apDungDon_(r[1], r[3], r[4], r[5], r[6]);
    sh.getRange(dong, 10).setValue('✓ dòng ' + kq);
  } catch (err) {
    sh.getRange(dong, 10).setValue('Lỗi: ' + err.message);
  }
}

function apDungDon_(ten, ngayApDung, loai, gioDeNghi, lyDo) {
  var ns = timNhanSu_(ten);
  if (!ns) throw new Error('Không thấy "' + ten + '" trong Danh mục NS');
  var ngayStr = ngayISO_(ngayApDung);
  if (!ngayStr) throw new Error('Ngày áp dụng không đọc được');
  var nk = SpreadsheetApp.getActive().getSheetByName(SH_NHATKY);
  var dong = timDong_(nk, ngayStr, ns.ten) || taoDong_(nk, ngayStr, ns);

  // Sheets tự đổi "17:00" thành giá trị giờ (Date 1899) → định dạng lại HH:mm (12/12/2026)
  var g = gioDeNghi instanceof Date ? Utilities.formatDate(gioDeNghi, TZ, 'HH:mm') : String(gioDeNghi || '');
  var nuaNgay = /sáng|chiều|nửa/i.test(g);
  var vao = /vào\s*(\d{1,2})[:h](\d{2})/i.exec(g), ra = /ra\s*(\d{1,2})[:h](\d{2})/i.exec(g);
  var datGio = function (cot, m) {
    if (!m) return;
    var o = nk.getRange(dong, cot);
    if (o.getValue() === '' || o.getValue() === null) o.setValue((Number(m[1]) * 60 + Number(m[2])) / 1440).setNumberFormat('hh:mm');
  };

  nk.getRange(dong, C.LOAI).setValue(loai);
  var gc = String(nk.getRange(dong, C.GHICHU).getValue() || '');
  nk.getRange(dong, C.GHICHU).setValue((gc ? gc + '; ' : '') + 'Đơn ' + loai + ' (' + g + '): ' + lyDo);

  switch (loai) {
    case 'Phép năm':
      nk.getRange(dong, C.PHEP).setValue(nuaNgay ? 0.5 : 1);
      nk.getRange(dong, C.CONG_HCNS).setValue(1); // nửa ngày phép + nửa ngày làm = 1; nếu không làm nửa còn lại thì HCNS sửa L = 0,5
      break;
    case 'Nghỉ không lương':
    case 'Nghỉ ốm':
      // cả ngày = 0; nửa ngày: ngày thường còn 0,5, Thứ Bảy (chỉ làm sáng) = 0 — 12/12/2026
      var thuBay = new Date(ngayStr + 'T00:00:00').getDay() === 6;
      nk.getRange(dong, C.CONG_HCNS).setValue(nuaNgay && !thuBay ? 0.5 : 0);
      break;
    case 'Quên chấm vào ca':
      datGio(C.VAO, vao); break;
    case 'Quên chấm tan ca':
      datGio(C.RA, ra); break;
    case 'Quên chấm cả vào và ra':   // 16/12/2026: quên bấm cả 2 lần, sửa trong ngày hôm sau
      datGio(C.VAO, vao); datGio(C.RA, ra); break;
    case 'Công tác':
      datGio(C.VAO, vao); datGio(C.RA, ra);
      if (!vao && !ra && !nuaNgay) nk.getRange(dong, C.CONG_HCNS).setValue(1);
      break;
    // Xin đi muộn / Xin về sớm: chỉ cần cột M — cột H ghi "có phép" (không tính vi phạm chuyên cần). Không bao giờ trừ công.
    // OT: chỉ ghi chú, HCNS tính riêng theo mục V Quy tắc chấm công
  }
  return dong;
}

// ====== TIỆN ÍCH ======
function chuan_(s) { return String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase(); }

function phutTuGio_(s) { var m = /(\d{1,2}):(\d{2})/.exec(s); return m ? Number(m[1]) * 60 + Number(m[2]) : 0; }

function gioTxt_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'HH:mm');
  if (typeof v === 'number') return dinhDangGio_(v);
  return String(v);
}

function dinhDangGio_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'HH:mm');
  if (typeof v === 'number') { var m = Math.round(v * 1440); return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); }
  return String(v);
}

/** Nhận Date hoặc chuỗi dd/mm/yyyy → 'yyyy-MM-dd'. */
function ngayISO_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  var m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(v));
  if (!m) return null;
  return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
}

// ====== CHẠY TAY ======
/**
 * CHẠY 1 LẦN SAU KHI TRIỂN KHAI: tự tạo MA_KET_NOI và MA_ADMIN (nếu chưa có),
 * rồi in ra link app gửi nhân sự + mã quản trị. Link nhân sự cũng ghi vào Cấu hình!B13.
 */
function caiDat() {
  var pr = PropertiesService.getScriptProperties();
  var taoMa = function (n) { return Utilities.getUuid().replace(/-/g, '').slice(0, n); };
  if (!pr.getProperty('MA_KET_NOI')) pr.setProperty('MA_KET_NOI', 'kvmb-' + taoMa(10));
  if (!pr.getProperty('MA_ADMIN')) pr.setProperty('MA_ADMIN', taoMa(20));
  // Bảng công tháng tự cập nhật mỗi giờ (16/12/2026)
  if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'capNhatBangCong'; }))
    ScriptApp.newTrigger('capNhatBangCong').timeBased().everyHours(1).create();
  capMaNVThieu();
  try { capNhatBangCong(); } catch (x) { Logger.log('Chưa dựng được bảng công: ' + x); }

  var url = ScriptApp.getService().getUrl();
  var ss = SpreadsheetApp.getActive();
  var ns = docNhanSu_(), da = docDiaDiem_();
  var thuMuc = layThuMucAnh_(docThamSo_().thuMucAnh);
  var dong = ['', '========== CÀI ĐẶT CHẤM CÔNG KVMB =========='];
  dong.push('Nhân sự đang làm: ' + ns.length + ' | Dự án: ' + da.length + ' | Thư mục ảnh: ' + thuMuc.getName() + ' — ' + thuMuc.getUrl());
  if (!url || !/\/exec$/.test(url)) {
    dong.push('Chạy từ trình soạn mã nên Google không trả link /exec (không phải lỗi). ĐÃ triển khai thì link nhân sự đang dùng vẫn giữ nguyên;' +
      ' CHƯA triển khai thì: Triển khai ▸ Tuỳ chọn triển khai mới ▸ Ứng dụng web (Tôi / Bất kỳ ai).');
  } else {
    var linkNS = LINK_APP + '#url=' + url + '&key=' + pr.getProperty('MA_KET_NOI');
    dong.push('1) LINK GỬI NHÂN SỰ (đã ghi vào Cấu hình!B13):', linkNS);
    ss.getSheetByName(SH_CAUHINH).getRange('A13:C13').setValues([['Link app cho nhân sự', linkNS, 'Gửi link này qua Zalo; mở trên điện thoại ▸ Thêm vào màn hình chính']]);
  }
  dong.push('2) MÃ QUẢN TRỊ (chỉ anh giữ, KHÔNG gửi ai): ' + pr.getProperty('MA_ADMIN'));
  dong.push('   Xem lại / đổi mã: ⚙ Cài đặt dự án ▸ Thuộc tính tập lệnh.');
  Logger.log(dong.join('\n'));
}

/** Chạy 1 lần sau khi dán mã: cấp quyền + xem log danh sách NS & địa điểm đọc được. */
function kiemTra() {
  Logger.log(JSON.stringify(layCauHinh_(), null, 2));
  Logger.log('Thư mục ảnh: ' + layThuMucAnh_(docThamSo_().thuMucAnh).getUrl());
}

// ====== BẢNG CHẤM CÔNG THÁNG THEO MẪU GỬI HCNS (16/12/2026) ======
/*
 * Sheet "Bảng chấm công tháng" dựng y mẫu file bảng công tháng gửi HCNS tính lương (mẫu MISA):
 *   STT · Mã nhân viên · Tên nhân viên · ký hiệu từng ngày · Số công hưởng 100% lương ·
 *   Số công không hưởng 100% lương · Đi muộn (buổi) · Về sớm (buổi) · Ghi chú — nhóm theo Phòng.
 * Ô C5 (tháng) và C6 (năm): ĐỂ TRỐNG = tháng hiện tại, sang tháng mới tự nhảy.
 *   Gõ số để xem tháng cũ; xoá đi để về lại tháng hiện tại.
 * Tự cập nhật: khi sửa C5/C6, mỗi giờ (trình kích hoạt do caiDat tạo), hoặc menu "Chấm công".
 * Ký hiệu: + đủ công · - nửa công (T7) · KL nghỉ không lương · -;KL ½ làm nửa ngày + nghỉ KL nửa ngày ·
 *   P phép năm · -;P ½ làm nửa ngày + phép nửa ngày · L nghỉ lễ (có lương) · ? chưa có dữ liệu (chưa tính công).
 */
var SH_BANGCONG = 'Bảng chấm công tháng';
var SH_CHITIET = 'Chi tiết theo ngày';
var SH_LE = 'Lịch nghỉ lễ';
var SH_KYHIEU = 'Quy ước ký hiệu';
var MAU = { KL: '#FFC7CE', KL_CHU: '#9C0006', NUA_KL: '#FFE699', P: '#C6E0B4', L: '#DDEBF7', KEM: '#FFF2CC',
            CN: '#F2F2F2', T7: '#F7F7F7', TIEUDE: '#D9D9D9', NHOM: '#DDEBF7', NHOM_CHU: '#1F3864', CONGNHOM: '#EDEDED', NHAP: '#FFF9C4' };
var F_BANG = 'Times New Roman';
// Riêng KVMB: mã NV theo MISA (NV + 5 số), tên đơn vị in trên bảng công, tên file xuất
var MA_NV = { tienTo: 'NV', soChuSo: 5 };
var TEN_FILE_XUAT = 'KVMB';
var TEN_DON_VI = { 'BGĐ': 'BGĐ - Ban Giám đốc', 'HCNS': 'PHCNS - Phòng Hành chính - nhân sự', 'Pháp chế': 'Pháp chế',
  'KD-VHDA': 'PKD - Phòng Kinh doanh & vận hành dự án', 'Kế toán': 'PKT - Phòng Kế toán', 'Nguồn': 'PN - Phòng Nguồn',
  'Xây dựng': 'PXD - Phòng Xây dựng' };
function tenDonVi_(p) { return TEN_DON_VI[p] || p; }

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Chấm công')
    .addItem('Cập nhật bảng công tháng', 'capNhatBangCong')
    .addItem('Xuất file bảng công tháng gửi HCNS', 'xuatFileBangCong')
    .addSeparator()
    .addItem('Cấp mã NV cho người còn thiếu', 'capMaNVThieu')
    .addToUi();
}

/** Tháng đang xem: C5/C6 trống = tháng hiện tại. */
function thangXem_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SH_BANGCONG);
  var now = new Date();
  var m = sh ? Number(sh.getRange('C5').getValue()) : 0, y = sh ? Number(sh.getRange('C6').getValue()) : 0;
  if (!(m >= 1 && m <= 12)) m = Number(Utilities.formatDate(now, TZ, 'M'));
  if (!(y >= 2000 && y <= 2100)) y = Number(Utilities.formatDate(now, TZ, 'yyyy'));
  return { y: y, m: m };
}

function ymd_(y, m, d) { return y + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2); }
function ddmm_(s) { return s.slice(8, 10) + '/' + s.slice(5, 7); }
function soVN_(x) { return String(Math.round(x * 100) / 100).replace('.', ','); }
function coGio_(v) { return v !== '' && v !== null && v !== undefined; }

function docDanhMucDayDu_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SH_NS);
  var n = Math.max(1, sh.getLastRow() - 2);
  return sh.getRange(3, 1, n, 12).getValues().filter(function (r) { return String(r[1]).trim(); }).map(function (r) {
    return { ma: String(r[0] || '').trim(), ten: String(r[1]).trim(), phong: String(r[3] || '').trim() || '(chưa ghi phòng)',
             trangThai: String(r[4] || ''), ghiChu: String(r[5] || ''),
             ngayVao: r[6] instanceof Date ? Utilities.formatDate(r[6], TZ, 'yyyy-MM-dd') : '',
             mien: /MIỄN|không bắt buộc|tính đủ công/i.test(String(r[5] || '')) };
  });
}

function docLichLe_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SH_LE), kq = {};
  if (!sh || sh.getLastRow() < 3) return kq;
  sh.getRange(3, 1, sh.getLastRow() - 2, 3).getValues().forEach(function (r) {
    if (r[0] instanceof Date && r[1]) kq[Utilities.formatDate(r[0], TZ, 'yyyy-MM-dd')] = { loai: String(r[1]), ghiChu: String(r[2] || '') };
  });
  return kq;
}

/** Tính ký hiệu, công từng ngày cho từng người của tháng y/m. */
function tinhThang_(y, m) {
  var nd = new Date(y, m, 0).getDate();
  var homNay = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  var le = docLichLe_();
  // Ngày bắt đầu chấm bằng app (Cấu hình!B16): trước ngày này để trống — xem bảng công tổng hợp từ Timemark
  var bd0 = SpreadsheetApp.getActive().getSheetByName(SH_CAUHINH).getRange('B16').getValue();
  var batDau = bd0 instanceof Date ? Utilities.formatDate(bd0, TZ, 'yyyy-MM-dd') : '';
  var ngay = [];
  for (var d = 1; d <= nd; d++) {
    var s = ymd_(y, m, d), thu = new Date(y, m - 1, d).getDay(), l = le[s] ? le[s].loai : '';
    var w0 = thu === 0 ? 0 : (thu === 6 ? 0.5 : 1);
    var w = /bù/i.test(l) ? 1 : w0;
    ngay.push({ d: d, s: s, thu: thu, le: /lễ/i.test(l) ? le[s] : null, lamBu: /bù/i.test(l), w0: w0, w: w });
  }
  // Nhật ký của tháng
  var nk = SpreadsheetApp.getActive().getSheetByName(SH_NHATKY);
  var last = nk.getLastRow(), bg = {}, coDuLieu = {};
  if (last >= NK_DONG_DAU) {
    nk.getRange(NK_DONG_DAU, 1, last - NK_DONG_DAU + 1, 14).getValues().forEach(function (r) {
      if (!(r[1] instanceof Date) || !String(r[2]).trim()) return;
      var s = Utilities.formatDate(r[1], TZ, 'yyyy-MM-dd');
      if (s.slice(0, 7) !== ymd_(y, m, 1).slice(0, 7)) return;
      var k = chuan_(r[2]);
      bg[k + '|' + s] = { vao: coGio_(r[4]) ? dinhDangGio_(r[4]) : '', ra: coGio_(r[5]) ? dinhDangGio_(r[5]) : '',
                          tt: String(r[7] || ''), L: r[11], M: String(r[12] || ''), N: r[13] };
      coDuLieu[k] = true;
    });
  }
  var ds = docDanhMucDayDu_().filter(function (n) { return n.trangThai.indexOf('Đang làm') === 0 || coDuLieu[chuan_(n.ten)]; });
  ds.forEach(function (n) {
    var k = chuan_(n.ten);
    n.o = []; n.huong = 0; n.khong = 0; n.muon = 0; n.som = 0;
    var ds_ = { kl: [], p: [], hoi: [], thieu: [], cn: [], ct: [] };
    ngay.forEach(function (x) {
      var o = { kh: '', nen: '', note: '', gio: '' }, r = bg[k + '|' + x.s];
      if ((n.ngayVao && x.s < n.ngayVao) || (batDau && x.s < batDau)) { if (x.w === 0) o.nen = MAU.CN; n.o.push(o); return; }
      if (r) o.gio = r.vao || r.ra ? (r.vao + '\n' + r.ra) : '';
      if (r && !n.mien) {
        if (/Đi muộn/.test(r.tt) && !/đã duyệt/.test(r.tt)) n.muon++;
        if (/Về sớm/.test(r.tt) && !/đã duyệt/.test(r.tt)) n.som++;
      }
      if (x.le) {
        if (x.w0 > 0) { o.kh = 'L'; o.nen = MAU.L; n.huong += x.w0; o.note = 'Nghỉ lễ — có lương' + (x.le.ghiChu ? ': ' + x.le.ghiChu : ''); }
      } else if (x.w === 0) {
        o.nen = MAU.CN;
        if (r && (r.vao || r.ra)) { o.note = 'Có chấm công Chủ nhật ' + r.vao + '–' + r.ra + ' — làm thêm (OT) xét riêng'; ds_.cn.push(ddmm_(x.s)); }
      } else if (r) {
        var L = r.L === '' || r.L === null ? null : Number(r.L);
        if (r.M === 'Phép năm') {
          var p = Number(r.N) || x.w;
          if (p >= x.w) { o.kh = 'P'; n.huong += x.w; ds_.p.push(ddmm_(x.s) + (x.w < 1 ? ' (T7, 0,5)' : '')); }
          else { o.kh = '-;P ½'; n.huong += x.w; ds_.p.push(ddmm_(x.s) + ' (½ ngày)'); }
          o.nen = MAU.P; o.note = 'Phép năm — có lương, trừ quỹ phép';
        } else if (r.M === 'Nghỉ không lương' || r.M === 'Nghỉ ốm') {
          var c = Math.min(L === null ? 0 : L, x.w);
          if (c <= 0) { o.kh = 'KL'; o.nen = MAU.KL; n.khong += x.w; ds_.kl.push(ddmm_(x.s) + (x.w < 1 ? ' (T7)' : ' (cả ngày)')); }
          else { o.kh = '-;KL ½'; o.nen = MAU.NUA_KL; n.huong += c; n.khong += x.w - c; ds_.kl.push(ddmm_(x.s) + ' (½ ngày)'); }
          o.note = r.M + ' — theo đơn đã duyệt';
        } else {
          var co = !!(r.vao || r.ra), c2 = L !== null ? L : (co ? x.w : null);
          if (c2 === null && x.s >= homNay) { /* hôm nay / tương lai: chưa chốt */ }
          else if (c2 === null) { o.kh = '?'; o.nen = MAU.KEM; o.note = 'Có dòng Nhật ký nhưng chưa có giờ vào/ra — cần xác nhận'; ds_.hoi.push(ddmm_(x.s)); }
          else if (c2 >= x.w) { o.kh = x.w >= 1 ? '+' : '-'; n.huong += x.w; if (x.w < 1) o.nen = MAU.T7; }
          else if (c2 <= 0) { o.kh = 'KL'; o.nen = MAU.KL; n.khong += x.w; ds_.kl.push(ddmm_(x.s) + ' (HCNS chốt)'); }
          else { o.kh = '-;KL ½'; o.nen = MAU.NUA_KL; n.huong += c2; n.khong += x.w - c2; ds_.kl.push(ddmm_(x.s) + ' (½ ngày, HCNS chốt)'); }
          if (co && (!r.vao || !r.ra) && L === null && !r.M && x.s < homNay && !n.mien) {
            o.nen = MAU.KEM; o.note = (r.vao ? 'Thiếu giờ RA' : 'Thiếu giờ VÀO') + ' — vẫn đủ công, chỉ ghi chuyên cần';
            ds_.thieu.push(ddmm_(x.s) + (r.vao ? ' (thiếu ra)' : ' (thiếu vào)'));
          }
          if (r.M === 'Công tác') { o.note = 'Đi công tác theo đơn đã duyệt'; ds_.ct.push(ddmm_(x.s)); }
          else if (r.M && !o.note) o.note = r.M + ' (đơn đã duyệt)';
          if (x.lamBu) o.note = (o.note ? o.note + ' · ' : '') + 'Ngày làm bù — làm cả ngày';
        }
      } else if (n.mien && x.s <= homNay) {
        o.kh = x.w >= 1 ? '+' : '-'; n.huong += x.w; if (x.w < 1) o.nen = MAU.T7;
      } else if (x.s < homNay && n.trangThai.indexOf('Đang làm') === 0) {
        o.kh = '?'; o.nen = MAU.KEM; o.note = 'Không có dữ liệu chấm công và không có đơn — HCNS/BGĐ xác nhận trước khi tính lương (đang CHƯA tính công)';
        ds_.hoi.push(ddmm_(x.s));
      } else if (x.w < 1) o.nen = MAU.T7;
      n.o.push(o);
    });
    var gc = [];
    if (batDau && ymd_(y, m, 1) < batDau && batDau <= ymd_(y, m, nd)) gc.push('Trước ' + ddmm_(batDau) + ' chấm bằng Timemark — công các ngày đó xem bảng công tổng hợp.');
    if (n.mien) gc.push('Miễn chấm công / quy chế riêng — tính đủ công các ngày làm việc.');
    else if (n.ghiChu) gc.push(n.ghiChu + '.');
    if (ds_.kl.length) gc.push('KHÔNG HƯỞNG LƯƠNG ' + soVN_(n.khong) + ' công: ' + ds_.kl.join(', ') + '.');
    if (ds_.p.length) gc.push('PHÉP NĂM (có lương): ' + ds_.p.join(', ') + '.');
    if (ds_.ct.length) gc.push('Công tác: ' + ds_.ct.join(', ') + '.');
    if (ds_.hoi.length) gc.push('⚠ CHƯA CÓ DỮ LIỆU ' + ds_.hoi.length + ' ngày: ' + ds_.hoi.join(', ') + ' — cần xác nhận, đang chưa tính công.');
    if (ds_.thieu.length) gc.push('Thiếu giờ chấm: ' + ds_.thieu.join(', ') + ' — vẫn đủ công.');
    if (ds_.cn.length) gc.push('Có chấm công Chủ nhật: ' + ds_.cn.join(', ') + ' — OT xét riêng.');
    if (!/KHÔNG HƯỞNG|CHƯA CÓ|PHÉP|Thiếu|Công tác|Chủ nhật/.test(gc.join(' ')) && !n.mien) gc.push('ĐỦ CÔNG CÁC NGÀY ĐÃ QUA.');
    n.gc = gc.join(' ');
  });
  return { y: y, m: m, nd: nd, ngay: ngay, ds: ds };
}

/** Dựng lại sheet "Bảng chấm công tháng" + "Chi tiết theo ngày" cho tháng đang chọn. */
function capNhatBangCong() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(SH_BANGCONG) || ss.insertSheet(SH_BANGCONG);
  var nhapM = sh.getRange('C5').getValue(), nhapY = sh.getRange('C6').getValue();
  var t = thangXem_(), kq = tinhThang_(t.y, t.m), nd = kq.nd;
  var cty = ss.getSheetByName(SH_CAUHINH).getRange('B14:B15').getValues();
  var tenCty = String(cty[0][0] || 'CÔNG TY'), diaChi = String(cty[1][0] || '');
  var COT_NGAY = 4, cT = COT_NGAY + nd, nCot = cT + 4; // cột tổng: cT..cT+3, ghi chú cT+4

  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).breakApart();
  sh.setFrozenColumns(0); sh.setFrozenRows(0);
  sh.clear(); sh.clearNotes(); sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations();
  if (sh.getMaxColumns() < nCot + 1) sh.insertColumnsAfter(sh.getMaxColumns(), nCot + 1 - sh.getMaxColumns());
  sh.setHiddenGridlines(true);
  var all = sh.getRange(1, 1, sh.getMaxRows(), nCot);
  all.setFontFamily(F_BANG).setFontSize(10).setVerticalAlignment('middle');

  sh.getRange('A1').setValue(tenCty).setFontSize(12).setFontWeight('bold');
  sh.getRange('A2').setValue(diaChi).setFontStyle('italic');
  sh.getRange(3, 1, 1, nCot).merge().setValue('BẢNG CHẤM CÔNG').setFontSize(16).setFontWeight('bold').setHorizontalAlignment('center');
  sh.getRange(4, 1, 1, nCot).merge().setValue('Tháng ' + t.m + ' năm ' + t.y).setFontSize(12).setFontWeight('bold').setHorizontalAlignment('center');
  // Ô chọn tháng / năm
  sh.getRange('B5:B6').setValues([['Tháng:'], ['Năm:']]).setHorizontalAlignment('right').setFontWeight('bold');
  sh.getRange('C5:C6').setValues([[nhapM], [nhapY]]).setBackground(MAU.NHAP).setHorizontalAlignment('center')
    .setBorder(true, true, true, true, true, true);
  sh.getRange('C5').setDataValidation(SpreadsheetApp.newDataValidation().requireNumberBetween(1, 12).setAllowInvalid(false)
    .setHelpText('Gõ 1–12 để xem tháng khác. Để TRỐNG = tháng hiện tại (sang tháng mới tự nhảy).').build());
  sh.getRange('C6').setDataValidation(SpreadsheetApp.newDataValidation().requireNumberBetween(2020, 2100).setAllowInvalid(false)
    .setHelpText('Gõ năm (vd 2026). Để TRỐNG = năm hiện tại.').build());
  sh.getRange(5, 4, 2, 20).merge().setValue('← Để TRỐNG = tự lấy tháng hiện tại. Gõ số để xem tháng cũ; xoá đi để về tháng hiện tại. ' +
    'Bảng tự tính lại khi đổi tháng và mỗi giờ (menu Chấm công ▸ Cập nhật để tính ngay). Không gõ tay vào bảng bên dưới.')
    .setFontStyle('italic').setFontColor('#555555').setWrap(true).setFontSize(9);

  // Tiêu đề cột (dòng 7–8)
  var h7 = ['STT', 'Mã nhân viên', 'Tên nhân viên', 'Ngày công trong kỳ'];
  sh.getRange(7, 1, 1, 4).setValues([h7]);
  var so = []; for (var d = 1; d <= nd; d++) so.push(d);
  sh.getRange(8, COT_NGAY, 1, nd).setValues([so]);
  sh.getRange(7, cT, 1, 5).setValues([['Số công hưởng 100% lương', 'Số công không hưởng 100% lương', 'Đi muộn (buổi)', 'Về sớm (buổi)', 'Ghi chú']]);
  [1, 2, 3, cT, cT + 1, cT + 2, cT + 3, cT + 4].forEach(function (c) { sh.getRange(7, c, 2, 1).merge(); });
  sh.getRange(7, COT_NGAY, 1, nd).merge();
  sh.getRange(7, 1, 2, nCot).setFontSize(9).setFontWeight('bold').setBackground(MAU.TIEUDE)
    .setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);

  // Thân bảng: nhóm theo Phòng
  var thuTu = [], nhom = {};
  kq.ds.forEach(function (n) { if (!nhom[n.phong]) { nhom[n.phong] = []; thuTu.push(n.phong); } nhom[n.phong].push(n); });
  var V = [], NEN = [], CHU = [], DAM = [], NOTE = [], kieu = [], dongCong = [], stt = 0, r0 = 9;
  thuTu.forEach(function (p) {
    var hang = new Array(nCot).fill(''); hang[0] = 'Đơn vị: ' + tenDonVi_(p);
    V.push(hang); NEN.push(new Array(nCot).fill(MAU.NHOM)); CHU.push(new Array(nCot).fill(MAU.NHOM_CHU)); DAM.push(new Array(nCot).fill('bold'));
    NOTE.push(new Array(nCot).fill('')); kieu.push('nhom');
    var dau = r0 + V.length;
    nhom[p].forEach(function (n) {
      stt++;
      var v = [stt, n.ma || '(chưa cấp)', n.ten], nen = [null, null, null], chu = ['#000000', '#000000', '#000000'], dam = ['normal', 'normal', 'normal'], no = ['', '', ''];
      n.o.forEach(function (o, i) {
        v.push(o.kh); nen.push(o.nen || (kq.ngay[i].w === 0 ? MAU.CN : null));
        chu.push(o.kh === 'KL' ? MAU.KL_CHU : '#000000'); dam.push(o.kh === 'KL' ? 'bold' : 'normal'); no.push(o.note);
      });
      v.push(n.huong, n.khong || '', n.muon || '', n.som || '', n.gc);
      for (var j = 0; j < 5; j++) { nen.push(null); chu.push('#000000'); dam.push('normal'); no.push(''); }
      V.push(v); NEN.push(nen); CHU.push(chu); DAM.push(dam); NOTE.push(no); kieu.push('ns');
    });
    var cuoi = r0 + V.length - 1;
    var cn = new Array(nCot).fill(''); cn[0] = 'Cộng nhóm: ' + tenDonVi_(p);
    for (var j = 0; j < 4; j++) {
      var col = colChu_(cT + j);
      cn[cT - 1 + j] = '=SUM(' + col + dau + ':' + col + cuoi + ')';
    }
    V.push(cn); NEN.push(new Array(nCot).fill(MAU.CONGNHOM)); CHU.push(new Array(nCot).fill('#000000')); DAM.push(new Array(nCot).fill('bold'));
    NOTE.push(new Array(nCot).fill('')); kieu.push('cong'); dongCong.push(r0 + V.length - 1);
  });
  var tc = new Array(nCot).fill(''); tc[0] = 'Tổng cộng';
  for (var j2 = 0; j2 < 4; j2++) {
    var c2 = colChu_(cT + j2);
    tc[cT - 1 + j2] = dongCong.length ? '=' + dongCong.map(function (r) { return c2 + r; }).join('+') : 0;
  }
  V.push(tc); NEN.push(new Array(nCot).fill(MAU.TIEUDE)); CHU.push(new Array(nCot).fill('#000000')); DAM.push(new Array(nCot).fill('bold'));
  NOTE.push(new Array(nCot).fill('')); kieu.push('tong');

  var vung = sh.getRange(r0, 1, V.length, nCot);
  vung.setValues(V).setBackgrounds(NEN).setFontColors(CHU).setFontWeights(DAM).setNotes(NOTE)
    .setHorizontalAlignment('center').setVerticalAlignment('middle');
  sh.getRange(7, 1, V.length + 2, nCot).setBorder(true, true, true, true, true, true, '#808080', SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange(r0, 3, V.length, 1).setHorizontalAlignment('left');
  sh.getRange(r0, cT + 4, V.length, 1).setHorizontalAlignment('left').setWrap(true);
  kieu.forEach(function (k, i) {
    var r = r0 + i;
    if (k !== 'ns') sh.getRange(r, 1, 1, 3).merge().setHorizontalAlignment('left');
    if (k === 'tong') sh.getRange(r, 1, 1, nCot).setFontSize(11);
  });
  // Chữ ký
  var rk = r0 + V.length + 2, hn = new Date();
  sh.getRange(rk, Math.max(5, cT - 12)).setValue('Ngày ' + Utilities.formatDate(hn, TZ, 'dd') + ' tháng ' + Utilities.formatDate(hn, TZ, 'MM') +
    ' năm ' + Utilities.formatDate(hn, TZ, 'yyyy')).setFontStyle('italic').setFontSize(11);
  sh.getRange(rk + 1, 1).setValue('Người chấm công').setFontWeight('bold').setFontSize(11);
  sh.getRange(rk + 2, 1).setValue('(Ký, họ tên)').setFontStyle('italic');

  // Độ rộng cột, dòng
  sh.setColumnWidth(1, 45); sh.setColumnWidth(2, 90); sh.setColumnWidth(3, 170);
  sh.setColumnWidths(COT_NGAY, nd, 44);
  sh.setColumnWidth(cT, 90); sh.setColumnWidth(cT + 1, 96); sh.setColumnWidth(cT + 2, 72); sh.setColumnWidth(cT + 3, 72); sh.setColumnWidth(cT + 4, 480);
  sh.setRowHeight(7, 64); sh.setFrozenRows(8);

  ghiChiTiet_(kq);
  return 'Đã cập nhật bảng công tháng ' + t.m + '/' + t.y + ' — ' + kq.ds.length + ' nhân sự.';
}

function colChu_(c) { var s = ''; while (c > 0) { var r = (c - 1) % 26; s = String.fromCharCode(65 + r) + s; c = Math.floor((c - 1) / 26); } return s; }

/** Sheet "Chi tiết theo ngày": giờ Vào / Ra từng ngày (hoặc ký hiệu nếu không có giờ). */
function ghiChiTiet_(kq) {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(SH_CHITIET) || ss.insertSheet(SH_CHITIET);
  var nd = kq.nd, nCot = 3 + nd, THU = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).breakApart();
  sh.setFrozenColumns(0); sh.setFrozenRows(0);
  sh.clear(); sh.clearNotes();
  if (sh.getMaxColumns() < nCot) sh.insertColumnsAfter(sh.getMaxColumns(), nCot - sh.getMaxColumns());
  sh.getRange(1, 1, sh.getMaxRows(), nCot).setFontFamily(F_BANG).setFontSize(9).setVerticalAlignment('middle');
  sh.getRange(1, 1, 1, nCot).merge().setValue('CHI TIẾT CHẤM CÔNG THEO NGÀY - THÁNG ' + ('0' + kq.m).slice(-2) + '/' + kq.y +
    ' (giờ Vào / giờ Ra theo sổ "Nhật ký chấm công")').setFontWeight('bold').setFontSize(12);
  var r2 = ['', '', ''], r3 = ['STT', 'Họ và tên', 'Phòng'];
  kq.ngay.forEach(function (x) { r2.push(x.lamBu ? 'Bù' : THU[x.thu]); r3.push(x.d); });
  var V = [r2, r3], NEN = [new Array(nCot).fill(MAU.TIEUDE), new Array(nCot).fill(MAU.TIEUDE)];
  kq.ds.forEach(function (n, i) {
    var v = [i + 1, n.ten, n.phong], nen = [null, null, null];
    n.o.forEach(function (o, j) { v.push(o.gio || o.kh); nen.push(o.nen || (kq.ngay[j].w === 0 ? MAU.CN : null)); });
    V.push(v); NEN.push(nen);
  });
  sh.getRange(2, 1, V.length, nCot).setValues(V).setBackgrounds(NEN).setHorizontalAlignment('center').setWrap(true)
    .setBorder(true, true, true, true, true, true, '#808080', SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange(2, 1, 2, nCot).setFontWeight('bold');
  sh.getRange(4, 2, Math.max(1, kq.ds.length), 2).setHorizontalAlignment('left');
  sh.getRange(V.length + 3, 1).setValue('Ô nền KEM = ngày tính đủ công dù thiếu giờ, hoặc chưa có dữ liệu (?) · nền ĐỎ = nghỉ không lương · ' +
    'nền XANH LÁ = phép năm · nền XANH NHẠT = nghỉ lễ · nền XÁM = Chủ nhật.').setFontStyle('italic');
  sh.setColumnWidth(1, 36); sh.setColumnWidth(2, 150); sh.setColumnWidth(3, 80); sh.setColumnWidths(4, nd, 46);
  sh.setFrozenRows(3);
}

/** Tách bảng công tháng đang xem ra file riêng (chỉ giá trị) trong thư mục "Bảng tính lương" cạnh file này. */
function xuatFileBangCong() {
  capNhatBangCong();
  var ss = SpreadsheetApp.getActive(), t = thangXem_();
  var ten = 'Bang_cham_cong_' + TEN_FILE_XUAT + '_thang_' + ('0' + t.m).slice(-2) + '_' + t.y;
  var moi = SpreadsheetApp.create(ten);
  [SH_BANGCONG, SH_CHITIET, SH_KYHIEU].forEach(function (n) {
    var g = ss.getSheetByName(n); if (!g) return;
    g.copyTo(moi).setName(n === SH_BANGCONG ? 'Bang cham cong T' + t.m + '-' + t.y : n);
  });
  moi.deleteSheet(moi.getSheets()[0]);
  var bc = moi.getSheets()[0];
  bc.getRange('B5:C6').clearContent().clearDataValidations().setBackground(null).setBorder(false, false, false, false, false, false);
  bc.getRange(5, 4).clearContent();
  var cha = DriveApp.getFileById(ss.getId()).getParents().next();
  var it = cha.getFoldersByName('Bảng tính lương'), tm = it.hasNext() ? it.next() : cha.createFolder('Bảng tính lương');
  DriveApp.getFileById(moi.getId()).moveTo(tm);
  var url = moi.getUrl();
  try { SpreadsheetApp.getUi().alert('Đã xuất ' + ten + '\nThư mục: Bảng tính lương\n' + url + '\n\nTải về Excel: Tệp ▸ Tải xuống ▸ Microsoft Excel (.xlsx).'); } catch (e) {}
  return url;
}

/** Danh mục NS: cấp mã NSxxxx cho mọi dòng có họ tên mà chưa có mã. */
function capMaNVThieu() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SH_NS), last = sh.getLastRow();
  if (last < 3) return 0;
  var v = sh.getRange(3, 1, last - 2, 5).getValues(), max = maNVLonNhat_(v), dem = 0;
  v.forEach(function (r, i) {
    if (String(r[1]).trim() && !String(r[0]).trim() && String(r[4]).indexOf('Nghỉ') !== 0) { max++; sh.getRange(i + 3, 1).setValue(dinhMa_(max)); dem++; }
  });
  return dem;
}
function maNVLonNhat_(v) {
  var max = 0;
  var re = new RegExp('^' + MA_NV.tienTo + '(\\d{' + MA_NV.soChuSo + '})$');
  v.forEach(function (r) { var m = re.exec(String(r[0]).trim()); if (m) max = Math.max(max, Number(m[1])); });
  return max;
}
function dinhMa_(n) { return MA_NV.tienTo + ('0000000000' + n).slice(-MA_NV.soChuSo); }

/** onEdit ở Danh mục NS: tự cấp mã NV; trùng họ tên → tự thêm mã NV vào sau tên để phân biệt. */
function suaDanhMucNS_(e) {
  var sh = e.range.getSheet(), r1 = e.range.getRow(), r2 = e.range.getLastRow();
  if (r2 < 3) return;
  var c1 = e.range.getColumn(), c2 = e.range.getLastColumn();
  if (c1 > 2 || c2 < 1) return;
  var last = sh.getLastRow(), v = sh.getRange(3, 1, Math.max(1, last - 2), 2).getValues();
  var max = maNVLonNhat_(v), tb = [];
  for (var r = Math.max(3, r1); r <= r2; r++) {
    var i = r - 3, ten = String(v[i][1]).trim();
    if (!ten) continue;
    if (!String(v[i][0]).trim()) { max++; v[i][0] = dinhMa_(max); sh.getRange(r, 1).setValue(v[i][0]); tb.push('Cấp mã ' + v[i][0] + ' cho ' + ten); }
    if (c1 <= 2 && c2 >= 2) {
      var trung = v.some(function (x, j) { return j !== i && chuan_(x[1]) === chuan_(ten); });
      if (trung && ten.indexOf('(' + v[i][0] + ')') < 0) {
        var moi = ten + ' (' + v[i][0] + ')';
        sh.getRange(r, 2).setValue(moi); v[i][1] = moi;
        tb.push('Trùng họ tên "' + ten + '" — đã đổi thành "' + moi + '" để phân biệt trên app và bảng công');
      }
    }
  }
  if (tb.length) SpreadsheetApp.getActive().toast(tb.join('\n'), 'Danh mục NS', 8);
}
