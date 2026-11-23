Next: Trích palette từ client theo job/style/gender/color.
Status: Implementing
Goal: Hoàn thiện phần asset độc lập của stage 6 Task 8: fallback, palette thật và viewer; không chồng lấn nhánh Claude.
Spec: docs/superpowers/plans/2026-11-23-codex-parallel-work.md
Agent: Codex
Executor: Codex

## M1: Archive và indexed sprites
- [done] Task 1: Trinity thấp nhất; +55 icons, +7 monster entries; typecheck và 1.180 tests / 118 files đạt. <!-- Executors: Codex -->
- [done] Task 2: Giữ indexes, xuất mask PNG cho player/head; typecheck và 1.182 tests / 119 files đạt. <!-- Executors: Codex -->

## M2: Dye và viewer
- [doing] Task 3: Trích palette theo job/style/gender/color. <!-- Executors: Codex -->
- [todo] Task 4: Viewer, kiểm chứng hình và tổng hợp kết quả. <!-- Executors: Codex -->

## Evidence
- Nhánh codex-parallel từ c9c0a12; đã đọc claim của Claude, không sửa thư mục đó.
- Workboard: skill đang cài không định nghĩa task-sync.mjs; lần trước Agent Ops từ chối đường dẫn .tasks bắt buộc. Không khẳng định refresh thành công.
