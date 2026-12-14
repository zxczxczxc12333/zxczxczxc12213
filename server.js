const express = require('express');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

// Запускаем Telegram-бота
require('./bot');

// Раздача статики из папки public (включает index.html по умолчанию)
app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[web] Server running on port ${PORT}`);
});
