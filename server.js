const GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v27.0';

function getGraphBase(authType) {
  return authType === 'instagram'
    ? `https://graph.instagram.com/${GRAPH_VERSION}`
    : `https://graph.facebook.com/${GRAPH_VERSION}`;
}

// В /auth/instagram:
const authUrl = useIgLogin
  ? new URL('https://www.instagram.com/oauth/authorize')
  : new URL(`https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`);

// В callback — сверка state с текущей cookie-сессией:
const currentSid = parseCookies(req).yusuf_sid;
const stateEntry = oauthStates.get(String(state));
if (!stateEntry || !currentSid || stateEntry.sid !== currentSid) {
  return res.redirect('/?auth_error=' + encodeURIComponent('Ошибка безопасности OAuth state. Повторите вход.'));
}
oauthStates.delete(String(state));

// Обмен кода (Instagram Login):
// POST https://api.instagram.com/oauth/access_token
// GET  https://graph.instagram.com/access_token?grant_type=ig_exchange_token...

// Обмен кода и Pages (Facebook Login):
// GET https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token
// GET https://graph.facebook.com/${GRAPH_VERSION}/me/accounts?fields=instagram_business_account{id,username,profile_picture_url}&access_token=...
