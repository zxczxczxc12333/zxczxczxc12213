const express = require('express');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

// Импортируем бота (он запускается внутри bot.js)
require('./bot');

// Раздача статики из папки public
app.use(express.static(path.join(__dirname, 'public')));

// Эндпоинты API (если нужны, можно добавить здесь)
// ...

// Для Express v5 используем /* вместо *
app.get('/*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[web] Server running on port ${PORT}`);
});
