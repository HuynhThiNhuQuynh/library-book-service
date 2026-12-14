-- =====================================================================
-- HỆ THỐNG QUẢN LÝ THƯ VIỆN SÁCH - MICROSERVICES ARCHITECTURE
-- THÀNH VIÊN 2: BOOK CATALOG & E-READING SERVICE (BookDB)
-- HỆ QUẢN TRỊ CƠ SỞ DỮ LIỆU: PostgreSQL (version 12+)
-- MỤC ĐÍCH: NẠP DỮ LIỆU MẪU (SEED DATA)
-- =====================================================================

BEGIN;
SET LOCAL TIME ZONE 'UTC';
-- Nạp một lần sau BookDB.sql vào CSDL mới. Metadata Ebook là mẫu; không kèm PDF thật.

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

-- 7. Giá thuê/cọc gốc của bản giấy; không phụ thuộc có Ebook.
UPDATE Books SET RentalPrice = CASE Id
    WHEN 1 THEN 10000 WHEN 2 THEN 15000 WHEN 3 THEN 12000 WHEN 4 THEN 8000
    WHEN 5 THEN 9000 WHEN 6 THEN 7000 WHEN 7 THEN 14000 WHEN 8 THEN 10000
    WHEN 9 THEN 12000 WHEN 10 THEN 6000 END,
    DepositPrice = CASE Id
    WHEN 1 THEN 120000 WHEN 2 THEN 150000 WHEN 3 THEN 130000 WHEN 4 THEN 90000
    WHEN 5 THEN 100000 WHEN 6 THEN 80000 WHEN 7 THEN 150000 WHEN 8 THEN 100000
    WHEN 9 THEN 140000 WHEN 10 THEN 60000 END;

-- Tất cả 10 đầu sách đều có bản giấy; ghi đủ log INITIAL để đối soát kho.
INSERT INTO InventoryLogs (BookId,ChangeQuantity,PreviousAvailable,NewAvailable,TransactionType,ReferenceId,Note,CreatedAt)
SELECT Id,TotalQuantity,0,TotalQuantity,'INITIAL',2,'Nhập sách ban đầu cho thư viện','2026-12-01T00:00:00Z'::timestamptz
FROM Books ORDER BY Id;

-- 8. Chỉ 3/10 đầu sách có Ebook. StorageKey dưới đây là metadata mẫu,
-- phải upload PDF thật trước khi bật chức năng cấp nội dung.
INSERT INTO EbookFiles (Id,BookId,StorageKey,FileName,ContentType,FileSizeBytes,TotalPages,AccessLevel,FileVersion,UploadedBy,CreatedAt) VALUES
(1,1,'seed/ebooks/csharp-v1.pdf','csharp-v1.pdf','application/pdf',2048000,450,'VIP',1,2,'2026-12-01T01:00:00Z'),
(2,2,'seed/ebooks/microservices-v1.pdf','microservices-v1.pdf','application/pdf',3072000,520,'FREE',1,2,'2026-12-01T01:00:00Z'),
(3,4,'seed/ebooks/matbiec-v1.pdf','matbiec-v1.pdf','application/pdf',1024000,300,'VIP',1,2,'2026-12-01T01:00:00Z');

-- 9. Tiến độ gần nhất. FREE ở Ebook VIP chỉ đọc trong 10% cấu hình mẫu;
-- quyền thực tế vẫn phải lấy User/Admin, không suy ra từ dữ liệu seed.
INSERT INTO ReadingProgress (UserId,EbookFileId,FileVersion,CurrentPage,MaxPageRead,FirstReadAt,LastReadAt) VALUES
(3,1,1,20,25,'2026-12-02T02:00:00Z','2026-12-03T02:00:00Z'),
(3,2,1,60,60,'2026-12-02T03:00:00Z','2026-12-02T03:15:00Z'),
(4,1,1,100,100,'2026-12-02T04:00:00Z','2026-12-02T04:20:00Z'),
(4,3,1,80,80,'2026-12-03T05:00:00Z','2026-12-03T05:20:00Z');

