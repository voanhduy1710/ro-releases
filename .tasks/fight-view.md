Next: Claude kiểm tra nhánh cntt-atino/livelier-fight-view; không merge hoặc push.
Status: Done
Goal: Cảnh Fight sinh động hơn, chỉ hiển thị và không đổi luật hoặc save.
Spec: docs/superpowers/plans/2026-12-03-fight-view-results.md
Agent: Codex
Executor: Codex

## Decisions
- 2026-12-03 10:36: Ghi nhận phạm vi đã được chủ sở hữu duyệt trong đặc tả ngày 2026-12-03: đi/đánh, HP/SP, di chuyển map, minimap và hiệu ứng; giữ 1× pixel, reduce animations, tests tối đa 2 workers và ưu tiên thấp; không merge/push.

## M1: Hiển thị [done]
Summary: Bốn phần triển khai ở c74cc9e, 31bc754, 6aa0c08, a3bd498; sửa cuối giữ native pixel, clock và tránh dựng lại theo mỗi frame.
- [done] Đi tới mục tiêu, đánh và trở về; quái đi vào — c74cc9e, tests motion. <!-- Executors: Codex -->
- [done] Thanh HP/SP từng thành viên — 31bc754, tests scene/bars. <!-- Executors: Codex -->
- [done] Ground cuộn, minimap và extractor — 6aa0c08; 749/751 minimaps, 2 lỗi decode có fallback. <!-- Executors: Codex -->
- [done] Flash, knockback, vòng cast và reduce animations — a3bd498, 28 focused tests. <!-- Executors: Codex -->

## M2: Kiểm chứng [done]
Summary: Typecheck exit 0, reference 3400 pass/40 skip; focused checks 67 và các kiểm tra cuối 6/4/2 pass; ảnh, GIF, frame strip và đo fresh-load đã lưu. Không đổi pins.
- [done] Typecheck và reference tests với 2 workers, ưu tiên thấp; pins giữ nguyên. <!-- Executors: Codex -->
- [done] Web 360/450 px, travel/arrival/minimap/reduce animations; 56.4 → 58.8 fps, picture recording 0.241 → 0.221 ms; server 8143 và browser đã dừng. <!-- Executors: Codex -->

Evidence: docs/superpowers/plans/2026-12-03-fight-view-results.md; C:/rAthena/assets-out/fightview-*. Không có task-sync.mjs hoặc Agent Ops report command; không khẳng định đã refresh Workboard. Automatic approval review chặn xóa profile test trong assets-out; profile vẫn git-ignored, browser đã dừng.
