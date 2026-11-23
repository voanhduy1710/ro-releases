Next: Triển khai lifecycle/ailments và nối scheduling vào fight loop.
Status: Implementing
Goal: Xây foundations stage 5 và skill jobs 2/trans theo kế hoạch, loại skip list; giữ game-core pure/deterministic.
Spec: docs/superpowers/plans/2026-11-23-codex-parallel-work.md
Agent: Codex
Executor: Codex

## M1: Foundations
- [done] S0: Existing hooks không đổi state/events/RNG; typecheck và 1.191 tests / 123 files đạt. <!-- Executors: Codex -->
- [doing] S1: Status engine, ailments, reference tests và benchmark. <!-- Executors: Codex -->
- [todo] S2: Pipeline cast/cost/checks. <!-- Executors: Codex -->
- [todo] S3: Zones, hiding, knockback, performances. <!-- Executors: Codex -->
- [todo] S4: Generic handlers, passives, coverage và lỗi handler. <!-- Executors: Codex -->

## M2: Job lines
- [todo] S5: Swordman jobs, mỗi job một file. <!-- Executors: Codex -->
- [todo] S6: Mage jobs, mỗi job một file. <!-- Executors: Codex -->
- [todo] S7: Archer jobs, mỗi job một file. <!-- Executors: Codex -->
- [todo] S8: Acolyte jobs, mỗi job một file. <!-- Executors: Codex -->
- [todo] S9: Merchant jobs, mỗi job một file. <!-- Executors: Codex -->
- [todo] S10: Thief jobs, mỗi job một file. <!-- Executors: Codex -->

## Evidence
- Claim trước implementation; nhánh codex-parallel, asset HEAD d78e817. Không sửa workspace Claude.
- Gate bắt buộc sau mỗi task: pnpm typecheck và toàn bộ pnpm test, rồi mới local commit; không push.
- Workboard vẫn từ chối đường dẫn .tasks bắt buộc; skill cài đặt không định nghĩa task-sync.mjs. Không khẳng định đồng bộ thành công.
- Asset review READY; 4 nits được điều phối yêu cầu sửa sau stage 5 batch, ghi trong claim doc.
- S1 checkpoint: statusResist pure, 14 reference cases; typecheck exit 0, 1.205 tests / 124 files (86,23 s) đạt. Lifecycle/ailments chưa hoàn tất; không đánh dấu S1 done.
- Save local vẫn v2, nhánh Claude v3; chưa sửa schema. Cần hợp đồng version chung để không tạo hai schema v3 khác nhau.
- Điều phối chốt stage 5 dùng v4 lúc integration, hiện giữ written v2 và không sửa migration v3. Helper migrate-status-fields pure/idempotent chạy sau load migrations; 12 cases, typecheck và 1.217 tests / 125 files đạt.
- Báo cáo executor lần này bị Agent Ops từ chối đường dẫn .tasks; không có task-sync.mjs trong skill cài đặt.
