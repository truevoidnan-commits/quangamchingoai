# Đề xuất phục hồi nội dung truyện

Giai đoạn hiện tại bổ sung chẩn đoán chỉ đọc và xuất báo cáo JSON trong màn hình Đồng Bộ Cloud. Báo cáo nhận diện truyện theo tài khoản đang đăng nhập và Novel ID do ứng dụng mở. Nội dung truyện thật **Mẹ cùng tỷ tỷ dùng của ta hệ thống đều nói tốt** và ID ứng viên `Cf0g9WAB7D0Q` cần được đối chiếu riêng trước khi thực hiện phục hồi.

## Một luồng xử lý trong mục Cứu dữ liệu truyện

Giữ **Quét kiểm tra độ lệch → Xem chi tiết đồng bộ** làm điểm vào. Bước sau có thể thêm **Lập phương án phục hồi** ngay trong phần chi tiết. Tái sử dụng trình tải và xác thực snapshot, so sánh theo ID, quy tắc tombstone và RPC CAS hiện có. Bước lập phương án chỉ đọc và tách các quyết định theo chương.

| Tình huống | Quyết định đề xuất |
|---|---|
| A. Base hợp lệ và chỉ một bên đổi | Giữ thay đổi của bên đã sửa. CRLF/LF tương đương khi đối chiếu, giữ nguyên văn bản đã lưu nếu khác biệt chỉ ở kiểu xuống dòng. |
| B. Hai bên sửa khác nhau cùng ID | Cho xem bản Local, Cloud và bản gốc nếu có. Người dùng chọn bản cho từng ID hoặc giữ ở trạng thái chờ. |
| C. Hai bên khác nhau và thiếu base tin cậy | Cho xem hai bản với cùng quyền lựa chọn như B. Giữ nguyên bằng chứng thiếu base và mọi phiên bản. |
| D. Có chương bổ sung độc lập | Thêm nếu qua kiểm tra định danh, nội dung, thứ tự và không gặp tombstone. Giữ mọi thay đổi đang chờ. |
| E. Có dấu xóa | Chỉ tự áp dụng khi tombstone khớp bản cần xóa theo giao thức hiện tại. Nếu có sửa–xóa hoặc thiếu định danh, tạm dừng quyết định chương đó. |

Phương án phải hiển thị số chương thêm, sửa, xóa và còn chờ. Phiên bản người dùng chưa chọn vẫn nằm trong bản sao phục hồi. Khi còn chương chưa giải quyết, chỉ luồng nhận chương độc lập đã có mới được hoạt động như trước. Công bố bản đã phục hồi cần phê duyệt riêng.

## Cổng bảo toàn trước ghi

1. Chụp đầy đủ Local trong một giao dịch đọc, gồm bản ghi truyện, từng chương với ID, thứ tự, văn bản nguyên trạng, metadata, `chapterEdits` và tombstone. Kèm dirty state, điểm đồng bộ và đường dẫn bản gốc liên quan. Hạn chế dữ liệu thu thập vào một truyện và loại thông tin xác thực.
2. Tải đúng version Cloud đang công bố, kiểm tra checksum, giữ nguyên byte và metadata con trỏ, phiên bản và thời điểm. Tải base nếu khả dụng. So khớp quyền sở hữu và định danh truyện trước khi đưa vào bản sao.
3. Lưu gói phục hồi trên thiết bị và cho người dùng lưu bản ngoài trình duyệt. Gói này chứa nội dung đầy đủ nên dùng nhãn và luồng riêng với JSON chẩn đoán. Mở lại gói, kiểm tra checksum, số chương thực, khóa và cấu trúc dữ liệu, rồi diễn tập dựng lại snapshot vào bộ nhớ cô lập. Gói phải đọc được trước khi cho phép áp dụng phương án.
4. Ràng buộc xác nhận của người dùng với snapshot Local, bộ ba Cloud `content_path`, `content_updated_at`, `chapter_count`, và danh sách lựa chọn. Đọc lại Cloud và kiểm tra Local ngay trước ghi; nếu có thay đổi, lập lại phương án và yêu cầu duyệt trên dữ liệu mới.
5. Khi đã duyệt, tải tệp phiên bản mới, xác minh SHA-256 và công bố qua CAS hiện có. Nếu CAS thất bại, giữ các bản sao, dirty state và tombstone. Đọc lại và đối chiếu mới; không tái công bố phương án cũ bằng cách đổi expected revision. Nếu CAS thành công mà giao dịch Local chưa hoàn tất, giữ gói sao lưu và trạng thái chờ, sau đó xác minh con trỏ hiện hành trước khi hoàn tất Local.

## Rủi ro và tiêu chí nghiệm thu

- Chỉ nhìn timestamp, số chương hoặc độ dài có thể làm mất sửa đổi. Mọi quyết định tự động về văn bản phải có base đã xác minh hoặc hai bản tương đương.
- CAS trên Supabase và ghi IndexedDB là hai bước riêng. Kiểm tra lại phiên bản và giữ bản sao sau CAS giúp xử lý lỗi giữa chừng mà vẫn truy được dữ liệu.
- Bản sao chứa văn bản truyện. Tách khỏi JSON chẩn đoán, không đưa vào log hoặc tự truyền ra ngoài. Nếu thiết bị thiếu chỗ lưu hoặc không thể mở lại bản sao, dừng trước khi ghi.
- Kiểm thử trên fixture legacy, thiếu hoặc sai hash base, ID sinh mới, sửa cùng chương, sửa khác chương, xóa–sửa, hai thiết bị đổi Cloud khi người dùng đang xem, lỗi CAS, lỗi ghi Local sau CAS, đóng tab và mở lại. Xác nhận các truyện khác, tiến độ đọc và Tu Vi hoạt động độc lập.
