const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

const APP_ID = '1659382692654234';
const APP_SECRET = process.env.INSTAGRAM_APP_SECRET || '';
const BASE_HOST = ['https://yusuf-social-ai', 'onrender', 'com'].join('.');
const REDIRECT_URI = BASE_HOST + '/';

app.get('/', async (req, res) => {
  const code = req.query.code;
  let stats = null;
  let errorMsg = null;

  if (code) {
    if (!APP_SECRET) {
      errorMsg = 'В Render не добавлен INSTAGRAM_APP_SECRET';
    } else {
      try {
        const cleanCode = code.replace(/#_$/, '');
        const graphBase = ['https://graph', 'facebook', 'com/v21.0'].join('.');
        const tokenBase = `${graphBase}/oauth/access_token`;

        let tokenRes = await fetch(`${tokenBase}?client_id=${APP_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&client_secret=${APP_SECRET}&code=${encodeURIComponent(cleanCode)}`);
        let tokenData = await tokenRes.json();

        if (!tokenData.access_token) {
          tokenRes = await fetch(`${tokenBase}?client_id=${APP_ID}&redirect_uri=${encodeURIComponent(BASE_HOST)}&client_secret=${APP_SECRET}&code=${encodeURIComponent(cleanCode)}`);
          tokenData = await tokenRes.json();
        }

        if (tokenData.access_token) {
          const accessToken = tokenData.access_token;
          let igId = null;

          const debugRes = await fetch(`${graphBase}/debug_token?input_token=${accessToken}&access_token=${APP_ID}|${APP_SECRET}`);
          const debugData = await debugRes.json();
          const scopes = (debugData.data && debugData.data.granular_scopes) || [];
          for (const s of scopes) {
            if (s.target_ids && s.target_ids.length > 0 && s.scope && s.scope.includes('instagram')) {
              igId = s.target_ids[0];
              break;
            }
          }

          if (!igId) {
            const bizRes = await fetch(`${graphBase}/me/businesses?fields=owned_instagram_accounts{id,username,followers_count,media_count}&access_token=${accessToken}`);
            const bizData = await bizRes.json();
            if (bizData.data) {
              for (const b of bizData.data) {
                if (b.owned_instagram_accounts && b.owned_instagram_accounts.data && b.owned_instagram_accounts.data.length > 0) {
                  stats = b.owned_instagram_accounts.data[0];
                  break;
                }
              }
            }
          }

          if (!stats && igId) {
            const igRes = await fetch(`${graphBase}/${igId}?fields=id,username,followers_count,media_count&access_token=${accessToken}`);
            stats = await igRes.json();
          }

          if (!stats || stats.error) {
            errorMsg = 'Не удалось прочитать профиль: ' + JSON.stringify(stats || debugData);
            stats = null;
          }
        } else {
          errorMsg = (tokenData.error && tokenData.error.message) || JSON.stringify(tokenData);
        }
      } catch (e) {
        errorMsg = 'Ошибка запроса к Meta API: ' + e.message;
      }
    }
  }

  const fbDialogBase = ['https://www', 'facebook', 'com/v21.0/dialog/oauth'].join('.');
  const authUrl = `${fbDialogBase}?client_id=${APP_ID}&display=page&extras=${encodeURIComponent('{"setup":{"channel":"IG_API_ONBOARDING"}}')}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&response_type=code&config_id=1201357418929639`;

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
