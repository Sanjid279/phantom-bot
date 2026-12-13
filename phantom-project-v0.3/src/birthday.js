import {
  getBirthdays, getUnansweredBirthdayPrompts, markBirthdayReminded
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

function daysUntil(monthDay) {
  const [month, day] = monthDay.split('-').map(Number);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(today.getFullYear(), month - 1, day);
  if (next < today) next = new Date(today.getFullYear() + 1, month - 1, day);
  return Math.round((next - today) / 86400000);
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
    const days = daysUntil(row.birthday);
    if ([7, 1, 0].includes(days)) {
      const note = days === 0 ? '🎂 Aj tomar birthday! Happy Birthday!' :
        `🎉 Tomar birthday ar ${days} din baki!`;
      await sock.sendMessage(row.group_jid, {
        text: `@${row.user_jid.split('@')[0]} ${note}`,
        mentions: [row.user_jid]
      });
    }
  }
}
