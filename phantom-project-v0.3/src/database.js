import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

fs.mkdirSync('./data', { recursive: true });
const db = new Database(path.resolve('./data/phantom.sqlite'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS members (
  group_jid TEXT NOT NULL,
  user_jid TEXT NOT NULL,
  xp INTEGER NOT NULL DEFAULT 0,
  messages INTEGER NOT NULL DEFAULT 0,
  last_xp_at INTEGER NOT NULL DEFAULT 0,
  birthday TEXT,
  birthday_prompt_at INTEGER,
  birthday_reminded INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (group_jid, user_jid)
);

CREATE TABLE IF NOT EXISTS member_intros (
  group_jid TEXT NOT NULL,
  user_jid TEXT NOT NULL,
  name TEXT,
  home TEXT,
  age TEXT,
  study TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (group_jid, user_jid)
);

CREATE TABLE IF NOT EXISTS group_rules (
  group_jid TEXT PRIMARY KEY,
  rules TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS member_warnings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_jid TEXT NOT NULL,
  user_jid TEXT NOT NULL,
  reason TEXT,
  warned_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS link_warnings (
  group_jid TEXT NOT NULL,
  user_jid TEXT NOT NULL,
  warning_count INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (group_jid, user_jid)
);


CREATE TABLE IF NOT EXISTS daily_activity (
  group_jid TEXT NOT NULL,
  user_jid TEXT NOT NULL,
  activity_date TEXT NOT NULL,
  xp INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (group_jid, user_jid, activity_date)
);

CREATE TABLE IF NOT EXISTS daily_claims (
  group_jid TEXT NOT NULL,
  user_jid TEXT NOT NULL,
  last_claim_date TEXT NOT NULL,
  streak INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (group_jid, user_jid)
);

CREATE TABLE IF NOT EXISTS birthday_notifications (
  group_jid TEXT NOT NULL,
  user_jid TEXT NOT NULL,
  birthday_year INTEGER NOT NULL,
  days_before INTEGER NOT NULL,
  PRIMARY KEY (group_jid, user_jid, birthday_year, days_before)
);
`);

const getMemberStmt = db.prepare(
  'SELECT * FROM members WHERE group_jid = ? AND user_jid = ?'
);
const ensureMemberStmt = db.prepare(
  'INSERT OR IGNORE INTO members (group_jid, user_jid) VALUES (@group_jid, @user_jid)'
);
const addMessageStmt = db.prepare(
  'UPDATE members SET messages = messages + 1 WHERE group_jid = ? AND user_jid = ?'
);
const addXpStmt = db.prepare(
  'UPDATE members SET xp = xp + ?, last_xp_at = ? WHERE group_jid = ? AND user_jid = ?'
);

export function ensureMember(groupJid, userJid) {
  ensureMemberStmt.run({ group_jid: groupJid, user_jid: userJid });
  return getMemberStmt.get(groupJid, userJid);
}

export function recordMessage(groupJid, userJid, cooldownSeconds = 60, earnXp = true, earnDailyXp = true) {
  const now = Math.floor(Date.now() / 1000);
  ensureMember(groupJid, userJid);
  addMessageStmt.run(groupJid, userJid);
  const member = getMemberStmt.get(groupJid, userJid);

  // Commands count as messages but never award XP.
  if (!earnXp) return { earned: 0, dailyEarned: 0, member };

  let earned = 0;
  if (now - member.last_xp_at >= cooldownSeconds) {
    addXpStmt.run(1, now, groupJid, userJid);
    earned = 1;
  }

  let dailyEarned = 0;
  if (earnDailyXp) {
    const today = dhakaDateKey();
    db.prepare(`
      INSERT INTO daily_activity (group_jid, user_jid, activity_date, xp)
      VALUES (?, ?, ?, 1)
      ON CONFLICT(group_jid, user_jid, activity_date)
      DO UPDATE SET xp = xp + 1
    `).run(groupJid, userJid, today);
    dailyEarned = 1;
  }

  return { earned, dailyEarned, member: getMemberStmt.get(groupJid, userJid) };
}

export function getDailyLeaderboard(groupJid, limit = 3) {
  return db.prepare(`
    SELECT user_jid, xp FROM daily_activity
    WHERE group_jid = ? AND activity_date = ?
    ORDER BY xp DESC, user_jid ASC
    LIMIT ?
  `).all(groupJid, dhakaDateKey(), limit);
}


export function getMember(groupJid, userJid) {
  return getMemberStmt.get(groupJid, userJid) ?? null;
}

export function getLeaderboard(groupJid, limit = 10) {
  return db.prepare(
    'SELECT user_jid, xp, messages FROM members WHERE group_jid = ? ORDER BY xp DESC, messages DESC LIMIT ?'
  ).all(groupJid, limit);
}

export function setBirthday(groupJid, userJid, birthday) {
  ensureMember(groupJid, userJid);
  db.prepare('UPDATE members SET birthday = ?, birthday_reminded = 0 WHERE group_jid = ? AND user_jid = ?')
    .run(birthday, groupJid, userJid);
}

export function getBirthday(groupJid, userJid) {
  return getMember(groupJid, userJid)?.birthday ?? null;
}

export function hasPendingBirthday(groupJid, userJid) {
  const member = getMember(groupJid, userJid);
  return Boolean(member && !member.birthday && member.birthday_prompt_at);
}

export function getBirthdays() {
  return db.prepare('SELECT group_jid, user_jid, birthday FROM members WHERE birthday IS NOT NULL').all();
}

export function markBirthdayPrompt(groupJid, userJid) {
  ensureMember(groupJid, userJid);
  db.prepare('UPDATE members SET birthday_prompt_at = ?, birthday_reminded = 0 WHERE group_jid = ? AND user_jid = ?')
    .run(Date.now(), groupJid, userJid);
}

export function getUnansweredBirthdayPrompts() {
  return db.prepare(`
    SELECT group_jid, user_jid FROM members
    WHERE birthday IS NULL AND birthday_prompt_at IS NOT NULL
      AND birthday_reminded = 0 AND birthday_prompt_at <= ?
  `).all(Date.now() - 24 * 60 * 60 * 1000);
}

export function markBirthdayReminded(groupJid, userJid) {
  db.prepare('UPDATE members SET birthday_reminded = 1 WHERE group_jid = ? AND user_jid = ?')
    .run(groupJid, userJid);
}


export function hasBirthdayNotification(groupJid, userJid, year, daysBefore) {
  return Boolean(db.prepare(
    'SELECT 1 FROM birthday_notifications WHERE group_jid = ? AND user_jid = ? AND birthday_year = ? AND days_before = ?'
  ).get(groupJid, userJid, year, daysBefore));
}

export function markBirthdayNotification(groupJid, userJid, year, daysBefore) {
  db.prepare(
    'INSERT OR IGNORE INTO birthday_notifications (group_jid, user_jid, birthday_year, days_before) VALUES (?, ?, ?, ?)'
  ).run(groupJid, userJid, year, daysBefore);
}



export function addMemberWarning(groupJid, userJid, reason, warnedBy) {
  db.prepare(
    'INSERT INTO member_warnings (group_jid, user_jid, reason, warned_by, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(groupJid, userJid, reason || null, warnedBy, Date.now());
  const count = db.prepare(
    'SELECT COUNT(*) AS count FROM member_warnings WHERE group_jid = ? AND user_jid = ?'
  ).get(groupJid, userJid).count;
  return { count, warnings: getMemberWarnings(groupJid, userJid) };
}

export function getMemberWarnings(groupJid, userJid, limit = 10) {
  return db.prepare(
    'SELECT reason, warned_by, created_at FROM member_warnings WHERE group_jid = ? AND user_jid = ? ORDER BY id DESC LIMIT ?'
  ).all(groupJid, userJid, limit);
}

export function resetMemberWarnings(groupJid, userJid) {
  return db.prepare(
    'DELETE FROM member_warnings WHERE group_jid = ? AND user_jid = ?'
  ).run(groupJid, userJid).changes;
}

export function addLinkWarning(groupJid, userJid) {
  const now = Date.now();
  db.prepare(`
    INSERT INTO link_warnings (group_jid, user_jid, warning_count, updated_at)
    VALUES (?, ?, 1, ?)
    ON CONFLICT(group_jid, user_jid)
    DO UPDATE SET warning_count = warning_count + 1, updated_at = excluded.updated_at
  `).run(groupJid, userJid, now);
  return db.prepare(
    'SELECT warning_count FROM link_warnings WHERE group_jid = ? AND user_jid = ?'
  ).get(groupJid, userJid).warning_count;
}


function dhakaDateKey() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.BIRTHDAY_TIMEZONE || 'Asia/Dhaka',
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + '-' + values.month + '-' + values.day;
}

export function claimDailyReward(groupJid, userJid) {
  ensureMember(groupJid, userJid);
  const today = dhakaDateKey();
  const existing = db.prepare(
    'SELECT last_claim_date, streak FROM daily_claims WHERE group_jid = ? AND user_jid = ?'
  ).get(groupJid, userJid);

  if (existing?.last_claim_date === today) {
    return { claimed: false, streak: existing.streak, reward: 0, xp: getMember(groupJid, userJid).xp };
  }

  const yesterdayDate = new Date(today + 'T00:00:00Z');
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
  const yesterday = yesterdayDate.toISOString().slice(0, 10);
  const streak = existing?.last_claim_date === yesterday ? existing.streak + 1 : 1;
  const reward = 5 + Math.min(streak - 1, 7);

  const transaction = db.transaction(() => {
    db.prepare(`
      INSERT INTO daily_claims (group_jid, user_jid, last_claim_date, streak)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(group_jid, user_jid)
      DO UPDATE SET last_claim_date = excluded.last_claim_date, streak = excluded.streak
    `).run(groupJid, userJid, today, streak);
    db.prepare('UPDATE members SET xp = xp + ? WHERE group_jid = ? AND user_jid = ?')
      .run(reward, groupJid, userJid);
  });
  transaction();

  return { claimed: true, streak, reward, xp: getMember(groupJid, userJid).xp };
}


export function setIntro(groupJid, userJid, fields) {
  ensureMember(groupJid, userJid);
  const current = getIntro(groupJid, userJid) || {};
  const merged = {
    name: fields.name ?? current.name ?? null,
    home: fields.home ?? current.home ?? null,
    age: fields.age ?? current.age ?? null,
    study: fields.study ?? current.study ?? null
  };
  db.prepare(`
    INSERT INTO member_intros (group_jid, user_jid, name, home, age, study, updated_at)
    VALUES (@group_jid, @user_jid, @name, @home, @age, @study, @updated_at)
    ON CONFLICT(group_jid, user_jid) DO UPDATE SET
      name = excluded.name, home = excluded.home, age = excluded.age,
      study = excluded.study, updated_at = excluded.updated_at
  `).run({ group_jid: groupJid, user_jid: userJid, ...merged, updated_at: Date.now() });
  return getIntro(groupJid, userJid);
}

export function getIntro(groupJid, userJid) {
  return db.prepare(
    'SELECT name, home, age, study FROM member_intros WHERE group_jid = ? AND user_jid = ?'
  ).get(groupJid, userJid) ?? null;
}


export function getGroupRules(groupJid) {
  return db.prepare('SELECT rules FROM group_rules WHERE group_jid = ?').get(groupJid)?.rules ?? null;
}

export function setGroupRules(groupJid, rules) {
  db.prepare(`
    INSERT INTO group_rules (group_jid, rules, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(group_jid) DO UPDATE SET rules = excluded.rules, updated_at = excluded.updated_at
  `).run(groupJid, rules, Date.now());
  return rules;
}


export function getGroupStats(groupJid) {
  return db.prepare(`
    SELECT
      COUNT(*) AS totalMembers,
      COALESCE(SUM(messages), 0) AS totalMessages,
      SUM(CASE WHEN messages > 0 THEN 1 ELSE 0 END) AS activeMembers
    FROM members WHERE group_jid = ?
  `).get(groupJid);
}
