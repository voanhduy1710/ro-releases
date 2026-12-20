Next: Claude review nhánh cntt-atino/fix-deleted-character-party; chưa merge hoặc push.
Status: Reviewing
Goal: Xóa party không còn thành viên sau khi xóa/chuyển nhân vật và khi đọc save cũ; kiểm chứng UI và dữ liệu.
Agent: Claude
Executor: Codex

## M1: Sửa và kiểm chứng
- [done] Tìm nguyên nhân, thêm regression, sửa lifecycle và normalize save v4; commits 7f34628, 49b8ec6, 338a3ba, 22b7b8f; focused 27 tests đạt. Web xóa ExeTester/test còn wtf; load save party rỗng trả drops vào storage. <!-- Executors: Codex -->
- [done] Typecheck 7 dự án exit 0; reference suite cuối 307 tệp / 3.304 tests đạt / 40 bỏ qua, exit 0, 329,54 s. Ảnh fix-delete-party-two-deleted.png, fix-delete-party-old-save-loaded.png, fix-delete-party-empty-state.png; server đã tắt. <!-- Executors: Codex -->

## M2: Hard reset (yêu cầu bổ sung của chủ dự án)
- [done] Backup có read-back trước reset; giữ rates, settings thiết bị và session; serialize với online queue, chặn auto upload. Focused 59 tests đạt. <!-- Executors: Codex -->
- [done] Web confirmation, creation, Load Backup và empty state đạt; backupExact/displayAndSessionUnchanged=true. Commits 125d126, bfbcc38; 8 tests UI cuối đạt; typecheck/reference suite exit 0. Server 8117 đã tắt; báo cáo docs/superpowers/plans/2026-12-02-delete-empty-party-and-hard-reset-results.md. Save v4/pins giữ nguyên; chưa merge/push. <!-- Executors: Codex -->
