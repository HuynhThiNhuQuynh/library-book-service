-- =====================================================================
-- HỆ THỐNG QUẢN LÝ THƯ VIỆN SÁCH - MICROSERVICES ARCHITECTURE
-- THÀNH VIÊN 2: BOOK CATALOG SERVICE (BookDB)
-- HỆ QUẢN TRỊ CƠ SỞ DỮ LIỆU: PostgreSQL (version 12+)
-- MỤC ĐÍCH: NẠP DỮ LIỆU MẪU (SEED DATA)
-- =====================================================================

-- 1. Thêm Tác giả mẫu (3 tác giả)
INSERT INTO Authors (Id, Name, Bio) VALUES
(1, 'Nguyễn Nhật Ánh', 'Nhà văn nổi tiếng của Việt Nam với các tác phẩm tuổi học trò và thanh xuân.'),
(2, 'Robert C. Martin', 'Tác giả sách nổi tiếng thế giới, còn gọi là Uncle Bob, chuyên gia về Clean Code và Software Architecture.'),
(3, 'Chris Richardson', 'Chuyên gia hàng đầu thế giới về kiến trúc Microservices và mẫu thiết kế Microservices Patterns.');

-- 2. Thêm Thể loại mẫu (3 thể loại - Đóng vai trò Thể loại chính)
INSERT INTO Categories (Id, Name, Description) VALUES
(1, 'Công nghệ thông tin', 'Sách về lập trình, kiến trúc phần mềm, khoa học máy tính và mạng viễn thông.'),
(2, 'Văn học - Tiểu thuyết', 'Các tác phẩm văn học trong nước và quốc tế, truyện ngắn, tiểu thuyết thiếu nhi.'),
(3, 'Kinh tế & Quản trị', 'Sách kỹ năng kinh doanh, khởi nghiệp, tài chính và quản trị tổ chức.');

-- 3. Thêm Nhà xuất bản mẫu (3 nhà xuất bản)
INSERT INTO Publishers (Id, Name, Address, PhoneNumber, Email, Website) VALUES
(1, 'NXB Trẻ', '161B Lý Chính Thắng, Phường 7, Quận 3, TP. Hồ Chí Minh', '02839316289', 'hopthu@nxbtre.com.vn', 'https://www.nxbtre.com.vn'),
(2, 'NXB Kim Đồng', '55 Quang Trung, Nguyễn Du, Hai Bà Trưng, Hà Nội', '02439434730', 'cskh_online@nxbkimdong.com.vn', 'https://www.nxbkimdong.com.vn'),
(3, 'NXB Thông tin và Truyền thông', 'Tầng 6, Tòa nhà Cục Tần số, 115 Trần Duy Hưng, Cầu Giấy, Hà Nội', '02435772143', 'nxb.tttt@mic.gov.vn', 'https://nxbthongtintruyenthong.vn');

-- 4. Thêm 10 Cuốn sách mẫu (Không còn cột AuthorId trên bảng Books)
INSERT INTO Books (Id, Title, ISBN, CategoryId, PublisherId, Price, PublicationYear, CoverUrl, PageCount, Language, TotalQuantity, AvailableQuantity, Summary, Status) VALUES
(1, 'Lập trình C# nâng cao', '978-604-80-0001-1', 1, 3, 150000.00, 2022, 'https://example.com/covers/csharp-advanced.jpg', 450, 'Tiếng Việt', 10, 10, 'Giáo trình chi tiết về C# hiện đại, LINQ, Async/Await và Entity Framework Core.', 'ACTIVE'),
(2, 'Kiến trúc Microservices', '978-604-80-0002-2', 1, 3, 220000.00, 2023, 'https://example.com/covers/microservices.jpg', 520, 'Tiếng Việt', 8, 8, 'Hướng dẫn xây dựng hệ thống phân tán, các mẫu thiết kế Microservices Patterns và Database per service.', 'ACTIVE'),
(3, 'Clean Code - Mã sạch', '978-604-80-0003-3', 1, 3, 185000.00, 2021, 'https://example.com/covers/cleancode.jpg', 464, 'Tiếng Việt', 12, 12, 'Sổ tay thực hành viết mã nguồn dễ đọc, dễ bảo trì dành cho kỹ sư phần mềm chuyên nghiệp.', 'ACTIVE'),
(4, 'Mắt biếc', '978-604-1-0004-4', 2, 1, 95000.00, 2019, 'https://example.com/covers/matbiec.jpg', 300, 'Tiếng Việt', 15, 15, 'Tác phẩm văn học nổi tiếng kể về mối tình đơn phương sâu sắc của Ngạn dành cho Hà Lan.', 'ACTIVE'),
(5, 'Tôi thấy hoa vàng trên cỏ xanh', '978-604-1-0005-5', 2, 1, 110000.00, 2018, 'https://example.com/covers/hoavang.jpg', 378, 'Tiếng Việt', 15, 15, 'Bức tranh làng quê tuổi thơ với những kỷ niệm trong trẻo, tình anh em và rung động đầu đời.', 'ACTIVE'),
(6, 'Cho tôi xin một vé đi tuổi thơ', '978-604-1-0006-6', 2, 1, 85000.00, 2020, 'https://example.com/covers/vetuoitho.jpg', 212, 'Tiếng Việt', 20, 20, 'Chuyến tàu quay ngược về thế giới tuổi thơ hồn nhiên và những suy nghĩ tinh nghịch của con trẻ.', 'ACTIVE'),
(7, 'Clean Architecture - Kiến trúc sạch', '978-604-80-0007-7', 1, 3, 210000.00, 2022, 'https://example.com/covers/cleanarch.jpg', 430, 'Tiếng Việt', 7, 7, 'Nguyên tắc thiết kế hệ thống phần mềm độc lập với framework, UI, cơ sở dữ liệu.', 'ACTIVE'),
(8, 'Khởi nghiệp tinh gọn (The Lean Startup)', '978-604-1-0008-8', 3, 1, 160000.00, 2020, 'https://example.com/covers/leanstartup.jpg', 380, 'Tiếng Việt', 10, 10, 'Phương pháp luận xây dựng sản phẩm và doanh nghiệp đột phá trong môi trường nhiều biến động.', 'ACTIVE'),
(9, 'Quản trị chuỗi cung ứng thông minh', '978-604-1-0009-9', 3, 1, 195000.00, 2023, 'https://example.com/covers/supplychain.jpg', 410, 'Tiếng Việt', 6, 6, 'Ứng dụng chuyển đổi số và tự động hóa trong quản lý kho bãi, logistic và chuỗi cung ứng.', 'ACTIVE'),
(10, 'Kính Vạn Hoa - Tập 1', '978-604-2-0010-0', 2, 2, 75000.00, 2021, 'https://example.com/covers/kinhvanhoa.jpg', 260, 'Tiếng Việt', 25, 25, 'Bộ truyện học trò trinh thám hài hước của bộ ba Quý ròm, Tiểu Long và nhỏ Hạnh.', 'ACTIVE');

