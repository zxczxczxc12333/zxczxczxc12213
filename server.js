const express = require('express');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

// Запускаем бота
require('./bot');

// Раздача статики
app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[web] Server running on port ${PORT}`);
});
