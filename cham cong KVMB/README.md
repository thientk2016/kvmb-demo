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
   ├─ Cấu hình              giờ chuẩn, bật/tắt bắt buộc ảnh, thư mục ảnh
   ├─ Danh mục NS           app đọc danh sách tên ("Đang làm việc")
   ├─ Danh mục dự án        toạ độ + bán kính 300m
   ├─ Nhật ký chấm công     app ghi: Ngày, Họ tên, Phòng, Giờ vào, Giờ ra, Địa điểm, link ảnh
   │                        tự tính: Giờ công, Trạng thái (đi muộn/về sớm/thiếu chấm — chỉ ghi chuyên cần), Công ngày (1 / 0,5 / 0)
   ├─ Bảng chấm công tháng  lưới công theo ngày + tổng công, số lần đi muộn/về sớm/thiếu chấm, phép năm
   ├─ Theo dõi phép         phép tích luỹ, đã dùng, còn lại
   ├─ Đơn từ app            HCNS chọn "Đã duyệt" → đơn TỰ ghi vào Nhật ký
   └─ App - PIN (ẩn)        PIN cá nhân, chống chấm hộ
```

Quy tắc ghi:
- Mỗi người **1 dòng/ngày**. Chấm VÀO lần 2 → giữ giờ vào đầu tiên. Chấm RA nhiều lần → lấy lần **muộn nhất**.
- Công ngày (chốt 01/10/2026, áp vào app 09/12/2026): có chấm VÀO hoặc RA = **1 công** (Thứ Bảy 0,5; Chủ nhật 0).
  Đi muộn / về sớm / quên chấm **vẫn đủ công**, chỉ ghi chuyên cần (cột Trạng thái, Bảng tháng đếm số lần).
  Chỉ trừ công khi có đơn nghỉ không lương được duyệt, hoặc HCNS ghi đè ở cột L.
- Ngoài bán kính dự án → cột Địa điểm ghi `⚠ Ngoài phạm vi dự án — gần nhất: … Xm`.
- Đơn được duyệt tự xử lý: *Quên chấm vào/tan ca* → điền giờ đề nghị; *Phép năm* → ghi ngày phép (0,5 hoặc 1);
  *Nghỉ không lương / ốm* cả ngày → công 0; *Công tác* → điền giờ hoặc đủ công; *OT* → chỉ ghi chú.

## Cài đặt (làm 1 lần, khoảng 10 phút)

File Google Sheets đã được tạo sẵn, có đủ sheet, công thức và danh sách 14 nhân sự. Còn 3 bước:

### Bước 1 — Dán mã máy chủ
1. Mở `Cham_cong_KVMB_App_2026` ▸ **Tiện ích mở rộng ▸ Apps Script**.
2. Xoá nội dung có sẵn, dán toàn bộ `apps-script/Code.gs`.
3. ⚙ **Cài đặt dự án ▸ Thuộc tính tập lệnh ▸ Thêm thuộc tính**, thêm 2 dòng:
   - `MA_KET_NOI` = mã chung, gửi nhân sự cùng link app.
   - `MA_ADMIN` = mã quản trị, **chỉ admin biết** (để thêm dự án / sửa toạ độ trên app).

   Hai mã này **không nằm trong code**, nên đẩy code lên GitHub không lộ mã.
4. ⚙ Cài đặt dự án ▸ tick "Hiển thị tệp kê khai appsscript.json" ▸ dán nội dung `apps-script/appsscript.json`.
5. Chọn hàm **`kiemTra`** ▸ **Chạy** ▸ cấp quyền (Sheets + Drive). Nhật ký thực thi phải hiện danh sách nhân sự,
   và thư mục *Ảnh chấm công app* được tạo cạnh file.

### Bước 2 — Triển khai
1. **Triển khai ▸ Tuỳ chọn triển khai mới ▸ Ứng dụng web**.
2. *Thực thi với tư cách*: **Tôi**. *Người có quyền truy cập*: **Bất kỳ ai**.
3. Copy link dạng `https://script.google.com/macros/s/…/exec`.

> "Bất kỳ ai" nghĩa là ai có link đều gọi được, nên mới cần **mã bí mật** và **PIN**. Không đăng link + mã lên chỗ công khai.

### Bước 3 — Đưa app lên điện thoại
- Bật GitHub Pages cho repo (Settings ▸ Pages) để có link `https://…github.io/kvmb-demo/cham-cong/`.
  Định vị và camera **chỉ chạy trên link https**.
- Gửi nhân sự link cài sẵn: `https://…/cham-cong/#url=<LINK_EXEC>&key=<MA_KET_NOI>`
- Trên điện thoại: mở link ▸ Chia sẻ ▸ **Thêm vào màn hình chính**.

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
- **Nơi lưu**: Drive dùng chung ▸ thư mục *Chấm công* ▸ **Ảnh chấm công app** ▸ thư mục từng tháng (`2026-12`, …).
  Tên ảnh: `2026-12-09_08h25_Họ tên_VAO.jpg` (giờ máy chủ).
- **Từ bảng**: cột O (*Ảnh vào*) và P (*Ảnh ra*) của Nhật ký chấm công là link mở thẳng ảnh của dòng đó.
- **Thông tin đối chiếu** ghi kèm từng ảnh (Drive ▸ chuột phải ảnh ▸ *Thông tin tệp* ▸ Mô tả): họ tên, giờ máy chủ,
  giờ chụp theo điện thoại, vị trí GPS và dự án, số dòng Nhật ký, loại điện thoại.
- **Chống dùng ảnh cũ**: nếu ảnh chụp lệch quá 5 phút so với lúc bấm chấm, cột Ghi chú ghi `⚠ Ảnh … chụp lệch X phút`.
- **Bảo vệ bằng chứng**: chỉ nên để admin/HCNS có quyền sửa thư mục *Ảnh chấm công app*; nhân sự không cần quyền vào thư mục này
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
