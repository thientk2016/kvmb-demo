# Phần mềm chấm công KVMB

![Màn hình chấm công](anh-man-hinh.png)

App chấm công trên điện thoại. Mỗi lần bấm chấm sẽ **chụp ảnh khuôn mặt, lấy định vị và lấy giờ máy chủ**,
rồi ghi thẳng vào file Google Sheets **`Cham_cong_KVMB_App_2026`** (Drive dùng chung ▸ thư mục *Chấm công*).
App này **thay Timemark**, không cần dùng song song.

## Dữ liệu chạy thế nào

```
Điện thoại (cham-cong/index.html)
   │  CHẤM VÀO / CHẤM RA  →  ảnh khuôn mặt + GPS
   │  Xin nghỉ / Sửa công →  đơn mẫu 5 dòng
   ▼
Apps Script (apps-script/Code.gs) — lấy GIỜ MÁY CHỦ, so vị trí với "Danh mục dự án", lưu ảnh vào Drive
   ▼
Google Sheets "Cham_cong_KVMB_App_2026"
   ├─ Cấu hình              giờ chuẩn (mốc ghi đi muộn/về sớm), bật/tắt bắt buộc ảnh
   ├─ Danh mục NS           app đọc danh sách tên ("Đang làm việc");
   │                        cột I, J = giờ vào/ra RIÊNG từng người (trống = theo Cấu hình), vd Trinh 08:20–17:20
   ├─ Danh mục dự án        toạ độ + bán kính 300m
   ├─ Nhật ký chấm công     app ghi: Ngày, Họ tên, Phòng, Giờ vào, Giờ ra, Địa điểm, link ảnh
   │                        tự tính: Giờ công, Trạng thái (đi muộn/về sớm, có phép/không phép), Công ngày (có chấm = 1; T7 = 0,5)
   ├─ Bảng chấm công tháng  lưới công theo ngày + tổng công, số lần đi muộn/về sớm/thiếu chấm, phép năm
   ├─ Theo dõi phép         phép tích luỹ, đã dùng, còn lại
   ├─ Đơn từ app            HCNS chọn "Đã duyệt" → đơn TỰ ghi vào Nhật ký
   │                        hoặc ADMIN duyệt ngay trên app: Cài đặt ▸ Quản trị ▸ tab "Duyệt đơn" (Duyệt / Từ chối)
   └─ App - PIN (ẩn)        PIN cá nhân, chống chấm hộ
```

Quy tắc ghi:
- Mỗi người **1 dòng/ngày**. Chấm VÀO lần 2 → giữ giờ vào đầu tiên. Chấm RA nhiều lần → lấy lần **muộn nhất**.
- **Đi muộn / về sớm KHÔNG trừ công**, có hay không xin phép (đúng luật lao động). Có chấm trong ngày = 1 công
  (Thứ Bảy 0,5). Chỉ trừ công khi xin **nghỉ không lương**. Đi muộn / về sớm chỉ ghi chuyên cần; vi phạm nhiều lần
  thì kỷ luật theo từng mức của Nội quy lao động.
- Ngoài bán kính dự án → cột Địa điểm ghi `⚠ Ngoài phạm vi dự án — gần nhất: … Xm`.
- Đơn được duyệt tự xử lý: *Quên chấm vào/tan ca* → điền giờ đề nghị; *Phép năm* → ghi ngày phép (0,5 hoặc 1);
  *Nghỉ không lương / ốm* cả ngày → công 0; *Công tác* → điền giờ hoặc đủ công; *OT* → chỉ ghi chú;
  *Xin đi muộn / Xin về sớm* (đã báo quản lý) → Trạng thái ghi "Vào muộn / Ra sớm có phép", đếm ở cột *Có xin phép* của bảng tháng, không tính vi phạm.

## Cài đặt (làm 1 lần, khoảng 5 phút)

File Google Sheets đã có sẵn sheet, công thức và danh sách nhân sự. Phần cấp quyền và triển khai phải do
**chủ tài khoản Google tự bấm**; Claude không làm thay được. Có 3 bước:

### Bước 1 — Dán mã
1. Mở `Cham_cong_KVMB_App_2026` ▸ **Tiện ích mở rộng ▸ Apps Script**.
2. Xoá nội dung có sẵn, dán toàn bộ `apps-script/Code.gs` ▸ **Lưu** (Ctrl+S).

### Bước 2 — Triển khai (cấp quyền 1 lần)
1. **Triển khai ▸ Tuỳ chọn triển khai mới** ▸ bánh răng ▸ **Ứng dụng web**.
2. *Thực thi với tư cách*: **Tôi**. *Người có quyền truy cập*: **Bất kỳ ai** ▸ **Triển khai**.
3. Google hỏi quyền ▸ chọn tài khoản ▸ *Nâng cao* ▸ *Đi tới … (không an toàn)* ▸ **Cho phép**
   (cảnh báo này hiện vì script do anh tự viết, chưa qua Google duyệt).