-- 5. Thêm liên kết Sách & Tác giả vào bảng trung gian BookAuthors (Thể hiện quan hệ Nhiều - Nhiều)
-- Cuốn sách #1 có 2 tác giả (Robert C. Martin làm Chủ biên, Chris Richardson làm Đồng tác giả)
INSERT INTO BookAuthors (BookId, AuthorId, AuthorRole) VALUES
(1, 2, 'Chủ biên'),
(1, 3, 'Đồng tác giả'),
(2, 3, 'Tác giả chính'),
(3, 2, 'Tác giả chính'),
(4, 1, 'Tác giả chính'),
(5, 1, 'Tác giả chính'),
(6, 1, 'Tác giả chính'),
(7, 2, 'Tác giả chính'),
(8, 3, 'Tác giả chính'),
(9, 3, 'Tác giả chính'),
(10, 1, 'Tác giả chính');

-- Đồng bộ sequence tự tăng sau khi nạp ID tường minh
SELECT setval(pg_get_serial_sequence('Authors', 'id'), (SELECT MAX(Id) FROM Authors));
SELECT setval(pg_get_serial_sequence('Categories', 'id'), (SELECT MAX(Id) FROM Categories));
SELECT setval(pg_get_serial_sequence('Publishers', 'id'), (SELECT MAX(Id) FROM Publishers));
SELECT setval(pg_get_serial_sequence('Books', 'id'), (SELECT MAX(Id) FROM Books));

-- 6. Thêm Đánh giá mẫu (UserId = 3 là độc giả theo quy ước nhóm)
INSERT INTO Reviews (BookId, UserId, Rating, Comment, IsHidden) VALUES
(1, 3, 5, 'Sách viết rất sâu về C#, nhiều ví dụ thực tế dễ áp dụng vào dự án.', FALSE),
(2, 3, 5, 'Nội dung giải thích rất rõ về cách chia service và Database per service.', FALSE),
(4, 3, 4, 'Truyện xúc động, đọc xong nhiều hoài niệm tuổi học trò.', FALSE);

-- 7. Thêm Nhật ký biến động kho mẫu (Khởi tạo số lượng sách ban đầu bởi Thủ thư UserId = 2)
INSERT INTO InventoryLogs (BookId, ChangeQuantity, PreviousAvailable, NewAvailable, TransactionType, ReferenceId, Note) VALUES
(1, 10, 0, 10, 'INITIAL', 2, 'Nhập sách ban đầu cho thư viện'),
(2, 8, 0, 8, 'INITIAL', 2, 'Nhập sách ban đầu cho thư viện');

SELECT setval(pg_get_serial_sequence('Reviews', 'id'), (SELECT MAX(Id) FROM Reviews));
SELECT setval(pg_get_serial_sequence('InventoryLogs', 'id'), (SELECT MAX(Id) FROM InventoryLogs));
