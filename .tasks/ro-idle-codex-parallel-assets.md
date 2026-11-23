Next: Điều phối tích hợp khi Opus hoàn tất monster skills; Codex dừng tại đây, không push/merge.
Status: Done
Goal: Hoàn thiện phần asset độc lập của stage 6 Task 8: fallback, palette thật và viewer; không chồng lấn nhánh Claude.
Spec: docs/superpowers/plans/2026-11-23-codex-parallel-work.md
Agent: Codex
Executor: Codex

## M1: Archive và indexed sprites
- [done] Task 1: Trinity thấp nhất; +55 icons; QA loại Poring proxy của guardian, giữ đúng 65 model gaps. Typecheck và gate theo task đạt. <!-- Executors: Codex -->
- [done] Task 2: Giữ indexes, xuất mask PNG cho player/head; typecheck và 1.182 tests / 119 files đạt. <!-- Executors: Codex -->

## M2: Dye và viewer
- [done] Task 3: Sau QA mapping, 62.185 palette / 339 gaps; typecheck đạt. <!-- Executors: Codex -->
- [done] Task 4: Viewer, pixel/DOM tests, QA hình; typecheck và 1.190 tests / 122 files đạt. <!-- Executors: Codex -->

## M3: Review follow-up
- [done] Bad-size extraction gap test, reuse GRF handles/dead switch cleanup, head dye/cache/true-color fidelity, shared base palette files; full gates đạt trước một local commit. <!-- Executors: Codex -->

## Evidence
- Follow-up: pnpm typecheck exit 0; pnpm test --maxWorkers=2 exit 0, 1.518 tests / 152 files, 4 todo thuộc Opus, 221,59 s. Không đổi threshold.
- QA lại bằng asset Novice/head thật: body dye 12 và hair dye 2 hiển thị đúng; không load errors hoặc console entries. Hai sheet dùng chung một palette 1.024 byte theo SHA-256; ảnh QA ở assets-out/stage6/nit-smoke/viewer-qa.png (ignored).
- Merge risk mới: indexed.palette chuyển từ array sang đường dẫn palettes/base-<sha256>.pal, tính từ extraction root; cần regenerate khi tích hợp. Viewer vẫn nhận metadata cũ; không sửa game-core, game-data hoặc save trong follow-up này.
- Nhánh codex-parallel từ c9c0a12; đã đọc claim của Claude, không sửa thư mục đó.
- Workboard: skill đang cài không định nghĩa task-sync.mjs; lần trước Agent Ops từ chối đường dẫn .tasks bắt buộc. Không khẳng định refresh thành công.
- Lần này báo cáo executor cũng bị từ chối vì .tasks không thuộc Tasks folder mà Agent Ops đọc. Kế hoạch vẫn cập nhật ở main checkout theo chỉ dẫn.
- QA: ten recovered icons và Novice dye 12 / hair 2 đã xem trong Orca browser; 2 Guardian có spawn ở Thor dùng placeholder vì art nguồn là model, không phải sprite.
- Gate cuối exit 0: pnpm typecheck (6 projects), pnpm test (1.190 / 122 files, 81,32 s). Không sửa game-core, save version, dependency hoặc file Claude đang claim; không push/merge.