### Bước 3 — Chạy `caiDat`
1. Ở thanh trên cùng, chọn hàm **`caiDat`** ▸ **Chạy**.
2. Nhật ký thực thi in ra:
   - **Link gửi nhân sự** (cũng được ghi vào sheet *Cấu hình*, ô B13). Gửi qua Zalo.
   - **Mã quản trị**: chỉ anh giữ, dùng để thêm dự án / sửa toạ độ trên app.

`caiDat` tự tạo 2 mã bí mật (`MA_KET_NOI`, `MA_ADMIN`) trong *Cài đặt dự án ▸ Thuộc tính tập lệnh*.
Mã **không nằm trong code**, nên đưa code lên GitHub không lộ mã. Chạy lại `caiDat` không đổi mã cũ.

> "Bất kỳ ai" nghĩa là ai có link đều gọi được, nên mới cần **mã bí mật** và **PIN**. Không đăng link lên chỗ công khai.

Trên điện thoại: mở link ▸ Chia sẻ ▸ **Thêm vào màn hình chính**. Định vị và camera chỉ chạy trên link https (GitHub Pages).

**Sửa code về sau:** dán code mới ▸ **Triển khai ▸ Quản lý triển khai** ▸ bút chì ▸ *Phiên bản: Mới* ▸ Triển khai.
Làm vậy giữ nguyên link, nhân sự không phải cài lại.

Chưa nhập link thì app chạy **chế độ Thử nghiệm** (dữ liệu mẫu, lưu trên máy, không ghi vào Sheet).

## Dự án và toạ độ — chỉ admin
Toạ độ nằm ở sheet **Danh mục dự án**, không nằm trong code: sửa xong có hiệu lực ngay, không phải cài lại.
Chỉ admin sửa được, bằng 2 cách:
- **Trên app**: Cài đặt ▸ *Quản trị* ▸ nhập `MA_ADMIN` ▸ hiện tab **Dự án**. Chọn dự án (hoặc *Dự án mới*), rồi
  bấm **📍 Lấy vị trí tôi đang đứng** khi đứng tại công trình, hoặc dán toạ độ copy từ Google Maps. Bấm *Lưu*.
  App kiểm tra toạ độ phải nằm trong Việt Nam (bắt lỗi dán ngược) và ghi chú ai/khi nào/cách lấy vào cột Ghi chú.
- **Trên file**: sheet Danh mục dự án đã **khoá**, chỉ tài khoản admin sửa được (Dữ liệu ▸ Trang tính được bảo vệ).
  Lưu ý: người quản lý (Manager) của Drive dùng chung vẫn có thể gỡ khoá.

Hiện 3 địa điểm đang là toạ độ ước lượng và 4 dự án chưa có toạ độ: cần admin cập nhật trước khi chạy thật.

## Ảnh chấm công lưu ở đâu, đối chiếu thế nào
- **Nơi lưu**: ổ dùng chung **02_01_PHONG_HCNS ▸ 06 Du lieu lam viec ▸ Chấm công ▸ `2026` ▸ `Tháng 12`**
  (thư mục năm/tháng tự tạo khi có ảnh đầu tiên; đổi chỗ lưu thì sửa ID thư mục ở *Cấu hình*!B11).
  Tên ảnh: `2026-12-09_08h25_Họ tên_VAO.jpg` (giờ máy chủ).
- **Từ bảng**: cột O (*Ảnh vào*) và P (*Ảnh ra*) của Nhật ký chấm công là link mở thẳng ảnh của dòng đó.
- **Thông tin đối chiếu** ghi kèm từng ảnh (Drive ▸ chuột phải ảnh ▸ *Thông tin tệp* ▸ Mô tả): họ tên, giờ máy chủ,
  giờ chụp theo điện thoại, vị trí GPS và dự án, số dòng Nhật ký, loại điện thoại.
- **Chống dùng ảnh cũ**: nếu ảnh chụp lệch quá 5 phút so với lúc bấm chấm, cột Ghi chú ghi `⚠ Ảnh … chụp lệch X phút`.
- **Bảo vệ bằng chứng**: chỉ nên để admin/HCNS có quyền sửa thư mục *Chấm công*; nhân sự không cần quyền vào thư mục này
  (app lưu ảnh bằng tài khoản người triển khai Apps Script).
- Dung lượng: ảnh đã nén ~80 KB, khoảng 60 MB/tháng cho 12–15 người.

## Việc HCNS cần làm trước khi chạy thật
  Đổi Trạng thái thành "Nghỉ việc" thì người đó biến khỏi app.
