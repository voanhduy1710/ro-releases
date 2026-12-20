Next: Merge f97b1cf, chạy lại checks và rebuild hai ứng dụng với bản sửa NSIS.
Status: Testing
Goal: Build và phát hành APK đã ký cùng bộ cài Windows v0.2.1 lên kho công khai theo yêu cầu chủ sở hữu.
Agent: Codex
Executor: Codex

## M1: Build và kiểm tra
- [done] Dry run release.mjs 0.2.1: cây sạch, versionCode 2 -> 3, không dùng token. <!-- Executors: Codex -->
- [doing] Rebuild hai ứng dụng từ 5742480 sau merge f97b1cf: typecheck sạch, 3253 tests đạt/40 bỏ qua; đang chạy lại riêng asset-extract với RO_CLIENT_DIR để bật các bài cần client. <!-- Executors: Codex -->
- [doing] Smoke bản mới và phục hồi save gốc. Bản trước merge: save 152745 ms/một nhân vật, khởi động lại nạp fsdfsdf, thoát sạch 400 ms, phục hồi 82 tệp byte-identical; cần lặp lại sau rebuild. <!-- Executors: Codex -->
- [doing] Kiểm tra icon và sửa NSIS: bản sửa đã nâng cấp v0.2.0 -> v0.2.1 thành công, giữ nguyên 82 tệp owner; cần lặp lại icon/smoke trên build cuối. Probe Rename 261->270: thường thất bại, extended paths đạt. <!-- Executors: Codex -->

## M2: Phát hành
- [todo] Fast-forward main, push, tag v0.2.1 và tạo release đủ bốn tệp. Điều phối viên chốt gộp f97b1cf và rebuild; nếu main tiến thêm thì merge lần cuối, giữ tag đúng commit đã build.
- [todo] Dọn output lớn và C:\ro; báo cáo kiểm chứng và phần chưa thử.
