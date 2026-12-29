const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

const APP_ID = '1659382692654234';
const APP_SECRET = process.env.INSTAGRAM_APP_SECRET || '';
const REDIRECT_URI = ['https://yusuf-social-ai', 'onrender', 'com'].join('.');

app.get('/', async (req, res) => {
  const code = req.query.code;
  let stats = null;
  let errorMsg = null;

  if (code) {
    if (!APP_SECRET) {
      errorMsg = 'В Render (Environment) не добавлен INSTAGRAM_APP_SECRET';
    } else {
      try {
        const cleanCode = code.replace(/#_$/, '');
        const form = new URLSearchParams();
        form.append('client_id', APP_ID);
        form.append('client_secret', APP_SECRET);
        form.append('grant_type', 'authorization_code');
        form.append('redirect_uri', REDIRECT_URI);
        form.append('code', cleanCode);

        const tokenEndpoint = ['https://api', 'instagram', 'com/oauth/access_token'].join('.');
        const tokenRes = await fetch(tokenEndpoint, { method: 'POST', body: form });
        const tokenData = await tokenRes.json();

        if (tokenData.access_token) {
          const meEndpoint = ['https://graph', 'instagram', 'com/v21.0/me'].join('.') + '?fields=id,username,followers_count,media_count&access_token=' + tokenData.access_token;
          const profileRes = await fetch(meEndpoint);
          stats = await profileRes.json();
        } else {
          errorMsg = tokenData.error_message || JSON.stringify(tokenData);
        }
      } catch (e) {
        errorMsg = 'Ошибка запроса к Instagram API: ' + e.message;
      }
    }
  }

  const igLoginBase = ['https://www', 'instagram', 'com/oauth/authorize'].join('.');
  const scopes = [
    'instagram_business_basic',
    'instagram_business_manage_messages',
    'instagram_business_manage_comments',
    'instagram_business_content_publish'
  ].join('%2C');

  const authUrl = `${igLoginBase}?enable_fb_login=0&force_authentication=1&client_id=${APP_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&response_type=code&scope=${scopes}`;

  res.send(`<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>YUSUF SOCIAL AI</title>
  <style>
    body { background:#0d0c0c; color:#fff; font-family:-apple-system,BlinkMacSystemFont,sans-serif; margin:0; padding:20px; }
    .top { display:flex; justify-content:space-between; align-items:center; margin-bottom:28px; }
    .brand { display:flex; align-items:center; gap:12px; }
    .logo { width:42px; height:42px; background:#d64545; border-radius:12px; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:20px; }
    .title { font-weight:700; font-size:15px; letter-spacing:0.5px; }
    .sub { font-size:10px; color:#8e8a8a; letter-spacing:1px; }
    .badge { border:1px solid #4a3b2c; color:#d4a373; padding:6px 12px; border-radius:20px; font-size:12px; }
    h1 { font-size:32px; line-height:1.15; margin:0 0 12px; }
    .desc { color:#a09c9c; font-size:15px; margin-bottom:24px; }
    .grid { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:20px; }
    .card { background:#161414; border:1px solid #262222; border-radius:16px; padding:18px; }
    .label { color:#a09c9c; font-size:14px; margin-bottom:14px; }
    .val { font-size:26px; font-weight:700; }
    .box { background:#161414; border:1px solid #262222; border-radius:18px; padding:20px; }
    .box h2 { margin:0 0 10px; font-size:20px; }
    .box p { color:#a09c9c; font-size:14px; line-height:1.45; margin:0 0 18px; }
    .btn { display:inline-block; border:1px solid #7c5c38; color:#e0b07b; text-decoration:none; padding:10px 18px; border-radius:12px; font-size:14px; }
    .ok { color:#4ade80; font-size:14px; margin-bottom:10px; }
    .err { color:#f87171; font-size:13px; margin-bottom:10px; word-break:break-word; }
  </style>
</head>
<body>
  <div class="top">
    <div class="brand">
      <div class="logo">Y</div>
      <div>
        <div class="title">YUSUF SOCIAL AI</div>
        <div class="sub">ТВОЙ AI-АССИСТЕНТ</div>
      </div>
    </div>
    <div class="badge">${stats && stats.username ? '@' + stats.username : 'Первая версия'}</div>
  </div>

  <h1>Твой рост начинается здесь.</h1>
  <div class="desc">Контент, идеи и аналитика — в одном месте.</div>

  <div class="grid">
    <div class="card"><div class="label">Просмотры</div><div class="val">${stats && stats.username ? 'Активно' : '—'}</div></div>
    <div class="card"><div class="label">Подписчики</div><div class="val">${stats && stats.followers_count !== undefined ? stats.followers_count : '—'}</div></div>
    <div class="card"><div class="label">Охваты</div><div class="val">${stats && stats.username ? 'Активно' : '—'}</div></div>
    <div class="card"><div class="label">Публикации</div><div class="val">${stats && stats.media_count !== undefined ? stats.media_count : '—'}</div></div>
  </div>

  <div class="box">
    <h2>Подключение Instagram</h2>
    ${stats && stats.username ? `<div class="ok">Подключён аккаунт: @${stats.username}</div>` : ''}
    ${errorMsg ? `<div class="err">Ошибка: ${errorMsg}</div>` : ''}
    <p>${stats && stats.username ? 'Аккаунт успешно привязан через официальный API Meta.' : 'Нажмите кнопку ниже, чтобы привязать профессиональный аккаунт Instagram через официальную авторизацию Meta.'}</p>
    <a class="btn" href="${authUrl}">${stats && stats.username ? 'Обновить подключение' : 'Подключить Instagram'}</a>
  </div>
</body>
</html>`);
});

app.listen(PORT, () => console.log('Server running on port ' + PORT));
