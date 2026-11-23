Next: Kiểm chứng tích hợp trên web; ghi rõ Android và phát hành bị bỏ qua.
Status: Implementing
Goal: Hoàn thiện phần stage 3 có thể chạy và kiểm chứng tại máy này, không build Android hoặc xuất bản.
Spec: docs/superpowers/plans/2026-11-20-stage-3-first-playable.md
Agent: Codex
Executor: Codex

## Decisions
- 2026-11-23 00:00: Chủ dự án chọn Look A cho Fight, Look B cho danh sách, HP xanh; tên bản đồ kèm mã; màu tóc đợi stage 6.
- 2026-11-23 00:00: Không push, merge, xuất bản hoặc build Android; ghi rõ bước cần SDK, token và điện thoại.

## M1: Màn hình và tạo nhân vật
- [done] Task 8b: Character, trang bị, kỹ năng và quy tắc; typecheck và 1.113 tests đạt. <!-- Executors: Codex -->
- [done] Task 8c: Storage, Map picker và More; typecheck và 1.113 tests đạt. <!-- Executors: Codex -->
- [done] Task 9: Tạo nhân vật, sáu nghề đầu và trang bị mặc định theo reference; typecheck và 1.113 tests đạt. <!-- Executors: Codex -->

## M2: Lưu và cập nhật
- [done] Task 10: Lưu cục bộ, tự lưu, xuất/nhập/hoàn tác; typecheck và 1.114 tests đạt. <!-- Executors: Codex -->
- [partial] Task 11: Updater và scripts đã xây, typecheck và 1.149 tests đạt; kiểm chứng thật cần token/SDK/điện thoại. <!-- Executors: Codex -->
- [partial] Task 12: Android, phát hành và cài trên điện thoại bị bỏ qua theo yêu cầu.

## Evidence
- Task 11: 35 tests mới cho updater/config/release (RED trước khi triển khai); sửa regression startup không được throttle bằng phiên trước. Không build APK, không tạo key, không publish/push.
- Workboard: Agent Ops từ chối báo cáo với đường dẫn .tasks mà yêu cầu chủ dự án chỉ định; skill hiện tại không có task-sync.mjs. Kế hoạch vẫn lưu tại main checkout theo yêu cầu; chưa đồng bộ thành công.
- Task 10: Chặn loop và màn hình trước khi load hoàn tất; tái hiện lỗi undo khi catch-up (RED), sửa và toàn bộ tests GREEN. Hermes chưa kiểm chứng vì không có SDK.
- Task 9: Giữ starter kit của code bàn giao, đối chiếu reference/conf/char_athena.conf:125; đây là mặc định của người xây dựng, chờ chủ dự án xem lại.
- Task 8c: 324 map; tên dễ đọc kèm mã trên toàn bộ UI; Look B cho danh sách. Dùng bảng tên dự phòng cho tới khi có client table; giữ bộ lọc đã bàn giao.
- 2026-11-23: Nhận bàn giao toàn bộ thay đổi stage 3 chưa commit; giữ nguyên Z_prompt_typer.md, example save file.txt, assets-out và logs của chủ dự án.
- 2026-11-23: Task 8b đã đối chiếu model với engine; pnpm typecheck và pnpm test đạt (104 files, 1.113 tests). Không có task-sync.mjs trong protocol đang cài; không khẳng định đồng bộ Workboard thành công.
- Điểm bắt đầu: 81fcc5d; git sạch; Character vẫn là placeholder; tạo nhân vật đã có commit.
- Ruling: Dùng trạng thái dữ liệu thực tế 324 bản đồ, 59 không có đường từ Prontera, theo mục As built của kế hoạch.
- Ruling: Kế hoạch và thiết kế đã được phê duyệt; thực thi trực tiếp, không khởi tạo worker phụ.
