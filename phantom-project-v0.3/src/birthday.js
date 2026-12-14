import {
  getBirthdays, getUnansweredBirthdayPrompts, markBirthdayReminded,
  hasBirthdayNotification, markBirthdayNotification
} from './database.js';

export function parseBirthday(text) {
  const banglaDigits = '০১২৩৪৫৬৭৮৯';
  const s = String(text).trim().toLowerCase()
    .replace(/[০-৯]/g, digit => String(banglaDigits.indexOf(digit)))
    .replace(/[,]/g, ' ').replace(/\s+/g, ' ');
  const monthNames = {
    jan: 1, january: 1, feb: 2, february: 2, febuary: 2, feburary: 2,
    mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
    jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
    oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
    'জানুয়ারি': 1, 'জানুয়ারি': 1, 'ফেব্রুয়ারি': 2, 'ফেব্রুয়ারি': 2,
    'মার্চ': 3, 'এপ্রিল': 4, 'মে': 5, 'জুন': 6, 'জুলাই': 7,
    'আগস্ট': 8, 'অগাস্ট': 8, 'সেপ্টেম্বর': 9, 'অক্টোবর': 10,
    'নভেম্বর': 11, 'ডিসেম্বর': 12
  };

  let day, month;
  // Extract a date even when it appears inside a longer Bangla/English sentence.
  const numeric = s.match(/(?:^|\D)(\d{1,2})[/-](\d{1,2})(?:[/-]\d{2,4})?(?!\d)/);
  if (numeric) {
    const a = Number(numeric[1]), b = Number(numeric[2]);
    if (a > 12) { day = a; month = b; }
    else if (b > 12) { month = a; day = b; }
    else { day = a; month = b; }
  } else {
    const monthPattern = Object.keys(monthNames).sort((a, b) => b.length - a.length).join('|');
    const beforeMonth = new RegExp('(?:^|[^a-z0-9])([0-9]{1,2})(?:st|nd|rd|th)?\\s+(' + monthPattern + ')(?=$|[^a-z])', 'i');
    const afterMonth = new RegExp('(?:^|[^a-z])(' + monthPattern + ')\\s+([0-9]{1,2})(?:st|nd|rd|th)?(?=$|[^0-9])', 'i');
    const named = s.match(beforeMonth) || s.match(afterMonth);
    if (!named) return null;
    if (/^\d/.test(named[1])) {
      day = Number(named[1]);
      month = monthNames[named[2]];
    } else {
      month = monthNames[named[1]];
      day = Number(named[2]);
    }
  }

  if (!month || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const test = new Date(Date.UTC(2024, month - 1, day));
  if (test.getUTCMonth() !== month - 1 || test.getUTCDate() !== day) return null;
  return String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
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
      text: `🌸💗🎀💗🌸\\n╭━━━〔 🌸 𝐁𝐈𝐑𝐓𝐇𝐃𝐀𝐘 𝐑𝐄𝐌𝐈𝐍𝐃𝐄𝐑 〕━━━╮\n│ 🎀 @${row.user_jid.split('@')[0]}\n│ তোমার জন্মদিনের তারিখ এখনো পাইনি।\n│ ✎ পাঠাও: *DD/MM* ফরম্যাটে\n╰━━━━━━ 💗 𝐇𝐔𝐉𝐔𝐑 💗 ━━━━━━╯\\n🌸💗━━━━━━━━━━━━💗🌸`,
      mentions: [row.user_jid]
    });
    markBirthdayReminded(row.group_jid, row.user_jid);
  }

  for (const row of getBirthdays()) {
    const { days, year } = birthdayCountdown(row.birthday);
    if (![7, 1, 0].includes(days)) continue;
    if (hasBirthdayNotification(row.group_jid, row.user_jid, year, days)) continue;

    const note = days === 0
      ? `🌸💗🎀💗🌸\\n╭━━━〔 💗 𝐇𝐀𝐏𝐏𝐘 𝐁𝐈𝐑𝐓𝐇𝐃𝐀𝐘 〕━━━╮\n│ 🎀 @${row.user_jid.split('@')[0]}\n│ 🎉 আজ তোমার বিশেষ দিন!\n│ Let the celebration begin!\n╰━━━━━━ 💗 𝐇𝐔𝐉𝐔𝐑 💗 ━━━━━━╯\\n🌸💗━━━━━━━━━━━━💗🌸`
      : `🌸💗🎀💗🌸\\n╭━━━〔 🌸 𝐁𝐈𝐑𝐓𝐇𝐃𝐀𝐘 𝐂𝐎𝐔𝐍𝐓𝐃𝐎𝐖𝐍 〕━━━╮\n│ 🌷 @${row.user_jid.split('@')[0]}\n│ তোমার বিশেষ দিন আর ${days} দিন বাকি!\n╰━━━━━━ 💗 𝐇𝐔𝐉𝐔𝐑 💗 ━━━━━━╯\\n🌸💗━━━━━━━━━━━━💗🌸`;
    await sock.sendMessage(row.group_jid, {
      text: note,
      mentions: [row.user_jid]
    });
    markBirthdayNotification(row.group_jid, row.user_jid, year, days);
  }
}

export function formatBirthdayCountdown(monthDay) {
  const [month, day] = monthDay.split('-').map(Number);
  const now = new Date();
  const dhakaOffsetMs = 6 * 60 * 60 * 1000;
  const dhakaNow = new Date(now.getTime() + dhakaOffsetMs);
  let year = dhakaNow.getUTCFullYear();
  let targetUtc;

  while (true) {
    const targetLocal = new Date(Date.UTC(year, month - 1, day));
    if (targetLocal.getUTCMonth() === month - 1 && targetLocal.getUTCDate() === day) {
      targetUtc = Date.UTC(year, month - 1, day) - dhakaOffsetMs;
      if (targetUtc > now.getTime()) break;
    }
    year += 1;
  }

  let remaining = Math.max(0, targetUtc - now.getTime());
  const days = Math.floor(remaining / 86400000);
  remaining %= 86400000;
  const hours = Math.floor(remaining / 3600000);
  remaining %= 3600000;
  const minutes = Math.floor(remaining / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  return { days, hours, minutes, seconds, year };
}
