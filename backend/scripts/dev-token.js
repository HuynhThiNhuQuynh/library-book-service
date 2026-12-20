console.error('Book Service không phát hành JWT. Đăng nhập qua User/Gateway để lấy access token RS256. Test độc lập: npm run postman:lab (issuer giả lập riêng, không dùng key thật).');
process.exitCode=1;
