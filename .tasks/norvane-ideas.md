Next: Claude review nhánh; chủ sở hữu duyệt tuning ngân hàng, power và giá trị mặc định roam.
Status: Reviewing
Goal: Xây dựng năm tính năng Norvane theo thứ tự, giữ save v4 và kết quả cũ.
Agent: Codex
Executor: Codex

## M1: Chỉ số sức mạnh
Summary: ad58398, b88d339; công thức thuần và ảnh 360 px, pin giữ nguyên.
- [done] Công thức thuần và hiển thị nhân vật, đội, bản đồ, boss. <!-- Executors: Codex -->
## M2: Hàng đợi boss
Summary: f8de8c9, 45e9f79; danh sách lưu, bỏ qua boss bị chặn, giữ luật thua trận.
- [done] Hàng đợi và danh sách lưu, dùng luật săn boss hiện có.
## M3: Bộ trang bị và đội lưu
Summary: d656063; xác minh đúng món, cảnh báo thiếu, MoveConfirm có kiểm thử Cancel.
- [done] Lưu và áp dụng bằng lệnh hiện có, cảnh báo MoveConfirm.
## M4: Khu vực và đi tuần
Summary: 73eae3c, 45e9f79; replay nguyên khối/chia nhỏ bằng nhau, ảnh 360 px.
- [done] Bộ lọc khu vực và chuyển bản đồ xác định.
## M5: Ngoại tuyến
Summary: ff19896; ngân hàng tắt chờ duyệt, tóm tắt quay lại có đủ đội và chi tiết vật phẩm.
- [done] Tóm tắt quay lại và ngân hàng sau cờ tuning chưa duyệt.
## M6: Kiểm tra
Summary: Typecheck sạch; 313 tệp / 3.331 kiểm thử đạt, 40 bỏ qua, pin giữ nguyên. Web 360 px đã xem, cổng 8123 đã dừng; benchmark 160 đạt / 1 lỗi thời gian, main và nhánh cùng 1.426 ms trong lần đo xen kẽ; ngưỡng 1.200 ms giữ nguyên.
- [done] Typecheck, toàn bộ tests, bench, web 360 px và báo cáo.
