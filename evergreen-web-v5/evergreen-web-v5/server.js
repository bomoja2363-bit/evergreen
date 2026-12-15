require('dotenv').config();
const express = require('express');
const http = require('http');
const path = require('path');
const helmet = require('helmet');
const session = require('express-session');
const connectPgSimple = require('connect-pg-simple')(session);
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: false } });
const isProd = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT || 3000);

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is missing. Copy .env.example to .env and configure PostgreSQL.');
  process.exit(1);
}
if (isProd && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32 || process.env.SESSION_SECRET.includes('replace-this'))) {
  console.error('In production, SESSION_SECRET must be set to a random value at least 32 characters long.');
  process.exit(1);
}
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: isProd ? { rejectUnauthorized: false } : undefined,
  max: 10,
  idleTimeoutMillis: 30000
});

app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://cdn.socket.io'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'https:', 'https://i.ytimg.com', 'https://archive.org', 'https://*.archive.org'],
      mediaSrc: ["'self'", 'blob:', 'https://archive.org', 'https://*.archive.org'],
      frameSrc: ['https://www.youtube-nocookie.com', 'https://www.youtube.com', 'https://archive.org', 'https://*.archive.org'],
      connectSrc: ["'self'", 'https://www.googleapis.com', 'https://archive.org', 'https://*.archive.org', 'wss:', 'ws:']
    }
  },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: false
}));
app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: false, limit: '30kb' }));

