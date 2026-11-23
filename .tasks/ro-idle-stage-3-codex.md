Next: Sửa H1/H2, các mục medium và low có thể xử lý; chạy component tests và web export.
Status: Fixing review
Goal: Hoàn thiện phần stage 3 có thể chạy và kiểm chứng tại máy này, không build Android hoặc xuất bản.
Spec: docs/superpowers/plans/2026-11-20-stage-3-first-playable.md
Agent: Codex
Executor: Codex

## Decisions
- 2026-11-23 00:00: Chủ dự án chọn Look A cho Fight, Look B cho danh sách, HP xanh; tên bản đồ kèm mã; màu tóc đợi stage 6.
- 2026-11-23 00:00: Không push, merge, xuất bản hoặc build Android; ghi rõ bước cần SDK, token và điện thoại.

## M1: Màn hình và tạo nhân vật [done]
Summary: 68f6842, 9c28121, a54ce5e; màn hình và đổi nghề đã xây, các gates của từng task đạt.
- [done] Task 8b: Character, trang bị, kỹ năng và quy tắc; typecheck và 1.113 tests đạt. <!-- Executors: Codex -->
- [done] Task 8c: Storage, Map picker và More; typecheck và 1.113 tests đạt. <!-- Executors: Codex -->
- [done] Task 9: Tạo nhân vật, sáu nghề đầu và trang bị mặc định theo reference; typecheck và 1.113 tests đạt. <!-- Executors: Codex -->

## M2: Lưu và cập nhật
- [done] Task 10: Lưu cục bộ, tự lưu, xuất/nhập/hoàn tác; typecheck và 1.114 tests đạt. <!-- Executors: Codex -->
- [partial] Task 11: Updater và scripts đã xây, typecheck và 1.149 tests đạt; kiểm chứng thật cần token/SDK/điện thoại. <!-- Executors: Codex -->
- [partial] Task 12: Android, phát hành và cài trên điện thoại bị bỏ qua theo yêu cầu.

## M3: Sửa review 2210f5e
- [doing] H1: Quy tắc mặc định cho nhân vật mới và sustained-run regression. <!-- Executors: Codex -->
- [todo] H2: Bảo toàn HP/SP/status khi rời combat. <!-- Executors: Codex -->
- [todo] M1–M5: Release, logs, rendered tests, redirect và Look B. <!-- Executors: Codex -->
- [todo] L1–L10: Sửa mục phù hợp và ghi lý do các mục hoãn. <!-- Executors: Codex -->
- [todo] Typecheck, toàn bộ tests và static web export. <!-- Executors: Codex -->

## Evidence
- Báo cáo bàn giao: docs/superpowers/plans/2026-11-23-stage-3-continuation-results.md; source HEAD a130082. Web export minified khoảng 7 phút và unminified khoảng 5 phút không tạo được bundle nên đã dừng, không khẳng định browser smoke cuối đạt.
- Kiểm chứng tích hợp: pnpm typecheck và 1.152 tests / 111 files đạt. Sửa RED→GREEN cho tuyến tạo nhân vật, hàng đợi cache Windows và undo làm mất tiến độ chưa autosave; quét bản diff không có lỗi whitespace.
- Commits bổ sung: 2d21a5d (local save), eed1d95 (updater/release tools). Kiểm chứng Android và tải thật vẫn chưa chạy.
- Task 11: 35 tests mới cho updater/config/release (RED trước khi triển khai); sửa regression startup không được throttle bằng phiên trước. Không build APK, không tạo key, không publish/push.
- Workboard: Agent Ops từ chối báo cáo với đường dẫn .tasks mà yêu cầu chủ dự án chỉ định; skill hiện tại không có task-sync.mjs. Kế hoạch vẫn lưu tại main checkout theo yêu cầu; chưa đồng bộ thành công.
- Task 10: Chặn loop và màn hình trước khi load hoàn tất; tái hiện lỗi undo khi catch-up (RED), sửa và toàn bộ tests GREEN. Hermes chưa kiểm chứng vì không có SDK.
- Task 9: Giữ starter kit của code bàn giao, đối chiếu reference/conf/char_athena.conf:125; đây là mặc định của người xây dựng, chờ chủ dự án xem lại.
- Task 8c: 324 map; tên dễ đọc kèm mã trên toàn bộ UI; Look B cho danh sách. Dùng bảng tên dự phòng cho tới khi có client table; giữ bộ lọc đã bàn giao.
- 2026-11-23: Nhận bàn giao toàn bộ thay đổi stage 3 chưa commit; giữ nguyên Z_prompt_typer.md, example save file.txt, assets-out và logs của chủ dự án.
- 2026-11-23: Task 8b đã đối chiếu model với engine; pnpm typecheck và pnpm test đạt (104 files, 1.113 tests). Không có task-sync.mjs trong protocol đang cài; không khẳng định đồng bộ Workboard thành công.
- Commit gốc: 81fcc5d; khi nhận bàn giao workspace có nhiều thay đổi stage 3 chưa commit, được điều phối viên xác nhận cho phép hoàn thiện.
- Ruling: Dùng trạng thái dữ liệu thực tế 324 bản đồ, 59 không có đường từ Prontera, theo mục As built của kế hoạch.
- Ruling: Kế hoạch và thiết kế đã được phê duyệt; thực thi trực tiếp, không khởi tạo worker phụ.
