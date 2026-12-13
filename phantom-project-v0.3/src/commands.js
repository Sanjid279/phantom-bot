import {
  getMember, getLeaderboard, setBirthday, getBirthday
} from './database.js';
import { parseBirthday } from './birthday.js';

const levelFor = xp => Math.floor(Math.sqrt(xp / 10)) + 1;

export async function handleCommand(sock, msg, groupJid, senderJid, text, ownerJid) {
  const body = text.trim();
  const [command, ...rest] = body.split(/\s+/);
  const arg = rest.join(' ');
  const quoted = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid ?? [];
  const mention = quoted[0];

  if (command === '/help') {
    return sock.sendMessage(groupJid, { text:
`👻 PHANTOM COMMANDS
/help — command list
/myid — show your WhatsApp ID
/rank — your own rank
/leaderboard — Top 10
/profile — your profile
/level — your level
/birthday — show your birthday
/birthday DD/MM — set birthday` }, { quoted: msg });
  }

  if (command === '/myid') {
    return sock.sendMessage(groupJid, { text: `Your ID: ${senderJid}` }, { quoted: msg });
  }

  if (command === '/birthday') {
    if (!arg) {
      const bday = getBirthday(groupJid, senderJid);
      return sock.sendMessage(groupJid, { text: bday ? `🎂 Your birthday is saved: ${bday} (MM-DD).` : 'Tomar birthday set korte /birthday DD/MM likho.' }, { quoted: msg });
    }
    const parsed = parseBirthday(arg);
    if (!parsed) return sock.sendMessage(groupJid, { text: 'Date format: /birthday DD/MM (example: /birthday 14/08)' }, { quoted: msg });
    setBirthday(groupJid, senderJid, parsed);
    return sock.sendMessage(groupJid, { text: `🎂 Birthday saved: ${parsed} (MM-DD).` }, { quoted: msg });
  }

  if (command === '/leaderboard' || command === '/rank') {
    if (command === '/rank' && mention && senderJid === ownerJid) {
      const target = getMember(groupJid, mention);
      return sock.sendMessage(groupJid, { text: target ? `👤 @${mention.split('@')[0]}\nXP: ${target.xp}\nLevel: ${levelFor(target.xp)}` : 'Member data not found.', mentions: [mention] }, { quoted: msg });
    }
    if (command === '/rank') {
      const own = getMember(groupJid, senderJid);
      const all = getLeaderboard(groupJid, 10000);
      const position = all.findIndex(x => x.user_jid === senderJid) + 1;
      return sock.sendMessage(groupJid, { text: own ? `🏆 Your rank: ${position || 'Unranked'}\nXP: ${own.xp}\nLevel: ${levelFor(own.xp)}` : 'No rank data yet.' }, { quoted: msg });
    }
    const top = getLeaderboard(groupJid, 10);
    const lines = top.map((m, i) => `${i + 1}. @${m.user_jid.split('@')[0]} — ${m.xp} XP (Lv ${levelFor(m.xp)})`);
    return sock.sendMessage(groupJid, { text: `🏆 THE INNER CIRCLE — TOP 10\n${lines.join('\n') || 'No members ranked yet.'}`, mentions: top.map(x => x.user_jid) }, { quoted: msg });
  }

  if (command === '/profile' || command === '/level') {
    const m = getMember(groupJid, senderJid);
    return sock.sendMessage(groupJid, { text: m ? `👤 Your profile\nXP: ${m.xp}\nLevel: ${levelFor(m.xp)}\nMessages: ${m.messages}` : 'No profile data yet.' }, { quoted: msg });
  }
  return null;
}
