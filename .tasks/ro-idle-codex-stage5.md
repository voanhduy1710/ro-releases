Next: Điều phối ghép Opus khi monster skills xong; Codex dừng sau asset follow-up.
Status: Done
Goal: Hoàn tất foundations và phần stage 5 thuộc Codex (Swordman/Mage), giữ game-core pure/deterministic; các line còn lại đã chuyển Opus.
Spec: docs/superpowers/plans/2026-11-23-codex-parallel-work.md
Agent: Codex
Executor: Codex

## M1: Foundations
- [done] S0: Existing hooks không đổi state/events/RNG; typecheck và 1.191 tests / 123 files đạt. <!-- Executors: Codex -->
- [done] S1: Status engine, ailments, reference tests và benchmark; 1.240 tests / 128 files đạt. <!-- Executors: Codex -->
- [done] S2: Pipeline cast/cost/checks; typecheck và 1.251 tests / 129 files đạt. <!-- Executors: Codex -->
- [done] S3: Zones, hiding, knockback, performances; typecheck và 1.282 tests / 133 files đạt. <!-- Executors: Codex -->
- [done] S4: Generic families, passive hooks, coverage checker, handler isolation; typecheck và 1.295 tests / 137 files đạt (6 todo job coverage). <!-- Executors: Codex -->

## M2: Job lines
- [done] S5: Knight/Lord Knight/Crusader/Paladin và leftovers; coverage đạt, typecheck và 1.382 tests / 143 files (5 todo). <!-- Executors: Codex -->
- [done] S6: Bốn Mage jobs và carry-over; coverage đạt, full 1.513 tests / 150 files, 4 todo. <!-- Executors: Codex -->
- [done] S6a: Skill importer/generated data/getter trên cap, điều phối đã cho phép; typecheck và 1.431 tests / 147 files đạt. Merge risk data-import và game-data types. <!-- Executors: Codex -->
- [partial] S7: Đã chuyển claim Archer jobs/carry-over sang Opus, điều phối ngày 2026-11-24; Codex không triển khai.
- [partial] S8: Toàn bộ Acolyte line/carry-over đã do Opus xây; điều phối chuyển claim ngày 2026-11-24, Codex không triển khai.
- [partial] S9: Đã chuyển claim Merchant jobs/carry-over sang Opus, điều phối ngày 2026-11-24; Codex không triển khai.
- [partial] S10: Đã chuyển claim Thief jobs/carry-over sang Opus, điều phối ngày 2026-11-24; Codex không triển khai.

## Evidence
- Đã xong asset follow-up được giao sau stage 5: typecheck và full 1.518 tests / 152 files, 4 todo, 221,59 s đạt; không triển khai Acolyte, không push/merge. Điều phối xử lý ghép Opus sau monster skills.
- Điều phối xác nhận claim stage 5 của Codex đã hoàn tất tại d3578f0; chỉ còn bốn asset nits. Không merge Opus trước khi điều phối yêu cầu.
- Claim trước implementation; nhánh codex-parallel, asset HEAD d78e817. Không sửa workspace Claude.
- Gate bắt buộc sau mỗi task: pnpm typecheck và toàn bộ pnpm test, rồi mới local commit; không push.
- Workboard vẫn từ chối đường dẫn .tasks bắt buộc; skill cài đặt không định nghĩa task-sync.mjs. Không khẳng định đồng bộ thành công.
- Asset review READY; 4 nits được điều phối yêu cầu sửa sau stage 5 batch, ghi trong claim doc.
- S1 checkpoint: statusResist pure, 14 reference cases; typecheck exit 0, 1.205 tests / 124 files (86,23 s) đạt. Lifecycle/ailments chưa hoàn tất; không đánh dấu S1 done.
- Save local vẫn v2, nhánh Claude v3; chưa sửa schema. Cần hợp đồng version chung để không tạo hai schema v3 khác nhau.
- Điều phối chốt stage 5 dùng v4 lúc integration, hiện giữ written v2 và không sửa migration v3. Helper migrate-status-fields pure/idempotent chạy sau load migrations; 12 cases, typecheck và 1.217 tests / 125 files đạt.
- Báo cáo executor lần này bị Agent Ops từ chối đường dẫn .tasks; không có task-sync.mjs trong skill cài đặt.
- S1 lifecycle: metadata immunity/fail/cure/end lists, 10 ailments, exact ticks/expiry, death flags, immutable derived caches; typecheck exit 0, 1.240 tests / 128 files (68,60 s). Benchmark 12 members x 10 statuses vs 5 monsters for 1 hour: 708,0 ms -> 1.188,6 ms, 1,68x (gate <=3x).
- S2: 11 focused pipeline regressions; typecheck exit 0, 1.251 tests / 129 files (69,81 s). Catalysts/spheres paid at cast end, reference percent costs and range correction, state/weapon/shield checks, Bragi/Suffragium/Memorize and cast DEF reduction. Defaults rentalsFree=true, waterBallNeedsWater=false from plan; save version unchanged.

- S5 checkpoint Knight: 11 kept skills, 21 reference tests; typecheck và 1.316 tests / 138 files đạt (6 todo). Lord Knight/Crusader/Paladin còn lại.

- S5 checkpoint Lord Knight: 8 skills, 17 reference tests và outside-fight status scheduling; typecheck và 1.334 tests / 140 files đạt. Benchmark cuối 2,00x; Crusader/Paladin và Swordman leftovers còn lại.

- S5 checkpoint Crusader: 12 skills riêng, 14 reference tests; typecheck và 1.348 tests / 141 files đạt. Ally rules cần ghép stage 4; Paladin/Fatal Blow/Auto Berserk còn lại.

- S5 leftovers: Fatal Blow, Auto Berserk và inherited Cure; typecheck và 1.351 tests / 142 files đạt, benchmark 1,98x. Chỉ còn Paladin để bật coverage Swordman.

- S6 Mage leftovers: 6 skills và Thunderstorm zone; 13 focused tests, paid Stone Curse refund. Typecheck và 1.395 tests / 144 files đạt, benchmark 2,10x.

- S6 Wizard: 12 kept skills, 19 reference cases và 8 save cases; typecheck và 1.422 tests / 145 files đạt (5 todo, 50,59 s). High Wizard tiếp theo; metadata trên maxLevel cần phối hợp importer với Claude.
- S6a: Regenerate game-data thành công; 9 regressions mới, getter pure theo skill_get_lv và requirement cap 13. Full gates: 1.431 tests / 147 files, 5 todo, 56,28 s; không đổi written save v2.
- S6 High Wizard: 6 skills, 18 reference regressions; typecheck và 1.449 tests / 148 files đạt (5 todo, 66,46 s). Claim Archer/Merchant/Thief đã chuyển Opus; còn Sage/Professor và bốn jobs Acolyte.
- S6 Sage: 19 skills, 35 reference cases + 5 save cases; typecheck và full 1.489 tests / 149 files đạt với maxWorkers=2, 233,43 s. Retry do perf gate 1.022 ms; retry 410 ms, status benchmark 1,85x; không đổi threshold. Professor tiếp theo, gồm conditional NoConsumeItem của Gravitation.
- S6 Professor: 7 skills, 20 tests + NPC Auto Spell và pure multi-Fire/Web regressions; Mage coverage đạt. Typecheck và full 1.513 tests / 150 files đạt, maxWorkers=2, 230,81 s; status benchmark 2,00x, 100k attacks 513 ms. Conditional NoConsumeItem của Gravitation đã sửa; written save vẫn v2.
