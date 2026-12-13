import {
  getBirthdays, getUnansweredBirthdayPrompts, markBirthdayReminded,
  hasBirthdayNotification, markBirthdayNotification
} from './database.js';

export function parseBirthday(text) {
  const s = String(text).trim();
  let m = s.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-]\d{2,4})?$/);
  if (!m) return null;
  const a = Number(m[1]), b = Number(m[2]);
  let day, month;
  if (a > 12) { day = a; month = b; }
  else if (b > 12) { month = a; day = b; }
  else { day = a; month = b; }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const test = new Date(Date.UTC(2024, month - 1, day));
  if (test.getUTCMonth() !== month - 1 || test.getUTCDate() !== day) return null;
  return `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function dhakaToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.BIRTHDAY_TIMEZONE || 'Asia/Dhaka',
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return { year: Number(values.year), month: Number(values.month), day: Number(values.day) };
}

function birthdayCountdown(monthDay) {
  const [month, day] = monthDay.split('-').map(Number);
  const today = dhakaToday();
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  let year = today.year;
  let nextUtc = Date.UTC(year, month - 1, day);
  if (nextUtc < todayUtc) {
    year += 1;
    nextUtc = Date.UTC(year, month - 1, day);
  }
  return { days: Math.round((nextUtc - todayUtc) / 86400000), year };
}

export async function runBirthdayChecks(sock) {
  for (const row of getUnansweredBirthdayPrompts()) {
    await sock.sendMessage(row.group_jid, {
      text: `@${row.user_jid.split('@')[0]} tomar birthday ta ekhono paini 😅 Date ta DD/MM format-e bolo.`,
      mentions: [row.user_jid]
    });
    markBirthdayReminded(row.group_jid, row.user_jid);
  }

  for (const row of getBirthdays()) {
    const { days, year } = birthdayCountdown(row.birthday);
    if (![7, 1, 0].includes(days)) continue;
    if (hasBirthdayNotification(row.group_jid, row.user_jid, year, days)) continue;

    const note = days === 0 ? '🎂 Aj tomar birthday! Happy Birthday!' :
      `🎉 Tomar birthday ar ${days} din baki!`;
    await sock.sendMessage(row.group_jid, {
      text: `@${row.user_jid.split('@')[0]} ${note}`,
      mentions: [row.user_jid]
    });
    markBirthdayNotification(row.group_jid, row.user_jid, year, days);
  }
}
