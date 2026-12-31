const express = require('express');
const crypto = require('crypto');
const app = express();

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

const PORT = process.env.PORT || 3000;
const APP_ID = process.env.INSTAGRAM_APP_ID || process.env.META_APP_ID || '';
const APP_SECRET = process.env.INSTAGRAM_APP_SECRET || process.env.META_APP_SECRET || '';
const REDIRECT_URI = process.env.INSTAGRAM_REDIRECT_URI || '';
const GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v27.0';
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

// Изолированное серверное хранилище сессий и OAuth state (в памяти процесса)
const sessions = new Map();
const oauthStates = new Map();

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const result = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > -1) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      result[k] = decodeURIComponent(v);
    }
  });
  return result;
}

function getSession(req, res) {
  const cookies = parseCookies(req);
  let sid = cookies.yusuf_sid;
  if (!sid || !sessions.has(sid)) {
    sid = crypto.randomBytes(24).toString('hex');
    sessions.set(sid, { createdAt: Date.now() });
    res.setHeader(
      'Set-Cookie',
      `yusuf_sid=${sid}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=5184000`
    );
  }
  return sessions.get(sid);
}

// Очистка устаревших state (> 15 мин)
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of oauthStates.entries()) {
    if (now - val.createdAt > 15 * 60 * 1000) oauthStates.delete(key);
  }
}, 5 * 60 * 1000).unref();

// Определение базового хоста Graph API по типу токена
function getGraphBase(token) {
  return token && token.startsWith('IG')
    ? `https://instagram.com{GRAPH_VERSION}`
    : `https://facebook.com{GRAPH_VERSION}`;
}

async function metaFetch(url) {
  const response = await fetch(url);
  const data = await response.json();
  if (!response.ok || data.error) {
    const err = data.error || {};
    const error = new Error(err.message || `Meta API HTTP ${response.status}`);
    error.code = err.code;
    error.subcode = err.error_subcode;
    throw error;
  }
  return data;
}

// --- OAUTH МАРШРУТЫ ---
app.get('/auth/instagram', (req, res) => {
  if (!APP_ID || !REDIRECT_URI) {
    return res.status(500).send('Не заданы INSTAGRAM_APP_ID или INSTAGRAM_REDIRECT_URI в Render.');
  }
  const session = getSession(req, res);
  const state = crypto.randomBytes(20).toString('hex');
  oauthStates.set(state, { sid: parseCookies(req).yusuf_sid || session.createdAt, createdAt: Date.now() });

  const useIgLogin = process.env.INSTAGRAM_LOGIN_TYPE === 'instagram';
  const authUrl = useIgLogin
    ? new URL('https://instagram.com')
    : new URL(`https://facebook.com{GRAPH_VERSION}/dialog/oauth`);

  authUrl.searchParams.set('client_id', APP_ID);
  authUrl.searchParams.set('redirect_uri', REDIRECT_URI);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set(
    'scope',
    useIgLogin
      ? 'instagram_business_basic,instagram_business_manage_insights'
      : 'instagram_basic,instagram_manage_insights,pages_show_list,pages_read_engagement'
  );

  res.redirect(authUrl.toString());
});

