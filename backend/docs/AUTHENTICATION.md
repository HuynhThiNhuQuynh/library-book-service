# Xác thực và phân quyền Book Service

Áp dụng theo LibHub_Co_che_xac_thuc.docx và public key được bàn giao ngày 20/12/2026. Giữ nguyên 34 API nghiệp vụ, schema BookDB và quy tắc quyền sở hữu tiến độ/đánh giá. Book không phát hành access token, không giữ User private key và không tạo bảng tài khoản/phiên User trong BookDB.

## Request người dùng

Client gửi Authorization: Bearer qua Gateway; Gateway chuyển tiếp JWT gốc. Book tự verify và introspect, không tin các header X-Role/X-User-Id hoặc role trong payload JWT.

| Thành phần | Giá trị kiểm tra |
| --- | --- |
| Chữ ký | RS256, public key chính thức tại src/config/user-access-public.pem |
| iss | urn:library:user-service |
| aud | library-api, chấp nhận chuỗi hoặc mảng có audience này |
| Header kid / typ | user-access-v1 / at+jwt |
| sub | Chuỗi số nguyên dương trong giới hạn INT của UserId |
| sid | UUID |
| iat / exp | Số nguyên timestamp; TTL tối đa 3600 giây; dung sai xác minh 30 giây |
| Quyền hiện tại | roles mảng chuỗi do introspection trả; không đọc decoded.role |

Book gửi POST /api/v1/internal/oauth2/introspect tới User với Content-Type application/x-www-form-urlencoded, X-Internal-Api-Key lấy từ BOOK_TO_USER_KEY và form token=<JWT>&token_type_hint=access_token. Không gửi JSON, không bọc token trong Bearer ở form. Không cache kết quả active.

HTTP 200 active=true phải có sub, sid, token_type=Bearer, iss, aud, exp, iat, roles. Book đối chiếu danh tính/phiên/claims với JWT vừa xác minh. active=false trả 401. HTTP lỗi, timeout, response hỏng/thiếu dữ liệu hoặc không khớp hợp đồng trả 503. Thiếu quyền với phiên hợp lệ trả 403. Public API hoạt động không cần introspection khi không có header dịch vụ.

Thủ thư/quản trị dùng LIBRARIAN hoặc ADMIN từ roles. READER dùng đánh giá, đọc Ebook, tiến độ và lịch sử cá nhân; UserId luôn lấy từ sub đã xác minh. VIP vẫn là hạng hội viên, không phải role: luồng Ebook lấy trạng thái/hạng/hạn VIP qua GET /api/v1/internal/users/{id}. Quyền gọi profile này phải được User cấp thêm cho BOOK_TO_USER_KEY. Cấu hình đọc thử lấy từ Admin bằng BOOK_TO_ADMIN_KEY riêng; không tự dùng khóa gọi vào Book cho lời gọi đi.

## Request liên dịch vụ

Chỉ nhận X-Internal-Api-Key. Đã bỏ xác thực bằng X-Internal-Service-Token và biến khóa chung INTERNAL_SERVICE_TOKEN/INTERNAL_API_KEY. Các chiều gọi phải có giá trị khác nhau, 32 byte ngẫu nhiên biểu diễn 64 ký tự hex.

| Biến trong Book | Bên cấp | Bên dùng | Method/path được Book cho phép |
| --- | --- | --- | --- |
| BORROW_TO_BOOK_KEY | Book | Borrow → Book | POST /books/reserve-stock; POST /books/release-stock; PATCH /books/stock; GET /books; GET /books/{id} |
| ADMIN_TO_BOOK_KEY | Book | Admin → Book | GET /internal/stats/books; GET /internal/stats/reads; alias GET /books/statistics |
| BOOK_TO_USER_KEY | User | Book → User | POST /api/v1/internal/oauth2/introspect; GET /api/v1/internal/users/{id} nếu được cấp |
| BOOK_TO_ADMIN_KEY | Admin | Book → Admin | GET /api/v1/admin/packages/FREE |

Path nhận vào Book trong bảng nằm sau /api/v1; /api là alias cùng phạm vi. GET sách công khai không bắt buộc API key; khi có gửi key, vẫn xác minh và kiểm tra phạm vi. Key Borrow không gọi thống kê; key Admin không ghi kho hoặc quản lý sách thay người dùng. Key đúng sai method/path trả 403; thiếu/sai key trả 401. JWT người dùng không thay được key cho nghiệp vụ kho nội bộ. GET stats/books vẫn nhận JWT ADMIN đã verify + introspect theo hợp đồng 34 API; stats/reads chỉ nhận ADMIN_TO_BOOK_KEY.

## Cấu hình và bàn giao

Public key chính thức đã sao chép vào repo; fingerprint SHA-256 của SPKI DER: 6be51edf239c4b66268b4cf8f78006bd2bbcdbcd72f19150baaec63d429f44e1. Đây là nhận dạng key, không xác nhận danh tính User ngoài kênh bàn giao của nhóm. Không sửa key/kid khi tích hợp nếu User chưa thống nhất chuyển khóa.

Trong .env, hai khóa do Book cấp đã được tạo riêng; không in ra log. Bàn giao riêng BORROW_TO_BOOK_KEY cho thành viên Borrow và ADMIN_TO_BOOK_KEY cho thành viên Admin qua kênh của nhóm. Không gửi toàn bộ .env. Khóa dùng chung cũ không được giữ làm fallback. Cấu hình cũ đã được sao lưu trong thư mục backend/backups bị Git bỏ qua.

Còn thiếu URL User và BOOK_TO_USER_KEY do User cấp, nên server thật sẽ báo rõ thiếu cấu hình và dừng trước khi listen. Cũng cần URL Admin/BOOK_TO_ADMIN_KEY để hoàn thành các ca đọc thử VIP. Không tạo giả các khóa gọi đi vì phía nhận phải cấp và giới hạn quyền tương ứng. Công cụ db:check/db:migrate không cần các dịch vụ xác thực, vẫn dùng cấu hình DB hiện có.

Production dùng HTTPS cho URL gọi đi, TLS 1.2+ tại hạ tầng triển khai, hạn chế cổng Book chỉ cho Gateway/service tin cậy. Gateway phải chặn route nội bộ và loại bỏ header nội bộ từ client; việc cấu hình Gateway, cấp khóa tại User/Admin, đăng nhập/refresh/thu hồi phiên thuộc thành viên sở hữu các service đó.

## Kiểm thử

npm test gồm hồi quy nghiệp vụ và kiểm tra RSA, kid/typ/claims, TTL, audience dạng mảng, introspection form/raw response, active=false, roles đổi khi JWT chưa hết hạn, timeout, response lệch và phạm vi key. Dùng RSA keypair tự sinh chỉ trong test, không dùng private key của User thật.

npm run postman:lab tạo issuer giả lập RS256, phiên/roles introspection và bốn khóa theo chiều gọi riêng. Token lab có TTL 1 giờ, không còn trường role/status trong JWT. Sau khi restart lab phải import environment .local mới. Dùng borrowBookKey cho API kho, adminBookKey cho thống kê. Không dùng token/key lab cho backend thật.

Không chạy npm run token:dev để ký JWT của Book nữa; lệnh này chỉ thông báo đăng nhập qua User/Gateway hoặc dùng Postman lab. Không có thay đổi CSDL/ERD cho cơ chế xác thực này.
