import {
  getMember, getLeaderboard, setBirthday, getBirthday
} from './database.js';
import { parseBirthday } from './birthday.js';

const levelFor = xp => Math.floor(Math.sqrt(xp / 10)) + 1;

export async function handleCommand(sock, msg, groupJid, senderJid, text, ownerJid) {
  const body = text.trim();
  const [typedCommand, ...rest] = body.split(/\s+/);\n  const aliases = { '/b': '/birthday', '/bi': '/birthday', '/ra': '/rank', '/le': '/leaderboard', '/pr': '/profile' };\n  const command = aliases[typedCommand.toLowerCase()] || typedCommand.toLowerCase();
  const arg = rest.join(' ');
  const quoted = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid ?? [];
  const mention = quoted[0];

  if (command === '/help') {
    return sock.sendMessage(groupJid, { text:
`👻 PHANTOM-এর কমান্ডসমূহ
/help — সব কমান্ড দেখুন
/myid — আপনার WhatsApp ID
/rank — আপনার র‍্যাঙ্ক
/leaderboard — সেরা ১০ জন
/profile — আপনার প্রোফাইল
/level — আপনার লেভেল
/birthday — জন্মদিন দেখুন
/birthday DD/MM — জন্মদিন সেট করুন\n/b বা /bi — জন্মদিন\n/ra — র‍্যাঙ্ক\n/le — লিডারবোর্ড\n/pr — প্রোফাইল` }, { quoted: msg });
  }

  if (command === '/myid') {
    return sock.sendMessage(groupJid, { text: `আপনার আইডি: ${senderJid}` }, { quoted: msg });
  }

  if (command === '/birthday') {
    if (!arg) {
      const bday = getBirthday(groupJid, senderJid);
      return sock.sendMessage(groupJid, { text: bday ? `🎂 আপনার জন্মদিন সংরক্ষিত আছে: ${bday} (MM-DD)।` : 'জন্মদিন সেট করতে /birthday DD/MM লিখুন।' }, { quoted: msg });
    }
    const parsed = parseBirthday(arg);
    if (!parsed) return sock.sendMessage(groupJid, { text: 'তারিখের ফরম্যাট: /birthday DD/MM (উদাহরণ: /birthday 14/08)' }, { quoted: msg });
    setBirthday(groupJid, senderJid, parsed);
    return sock.sendMessage(groupJid, { text: `🎂 আপনার জন্মদিন সংরক্ষণ করা হয়েছে: ${parsed} (MM-DD)।` }, { quoted: msg });
  }

  if (command === '/leaderboard' || command === '/rank') {
    if (command === '/rank' && mention && senderJid === ownerJid) {
      const target = getMember(groupJid, mention);
      return sock.sendMessage(groupJid, { text: target ? `👤 @${mention.split('@')[0]}\nঅভিজ্ঞতা পয়েন্ট: ${target.xp}\nলেভেল: ${levelFor(target.xp)}` : 'সদস্যের তথ্য পাওয়া যায়নি।', mentions: [mention] }, { quoted: msg });
    }
    if (command === '/rank') {
      const own = getMember(groupJid, senderJid);
      const all = getLeaderboard(groupJid, 10000);
      const position = all.findIndex(x => x.user_jid === senderJid) + 1;
      return sock.sendMessage(groupJid, { text: own ? `🏆 আপনার অবস্থান: ${position || 'তালিকায় নেই'}\nঅভিজ্ঞতা পয়েন্ট: ${own.xp}\nলেভেল: ${levelFor(own.xp)}` : 'এখনো র‍্যাঙ্কের তথ্য নেই।' }, { quoted: msg });
    }
    const top = getLeaderboard(groupJid, 10);
    const lines = top.map((m, i) => `${i + 1}. @${m.user_jid.split('@')[0]} — ${m.xp} পয়েন্ট (লেভেল ${levelFor(m.xp)})`);
    return sock.sendMessage(groupJid, { text: `🏆 THE INNER CIRCLE — সেরা ১০ জন\n${lines.join('\n') || 'এখনো কারও র‍্যাঙ্ক তৈরি হয়নি।'}`, mentions: top.map(x => x.user_jid) }, { quoted: msg });
  }

  if (command === '/profile' || command === '/level') {
    const m = getMember(groupJid, senderJid);
    return sock.sendMessage(groupJid, { text: m ? `👤 আপনার প্রোফাইল\nঅভিজ্ঞতা পয়েন্ট: ${m.xp}\nলেভেল: ${levelFor(m.xp)}\nমোট মেসেজ: ${m.messages}` : 'এখনো কোনো প্রোফাইল তথ্য নেই।' }, { quoted: msg });
  }
  return null;
}
