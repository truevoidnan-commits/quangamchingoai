# Server guard cho nội dung truyện

Hồ sơ này dành cho môi trường thử nghiệm và duyệt triển khai. Các script nằm ngoài thư mục migration. Bản đang thử nghiệm bảo toàn định dạng file, thuật toán Gộp, tombstone và quy tắc retry đã nghiệm thu. Client chuyển cả tạo truyện và công bố phiên bản tiếp theo sang `publish_novel_content`.

## Phạm vi bảo vệ

- RPC và RLS lấy chủ sở hữu từ `auth.uid()` qua một hàm chỉ đọc trong schema riêng. Role RPC chịu RLS, không đăng nhập và không cấp quyền kế thừa hay chuyển vai trò cho client. Postflight chỉ chấp nhận quyền quản trị mặc định PostgreSQL cấp cho `postgres` từ `supabase_admin` khi cả INHERIT và SET đều tắt. Role RPC chỉ có quyền cột cần thiết để đọc phiên bản, tạo truyện, cập nhật ba trường nội dung, xác minh đối tượng Storage và ghi nhận đường dẫn đã công bố.
- Tạo truyện dùng khóa duy nhất `(user_id,id)`. Với truyện đã tồn tại, một lệnh UPDATE đối chiếu ba trường bản cũ, chủ sở hữu và trạng thái chưa xóa. RPC trả một dòng khi thành công và mảng rỗng khi xung đột. Đường dẫn một lần công bố được ghi trong cùng giao dịch. Nếu ghi dấu thất bại, giao dịch hoàn tác cả con trỏ.
- Trigger kiểm tra trạng thái dòng cuối cùng sau các trigger BEFORE hiện có. Lệnh tạo trực tiếp, đổi khóa sở hữu hoặc sửa trường nội dung ngoài role RPC sẽ bị từ chối. Các trường tên, mô tả, ảnh bìa, ẩn và `deleted_at` vẫn theo đường cập nhật hiện tại và giới hạn chủ sở hữu.
- Policy Storage hạn chế INSERT vào bucket `novels` theo đường dẫn phiên bản và chủ sở hữu, chặn UPDATE và DELETE đối tượng, đồng thời bảo vệ chính bucket khỏi đổi hoặc xóa qua role thông thường. SELECT giữ policy hiện tại. Trigger chặn TRUNCATE dưới quyền client vì hành động này bỏ qua RLS. Trigger ở `storage.objects` bảo vệ cả bước đổi metadata do Storage ghi bằng role đặc quyền, kể cả khi URL upload đã ký đi qua lần kiểm tra RLS trước đó. File mới vẫn được thêm qua INSERT. Các cột thời gian truy cập của file hiện có vẫn cập nhật được. Nghiệm thu phải thử lại byte sau ca URL ký vì hành vi hoàn tất upload phụ thuộc phiên bản Storage đang chạy. [Mã upload đã ký của Supabase Storage](https://github.com/supabase/storage/blob/master/src/http/routes/object/uploadSignedObject.ts)
- SQL xác minh hàng metadata của đối tượng Storage, chủ sở hữu và định dạng đường dẫn. Client tải lại file để xác minh SHA-256 và dữ liệu chương. RPC không giải nén byte Storage trong cơ sở dữ liệu. Người có quyền hợp lệ với chính truyện của họ vẫn có thể gửi nội dung mới tùy ý qua giao thức.

## Thứ tự triển khai để duyệt

1. **Khóa chuyển tiếp.** Tạm dừng đồng bộ nội dung và các tác vụ đặc quyền ghi bucket `novels`. Xác nhận đường chặn thực sự phủ luồng REST, Storage, Edge Functions và URL upload đã ký. Với URL ký tồn tại trước chốt, xác minh chưa từng cấp hoặc chặn đường upload và đợi hết hạn sau lần cấp cuối. Nếu cần thu hồi khóa ký, trình phê duyệt riêng do ảnh hưởng tới các đường dẫn ký khác. Giữ đọc hoạt động khi hạ tầng cho phép. Khi chưa chứng minh được chốt chuyển tiếp có hiệu lực, dừng cutover. [Supabase Storage upload FAQ](https://supabase.com/docs/guides/storage/uploads/faq)
2. **Sao lưu và lập mốc.** Trong lúc đã khóa ghi, sao lưu dòng `novels`, xuất danh sách con trỏ, đếm chương và lưu riêng byte các đối tượng Storage cùng SHA-256. Cơ sở dữ liệu và byte Storage cần hai bản sao kiểm chứng được. Giữ bản kiểm tra cho truyện 2.190 chương và mẫu truyện đã xóa mềm, bị ẩn, còn đường dẫn cũ. Kiểm tra hồi phục vào môi trường cô lập trước khi duyệt.
3. **Rà trước triển khai.** Chạy `novel-content-guard.preflight.sql` ở chế độ chỉ đọc trên môi trường được duyệt. Đối chiếu kiểu cột, khóa duy nhất, RLS, trigger, chủ bảng, grant theo cột, role kế thừa, default ACL, tuyến API có quyền đặc biệt và các definer RPC/view. Trên Supabase hosted, trigger Storage chạy ở chế độ `origin`. Guard và postflight kiểm tra các role client và Storage không được SET `session_replication_role`. Xem thân các hàm definer có thể ghi trực tiếp hoặc đổi role/JWT claims. Xác minh bucket riêng tư, chế độ versioning native của Storage đang tắt, quyền đọc chủ sở hữu với cả file cũ và không có đường ghi trực tiếp vào backend qua credential đặc quyền. Đối chiếu con trỏ hiện hành và byte thực tế với bản sao.
4. **Nghiệm thu ở Supabase riêng.** Chạy preflight, triển khai SQL, SQL test, API test với hai tài khoản thử nghiệm, rồi chạy lại Playwright. Trước khi bật chốt thử nghiệm, tạo một truyện cũ bằng ứng dụng cũ với bộ chương biết trước, giữ ID cho bài đọc và thử ghi đè. Kiểm tra tạo, thêm, sửa, xóa chương và Gộp qua client mới. Kiểm tra lưu tên/mô tả/ảnh bìa, ẩn, xóa mềm, xuất và nhập sao lưu, và đọc đường dẫn cũ theo quyền chủ sở hữu. Đối chiếu kết quả test song song với từng tuple và byte hiện hành.
5. **Kích hoạt có thứ tự.** Khi Production được duyệt, giữ chốt chuyển tiếp, chạy file deploy để bật trigger, policy và RPC trong một giao dịch. Thử các đường ghi client cũ bằng tài khoản canary đã duyệt và xác nhận file/con trỏ nguyên vẹn. Chỉ mở ghi cho kết nối đã vượt qua các bài kiểm tra và sau khi artifact client dùng RPC được phát hành. Client cũ còn mở sẽ nhận lỗi ghi nội dung. Yêu cầu tải lại ứng dụng khi tiếp tục đồng bộ.
6. **Kiểm tra sau triển khai.** Chạy postflight và so sánh với mốc trước. Theo dõi số ca CAS rỗng, RPC lỗi, Storage từ chối, thời gian xuất bản, file staging, và truyện có con trỏ thiếu. Dùng canary xác nhận một lượt đồng bộ lại, metadata-only update, xóa mềm, đọc file cũ và ẩn truyện. Giữ nguyên bản sao và file trước cutover.

### Script nghiệm thu và rollback

Chọn DSN của Supabase dùng để thử nghiệm trước. Các dòng dưới đây chỉ dành cho môi trường cô lập. API test chỉ nhận HTTP loopback và yêu cầu opt-in, hai tài khoản dùng một lần và publishable/anon key của môi trường thử. Không đưa secret key vào client.

```powershell
psql -X $env:NOVEL_GUARD_TEST_DSN -v ON_ERROR_STOP=1 -f supabase/operations/novel-content-guard.preflight.sql
psql -X $env:NOVEL_GUARD_TEST_DSN -v guard_approved=on -f supabase/operations/novel-content-guard.deploy.sql
psql -X $env:NOVEL_GUARD_TEST_DSN -v guard_test=on -v "guard_test_user_a=$env:NOVEL_GUARD_TEST_USER_A" -v "guard_test_user_b=$env:NOVEL_GUARD_TEST_USER_B" -f supabase/operations/novel-content-guard.test.sql
psql -X $env:NOVEL_GUARD_TEST_DSN -v ON_ERROR_STOP=1 -f supabase/operations/novel-content-guard.postflight.sql
node scripts/test-novel-content-guard-api.mjs
node scripts/test-novel-sync-p0.mjs
```

API test lấy URL, key và các cặp email/mật khẩu từ `NOVEL_GUARD_TEST_URL`, `NOVEL_GUARD_TEST_ANON_KEY`, `NOVEL_GUARD_TEST_EMAIL_A`, `NOVEL_GUARD_TEST_PASSWORD_A`, `NOVEL_GUARD_TEST_EMAIL_B`, `NOVEL_GUARD_TEST_PASSWORD_B`. Bật `NOVEL_GUARD_TEST_ALLOW_WRITES=1` khi đã xác nhận endpoint và dữ liệu dùng một lần. Đặt `NOVEL_GUARD_TEST_LEGACY_ID` cho ca đọc file cũ. SQL test hoàn tác fixture metadata trong giao dịch. API test giữ fixture trong project thử nghiệm để kiểm tra byte và dấu công bố. Các ca Browser dùng Cloud giả lập để ép lỗi tải, lỗi RPC và thay đổi chương đồng thời; các ca đó không xác nhận RLS.

Nếu cần rollback sau khi bật guard, duy trì chốt chuyển tiếp, kết nối trực tiếp bằng tài khoản triển khai rồi chạy `novel-content-guard.rollback.sql` với phê duyệt riêng. Script chuyển sang role chủ RPC trong giao dịch để thu hồi EXECUTE từ authenticated và xác minh quyền đã hết. Chờ yêu cầu đang chạy kết thúc, đối chiếu con trỏ và byte với lịch sử và kiểm tra client cũ vẫn bị chặn. Có thể trả bản client biết đọc định dạng đang công bố hoặc giữ đọc có kiểm soát. Giữ trigger, RLS, bucket, lịch sử và RPC ở trạng thái khóa. Mở lại EXECUTE dưới role chủ RPC chỉ sau khi bản client tương thích đã qua nghiệm thu. Nếu nghi con trỏ thay đổi bất thường, sao lưu hiện trạng rồi khôi phục bằng công bố một **phiên bản mới** đã xác minh. Việc này cần phê duyệt dữ liệu thật riêng.

## Chi phí vận hành dự kiến

Một lượt đồng bộ truyện hiện hữu có thay đổi thường tải file đang công bố, upload bản mới và tải lại bản mới để xác minh. Nếu kích thước trước và sau đều là S, chi phí gần **1 × S upload và 2 × S download**. Tạo mới thường 1 upload và 1 download. Pull chỉ tải một bản. Quét đọc một file mỗi truyện trong phạm vi quét. Một lần sync có tối đa ba lượt CAS nên mỗi lần retry có thể thêm một file staging và hai lượt download. Lượt so khớp nội dung và lượt chỉ sửa metadata không công bố file mới.

Ví dụ giả định một truyện nén 10 MiB, 30 bản công bố và 6 bản staging thất bại trong một tháng. Storage và upload tăng **360 MiB**. Download từ các lượt ghi vào khoảng **720 MiB** nếu mỗi lượt đọc hai file. Thêm 90 lượt pull thì khoảng **900 MiB**; thêm 30 lần quét truyện đó thì khoảng **300 MiB**. Tổng download trong ví dụ khoảng **1.875 GiB**. Ở uplink 10 Mb/s và downlink 30 Mb/s, một lượt ghi 10 MiB mất khoảng **14 giây truyền byte**, cộng thời gian nén, đọc IndexedDB, xác minh, RPC và retry. Chưa đo thời gian thực hay kích thước truyện thật. Theo dõi p50/p95 kích thước file, thời gian sync và số lượt upload thật. Postflight đếm file có định dạng phiên bản chưa có dấu công bố, bao gồm staging và những bản lịch sử cũ không có dấu trước khi bật guard. Supabase tính Storage theo dung lượng theo thời gian và tách hạn mức egress cached/uncached. [Supabase Storage usage](https://supabase.com/docs/guides/platform/manage-your-usage/storage-size) · [Supabase egress usage](https://supabase.com/docs/guides/platform/manage-your-usage/egress)

## Quy trình riêng cho 60 chương

1. Giữ máy có bản đầy đủ ngoại tuyến. Xuất nội dung và metadata truyện, giữ nguyên IndexedDB, dirty flags và ledger. Sao lưu riêng file xuất của các máy và bản byte Cloud hiện tại.
2. Ở môi trường cô lập, xác minh định danh, thứ tự, nội dung và checksum của toàn bộ 2.190 chương, đặc biệt 2.131–2.190. Đối chiếu chỉnh sửa đã có ở các bên và tombstone hợp lệ. Dừng khi xuất hiện xung đột chưa thể phân giải.
3. Sau khi guard được nghiệm thu và người dùng duyệt riêng dữ liệu thật, dùng bộ chương đã kiểm chứng để công bố một phiên bản mới qua RPC. Xác minh con trỏ, số chương, checksum và nội dung từng ID, rồi thử pull và đọc lại trên cả hai thiết bị. Giữ mọi bản sao và file phiên bản.

Chưa xác nhận tình trạng 60 chương thật và chưa thực hiện khôi phục.
