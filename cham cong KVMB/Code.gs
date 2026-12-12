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
  if (!dong) return { ok: true, coBanGhi: false, ngay: ngayStr };
  var r = sh.getRange(dong, C.VAO, 1, 7).getDisplayValues()[0]; // E..K
  return { ok: true, coBanGhi: true, ngay: ngayStr, vao: r[0], ra: r[1], gioCong: r[2], trangThai: r[3], diaDiem: r[4], ghiChu: r[5], cong: r[6] };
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
  var sh = e.range.getSheet();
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

  var url = ScriptApp.getService().getUrl();
  var ss = SpreadsheetApp.getActive();
  var ns = docNhanSu_(), da = docDiaDiem_();
  var thuMuc = layThuMucAnh_(docThamSo_().thuMucAnh);
  var dong = ['', '========== CÀI ĐẶT CHẤM CÔNG KVMB =========='];
  dong.push('Nhân sự đang làm: ' + ns.length + ' | Dự án: ' + da.length + ' | Thư mục ảnh: ' + thuMuc.getName() + ' — ' + thuMuc.getUrl());
  if (!url || !/\/exec$/.test(url)) {
    dong.push('⚠ CHƯA TRIỂN KHAI: bấm Triển khai ▸ Tuỳ chọn triển khai mới ▸ Ứng dụng web (Tôi / Bất kỳ ai), rồi chạy lại caiDat.');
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
