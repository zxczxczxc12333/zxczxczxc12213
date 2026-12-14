const express = require('express');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

// Указываем Express, что папка public находится в той же директории, что и server.js
app.use(express.static(path.join(__dirname, 'public')));

// Дополнительная проверка: отдаем index.html для всех запросов (для работы SPA)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[web] Server running on port ${PORT}`);
});
