const express = require('express');
const app = express();
const PORT = process.env.PORT || 5002;

app.use(express.json());

// API Dummy test kiểm tra tồn kho
app.get('/api/v1/books/:id/check-stock', (req, res) => {
  res.json({
    book_id: req.params.id,
    title: "Sách thử nghiệm Microservice",
    available_quantity: 5,
    status: "AVAILABLE"
  });
});

app.listen(PORT, () => console.log(`Book Service running on http://localhost:${PORT}`));