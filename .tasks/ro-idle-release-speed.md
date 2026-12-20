Next: Claude review nhánh cntt-atino/speed-up-release-publish và tích hợp với main hiện tại.
Status: Reviewing
Goal: Giảm thời gian chuẩn bị APK và exe xuống khoảng 20–25 phút, giữ nguyên nội dung và các kiểm tra phát hành.
Spec: docs/superpowers/plans/2026-12-02-release-speed-results.md
Agent: Codex
Executor: Codex

## Decisions
- 2026-12-03 04:33: Giữ C:/rob đã xác minh làm cache; đã xóa outputs, thư mục kiểm thử tạm và bản sao signing của workspace. Không đổi ABI: baseline đã chỉ có arm64-v8a.
- 2026-12-02: Không đụng C:/ro hoặc crinoid; kiểm tra v0.2.2 đã phát hành trước mỗi build thật; không push, tag, publish, merge hoặc đổi gameplay/save/pins.

## M1: Điều tra và triển khai [done]
Summary: Cache worktree/pnpm/Metro/Gradle, bảo toàn bytes/timestamps, sửa quadratic Metro asset maps, exact-SHA green proof, timing từng bước, kiểm tra version/icon và cleanup Windows. Code đo cuối 00336bc; báo cáo commit 4d20eca.
- [done] pnpm install thành công 27,2s; Metro 200 PNG 19,642s -> 0,334s giữ mọi metadata/hash; 8.352 generated files cùng bytes và mtime; copier 56,242s -> 23,857s. <!-- Executors: Codex -->
- [done] Sửa cache public Expo config và native EOL; Expo 58 mặc định clean nên cache hit phải truyền --no-clean; robocopy dùng path thường vì extended prefix gây ERROR 53. 70 focused tests xanh; xóa worktree diagnostic thật thành công. <!-- Executors: Codex -->

## M2: Đo và kiểm tra artifact [done]
Summary: Hai lượt cùng code 00336bc/version 0.2.1, không publish và không bypass suite; cold 1195,493s (19m55s), warm 1100,650s (18m21s). Cold là worktree mới, giữ cache/toolchain toàn máy. Audit riêng 49,936s/50,361s; cold bắt đầu tới xong kiểm tra thủ công và bắt đầu warm là 21m16s. Không đo upload.
- [done] Cả hai lượt typecheck 7 projects xanh; 3.333 reference tests passed / 40 skipped, maxWorkers=4. Gradle 560,941s/339,501s; Android Metro 146,546s/19,493s; warm 586/611 tasks up-to-date, scaffold không bị xóa. <!-- Executors: Codex -->
- [done] Cả hai audit 8.871 APK/desktop/Gradle-state entries không có signing secret/private token; 8.352 art files và 7.766 installer payload files cùng path/bytes; signature, version, icon, feed hash xanh. Web hiển thị 0.2.1, Debug ẩn, /debug/loop chuyển More; icon Poring đúng. Không cài app hoặc đổi save của owner. <!-- Executors: Codex -->
- [done] Xóa C:/robc và C:/rbd diagnostic, release outputs, extracted installers và 3 signing copies của workspace; giữ C:/rob node_modules/native cache, không secrets/lock. Main signing inputs và assets-out junction giữ nguyên; git diff --check xanh, working tree sạch sau 4d20eca. <!-- Executors: Codex -->

## M3: Review và tích hợp
- [todo] Claude review branch dựa trên merge-base 806b5de633132f21c3211fba8cb16cd89d3929e2; main đã tiến lên trong lúc đo. Không cần owner duyệt ABI vì không bỏ thêm ABI.

Execution: Báo cáo chi tiết và bảng timing đã commit tại docs/superpowers/plans/2026-12-02-release-speed-results.md. Skill task-plan cài sẵn không định nghĩa task-sync.mjs; không tìm thấy command/report config hoặc Workboard tool, nên không tuyên bố đã sync. Passive Orca notes đã ghi các mốc thực tế; đang bàn giao coordinator.