- **Theo dõi phép**: nhập cột G (phép đã dùng trước khi có app) và Ngày vào làm còn trống.
- **PIN** (tuỳ chọn): Xem ▸ hiện sheet "App - PIN", điền PIN, ẩn lại.
- **Quy tắc chấm công**: sửa mục VII–VIII (ảnh Timemark, ảnh ghi chú) thành "chấm và gửi đơn qua app".

## Giới hạn cần biết
- GPS trên trình duyệt có thể bị làm giả bằng app fake-location. Ảnh khuôn mặt giúp phát hiện chấm hộ,
  nhưng không có nhận diện khuôn mặt tự động: HCNS xem ảnh khi nghi ngờ.
- Sửa `Code.gs` xong phải **Triển khai ▸ Quản lý triển khai ▸ sửa ▸ Phiên bản mới** thì mới có hiệu lực.
- Không đổi tên sheet, không chèn cột ở *Nhật ký chấm công*: app ghi theo vị trí cột.

- **Camera trong app (14/12/2026):** bấm Chấm vào/ra sẽ mở camera ngay trong trang (gọi thẳng phần cứng như Timemark; mặc định cam sau, có nút 🔄 Đổi cam, máy tự nhớ lựa chọn — 15/12/2026), không qua app Máy ảnh của điện thoại → máy có app Máy ảnh bị lỗi vẫn chụp được, và không chọn được ảnh cũ trong thư viện. Không mở được thì có nút "Dùng máy ảnh của điện thoại" (cách cũ). Lần đầu trình duyệt hỏi quyền camera → Cho phép.
- **Khung thông tin trên ảnh (16/12/2026):** ảnh chấm công tự in khung góc dưới-trái kiểu Timemark: logo KVMB, VÀO CA/TAN CA + giờ, ngày – thứ, họ tên – phòng, địa điểm (dự án gần nhất hoặc "Ngoài phạm vi"), toạ độ ±sai số, mã ảnh. Giờ trên ảnh là giờ điện thoại; giờ tính công vẫn là giờ máy chủ.

## Cập nhật 16/12/2026 — Sheet chống sai cho HCNS + bảng công tháng
- **Mã NV** (Danh mục NS cột A) theo mã MISA `NV` + 5 số. Thêm người mới ở dòng trống cuối → máy tự cấp số tiếp theo (HCNS đối chiếu MISA, sửa được). Mã sai dạng / trùng → nền đỏ, không cho lưu. Trùng họ tên → máy tự thêm mã vào sau tên, vd "Nguyễn Văn An (NV00015)", và báo ở góc màn hình.
- **Nghỉ việc: KHÔNG xoá dòng**, chỉ đổi Trạng thái. Không đổi tên người đã có dữ liệu.
- **Bảng chấm công tháng** dựng đúng mẫu MISA gửi HCNS (ký hiệu +, -, KL, KL ½, -;KL ½, P, P ½, L, ?; nhóm theo đơn vị; công hưởng / không hưởng 100% lương; đi muộn, về sớm; ghi chú tự viết). Tự hiện tháng hiện tại; xem tháng cũ: gõ tháng vào C5, năm vào C6. Tự tính lại mỗi giờ. Menu **Chấm công ▸ Xuất file bảng công tháng gửi HCNS**.
- Ngày bắt đầu dùng app ở **Cấu hình!B16** (10/12/2026): ngày trước mốc để trống, ghi chú "chấm bằng Timemark". Cho tới khi mọi người dùng hẳn app, bảng công tính lương chính thức vẫn là bảng tổng hợp cả 2 nguồn trên ổ D.
- Sheet mới: Chi tiết theo ngày, Lịch nghỉ lễ (nghỉ lễ / làm bù), Quy ước ký hiệu. Sheet "Chuyên cần tháng" (đổi tên) và "Theo dõi phép" bỏ năm/tháng ghi cứng.
- **Đơn "Quên chấm cả vào và ra"**: dòng 4 ghi đủ 2 giờ (Vào 08:30 – Ra 17:30); duyệt thì ghi cả giờ vào và giờ ra.
- Ngày định dạng dd/mm/yyyy (khu vực file: Việt Nam).
- Apps Script đã triển khai **Phiên bản 5 (16/12/2026 10:47)**, cùng link /exec cũ.
- **7 ngày gần nhất (23/12/2026):** dưới mục "Hôm nay của bạn", app hiện 7 ngày gần nhất của người đang chọn (giờ vào – ra, công, trạng thái; ngày không có bản ghi ghi "Không chấm", Chủ nhật ghi "Chủ nhật"). Máy chủ trả thêm trường `tuan` trong `?action=homNay` (hàm `bayNgay_` trong Code.gs).