const sessionMiddleware = session({
  store: new connectPgSimple({ pool, tableName: 'evergreen_sessions', createTableIfMissing: true }),
  name: 'evergreen.sid',
  secret: process.env.SESSION_SECRET || 'development-only-change-this-secret-before-deploying',
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: 1000 * 60 * 60 * 24 * 14 }
});
app.use(sessionMiddleware);
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many attempts. Please try again in a little while.' } });
const aiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'AI is receiving too many requests. Try again shortly.' } });
const ownerLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many Owner setup attempts. Try again later.' } });
const musicLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Music search is being used too quickly. Try again shortly.' } });
const cinemaLimiter = rateLimit({ windowMs: 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Cinema search is being used too quickly. Try again shortly.' } });

const SHOP_ITEMS = [
  { id: 'bg_aurora', name: 'Aurora Drift', description: 'Slow-moving emerald aurora background.', category: 'background', price: 180, preview: 'aurora' },
  { id: 'bg_rain', name: 'Emerald Rain', description: 'Soft animated falling light.', category: 'background', price: 160, preview: 'rain' },
  { id: 'bg_stars', name: 'Starfield', description: 'A calm animated night sky.', category: 'background', price: 190, preview: 'stars' },
  { id: 'name_mint', name: 'Mint Name', description: 'A fresh mint display-name colour.', category: 'nameColor', price: 60, value: '#8de6ad' },
  { id: 'name_violet', name: 'Violet Name', description: 'A vivid violet display-name colour.', category: 'nameColor', price: 70, value: '#c6a2ff' },
  { id: 'name_sunset', name: 'Sunset Name', description: 'A warm sunset display-name colour.', category: 'nameColor', price: 70, value: '#ffad85' },
  { id: 'effect_glow', name: 'Soft Glow', description: 'A soft glow around your name.', category: 'nameEffect', price: 100, value: 'glow' },
  { id: 'effect_rainbow', name: 'Rainbow Name', description: 'Animated rainbow lettering.', category: 'nameEffect', price: 180, value: 'rainbow' },
  { id: 'effect_shimmer', name: 'Shimmer Name', description: 'A moving light sweep across your name.', category: 'nameEffect', price: 140, value: 'shimmer' },
  { id: 'title_arcade', name: 'Arcade Champion', description: 'A title for your profile.', category: 'title', price: 120, value: 'Arcade Champion' },
  { id: 'title_nightowl', name: 'Night Owl', description: 'A title for late-night explorers.', category: 'title', price: 100, value: 'Night Owl' },
  { id: 'title_chat', name: 'Chat Legend', description: 'A title for community regulars.', category: 'title', price: 140, value: 'Chat Legend' },
  { id: 'titlecolor_gold', name: 'Gold Title', description: 'Gold colour for your title.', category: 'titleColor', price: 90, value: '#f4d47b' },
  { id: 'titlecolor_blue', name: 'Sky Title', description: 'Sky blue colour for your title.', category: 'titleColor', price: 90, value: '#8fc8ff' },
  { id: 'cursor_spark', name: 'Spark Cursor', description: 'A custom sparkle cursor.', category: 'cursor', price: 110, value: 'spark' },
  { id: 'cursor_leaf', name: 'Leaf Cursor', description: 'A custom leaf cursor.', category: 'cursor', price: 90, value: 'leaf' },
  { id: 'pet_fox', name: 'Little Fox', description: 'A tiny fox companion on your profile.', category: 'pet', price: 220, value: '🦊' },
  { id: 'pet_cat', name: 'Moss Cat', description: 'A tiny cat companion on your profile.', category: 'pet', price: 200, value: '🐈' },
  { id: 'pet_dragon', name: 'Glow Dragon', description: 'A tiny dragon companion on your profile.', category: 'pet', price: 300, value: '🐉' },
  { id: 'streak_freeze', name: 'Streak Freeze', description: 'Adds one automatic single-day streak save.', category: 'streakFreeze', price: 250 }
];
const COSMETIC_FIELDS = {
  background: 'background', nameColor: 'name_color', nameEffect: 'name_effect',
  title: 'profile_title', titleColor: 'title_color', cursor: 'cursor_style', pet: 'pet'
};
const CHANNELS = new Set(['general', 'games', 'music', 'movies', 'help']);
const SYSTEM_ROLES = ['OWNER', 'ADMIN', 'MODERATOR', 'VIP', 'MEMBER'];
const ROLE_LEVEL = { OWNER: 100, ADMIN: 80, MODERATOR: 50, VIP: 10, MEMBER: 0 };

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      username VARCHAR(24) NOT NULL UNIQUE,
      email VARCHAR(254) UNIQUE,
      password_hash TEXT NOT NULL,
      role VARCHAR(40) NOT NULL DEFAULT 'MEMBER',
      staff_level INTEGER NOT NULL DEFAULT 0,
      display_name VARCHAR(32),
      bio VARCHAR(240) NOT NULL DEFAULT '',
      avatar_url TEXT,
      banner_url TEXT,
      coins INTEGER NOT NULL DEFAULT 100 CHECK (coins >= 0),
      streak INTEGER NOT NULL DEFAULT 0,
      streak_freezes INTEGER NOT NULL DEFAULT 1,
      last_login_date DATE,
      is_banned BOOLEAN NOT NULL DEFAULT FALSE,
      ban_reason TEXT,
      banned_until TIMESTAMPTZ,
      is_muted BOOLEAN NOT NULL DEFAULT FALSE,
      muted_until TIMESTAMPTZ,
      timeout_until TIMESTAMPTZ,
      background VARCHAR(40) NOT NULL DEFAULT 'default',
      name_color VARCHAR(20) NOT NULL DEFAULT '#b6e8c2',
      name_effect VARCHAR(20) NOT NULL DEFAULT 'none',
      profile_title VARCHAR(40) NOT NULL DEFAULT '',
      title_color VARCHAR(20) NOT NULL DEFAULT '#a9c9b0',
      cursor_style VARCHAR(20) NOT NULL DEFAULT 'default',
      pet VARCHAR(12) NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS chat_messages (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      channel VARCHAR(24) NOT NULL,
      message VARCHAR(1500) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_uq ON users (LOWER(username));
    CREATE UNIQUE INDEX IF NOT EXISTS users_single_owner_idx ON users ((role)) WHERE role='OWNER';
    CREATE INDEX IF NOT EXISTS chat_messages_channel_id_idx ON chat_messages(channel, id DESC);
    CREATE TABLE IF NOT EXISTS playlists (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name VARCHAR(50) NOT NULL,
      tracks JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS user_inventory (
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_id VARCHAR(40) NOT NULL,
      purchased_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY(user_id, item_id)
    );
    CREATE TABLE IF NOT EXISTS daily_quests (
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      quest_date DATE NOT NULL,
      chat_count INTEGER NOT NULL DEFAULT 0,
      game_count INTEGER NOT NULL DEFAULT 0,
      chat_claimed BOOLEAN NOT NULL DEFAULT FALSE,
      game_claimed BOOLEAN NOT NULL DEFAULT FALSE,
      PRIMARY KEY(user_id, quest_date)
    );
    CREATE TABLE IF NOT EXISTS moderation_logs (
      id BIGSERIAL PRIMARY KEY,
      actor_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      target_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      action VARCHAR(40) NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      details JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS warnings (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      actor_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      reason TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS custom_roles (
      id BIGSERIAL PRIMARY KEY,
      name VARCHAR(32) NOT NULL UNIQUE,
      color VARCHAR(20) NOT NULL DEFAULT '#a6d9b5',
      permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS giveaways (
      id BIGSERIAL PRIMARY KEY,
      title VARCHAR(80) NOT NULL,
      prize_coins INTEGER NOT NULL CHECK (prize_coins > 0),
      winner_count INTEGER NOT NULL DEFAULT 1 CHECK (winner_count > 0),
      ends_at TIMESTAMPTZ NOT NULL,
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      winners BIGINT[] NOT NULL DEFAULT '{}',
      drawn BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS giveaway_entries (
      giveaway_id BIGINT NOT NULL REFERENCES giveaways(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY(giveaway_id, user_id)
    );
  `);
}

function utcDate(d = new Date()) { return d.toISOString().slice(0, 10); }
function dayDiff(a, b) { return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000); }
function safeUser(u) {
  if (!u) return null;
  return {
    id: u.id, username: u.username, role: u.role,
    displayName: u.display_name || u.username, bio: u.bio || '',
    avatarUrl: u.avatar_url, bannerUrl: u.banner_url,
    coins: u.coins, streak: u.streak, streakFreezes: u.streak_freezes,
    staffLevel: Math.max(ROLE_LEVEL[u.role] ?? 0, Number(u.staff_level || 0)),
    cosmetics: {
      background: u.background, nameColor: u.name_color, nameEffect: u.name_effect,
      title: u.profile_title, titleColor: u.title_color, cursor: u.cursor_style, pet: u.pet
    }, createdAt: u.created_at
  };
}
async function getUser(id) {
  if (!id) return null;
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
  return rows[0] || null;
}
function requireAuth(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: 'Please sign in first.' });
  next();
}
function level(role) { return ROLE_LEVEL[role] ?? 0; }
async function permissionLevel(user) {
  return Math.max(ROLE_LEVEL[user.role] ?? 0, Math.min(80, Number(user.staff_level || 0)));
}
function requireStaff(minLevel = 50) {
  return async (req, res, next) => {
    try {
      const user = await getUser(req.session.userId);
      if (!user || await permissionLevel(user) < minLevel) return res.status(403).json({ error: 'You do not have permission to do that.' });
      req.staffUser = user;
      req.staffLevel = await permissionLevel(user);
      next();
    } catch (e) { next(e); }
  };
}
async function checkSuspension(user) {
  const now = Date.now();
  if (user.is_banned && (!user.banned_until || new Date(user.banned_until).getTime() > now)) return 'This account is banned.';
  if (user.is_banned && user.banned_until && new Date(user.banned_until).getTime() <= now) {
    await pool.query('UPDATE users SET is_banned = FALSE, ban_reason = NULL, banned_until = NULL WHERE id = $1', [user.id]);
  }
  return null;
}
async function awardLogin(userId) {
  const { rows } = await pool.query('SELECT * FROM users WHERE id=$1', [userId]);
  const user = rows[0];
  const today = utcDate();
  const last = user.last_login_date ? utcDate(new Date(user.last_login_date)) : null;
  if (last === today) return { streak: user.streak, coins: user.coins, freezes: user.streak_freezes, reward: 0, freezeUsed: false };
  let streak = user.streak || 0;
  let freezes = user.streak_freezes || 0;
  let freezeUsed = false;
  if (!last) streak = 1;
  else {
    const gap = dayDiff(last, today);
    if (gap === 1) streak += 1;
    else if (gap === 2 && freezes > 0) { freezes -= 1; streak += 1; freezeUsed = true; }
    else streak = 1;
  }
  const reward = 10 + (streak > 0 && streak % 7 === 0 ? 25 : 0);
  const updated = await pool.query(
    'UPDATE users SET streak=$1, streak_freezes=$2, last_login_date=$3, coins=coins+$4 WHERE id=$5 RETURNING streak, coins, streak_freezes',
    [streak, freezes, today, reward, userId]
  );
  return { ...updated.rows[0], reward, freezeUsed };
}
async function questProgress(userId, kind) {
  const today = utcDate();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO daily_quests(user_id, quest_date) VALUES($1,$2) ON CONFLICT DO NOTHING', [userId, today]);
    const field = kind === 'chat' ? 'chat_count' : 'game_count';
    const claimed = kind === 'chat' ? 'chat_claimed' : 'game_claimed';
    const target = kind === 'chat' ? 5 : 1;
    const reward = kind === 'chat' ? 20 : 15;
    const { rows } = await client.query(`UPDATE daily_quests SET ${field}=${field}+1 WHERE user_id=$1 AND quest_date=$2 RETURNING *`, [userId, today]);
    let earned = 0;
    const q = rows[0];
    if (q[field] >= target && !q[claimed]) {
      await client.query(`UPDATE daily_quests SET ${claimed}=TRUE WHERE user_id=$1 AND quest_date=$2`, [userId, today]);
      await client.query('UPDATE users SET coins=coins+$1 WHERE id=$2', [reward, userId]);
      q[claimed] = true;
      earned = reward;
    }
    await client.query('COMMIT');
    return { earned, quest: q };
  } catch (e) { await client.query('ROLLBACK'); throw e; }
  finally { client.release(); }
}
async function getQuestState(userId) {
  const today = utcDate();
  await pool.query('INSERT INTO daily_quests(user_id, quest_date) VALUES($1,$2) ON CONFLICT DO NOTHING', [userId, today]);
  const { rows } = await pool.query('SELECT * FROM daily_quests WHERE user_id=$1 AND quest_date=$2', [userId, today]);
  return rows[0];
}
async function logMod(actorId, targetId, action, reason = '', details = {}) {
  await pool.query('INSERT INTO moderation_logs(actor_id,target_id,action,reason,details) VALUES($1,$2,$3,$4,$5)', [actorId, targetId, action, reason, JSON.stringify(details)]);
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'Evergreen Web' }));
app.post('/api/auth/register', authLimiter, async (req, res, next) => {
  try {
    const username = String(req.body.username || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) return res.status(400).json({ error: 'Username must be 3–24 letters, numbers or underscores.' });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (password.length < 10 || password.length > 128) return res.status(400).json({ error: 'Password must be at least 10 characters.' });
    const hash = await bcrypt.hash(password, 12);
    const { rows } = await pool.query('INSERT INTO users(username,email,password_hash,display_name) VALUES($1,$2,$3,$1) RETURNING *', [username, email || null, hash]);
    await new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
    req.session.userId = rows[0].id;
    const reward = await awardLogin(rows[0].id);
    res.status(201).json({ user: safeUser(await getUser(rows[0].id)), loginReward: reward });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'That username or email is already registered.' });
    next(e);
  }
});
app.post('/api/auth/login', authLimiter, async (req, res, next) => {
  try {
    const identity = String(req.body.identity || '').trim();
    const password = String(req.body.password || '');
    const { rows } = await pool.query('SELECT * FROM users WHERE LOWER(username)=LOWER($1) OR LOWER(email)=LOWER($1) LIMIT 1', [identity]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: 'Incorrect username/email or password.' });
    const suspension = await checkSuspension(user);
    if (suspension) return res.status(403).json({ error: suspension });
    await new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
    req.session.userId = user.id;
    const reward = await awardLogin(user.id);
    res.json({ user: safeUser(await getUser(user.id)), loginReward: reward });
  } catch (e) { next(e); }
});
app.post('/api/auth/logout', (req, res) => req.session.destroy(() => { res.clearCookie('evergreen.sid'); res.json({ ok: true }); }));
app.get('/api/me', requireAuth, async (req, res, next) => {
  try {
    const [user, quests, inventory, customRoles] = await Promise.all([
      getUser(req.session.userId), getQuestState(req.session.userId),
      pool.query('SELECT item_id FROM user_inventory WHERE user_id=$1 ORDER BY purchased_at DESC', [req.session.userId]),
      pool.query('SELECT id,name,color FROM custom_roles ORDER BY name')
    ]);
    res.json({ user: safeUser(user), quests, inventory: inventory.rows.map(x => x.item_id), customRoles: customRoles.rows });
  } catch (e) { next(e); }
});
app.patch('/api/profile', requireAuth, async (req, res, next) => {
  try {
    const display = String(req.body.displayName || '').trim().slice(0, 32);
    const bio = String(req.body.bio || '').trim().slice(0, 240);
    const avatarUrl = String(req.body.avatarUrl || '').trim().slice(0, 500);
    const bannerUrl = String(req.body.bannerUrl || '').trim().slice(0, 500);
    for (const value of [avatarUrl, bannerUrl]) { if (value && (!/^https:\/\//i.test(value) || !URL.canParse(value))) return res.status(400).json({ error: 'Profile image and banner links must be valid HTTPS URLs.' }); }
    const { rows } = await pool.query('UPDATE users SET display_name=$1,bio=$2,avatar_url=$3,banner_url=$4 WHERE id=$5 RETURNING *', [display || null, bio, avatarUrl || null, bannerUrl || null, req.session.userId]);
    res.json({ user: safeUser(rows[0]) });
  } catch (e) { next(e); }
});
app.post('/api/owner/claim', requireAuth, ownerLimiter, async (req, res, next) => {
  try {
    const setup = process.env.OWNER_SETUP_KEY;
    if (!setup) return res.status(503).json({ error: 'Owner setup is not enabled. Set OWNER_SETUP_KEY in the server environment first.' });
    if (String(req.body.code || '') !== setup) return res.status(403).json({ error: 'That setup code is not correct.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const found = await client.query("SELECT id FROM users WHERE role='OWNER' FOR UPDATE");
      if (found.rowCount) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'An Owner has already been claimed.' }); }
      await client.query("UPDATE users SET role='OWNER', staff_level=100 WHERE id=$1", [req.session.userId]);
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; }
    finally { client.release(); }
    res.json({ user: safeUser(await getUser(req.session.userId)), message: 'Owner role claimed. Remove or rotate OWNER_SETUP_KEY in your hosting settings.' });
  } catch (e) { next(e); }
});

// Real-time community chat. All messages are persisted before broadcast.
io.engine.use(sessionMiddleware);
const onlineSockets = new Map();
io.use(async (socket, next) => {
  try {
    const id = socket.request.session?.userId;
    if (!id) return next(new Error('Sign in to use chat.'));
    const user = await getUser(id);
    if (!user || await checkSuspension(user)) return next(new Error('This account cannot use chat.'));
    socket.user = user;
    next();
  } catch (e) { next(e); }
});
io.on('connection', async socket => {
  const user = socket.user;
  onlineSockets.set(socket.id, Number(user.id));
  io.emit('presence:update', { online: new Set(onlineSockets.values()).size });
  const channel = 'general';
  socket.join(`chat:${channel}`);
  socket.emit('chat:history', (await pool.query(
    `SELECT m.id,m.channel,m.message,m.created_at,u.id AS user_id,u.username,u.display_name,u.role,u.avatar_url,u.name_color,u.name_effect,u.profile_title,u.title_color,u.pet
     FROM (SELECT * FROM chat_messages WHERE channel=$1 ORDER BY id DESC LIMIT 80) m JOIN users u ON u.id=m.user_id ORDER BY m.id ASC`, [channel]
  )).rows);
  socket.on('disconnect', () => { onlineSockets.delete(socket.id); io.emit('presence:update', { online: new Set(onlineSockets.values()).size }); });
  socket.on('chat:join', async name => {
    const ch = String(name || 'general');
    if (!CHANNELS.has(ch)) return socket.emit('chat:error', 'Unknown channel.');
    for (const c of CHANNELS) socket.leave(`chat:${c}`);
    socket.join(`chat:${ch}`);
    const history = await pool.query(
      `SELECT m.id,m.channel,m.message,m.created_at,u.id AS user_id,u.username,u.display_name,u.role,u.avatar_url,u.name_color,u.name_effect,u.profile_title,u.title_color,u.pet
       FROM (SELECT * FROM chat_messages WHERE channel=$1 ORDER BY id DESC LIMIT 80) m JOIN users u ON u.id=m.user_id ORDER BY m.id ASC`, [ch]
    );
    socket.emit('chat:history', history.rows);
  });
  socket.on('chat:message', async data => {
    try {
      const lastChatAt = socket.data.lastChatAt || 0;
      if (Date.now() - lastChatAt < 700) return socket.emit('chat:error', 'Slow down a little before sending another message.');
      socket.data.lastChatAt = Date.now();
      const ch = String(data?.channel || 'general');
      const message = String(data?.message || '').trim().slice(0, 1500);
      if (!CHANNELS.has(ch) || !message) return;
      const current = await getUser(user.id);
      const now = Date.now();
      if (current.is_banned && (!current.banned_until || new Date(current.banned_until).getTime() > now)) return socket.emit('chat:error', 'Your account is banned.');
      if (current.is_muted && (!current.muted_until || new Date(current.muted_until).getTime() > now)) return socket.emit('chat:error', 'You are muted.');
      if (current.timeout_until && new Date(current.timeout_until).getTime() > now) return socket.emit('chat:error', 'You are timed out.');
      const { rows } = await pool.query('INSERT INTO chat_messages(user_id,channel,message) VALUES($1,$2,$3) RETURNING id,channel,message,created_at', [user.id, ch, message]);
      const packet = { ...rows[0], user_id: user.id, username: current.username, display_name: current.display_name, role: current.role, avatar_url: current.avatar_url, name_color: current.name_color, name_effect: current.name_effect, profile_title: current.profile_title, title_color: current.title_color, pet: current.pet };
      io.to(`chat:${ch}`).emit('chat:message', packet);
      const progress = await questProgress(user.id, 'chat');
      if (progress.earned) socket.emit('rewards:earned', { coins: progress.earned, reason: 'Daily chat quest complete!' });
    } catch (e) { socket.emit('chat:error', 'Message could not be sent.'); }
  });
});

app.get('/api/music/search', requireAuth, musicLimiter, async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 120);
  if (!q) return res.json({ items: [] });
  if (!process.env.YOUTUBE_API_KEY) return res.status(503).json({ error: 'Music search is not configured yet. Add YOUTUBE_API_KEY to the server environment.' });
  try {
    const url = new URL('https://www.googleapis.com/youtube/v3/search');
    url.search = new URLSearchParams({ part: 'snippet', type: 'video', videoCategoryId: '10', maxResults: '12', q, key: process.env.YOUTUBE_API_KEY }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
    const data = await response.json();
    if (!response.ok) return res.status(502).json({ error: data.error?.message || 'Music search failed.' });
    res.json({ items: (data.items || []).filter(x => x.id?.videoId).map(x => ({
      videoId: x.id.videoId, title: x.snippet.title, artist: x.snippet.channelTitle,
      thumbnail: x.snippet.thumbnails?.high?.url || x.snippet.thumbnails?.medium?.url || ''
    })) });
  } catch (e) { res.status(502).json({ error: 'Could not reach music search right now.' }); }
});
app.get('/api/playlists', requireAuth, async (req, res, next) => {
  try { const { rows } = await pool.query('SELECT id,name,tracks,created_at FROM playlists WHERE user_id=$1 ORDER BY created_at DESC', [req.session.userId]); res.json({ playlists: rows }); }
  catch (e) { next(e); }
});
app.post('/api/playlists', requireAuth, async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim().slice(0, 50);
    if (!name) return res.status(400).json({ error: 'Give your playlist a name.' });
    const { rows } = await pool.query('INSERT INTO playlists(user_id,name) VALUES($1,$2) RETURNING id,name,tracks,created_at', [req.session.userId, name]);
    res.status(201).json({ playlist: rows[0] });
  } catch (e) { next(e); }
});
app.post('/api/playlists/:id/tracks', requireAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const track = req.body.track || {};
    if (!/^[\w-]{6,20}$/.test(String(track.videoId || '')) || !track.title) return res.status(400).json({ error: 'That track could not be added.' });
    const { rows } = await pool.query('SELECT id,tracks FROM playlists WHERE id=$1 AND user_id=$2', [id, req.session.userId]);
    if (!rows[0]) return res.status(404).json({ error: 'Playlist not found.' });
    const tracks = Array.isArray(rows[0].tracks) ? rows[0].tracks : [];
    if (tracks.length >= 200) return res.status(400).json({ error: 'A playlist can hold up to 200 tracks.' });
    tracks.push({ videoId: track.videoId, title: String(track.title).slice(0, 180), artist: String(track.artist || '').slice(0, 120), thumbnail: String(track.thumbnail || '').slice(0, 500) });
    const updated = await pool.query('UPDATE playlists SET tracks=$1 WHERE id=$2 RETURNING id,name,tracks', [JSON.stringify(tracks), id]);
    res.json({ playlist: updated.rows[0] });
  } catch (e) { next(e); }
});
app.delete('/api/playlists/:id', requireAuth, async (req, res, next) => {
  try { await pool.query('DELETE FROM playlists WHERE id=$1 AND user_id=$2', [Number(req.params.id), req.session.userId]); res.json({ ok: true }); }
  catch (e) { next(e); }
});

app.get('/api/cinema/search', requireAuth, cinemaLimiter, async (req, res) => {
  const q = String(req.query.q || 'feature films').trim().slice(0, 120);
  try {
    const search = new URL('https://archive.org/advancedsearch.php');
    search.search = new URLSearchParams({ q: `mediatype:movies AND (${q.replace(/[+&|!(){}\[\]^"~*?:\\]/g, ' ')})`, 'fl[]': 'identifier,title,year,creator', rows: '18', page: '1', output: 'json' }).toString();
    const response = await fetch(search, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('Archive search unavailable');
    const data = await response.json();
    res.json({ items: (data.response?.docs || []).map(item => ({ identifier: item.identifier, title: item.title || item.identifier, year: item.year || '', creator: item.creator || '' })) });
  } catch (e) { res.status(502).json({ error: 'Cinema search is temporarily unavailable.' }); }
});

app.post('/api/ai/chat', requireAuth, aiLimiter, async (req, res) => {
  if (!process.env.AI_API_KEY) return res.status(503).json({ error: 'AI is not configured yet. Add AI_API_KEY to the server environment.' });
  const messages = Array.isArray(req.body.messages) ? req.body.messages.slice(-12) : [];
  const clean = messages.map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '').slice(0, 4000) })).filter(m => m.content);
  if (!clean.length) return res.status(400).json({ error: 'Write a message first.' });
  try {
    const base = String(process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    const response = await fetch(`${base}/chat/completions`, {
      method: 'POST', signal: AbortSignal.timeout(45000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.AI_API_KEY}` },
      body: JSON.stringify({ model: process.env.AI_MODEL || 'gpt-4o-mini', temperature: 0.7, messages: [
        { role: 'system', content: 'You are Evergreen AI, a friendly, capable assistant inside the Evergreen community. Be helpful, clear, and honest. Do not claim to access private Evergreen accounts or data.' },
        ...clean
      ] })
    });
    const data = await response.json();
    if (!response.ok) return res.status(502).json({ error: data.error?.message || 'The AI provider returned an error.' });
    res.json({ reply: data.choices?.[0]?.message?.content || 'I could not create a response.' });
  } catch (e) { res.status(502).json({ error: 'AI could not be reached right now.' }); }
});

app.get('/api/shop', requireAuth, async (req, res, next) => {
  try { const { rows } = await pool.query('SELECT item_id FROM user_inventory WHERE user_id=$1', [req.session.userId]); res.json({ items: SHOP_ITEMS, owned: rows.map(x => x.item_id) }); }
  catch (e) { next(e); }
});
app.post('/api/shop/buy', requireAuth, async (req, res, next) => {
  const item = SHOP_ITEMS.find(x => x.id === req.body.itemId);
  if (!item) return res.status(404).json({ error: 'Shop item not found.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query('SELECT coins FROM users WHERE id=$1 FOR UPDATE', [req.session.userId]);
    const owned = await client.query('SELECT 1 FROM user_inventory WHERE user_id=$1 AND item_id=$2', [req.session.userId, item.id]);
    if (item.category === 'streakFreeze') {
      if (found.rows[0].coins < item.price) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Not enough coins.' }); }
      await client.query('UPDATE users SET coins=coins-$1, streak_freezes=streak_freezes+1 WHERE id=$2', [item.price, req.session.userId]);
    } else {
      if (owned.rowCount) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'You already own this item.' }); }
      if (found.rows[0].coins < item.price) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Not enough coins.' }); }
      await client.query('UPDATE users SET coins=coins-$1 WHERE id=$2', [item.price, req.session.userId]);
      await client.query('INSERT INTO user_inventory(user_id,item_id) VALUES($1,$2)', [req.session.userId, item.id]);
    }
    await client.query('COMMIT');
    res.json({ user: safeUser(await getUser(req.session.userId)), message: item.category === 'streakFreeze' ? 'One streak freeze added. It will be used automatically if you miss one day.' : 'Item purchased! Equip it from your inventory.' });
  } catch (e) { await client.query('ROLLBACK'); next(e); }
  finally { client.release(); }
});
app.post('/api/shop/equip', requireAuth, async (req, res, next) => {
  try {
    const item = SHOP_ITEMS.find(x => x.id === req.body.itemId);
    if (!item || item.category === 'streakFreeze') return res.status(400).json({ error: 'That item cannot be equipped.' });
    const owns = await pool.query('SELECT 1 FROM user_inventory WHERE user_id=$1 AND item_id=$2', [req.session.userId, item.id]);
    if (!owns.rowCount) return res.status(403).json({ error: 'Buy that item before equipping it.' });
    const field = COSMETIC_FIELDS[item.category];
    const value = item.category === 'background' ? item.preview : item.value;
    const allowedFields = Object.values(COSMETIC_FIELDS);
    if (!allowedFields.includes(field)) return res.status(400).json({ error: 'Invalid cosmetic category.' });
    const sql = `UPDATE users SET ${field}=$1 WHERE id=$2 RETURNING *`;
    const { rows } = await pool.query(sql, [value, req.session.userId]);
    res.json({ user: safeUser(rows[0]), message: `${item.name} equipped.` });
  } catch (e) { next(e); }
});

app.get('/api/quests', requireAuth, async (req, res, next) => {
  try { res.json({ quests: await getQuestState(req.session.userId) }); }
  catch (e) { next(e); }
});
app.post('/api/quests/game-complete', requireAuth, async (req, res, next) => {
  try {
    const progress = await questProgress(req.session.userId, 'game');
    res.json({ earned: progress.earned, quests: await getQuestState(req.session.userId), user: safeUser(await getUser(req.session.userId)) });
  } catch (e) { next(e); }
});

app.get('/api/mod/users', requireAuth, requireStaff(50), async (_req, res, next) => {
  try {
    const { rows } = await pool.query(`SELECT id,username,display_name,role,coins,streak,is_banned,banned_until,is_muted,muted_until,timeout_until,avatar_url,banner_url,created_at FROM users ORDER BY created_at DESC LIMIT 200`);
    res.json({ users: rows });
  } catch (e) { next(e); }
});
app.get('/api/mod/logs', requireAuth, requireStaff(50), async (_req, res, next) => {
  try {
    const { rows } = await pool.query(`SELECT l.*,a.username AS actor_name,t.username AS target_name FROM moderation_logs l LEFT JOIN users a ON a.id=l.actor_id LEFT JOIN users t ON t.id=l.target_id ORDER BY l.id DESC LIMIT 100`);
    res.json({ logs: rows });
  } catch (e) { next(e); }
});
app.get('/api/mod/roles', requireAuth, requireStaff(50), async (_req, res, next) => {
  try { const { rows } = await pool.query('SELECT * FROM custom_roles ORDER BY name'); res.json({ systemRoles: SYSTEM_ROLES, customRoles: rows }); }
  catch (e) { next(e); }
});
app.post('/api/mod/roles', requireAuth, requireStaff(80), async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim().toUpperCase().replace(/[^A-Z0-9 _-]/g, '').slice(0, 32);
    const color = /^#[0-9a-fA-F]{6}$/.test(req.body.color) ? req.body.color : '#a6d9b5';
    if (!name || SYSTEM_ROLES.includes(name)) return res.status(400).json({ error: 'Choose a unique custom role name.' });
    const requestedValue = Number(req.body.level || 0);
    const requestedLevel = [0, 50, 80].includes(requestedValue) ? requestedValue : 0;
    if (requestedLevel > 50 && req.staffUser.role !== 'OWNER') return res.status(403).json({ error: 'Only the Owner can create custom roles with Admin-level permissions.' });
    const { rows } = await pool.query('INSERT INTO custom_roles(name,color,permissions,created_by) VALUES($1,$2,$3,$4) RETURNING *', [name, color, JSON.stringify({ level: requestedLevel, chat: true }), req.staffUser.id]);
    await logMod(req.staffUser.id, null, 'create_role', `Created ${name}`, { roleId: rows[0].id });
    res.status(201).json({ role: rows[0] });
  } catch (e) { if (e.code === '23505') return res.status(409).json({ error: 'That role already exists.' }); next(e); }
});
app.post('/api/mod/action', requireAuth, requireStaff(50), async (req, res, next) => {
  try {
    const targetId = Number(req.body.userId);
    const action = String(req.body.action || '');
    const reason = String(req.body.reason || '').trim().slice(0, 500);
    const hours = Math.max(1, Math.min(24 * 365, Number(req.body.hours || 24)));
    if (!Number.isSafeInteger(targetId) || targetId <= 0) return res.status(400).json({ error: 'Select a valid account.' });
    const target = await getUser(targetId);
    if (!target) return res.status(404).json({ error: 'Account not found.' });
    if (target.role === 'OWNER') return res.status(403).json({ error: 'The Owner account is protected from all staff moderation and role changes.' });
    const actor = req.staffUser;
    const actorLevel = req.staffLevel, targetLevel = await permissionLevel(target);
    if (actor.role !== 'OWNER' && targetLevel >= actorLevel) return res.status(403).json({ error: 'You cannot moderate someone with an equal or higher role.' });
    const modOnly = ['warn', 'mute', 'unmute', 'timeout'];
    const adminOnly = ['ban', 'unban', 'give_coins', 'take_coins', 'remove_avatar', 'remove_banner', 'set_role'];
    if (modOnly.includes(action) && actorLevel < 50) return res.status(403).json({ error: 'Moderator permission required.' });
    if (adminOnly.includes(action) && actorLevel < 80) return res.status(403).json({ error: 'Admin permission required.' });
    let detail = {};
    if (action === 'warn') {
      await pool.query('INSERT INTO warnings(user_id,actor_id,reason) VALUES($1,$2,$3)', [targetId, actor.id, reason || 'No reason provided']);
    } else if (action === 'mute') {
      await pool.query('UPDATE users SET is_muted=TRUE,muted_until=$1 WHERE id=$2', [new Date(Date.now() + hours * 3600000), targetId]); detail.hours = hours;
    } else if (action === 'unmute') {
      await pool.query('UPDATE users SET is_muted=FALSE,muted_until=NULL WHERE id=$1', [targetId]);
    } else if (action === 'timeout') {
      await pool.query('UPDATE users SET timeout_until=$1 WHERE id=$2', [new Date(Date.now() + hours * 3600000), targetId]); detail.hours = hours;
    } else if (action === 'ban') {
      const permanent = !!req.body.permanent;
      await pool.query('UPDATE users SET is_banned=TRUE,ban_reason=$1,banned_until=$2 WHERE id=$3', [reason || 'No reason provided', permanent ? null : new Date(Date.now() + hours * 3600000), targetId]); detail.permanent = permanent; detail.hours = permanent ? null : hours;
    } else if (action === 'unban') {
      await pool.query('UPDATE users SET is_banned=FALSE,ban_reason=NULL,banned_until=NULL WHERE id=$1', [targetId]);
    } else if (action === 'give_coins' || action === 'take_coins') {
      const amount = Math.max(1, Math.min(100000, Math.floor(Number(req.body.amount || 0))));
      if (!amount) return res.status(400).json({ error: 'Enter a coin amount.' });
      if (action === 'give_coins') await pool.query('UPDATE users SET coins=coins+$1 WHERE id=$2', [amount, targetId]);
      else await pool.query('UPDATE users SET coins=GREATEST(0,coins-$1) WHERE id=$2', [amount, targetId]);
      detail.amount = amount;
    } else if (action === 'remove_avatar') {
      await pool.query('UPDATE users SET avatar_url=NULL WHERE id=$1', [targetId]);
    } else if (action === 'remove_banner') {
      await pool.query('UPDATE users SET banner_url=NULL WHERE id=$1', [targetId]);
    } else if (action === 'set_role') {
      const role = String(req.body.role || '').toUpperCase();
      if (!SYSTEM_ROLES.includes(role) && !/^[A-Z0-9 _-]{2,32}$/.test(role)) return res.status(400).json({ error: 'Invalid role.' });
      if (role === 'OWNER') return res.status(403).json({ error: 'Owner is claimed only through the one-time protected setup flow.' });
      if (role === 'ADMIN' && actor.role !== 'OWNER') return res.status(403).json({ error: 'Only the Owner can assign Admin.' });
      let newRoleLevel = ROLE_LEVEL[role] ?? 0;
      if (!SYSTEM_ROLES.includes(role)) {
        const found = await pool.query('SELECT permissions FROM custom_roles WHERE name=$1', [role]);
        if (!found.rowCount) return res.status(400).json({ error: 'That custom role does not exist.' });
        newRoleLevel = Math.max(0, Math.min(80, Number(found.rows[0].permissions?.level || 0)));
        if (newRoleLevel >= actorLevel && actor.role !== 'OWNER') return res.status(403).json({ error: 'You cannot assign a custom role with equal or greater permissions than your own.' });
      }
      await pool.query('UPDATE users SET role=$1, staff_level=$2 WHERE id=$3', [role, newRoleLevel, targetId]); detail.role = role; detail.staffLevel = newRoleLevel;
    } else {
      return res.status(400).json({ error: 'Unknown moderation action.' });
    }
    await logMod(actor.id, targetId, action, reason, detail);
    const fresh = await getUser(targetId);
    io.emit('staff:user-updated', { userId: targetId, role: fresh.role, banned: fresh.is_banned, muted: fresh.is_muted });
    res.json({ ok: true, user: { id: fresh.id, username: fresh.username, role: fresh.role, coins: fresh.coins } });
  } catch (e) { next(e); }
});
app.post('/api/mod/giveaways', requireAuth, requireStaff(80), async (req, res, next) => {
  try {
    const title = String(req.body.title || '').trim().slice(0, 80);
    const coins = Math.max(1, Math.min(1000000, Math.floor(Number(req.body.coins || 0))));
    const winners = Math.max(1, Math.min(20, Math.floor(Number(req.body.winners || 1))));
    const minutes = Math.max(1, Math.min(10080, Math.floor(Number(req.body.minutes || 60))));
    if (!title || !coins) return res.status(400).json({ error: 'Enter a title and a coin prize.' });
    const { rows } = await pool.query('INSERT INTO giveaways(title,prize_coins,winner_count,ends_at,created_by) VALUES($1,$2,$3,$4,$5) RETURNING *', [title, coins, winners, new Date(Date.now() + minutes * 60000), req.staffUser.id]);
    await logMod(req.staffUser.id, null, 'create_giveaway', title, { giveawayId: rows[0].id, coins, winners, minutes });
    res.status(201).json({ giveaway: rows[0] });
  } catch (e) { next(e); }
});
async function drawGiveaway(id) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query('SELECT * FROM giveaways WHERE id=$1 FOR UPDATE', [id]);
    const giveaway = found.rows[0];
    if (!giveaway || giveaway.drawn || new Date(giveaway.ends_at).getTime() > Date.now()) { await client.query('COMMIT'); return; }
    const entries = await client.query('SELECT user_id FROM giveaway_entries WHERE giveaway_id=$1', [id]);
    const poolIds = entries.rows.map(x => Number(x.user_id));
    for (let i = poolIds.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [poolIds[i], poolIds[j]] = [poolIds[j], poolIds[i]]; }
    const winners = poolIds.slice(0, giveaway.winner_count);
    for (const winner of winners) await client.query('UPDATE users SET coins=coins+$1 WHERE id=$2', [giveaway.prize_coins, winner]);
    await client.query('UPDATE giveaways SET drawn=TRUE,winners=$1 WHERE id=$2', [winners, id]);
    await client.query('COMMIT');
    io.emit('giveaway:drawn', { id: Number(id), winners, prizeCoins: giveaway.prize_coins, title: giveaway.title });
  } catch (e) { await client.query('ROLLBACK'); }
  finally { client.release(); }
}
app.get('/api/giveaways', requireAuth, async (_req, res, next) => {
  try {
    const expired = await pool.query('SELECT id FROM giveaways WHERE drawn=FALSE AND ends_at<=NOW()');
    for (const item of expired.rows) await drawGiveaway(item.id);
    const { rows } = await pool.query(`SELECT g.*,u.username AS creator,(SELECT COUNT(*) FROM giveaway_entries e WHERE e.giveaway_id=g.id) AS entries FROM giveaways g LEFT JOIN users u ON u.id=g.created_by ORDER BY g.created_at DESC LIMIT 30`);
    res.json({ giveaways: rows });
  } catch (e) { next(e); }
});
app.post('/api/giveaways/:id/enter', requireAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const found = await pool.query('SELECT * FROM giveaways WHERE id=$1', [id]);
    if (!found.rows[0] || found.rows[0].drawn || new Date(found.rows[0].ends_at).getTime() <= Date.now()) return res.status(400).json({ error: 'This giveaway is closed.' });
    await pool.query('INSERT INTO giveaway_entries(giveaway_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [id, req.session.userId]);
    res.json({ ok: true, message: 'You are entered!' });
  } catch (e) { next(e); }
});

app.get('/api/staff/claim-status', requireAuth, async (_req, res) => {
  const { rows } = await pool.query("SELECT EXISTS(SELECT 1 FROM users WHERE role='OWNER') AS claimed");
  res.json({ enabled: !!process.env.OWNER_SETUP_KEY, claimed: rows[0].claimed });
});

app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Evergreen hit a server error. Check the server logs for details.' });
});

async function start() {
  await initDb();
  setInterval(async () => {
    try {
      const { rows } = await pool.query('SELECT id FROM giveaways WHERE drawn=FALSE AND ends_at<=NOW() LIMIT 50');
      for (const g of rows) await drawGiveaway(g.id);
    } catch (e) { console.error('Giveaway draw check failed:', e.message); }
  }, 30000).unref();
  server.listen(PORT, () => console.log(`Evergreen Web is running on port ${PORT}`));
}
start().catch(err => { console.error('Could not start Evergreen:', err); process.exit(1); });