-- 10. Độc giả 3 mở sách 1 hai phiên: 2 lượt đọc nhưng chỉ 1 độc giả.
INSERT INTO ReadingSessions (SessionId,UserId,BookId,EbookFileId,FileVersion,StartedAt,EffectiveTier) VALUES
('00000000-0000-4000-8000-000000000001',3,1,1,1,'2026-12-02T02:00:00Z','FREE'),
('00000000-0000-4000-8000-000000000002',3,1,1,1,'2026-12-03T02:00:00Z','FREE'),
('00000000-0000-4000-8000-000000000003',3,2,2,1,'2026-12-02T03:00:00Z','FREE'),
('00000000-0000-4000-8000-000000000004',4,1,1,1,'2026-12-02T04:00:00Z','VIP'),
('00000000-0000-4000-8000-000000000005',4,4,3,1,'2026-12-03T05:00:00Z','VIP');

-- 11. Các ví dụ giữ kho. UserId/BorrowTicketId là mã logic mẫu, không tạo
-- User, phiếu hoặc ví trong BookDB. ExpiresAt=NULL: không tự hết hạn khi chưa chốt policy.
INSERT INTO StockReservations (Id,RequestId,RequestFingerprint,UserId,BorrowTicketId,Status,ExpiresAt,CreatedAt,CommittedAt,ReleasedAt,ReleaseReason) VALUES
(1,'seed-held-001','cc6f8a41996b8d93ab07c34632d91fde84ed1bba779e5f2ea0e3db979c3d9ceb',3,NULL,'HELD',NULL,'2026-12-02T01:00:00Z',NULL,NULL,NULL),
(2,'seed-committed-001','a52b5b3f21bbf93a4381fdb45cf6cfb3225015df90109a76418d3f030fbbf4b0',3,7001,'COMMITTED',NULL,'2026-12-02T01:00:00Z','2026-12-02T02:00:00Z',NULL,NULL),
(3,'seed-released-001','2fc373ae8faf9e0f7daf57065bf37cafe9a864b7db307d1d13c66a606b9a5262',4,NULL,'RELEASED',NULL,'2026-12-02T01:00:00Z',NULL,'2026-12-02T03:00:00Z','Borrow hủy yêu cầu mẫu'),
(4,'seed-expired-001','2fc373ae8faf9e0f7daf57065bf37cafe9a864b7db307d1d13c66a606b9a5262',4,NULL,'EXPIRED','2026-12-02T04:00:00Z','2026-12-02T01:00:00Z',NULL,'2026-12-02T04:00:00Z','Hết hạn giữ mẫu');
INSERT INTO StockReservationItems (ReservationId,BookId,Quantity,RentalPriceSnapshot,DepositPriceSnapshot)
SELECT seed.ReservationId,seed.BookId,1,b.RentalPrice,b.DepositPrice
FROM (VALUES (1,8),(2,9),(3,10),(4,10)) AS seed(ReservationId,BookId)
JOIN Books b ON b.Id=seed.BookId;

-- HELD sách 8 giữ 1 bản, không giảm AvailableQuantity.
UPDATE Books SET ReservedQuantity=1,Version=Version+1,UpdatedAt='2026-12-02T01:00:00Z' WHERE Id=8;
-- COMMITTED sách 9 đã xuất 1 bản; giá snapshot nằm ở items, tiền do Borrow/User quản lý.
INSERT INTO InventoryLogs (BookId,ChangeQuantity,PreviousAvailable,NewAvailable,TransactionType,ReferenceId,Note,CreatedAt)
SELECT Id,-1,AvailableQuantity,AvailableQuantity-1,'BORROW',7001,'Xuất kho theo reservation mẫu 2','2026-12-02T02:00:00Z'::timestamptz
FROM Books WHERE Id=9;
UPDATE Books SET AvailableQuantity=AvailableQuantity-1,Version=Version+1,UpdatedAt='2026-12-02T02:00:00Z' WHERE Id=9;

-- Đồng bộ tất cả identity; cả bảng rỗng cũng bắt đầu đúng ở 1.
DO $$
DECLARE table_name text; maximum_id bigint;
BEGIN
    FOREACH table_name IN ARRAY ARRAY['authors','categories','publishers','books','reviews','inventorylogs','ebookfiles','readingprogress','stockreservations','stockreservationitems','readingsessions'] LOOP
        EXECUTE format('SELECT MAX(id) FROM %I',table_name) INTO maximum_id;
        PERFORM setval(pg_get_serial_sequence(table_name,'id'),COALESCE(maximum_id,1),maximum_id IS NOT NULL);
    END LOOP;
END $$;
COMMIT;