app.get('/auth/instagram/callback', async (req, res) => {
  const { code, state, error, error_description } = req.query;
  if (error) {
    return res.redirect(`/?auth_error=${encodeURIComponent(error_description || error)}`);
  }
  if (!state || !oauthStates.has(String(state))) {
    return res.redirect('/?auth_error=' + encodeURIComponent('Ошибка безопасности OAuth state. Повторите вход.'));
  }
  oauthStates.delete(String(state));

  if (!code) {
    return res.redirect('/?auth_error=' + encodeURIComponent('Код авторизации не получен от Meta.'));
  }

  try {
    const session = getSession(req, res);
    const useIgLogin = process.env.INSTAGRAM_LOGIN_TYPE === 'instagram';

    if (useIgLogin) {
      const form = new URLSearchParams({
        client_id: APP_ID,
        client_secret: APP_SECRET,
        grant_type: 'authorization_code',
        redirect_uri: REDIRECT_URI,
        code: String(code),
      });
      const shortRes = await fetch('https://instagram.com', {
        method: 'POST',
        body: form,
      });
      const shortData = await shortRes.json();
      if (!shortData.access_token) {
        throw new Error(shortData.error_message || 'Не удалось обменять code на токен Instagram.');
      }

      // Обмен на долгосрочный токен (60 дней)
      const longUrl = new URL('https://instagram.com');
      longUrl.searchParams.set('grant_type', 'ig_exchange_token');
      longUrl.searchParams.set('client_secret', APP_SECRET);
      longUrl.searchParams.set('access_token', shortData.access_token);
      const longData = await metaFetch(longUrl.toString());

      session.accessToken = longData.access_token || shortData.access_token;
      session.expiresAt = Date.now() + (longData.expires_in || 5184000) * 1000;
      session.igUserId = String(shortData.user_id || '');
    } else {
      const tokenUrl = new URL(`https://facebook.com{GRAPH_VERSION}/oauth/access_token`);
      tokenUrl.searchParams.set('client_id', APP_ID);
      tokenUrl.searchParams.set('client_secret', APP_SECRET);
      tokenUrl.searchParams.set('redirect_uri', REDIRECT_URI);
      tokenUrl.searchParams.set('code', String(code));
      const shortData = await metaFetch(tokenUrl.toString());

      const longUrl = new URL(`https://facebook.com{GRAPH_VERSION}/oauth/access_token`);
      longUrl.searchParams.set('grant_type', 'fb_exchange_token');
      longUrl.searchParams.set('client_id', APP_ID);
      longUrl.searchParams.set('client_secret', APP_SECRET);
      longUrl.searchParams.set('fb_exchange_token', shortData.access_token);
      const longData = await metaFetch(longUrl.toString());

      session.accessToken = longData.access_token || shortData.access_token;
      session.expiresAt = Date.now() + (longData.expires_in || 5184000) * 1000;

      // Поиск привязанного Instagram Business/Creator аккаунта через Facebook Pages
      const pagesData = await metaFetch(
        `https://facebook.com{GRAPH_VERSION}/me/accounts?fields=instagram_business_account{id,username,profile_picture_url}&access_token=${encodeURIComponent(session.accessToken)}`
      );
      const pageWithIg = (pagesData.data || []).find((p) => p.instagram_business_account);
      if (!pageWithIg) {
        throw new Error('Не найден профессиональный аккаунт Instagram, привязанный к Facebook Page.');
      }
      session.igUserId = pageWithIg.instagram_business_account.id;
    }

    session.cachedAnalytics = null;
    res.redirect('/');
  } catch (err) {
    console.error('[OAuth Callback Error]:', err.message);
    res.redirect('/?auth_error=' + encodeURIComponent(err.message));
  }
});

app.post('/api/logout', (req, res) => {
  const cookies = parseCookies(req);
  if (cookies.yusuf_sid) sessions.delete(cookies.yusuf_sid);
  res.setHeader('Set-Cookie', 'yusuf_sid=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0');
  res.json({ ok: true });
});

// --- API АНАЛИТИКИ ---
app.get('/api/dashboard', async (req, res) => {
  const session = getSession(req, res);
  const forceRefresh = req.query.refresh === '1';

  // Поддержка резервного токена из env, если пользователь ещё не переавторизовался в новой сессии
  const token = session.accessToken || process.env.INSTAGRAM_ACCESS_TOKEN || '';
  let igId = session.igUserId || process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID || '';

  if (!token) {
    return res.json({
      connected: false,
      aiConfigured: Boolean(OPENAI_API_KEY),
    });
  }

  if (session.expiresAt && Date.now() > session.expiresAt) {
    return res.json({
      connected: false,
      expired: true,
      error: 'Срок действия подключения Instagram истёк. Нажмите «Обновить подключение».',
      aiConfigured: Boolean(OPENAI_API_KEY),
    });
  }

  if (!forceRefresh && session.cachedAnalytics && Date.now() - session.cachedAt < 5 * 60 * 1000) {
    return res.json(session.cachedAnalytics);
  }

  const base = getGraphBase(token);
  const diagnostics = [];

  try {
    // 1. Получение профиля и ID аккаунта
    const meEndpoint = igId
      ? `${base}/${igId}?fields=id,username,name,profile_picture_url,followers_count,media_count&access_token=${encodeURIComponent(token)}`
      : `${base}/me?fields=id,user_id,username,name,profile_picture_url,followers_count,media_count&access_token=${encodeURIComponent(token)}`;

    const profile = await metaFetch(meEndpoint);
    igId = profile.id || igId;
    session.igUserId = igId;

    // 2. Получение Просмотров (views) за 30 дней (актуальная метрика Meta API v22+)
    const until = Math.floor(Date.now() / 1000);
    const since = until - 30 * 24 * 60 * 60;

    let views30d = null;
    try {
      const viewsUrl = `${base}/${igId}/insights?metric=views&period=day&metric_type=total_value&since=${since}&until=${until}&access_token=${encodeURIComponent(token)}`;
      const viewsRes = await metaFetch(viewsUrl);
      const item = (viewsRes.data || [])[0];
      if (item && item.total_value && typeof item.total_value.value === 'number') {
        views30d = item.total_value.value;
      } else if (item && Array.isArray(item.values)) {
        views30d = item.values.reduce((acc, v) => acc + (Number(v.value) || 0), 0);
      }
    } catch (e) {
      diagnostics.push(`Просмотры: ${e.message}`);
    }

    // 3. Получение Охвата (reach) за 28/30 дней + суточная динамика
    let reach30d = null;
    let reachSeries = [];
    try {
