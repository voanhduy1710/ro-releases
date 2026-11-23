Next: Triển khai status resistance, lifecycle và ailments theo reference.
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
