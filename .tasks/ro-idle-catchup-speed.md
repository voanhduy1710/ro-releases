Next: Coordinator/reviewer kiểm tra branch; không push hoặc merge trong task này.
Status: Done
Goal: Sửa tốc độ catch-up 8 giờ, giữ nguyên kết quả và luật; kiểm tra các low còn lại.
Agent: Codex
Executor: Codex

## Decisions
- 2026-12-01 18:58: Coordinator xác nhận failures trước chạy khi builds/workers tải máy; Part 1 không tái hiện, không làm speed-up. Ghi headroom mỏng và run 1297 ms; xác nhận low có sẵn, L13 chỉ nếu nhỏ/an toàn.
- 2026-12-01 18:52: Giữ budget 1200 ms, growth 1, cap 15, save v4 và checksum pins; chỉ commit cục bộ, không merge/push.

## M1: Tốc độ catch-up
- [partial] Bisect 3 lần mỗi mốc và CPU profile: main và hai mốc bisect đều đạt; không có bad endpoint hợp lệ, đã reset bisect. <!-- Executors: Codex -->
- [done] Không sửa tốc độ: coordinator chấp nhận không tái hiện; full main median 1135 ms, còn 65 ms headroom, một run 1297 ms. <!-- Executors: Codex -->

## M2: Low và xác nhận
- [done] L3/L6/L10/L11/L14/L7 đã có fix; L13 context theo caster commit 50a8550, regression test tái hiện trước fix (expected false, got true), 14 focused tests pass. <!-- Executors: Codex -->
- [done] Typecheck pass, 3273 tests pass / 40 skip (exit 0), final bench 161 pass / 4 skip (exit 0), 3 ảnh web 430×900; server dừng; báo cáo docs/superpowers/plans/2026-12-01-catchup-speed-review-lows.md. <!-- Executors: Codex -->

## Evidence
- pnpm install thành công; main ban đầu 49c0532; data/art dùng junction tới các file hiện có.
- Skill task-plan hiện tại không định nghĩa task-sync.mjs; tìm trong skills không thấy script. Không tuyên bố đã sync.
- Agent Ops command trong AGENT_OPS_REPORT không tồn tại (CommandNotFoundException); không có execution report thành công.
- Vitest 3 lần: 50fcd54 1103/1046/954 (median 1046); f97b1cf 1113/1034/1302 (1113); fb76b8a 1026/1090/1034 (1034); main 1207/1168/1105 (1168). Standalone main 954/916/907 (916), historical 50fcd54 955/879/888 (888).
- Cả bốn mốc standalone: JSON 66197 bytes, SHA256 c1f41afdb8e2ebdf5c58d20b682cb43aa8cf806dc5fef8ebf1292179963ac9b2, 15 measurements.
- Full pnpm bench trên main: 11 files, 161 pass / 4 skip, exit 0, 161.40 s; 8h 1297/1135/1090, median 1135 ms. Log C:/rAthena/assets-out/codex-catchup-main-bench.txt.
- CPU profile (node --cpu-prof): 4116 ms sampled in 4 catch-ups; measureAt 94.5%, replayRunOut 49.1%, takeNextAction 64.6%, structuredClone 4.6% self; profile assets-out/codex-catchup-before.cpuprofile.
- Các low đã có trong main: L3 e4867a1; L6 8a39994; L10 c122148; L11 6b1e1c5; L14 15b918f/ade8933; L7 f6eed35/c01ff08. Khi bắt đầu, L13 vẫn step.skillId; nay sửa trong 50a8550.
- Full tests sau L13: 304 files pass / 4 skip, 3273 tests pass / 40 skip, exit 0, 349.19 s. Typecheck retry sau generated art setup pass (initial thiếu asset-index.generated.ts).
- Catch-up sau L13 byte-identical (66,197 bytes, SHA-256 c1f41afd…3ac9b2; exact comparison true); standalone median 850 ms (910/838/850), không phải speed-up claim.
- Web 430×900: rules/edit/save, đổi character, Spear Mastery nói cần 49 Swordman points, storage không nested button; 3 screenshots codex-lows-{rules,rule-editor,skill-limit}.png. Console không error, 3 require-cycle warnings có sẵn; browser tab đóng, server 8107 dừng.
- Final pnpm bench 11 files, 161 pass / 4 skip, exit 0 (150.49 s). 8h 1000/1016/1016 ms, median 1016; budget 1200 giữ nguyên. Standard 100-seed drift pass; không chạy thêm R4 held-out.
- Final docs/Task list commit b8dbf0c; code fix 50a8550, initial record 5217502. Working tree sạch, không push/merge; giao reviewer qua coordinator.
