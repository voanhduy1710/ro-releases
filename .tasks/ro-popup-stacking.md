Next: Claude review branch cntt-atino/fix-lose-fight-confirm; chưa merge/push.
Status: Reviewing
Goal: Xác nhận mở từ popup luôn hiện trên cùng trên web/exe; giữ hành vi Modal Android.
Agent: Codex
Executor: Codex

## M1: Điều tra và sửa lỗi
- [done] Chứng minh lỗi portal ẩn có trước; sửa lớp Popup và thêm regression. <!-- Executors: Codex -->
- [done] Kiểm tra map, roster, storage và delete ở 360 px; chụp popup-*.png. <!-- Executors: Codex -->
- [done] Typecheck và toàn bộ reference tests; commit nhỏ và báo reviewer. <!-- Executors: Codex -->

Summary: Fix 005d66c; typecheck exit 0; 313 files / 3333 passed / 40 skipped (exit 0); 5 popup-*.png, 360x800; port 8137 stopped. Phone/exe runtime chưa chạy. Report docs/superpowers/plans/2026-12-03-popup-stacking-results.md.
