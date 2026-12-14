import {
  getMember, getLeaderboard, getDailyLeaderboard, setBirthday, getBirthday, getIntro, claimDailyReward, addMemberWarning, getMemberWarnings, resetMemberWarnings, getGroupRules, setGroupRules, getGroupStats, addBadWord, removeBadWord, getBadWords, addCustomReply, removeCustomReply, getCustomReplies, addMemberBadge, getMemberBadges, getGroupActivitySummary
} from './database.js';
import { createPoll, votePoll, getPoll } from './community.js';
import { parseBirthday, formatBirthdayCountdown } from './birthday.js';

const levelFor = xp => Math.floor(Math.sqrt(xp / 10)) + 1;
const QUICK_COMMANDS = '\n\n⚡ *QUICK COMMANDS*\n/r — Rank · /b — Birthday · /d — Daily\n/le — Leaderboard · /pp — Profile · /a — Achievements · /h — Help';

function sendCommandReply(sock, groupJid, msg, payload) {
  const text = typeof payload.text === 'string' ? payload.text + QUICK_COMMANDS : payload.text;
  return sock.sendMessage(groupJid, { ...payload, text }, { quoted: msg });
}

function sameAccount(a, b) {
  if (!a || !b) return false;
  const digits = value => String(value).split('@')[0].split(':')[0].replace(/\D/g, '');
  return String(a) === String(b) || (digits(a).length >= 8 && digits(a) === digits(b));
}



async function isGroupAdmin(sock, groupJid, senderJid) {
  const metadata = await sock.groupMetadata(groupJid);
  const member = metadata.participants.find(participant =>
    sameAccount(participant.id, senderJid) ||
    sameAccount(participant.jid, senderJid) ||
    sameAccount(participant.phoneNumber, senderJid)
  );
  return Boolean(member && (member.admin === 'admin' || member.admin === 'superadmin'));
}

export function detectNaturalCommand(text) {
  const value = String(text || '').toLowerCase().replace(/[!?.,،؟]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!value || value.startsWith('/')) return null;
  if (value === 'pp') return '/profile';
  if (/(?:\bwhen\s+is\s+my\s+birthday\b|\bwhat(?:'s| is)\s+my\s+birthday\b|\bmy\s+birthday\b|\bamar\s+(?:birthday|birth ?day|jonmodin|jormodin|jonomdin|jonmo ?din|jormo ?din)\s+kobe\b|আমার\s*(?:জন্মদিন|জন্ম\s*দিন|বার্থডে)\s*কবে)/i.test(value)) return '/birthday';
  if (/(?:\bmy\s+rank\b|\bwhat(?:'s| is)\s+my\s+rank\b|\bamar\s+rank\s+koto\b|\bamar\s+rank\b|আমার\s*(?:র‍্যাঙ্ক|র‍্যাংক|র‍্যাঙ্কিং)\s*(?:কত|কী)|আমার\s*অবস্থান\s*কত)/i.test(value)) return '/rank';
  if (/(?:\bshow\s+my\s+profile\b|\bmy\s+profile\b|\bamar\s+profile\b|\bamar\s+profile\s+dekhao\b|আমার\s*প্রোফাইল\s*(?:দেখাও|দেখতে চাই)?|আমার\s*প্রোফাইলটা?)/i.test(value)) return '/profile';
  return null;
}

function birthdayLabel(monthDay) {
  const [month, day] = monthDay.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(new Date(Date.UTC(2024, month - 1, day)));
}


const QUIZ_QUESTIONS = [
  { question: 'বাংলাদেশের জাতীয় ফুল কোনটি?', answers: ['শাপলা', 'shapla'] },
  { question: 'পৃথিবীর সবচেয়ে বড় মহাসাগর কোনটি?', answers: ['প্রশান্ত মহাসাগর', 'প্রশান্ত', 'pacific ocean', 'pacific', 'prosanto moha sagor', 'prosanto mohasagor', 'proshanto moha sagor', 'proshanto mohasagor', 'prashanto moha sagor', 'prashanto mohasagor', 'pacific sagor'] },
  { question: 'বাংলাদেশের স্বাধীনতা দিবস কবে?', answers: ['২৬ মার্চ', '26 march', 'march 26'] },
  { question: 'এক সপ্তাহে কয় দিন?', answers: ['৭', '7', 'সাত', 'seven', '7 দিন', '৭ দিন', '7din', '7days', '7 days', 'seven days', 'seven day'] },
  { question: 'বাংলাদেশের জাতীয় ফল কোনটি?', answers: ['কাঁঠাল', 'কাঠাল', 'jackfruit'] }
];
const activeQuizzes = new Map();

function normalizeQuizAnswer(value) {
  return String(value || '').toLowerCase().replace(/[!?.,،؟]/g, '').replace(/\s+/g, '').trim();
}

export async function handleQuizAnswer(sock, msg, groupJid, senderJid, text) {
  const quiz = activeQuizzes.get(groupJid);
  if (!quiz) return false;
  if (Date.now() - quiz.startedAt > 60_000) {
    activeQuizzes.delete(groupJid);
    await sock.sendMessage(groupJid, { text: '╭━━━〔 🧊 𝐐𝐔𝐈𝐙 𝐄𝐍𝐃𝐄𝐃 〕━━━╮\n│ সময় শেষ হয়ে গেছে!\n│ নতুন Quiz খেলতে /quiz লেখো।\n╰━━━━━━ 🩵 𝐇𝐔𝐉𝐔𝐑 🩵 ━━━━━━╯' }, { quoted: msg });
    return true;
  }
  const answer = normalizeQuizAnswer(text);
  if (!quiz.answers.some(item => normalizeQuizAnswer(item) === answer)) {
    await sock.sendMessage(groupJid, {
      text: '╭━━〔 🌀 𝐍𝐎𝐓 𝐐𝐔𝐈𝐓𝐄! 〕━━╮\n│ উত্তরটি সঠিক হয়নি। আবার চেষ্টা করো!\n╰━━━━ 🫧 𝐇𝐔𝐉𝐔𝐑 🫧 ━━━━╯'
    }, { quoted: msg });
    return true;
  }
  activeQuizzes.delete(groupJid);
  await sock.sendMessage(groupJid, {
    text: `╭━━━〔 💠 𝐐𝐔𝐈𝐙 𝐖𝐈𝐍𝐍𝐄𝐑 〕━━━╮\n│ 🎉 @${senderJid.split('@')[0]} জিতেছে!\n│ ✨ সঠিক উত্তর: *${quiz.answers[0]}*\n╰━━━━━━━━━━━━━━━━━━━━╯\n       𓆩🩵 𝐇𝐔𝐉𝐔𝐑 · 𝐈𝐍𝐍𝐄𝐑 𝐂𝐈𝐑𝐂𝐋𝐄 🩵𓆪`,
    mentions: [senderJid]
  }, { quoted: msg });
  return true;
}

export async function handleCommand(sock, msg, groupJid, senderJid, text, ownerJid) {
  const body = text.trim();
  const [typedCommand, ...rest] = body.split(/\s+/);
  const aliases = { '/i': '/intro', '/d': '/daily', '/a': '/achievements', '/b': '/birthday', '/bi': '/birthday', '/r': '/rank', '/ra': '/rank', '/le': '/leaderboard', '/p': '/profile', '/pp': '/profile', '/pr': '/profile', '/h': '/help' };
  const command = aliases[typedCommand.toLowerCase()] || typedCommand.toLowerCase();
  const arg = rest.join(' ');
  const quoted = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid ?? [];
  const mention = quoted[0];
  const send = payload => sendCommandReply(sock, groupJid, msg, payload);

  if (command === '/help') {
    return send({ text:
`👻 *HUJUR — COMMAND CENTER*
━━━━━━━━━━━━━━━━━━
🏆 */rank* — Check your rank
👑 */leaderboard* — Top 10 members
🪪 */profile* — View your profile
⚡ */level* — Check your level
🎂 */birthday* — View your birthday
🎂 */birthday DD/MM* — Set your birthday
🎁 */daily* — Claim daily XP reward
🏅 */achievements* — View unlocked badges\n🧠 */quiz* — Start a group quiz
🔒 */lock* — Admin-only group mode\n🔓 */unlock* — Open group chat\n📊 */summary* — Group activity\n📊 */poll* — Create a poll\n🚫 */badword* — Language filter\n💬 */addreply* — Custom auto-reply\n🏵️ */badge* — Owner custom badge\n🆔 */myid* — Show your WhatsApp ID

⚡ *QUICK ALIASES*
/b — Birthday
/r — Rank
/le — Leaderboard
/p — Profile
/d — Daily
/a — Achievements
/h — Help
━━━━━━━━━━━━━━━━━━
*Stay active. Earn XP. Own your rank.* 👻` });
  }
  if (command === '/quiz') {
    const current = activeQuizzes.get(groupJid);
    if (current && Date.now() - current.startedAt <= 60_000) {
      return send({ text: '🧠 একটি Quiz ইতিমধ্যে চলছে! উত্তর দেওয়ার চেষ্টা করো। 👻' });
    }
    const item = QUIZ_QUESTIONS[Math.floor(Math.random() * QUIZ_QUESTIONS.length)];
    activeQuizzes.set(groupJid, { ...item, startedAt: Date.now() });
    return send({ text: `🟣💜🔮💜🟣\n╭━━━〔 🔮 𝐇𝐔𝐉𝐔𝐑 𝐐𝐔𝐈𝐙 〕━━━╮\n│\n│ ❓ *${item.question}*\n│\n│ ⏳ সময়: ৬০ সেকেন্ড\n│ 🏆 যে আগে সঠিক উত্তর দেবে, সে জিতবে!\n╰━━━━━━ 💜 𝐐𝐔𝐈𝐙 𝐂𝐋𝐔𝐁 💜 ━━━━━━╯\n🟣💜🔮━━━━━━━━━━━━🔮💜🟣` });
  }

  if (command === '/badword') {
    let allowed = sameAccount(senderJid, ownerJid);
    if (!allowed) { try { allowed = await isGroupAdmin(sock, groupJid, senderJid); } catch { allowed = false; } }
    if (!allowed) return send({ text: '⛔ শুধু Group Admin বা Owner Bad Words Filter পরিবর্তন করতে পারবে।' });
    const [action, ...wordParts] = arg.split(/\s+/);
    const word = wordParts.join(' ').trim();
    if (action === 'list') return send({ text: '🚫 *BAD WORD FILTER*\n' + (getBadWords(groupJid).join(', ') || 'এখনো কোনো শব্দ যোগ করা হয়নি।') });
    if (!word) return send({ text: 'ব্যবহার: /badword add শব্দ অথবা /badword remove শব্দ' });
    if (action === 'add') return send({ text: addBadWord(groupJid, word) ? '✅ শব্দটি Filter-এ যোগ হয়েছে।' : 'শব্দটি আগে থেকেই আছে বা গ্রহণযোগ্য নয়।' });
    if (action === 'remove') return send({ text: removeBadWord(groupJid, word) ? '✅ শব্দটি Filter থেকে সরানো হয়েছে।' : 'শব্দটি তালিকায় পাওয়া যায়নি।' });
    return send({ text: 'ব্যবহার: /badword add|remove|list' });
  }

  if (command === '/addreply') {
    let allowed = sameAccount(senderJid, ownerJid);
    if (!allowed) { try { allowed = await isGroupAdmin(sock, groupJid, senderJid); } catch { allowed = false; } }
    if (!allowed) return send({ text: '⛔ শুধু Admin বা Owner Custom Reply যোগ করতে পারবে।' });
    const parts = arg.split('|');
    if (parts.length < 2) return send({ text: 'ব্যবহার: /addreply trigger | reply' });
    return send({ text: addCustomReply(groupJid, parts[0], parts.slice(1).join('|')) ? '✅ Custom Reply সংরক্ষণ হয়েছে।' : 'Trigger/Reply ঠিকভাবে দাও (সর্বোচ্চ ৮০/৫০০ অক্ষর)।' });
  }
  if (command === '/delreply') {
    let allowed = sameAccount(senderJid, ownerJid);
    if (!allowed) { try { allowed = await isGroupAdmin(sock, groupJid, senderJid); } catch { allowed = false; } }
    if (!allowed) return send({ text: '⛔ শুধু Admin বা Owner Custom Reply মুছতে পারবে।' });
    return send({ text: removeCustomReply(groupJid, arg) ? '✅ Custom Reply মুছে ফেলা হয়েছে।' : 'Trigger পাওয়া যায়নি।' });
  }
  if (command === '/replies') {
    const replies = getCustomReplies(groupJid);
    return send({ text: '💬 *CUSTOM REPLIES*\n' + (replies.map(item => '• ' + item.trigger_text).join('\n') || 'এখনো কোনো Custom Reply নেই।') });
  }

  if (command === '/badge') {
    if (!sameAccount(senderJid, ownerJid)) return send({ text: '⛔ Custom Badge শুধু Owner দিতে পারবে।' });
    if (!mention || !arg.replace(/@\d+/g, '').trim()) return send({ text: 'ব্যবহার: /badge @member Badge Name' });
    const badge = arg.replace(/@\d+/g, '').trim();
    return send({ text: addMemberBadge(groupJid, mention, badge) ? '🏅 Custom Badge দেওয়া হয়েছে!' : 'Badge আগে থেকেই আছে বা নামটি ফাঁকা।', mentions: [mention] });
  }

  if (command === '/summary') {
    const stats = getGroupActivitySummary(groupJid, 24);
    const top = stats.top.map((item, i) => `${['🥇','🥈','🥉'][i]} @${item.user_jid.split('@')[0]} — ${item.messages} messages`).join('\n');
    return send({ text: `🩵🔹📊🔹🩵\n╭━━〔 🫧 𝐆𝐑𝐎𝐔𝐏 𝐒𝐔𝐌𝐌𝐀𝐑𝐘 〕━━╮\n│ 💬 Messages: *${stats.messages}*\n│ 👥 Active members: *${stats.members}*\n│ 🔥 Most active:\n${top || 'এখনো Activity নেই।'}\n╰━━━━━━ 🩵 𝐇𝐔𝐉𝐔𝐑 🩵 ━━━━━━╯\n🩵🔹━━━━━━━━━━━━🔹🩵`, mentions: stats.top.map(item => item.user_jid) });
  }

  if (command === '/poll') {
    const parts = arg.split('|');
    if (parts.length < 3) return send({ text: 'ব্যবহার: /poll প্রশ্ন | Option 1 | Option 2 (সর্বোচ্চ ৫টি Option)' });
    const [question, ...options] = parts;
    if (!createPoll(groupJid, question, options)) return send({ text: 'একটি Poll আগে থেকেই চলছে, অথবা অন্তত ২টি Option দিতে হবে।' });
    return send({ text: `🟠🧡📊🧡🟠\n╭━━━〔 📊 𝐂𝐈𝐑𝐂𝐋𝐄 𝐏𝐎𝐋𝐋 〕━━━╮\n│ *${question.trim()}*\n│\n${options.map((option, i) => `│ ${i + 1}. ${option.trim()}`).join('\n')}\n│\n│ Vote: */vote নম্বর*\n│ ফলাফল: */pollresult*\n╰━━━━━━ 🧡 𝐇𝐔𝐉𝐔𝐑 🧡 ━━━━━━╯\n🟠🧡━━━━━━━━━━━━🧡🟠` });
  }
  if (command === '/vote') {
    const result = votePoll(groupJid, senderJid, arg);
    if (result.error) return send({ text: result.error });
    return send({ text: '✅ তোমার Vote সংরক্ষণ হয়েছে। ফলাফল দেখতে /pollresult লিখো।' });
  }
  if (command === '/pollresult') {
    const poll = getPoll(groupJid);
    if (!poll) return send({ text: 'এখন কোনো Poll চলছে না।' });
    return send({ text: `📊 *${poll.question}*\n${poll.options.map((option, i) => `${i + 1}. ${option} — *${poll.counts[i]}*`).join('\n')}\nমোট Vote: *${poll.total}*` });
  }

  if (command === '/myid') {
    return send({ text: `🆔 *YOUR WHATSAPP ID*\n━━━━━━━━━━━━━━━━━━\n${senderJid}\n━━━━━━━━━━━━━━━━━━` });
  }

  if (command === '/owner') {
    if (!sameAccount(senderJid, ownerJid)) {
      return send({ text: '⛔ *OWNER ACCESS ONLY*\nএই Control Panel শুধু HUJUR-এর Owner ব্যবহার করতে পারবে। 👻' });
    }
    return send({ text: '👑 *HUJUR OWNER PANEL*\n━━━━━━━━━━━━━━━━━━\n🔒 /lock — গ্রুপ বন্ধ\n🔓 /unlock — গ্রুপ খুলবে\n🏆 /rank @member — কারও Rank দেখো\n🆔 /myid — নিজের ID দেখো\n━━━━━━━━━━━━━━━━━━\n*Owner access verified* 👻' });;
  }


  if (command === '/lock' || command === '/unlock') {
    try {
      const allowed = sameAccount(senderJid, ownerJid) ||
        await isGroupAdmin(sock, groupJid, senderJid);
      if (!allowed) {
        return send({ text: '⛔ *ADMIN ACCESS ONLY*\nOnly group admins and the Owner can change group posting permissions.' });
      }

      if (command === '/lock') {
        // Lock first, then send the lock notice, and keep the XP report as the final group message.
        await sock.groupSettingUpdate(groupJid, 'announcement');
        await send({ text: '🔒 *THE INNER CIRCLE IS LOCKED*\\nএখন শুধু Admin-রা মেসেজ করতে পারবে। আজকের XP Report নিচে দেওয়া হলো। 👻' });

        const dailyTop = getDailyLeaderboard(groupJid, 10000)
          .filter(member => !sameAccount(member.user_jid, ownerJid))
          .slice(0, 3);
        const permanentTop = getLeaderboard(groupJid, 10000)
          .filter(member => !sameAccount(member.user_jid, ownerJid))
          .slice(0, 5);
        const dailyLines = dailyTop.map((m, i) =>
          `${['🥇', '🥈', '🥉'][i]} @${m.user_jid.split('@')[0]} — *${m.xp} Daily XP*`
        );
        const permanentLines = permanentTop.map((m, i) =>
          `${['🏆', '⭐', '🔹', '🔹', '🔹'][i]} @${m.user_jid.split('@')[0]} — *${m.xp} Lifetime XP*`
        );
        const mentions = [...new Set([...dailyTop, ...permanentTop].map(m => m.user_jid))];
        await sock.sendMessage(groupJid, {
          text: `🌙 *HUJUR — DAILY CLOSING REPORT*
━━━━━━━━━━━━━━━━━━
⚡ *TODAY'S DAILY XP — TOP 3*
আজকের XP শুধু আজকের হিসাব; প্রতিদিন নতুন করে শুরু হয়।
${dailyLines.join('\\n') || 'আজকের Daily XP এখনো নেই।'}

━━━━━━━━━━━━━━━━━━
👑 *ALL-TIME PERMANENT XP — TOP 5*
এটি সদস্যদের মোট জমা XP; প্রতিদিন Reset হয় না।
${permanentLines.join('\\n') || 'এখনো কোনো Permanent XP ranking নেই।'}
━━━━━━━━━━━━━━━━━━
🇧🇩 আজকের জন্য আড্ডা শেষ!
সবাইকে ধন্যবাদ। আবার দেখা হবে! 👻✨`,
          mentions
        });
      } else {
        await sock.groupSettingUpdate(groupJid, 'not_announcement');
        return send({ text: '🔓 *THE INNER CIRCLE IS OPEN*\\nEveryone can send messages again. Let the chaos resume! 👻' });
      }
      return true;
    } catch (error) {
      console.error('HUJUR group setting update failed:', error);
      return send({ text: '⚠️ I could not complete the group lock action. Make HUJUR a group admin and try again.' });
    }
  }




  if (command === '/stats') {
    const stats = getGroupStats(groupJid);
    const fmt = value => new Intl.NumberFormat('bn-BD').format(value || 0);
    return send({ text: `📊 *HUJUR GROUP STATS*
━━━━━━━━━━━━━━━━━━
👥 মোট Tracked Member: *${fmt(stats.totalMembers)}*
💬 মোট Message: *${fmt(stats.totalMessages)}*
🔥 Active Member: *${fmt(stats.activeMembers)}*
━━━━━━━━━━━━━━━━━━
*গ্রুপের Activity HUJUR হিসাব রাখছে!* 👻` });
  }

  if (command === '/rules') {
    const rules = getGroupRules(groupJid);
    return send({ text: rules
      ? `📜 *গ্রুপের নিয়মাবলি*\\n━━━━━━━━━━━━━━━━━━\\n${rules}`
      : '📜 এই গ্রুপে এখনো Rules সেট করা হয়নি। Admin-কে /setrules দিয়ে নিয়ম যোগ করতে বলো।' });
  }

  if (command === '/setrules') {
    let allowed = sameAccount(senderJid, ownerJid);
    if (!allowed) {
      try {
        allowed = await isGroupAdmin(sock, groupJid, senderJid);
      } catch {
        allowed = false;
      }
    }
    if (!allowed) return send({ text: '⛔ শুধু Group Admin বা Owner Rules পরিবর্তন করতে পারবে।' });
    if (!arg) return send({ text: 'ব্যবহার: /setrules গ্রুপের নিয়মগুলো এখানে লেখো' });
    if (arg.length > 2000) return send({ text: '⚠️ Rules সর্বোচ্চ ২০০০ অক্ষরের হতে পারবে।' });
    setGroupRules(groupJid, arg);
    return send({ text: '✅ *গ্রুপের Rules সংরক্ষণ করা হয়েছে।*\\nদেখতে /rules লিখো। 👻' });
  }

  if (command === '/warn') {
    if (!sameAccount(senderJid, ownerJid)) {
      return send({ text: '⛔ শুধু Owner কাউকে Warning দিতে পারবে।' });
    }
    if (!mention) return send({ text: 'ব্যবহার: /warn @member কারণ' });
    const reason = arg.replace(/@\d+/g, '').trim() || 'কারণ উল্লেখ করা হয়নি';
    const warnings = addMemberWarning(groupJid, mention, reason, senderJid);
    return send({ text: `⚠️ *HUJUR WARNING #${warnings.count}*
@${mention.split('@')[0]}-কে Warning দেওয়া হয়েছে।
📝 কারণ: ${reason}
👑 Owner-এর কাছে Warning সংরক্ষিত থাকবে।`, mentions: [mention] });
  }

  if (command === '/warnlist') {
    if (!sameAccount(senderJid, ownerJid)) {
      return send({ text: '⛔ শুধু Owner Warning history দেখতে পারবে।' });
    }
    if (!mention) return send({ text: 'ব্যবহার: /warnlist @member' });
    const warnings = getMemberWarnings(groupJid, mention, 10);
    const lines = warnings.map((w, i) => `${i + 1}. ${w.reason || 'কারণ নেই'} — ${new Date(w.created_at).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka' })}`);
    return send({ text: `📋 *WARNING HISTORY*
@ ${mention.split('@')[0]}
${lines.join('\\n') || 'কোনো Warning নেই।'}`, mentions: [mention] });
  }

  if (command === '/warnreset') {
    if (!sameAccount(senderJid, ownerJid)) {
      return send({ text: '⛔ শুধু Owner Warning reset করতে পারবে।' });
    }
    if (!mention) return send({ text: 'ব্যবহার: /warnreset @member' });
    const removed = resetMemberWarnings(groupJid, mention);
    return send({ text: removed
      ? `🧹 @${mention.split('@')[0]}-এর *${removed}টি Warning* মুছে দেওয়া হয়েছে।\nএখন তার Warning history পরিষ্কার। 👻`
      : 'এই Member-এর কোনো Warning সংরক্ষিত ছিল না।', mentions: [mention] });
  }

  if (command === '/userinfo') {
    if (!sameAccount(senderJid, ownerJid)) {
      return send({ text: '⛔ শুধু Owner এই তথ্য দেখতে পারবে।' });
    }
    if (!mention) return send({ text: 'ব্যবহার: /userinfo @member' });
    const member = getMember(groupJid, mention);
    const intro = getIntro(groupJid, mention);
    const birthday = getBirthday(groupJid, mention);
    if (!member && !intro && !birthday) {
      return send({ text: 'এই Member-এর কোনো তথ্য পাওয়া যায়নি।' });
    }
    return send({ text: `👤 *MEMBER INFO*
━━━━━━━━━━━━━━━━━━
নাম: ${intro?.name || '—'}
বাড়ি: ${intro?.home || '—'}
পড়াশোনা: ${intro?.study || '—'}
বয়স: ${intro?.age || '—'}
⭐ XP: ${member?.xp ?? 0}
💬 Messages: ${member?.messages ?? 0}
🎂 Birthday: ${birthday ? birthdayLabel(birthday) : '—'}
━━━━━━━━━━━━━━━━━━`, mentions: [mention] });
  }

  if (command === '/intro') {
    const targetJid = mention && sameAccount(senderJid, ownerJid) ? mention : senderJid;
    const intro = getIntro(groupJid, targetJid);
    const birthday = getBirthday(groupJid, targetJid);
    const countdown = birthday ? formatBirthdayCountdown(birthday) : null;
    const fmt = value => new Intl.NumberFormat('bn-BD').format(value);
    const lines = [
      '👤 নাম: ' + (intro?.name || 'এখনো দেওয়া হয়নি'),
      '🏡 বাড়ি: ' + (intro?.home || 'এখনো দেওয়া হয়নি'),
      '🎓 পড়াশোনা: ' + (intro?.study || 'এখনো দেওয়া হয়নি'),
      '🎂 বয়স: ' + (intro?.age || 'এখনো দেওয়া হয়নি')
    ];
    const birthdayLine = birthday
      ? '\\n🎂 জন্মদিন: *' + birthdayLabel(birthday) + '*\\n⏳ বাকি: *' + fmt(countdown.days) + ' দিন · ' + fmt(countdown.hours) + ' ঘণ্টা · ' + fmt(countdown.minutes) + ' মিনিট*'
      : '\\n🎂 জন্মদিন: এখনো দেওয়া হয়নি';
    const heading = targetJid === senderJid ? 'তোমার INTRO CARD' : 'MEMBER INTRO CARD';
    return send({ text: '🩵🔹🪪🔹🩵\\n╭━━━〔 🪪 *' + heading + '* 〕━━━╮\\n' + lines.join('\\n') + birthdayLine + '\\n╰━━━━━━ 🩵 𝐇𝐔𝐉𝐔𝐑 🩵 ━━━━━━╯\\n' + (targetJid === senderJid ? '✎ তথ্য পরিবর্তন করতে Welcome Message-এর রিপ্লাই দাও।' : '👑 Owner view') + '\\n🩵🔹━━━━━━━━━━━━🔹🩵', mentions: targetJid === senderJid ? [] : [targetJid] });
  }

  if (command === '/birthday') {
    if (!arg) {
      const bday = getBirthday(groupJid, senderJid);
      const countdown = bday ? formatBirthdayCountdown(bday) : null;
      const fmt = value => new Intl.NumberFormat('bn-BD').format(value);
      const message = bday
        ? '🌸💗🎀💗🌸\n╭━━━〔 🎀 𝐁𝐈𝐑𝐓𝐇𝐃𝐀𝐘 𝐂𝐀𝐑𝐃 〕━━━╮\n│ 🎂 তারিখ: *' + birthdayLabel(bday) + '*\n│ ✨ তোমার বিশেষ দিন HUJUR-এর কাছে সংরক্ষিত।\n│\n│ ⏳ *পরের জন্মদিন বাকি*\n│ *' + fmt(countdown.days) + ' দিন · ' + fmt(countdown.hours) + ' ঘণ্টা*\n│ *' + fmt(countdown.minutes) + ' মিনিট · ' + fmt(countdown.seconds) + ' সেকেন্ড*\n│\n│ ✎ পরিবর্তন: /birthday DD/MM\n╰━━━━━━ 💗 𝐇𝐔𝐉𝐔𝐑 💗 ━━━━━━╯\n🌸💗━━━━━━━━━━━━💗🌸'
        : '╭━━━〔 🫧 𝐁𝐈𝐑𝐓𝐇𝐃𝐀𝐘 〕━━━╮\n│ তোমার জন্মদিন এখনো সেট করা হয়নি।\n│\n│ 📅 তারিখ দিতে লিখো: /birthday DD/MM\n│ অথবা HUJUR-কে শুধু জন্মদিনের তারিখ বলো।\n╰━━━━━━ 🩵 𝐇𝐔𝐉𝐔𝐑 🩵 ━━━━━━╯';
      return send({ text: message });
    }
    const parsed = parseBirthday(arg);
    if (!parsed) return send({ text: '⚠️ *তারিখ বুঝতে পারিনি*\n━━━━━━━━━━━━━━━━━━\nদিন/মাস (DD/MM) ফরম্যাটে তারিখ দাও।\nউদাহরণ: /birthday 14/08' });
    setBirthday(groupJid, senderJid, parsed);
    const countdown = formatBirthdayCountdown(parsed);
    return send({ text:
      '╭━━━〔 🫧 𝐁𝐈𝐑𝐓𝐇𝐃𝐀𝐘 𝐒𝐀𝐕𝐄𝐃 〕━━━╮\n│ 🎂 তারিখ: *' + birthdayLabel(parsed) + '*\n│ ⏳ পরের জন্মদিন বাকি:\n│ *' + countdown.days + ' দিন · ' + countdown.hours + ' ঘণ্টা*\n│ *' + countdown.minutes + ' মিনিট · ' + countdown.seconds + ' সেকেন্ড*\n╰━━━━━━ 🩵 𝐇𝐔𝐉𝐔𝐑 🩵 ━━━━━━╯' });
  }
  if (command === '/leaderboard' || command === '/rank') {
    if (command === '/rank' && mention && sameAccount(senderJid, ownerJid)) {
      const target = getMember(groupJid, mention);
      return send({ text: target
        ? `🏆🟡✨🟡🏆\n╭━━━〔 👑 𝐌𝐄𝐌𝐁𝐄𝐑 𝐑𝐀𝐍𝐊 〕━━━╮\n│ 👤 @${mention.split('@')[0]}\n│\n│ 💎 𝐓𝐎𝐓𝐀𝐋 𝐗𝐏: *${target.xp}*\n│ ⚡ 𝐋𝐄𝐕𝐄𝐋: *${levelFor(target.xp)}*\n╰━━━━━━ 🏆 𝐇𝐔𝐉𝐔𝐑 🏆 ━━━━━━╯\n🏆🟡━━━━━━━━━━━━🟡🏆`
        : '🔎 Member data not found.', mentions: [mention] });
    }
    if (command === '/rank') {
      const own = getMember(groupJid, senderJid);
      const all = getLeaderboard(groupJid, 10000);
      const position = all.findIndex(x => x.user_jid === senderJid) + 1;
      return send({ text: own
        ? `🏆🟡✨🟡🏆\n╭━━━〔 👑 𝐘𝐎𝐔𝐑 𝐑𝐀𝐍𝐊 〕━━━╮\n│ 🥇 𝐏𝐎𝐒𝐈𝐓𝐈𝐎𝐍: *#${position || '—'}*\n│\n│ 💎 𝐄𝐗𝐏𝐄𝐑𝐈𝐄𝐍𝐂𝐄: *${own.xp} XP*\n│ ⚡ 𝐋𝐄𝐕𝐄𝐋: *${levelFor(own.xp)}*\n╰━━━━━━ 🏆 𝐄𝐀𝐑𝐍 𝐘𝐎𝐔𝐑 𝐏𝐋𝐀𝐂𝐄 🏆 ━━━━━━╯\n🏆🟡━━━━━━━━━━━━🟡🏆`
        : '📊 Your rank data is not ready yet. Keep chatting to get started!' });
    }
    const top = getLeaderboard(groupJid, 10);
    const medals = ['🥇', '🥈', '🥉'];
    const lines = top.map((m, i) => `${medals[i] || '🔹'} *#${i + 1}*  @${m.user_jid.split('@')[0]}\n      ${m.xp} XP  ·  Level ${levelFor(m.xp)}`);
    return send({ text: `🏆🟡✨🟡🏆\n╭━━━〔 👑 𝐓𝐇𝐄 𝐈𝐍𝐍𝐄𝐑 𝐂𝐈𝐑𝐂𝐋𝐄 〕━━━╮\n│       𝐓𝐎𝐏 𝟏𝟎 𝐋𝐄𝐀𝐃𝐄𝐑𝐁𝐎𝐀𝐑𝐃\n╰━━━━━━━━━━━━━━━━━━━━╯\n${lines.join('\\n\\n') || 'No rankings yet. Be the first to earn XP!'}\n🏆🟡━━━━━━━━━━━━━━━━🟡🏆\n*Every message counts. Every level tells a story.*`, mentions: top.map(x => x.user_jid) });
  }


  if (command === '/daily') {
    const result = claimDailyReward(groupJid, senderJid);
    return send({ text: result.claimed
      ? `💛🎁🌟 *DAILY REWARD CLAIMED!*\n💛━━━━━━━━━━━━━━━━💛\n🌟 Reward: *+${result.reward} XP*\n🔥 Current streak: *${result.streak} day(s)*\n👑 Total XP: *${result.xp}*\n━━━━━━━━━━━━━━━━━━\nCome back tomorrow to keep your streak alive! 👻`
      : `⏳ *ALREADY CLAIMED!*\n━━━━━━━━━━━━━━━━━━\nYour daily reward is already collected.\n🔥 Current streak: *${result.streak} day(s)*\n⭐ Total XP: *${result.xp}*\nCome back after midnight (Dhaka time). 👻` });
  }

  if (command === '/achievements') {
    const member = getMember(groupJid, senderJid);
    const xp = member?.xp || 0;
    const messages = member?.messages || 0;
    const customBadges = getMemberBadges(groupJid, senderJid);
    const badges = [
      { name: 'First Steps', detail: '10 messages', unlocked: messages >= 10 },
      { name: 'Active Soul', detail: '100 messages', unlocked: messages >= 100 },
      { name: 'Conversation Veteran', detail: '500 messages', unlocked: messages >= 500 },
      { name: 'XP Hunter', detail: '100 XP', unlocked: xp >= 100 },
      { name: 'Elite Member', detail: '500 XP', unlocked: xp >= 500 },
      { name: 'HUJUR Legend', detail: '1,000 XP', unlocked: xp >= 1000 }
    ];
    const lines = [...customBadges.map(name => `🏵️ *${name}* — Custom Badge`), ...badges.map(badge => `${badge.unlocked ? '🏅' : '🔒'} *${badge.name}* — ${badge.detail}`)];
    const unlocked = badges.filter(badge => badge.unlocked).length;
    return send({ text: `💜🪻✨🪻💜\n╭━━━〔 🪻 𝐀𝐂𝐇𝐈𝐄𝐕𝐄𝐌𝐄𝐍𝐓𝐒 〕━━━╮\n${lines.join('\n')}\n╰━━━━━━ 💜 𝐇𝐔𝐉𝐔𝐑 💜 ━━━━━━╯\n💜 Unlocked: *${unlocked}/${badges.length}*\n      ✦ *HUJUR HONOURS YOU*\n💜🪻━━━━━━━━━━━━🪻💜`, mentions: [senderJid] });
  }

  if (command === '/profile' || command === '/level') {
    const m = getMember(groupJid, senderJid);
    return send({ text: m
      ? `🩵🔹🔷💠🔹🩵\n╭━━━〔 👑 𝐌𝐄𝐌𝐁𝐄𝐑 〕━━━╮\n│ 👤 @${senderJid.split('@')[0]}\n│ 𓆩🦋𓆪 𝐓𝐇𝐄 𝐈𝐍𝐍𝐄𝐑 𝐂𝐈𝐑𝐂𝐋𝐄\n│ 🔹 𝐋𝐄𝐕𝐄𝐋 ${levelFor(m.xp)}\n╰━━━━━━━━━━━━━━━━━━╯\n💙🔹💠〔 𝐏𝐑𝐎𝐅𝐈𝐋𝐄 𝐒𝐓𝐀𝐓𝐒 〕💠🔹💙\n🩵🔹╭━━━━━━━━━━━━━━╮🔹🩵\n💠┃ 💎 𝐓𝐎𝐓𝐀𝐋 𝐗𝐏 ➤ ${m.xp} ┃💠\n🔷┃ 🫐 𝐌𝐄𝐒𝐒𝐀𝐆𝐄𝐒 ➤ ${m.messages} ┃🔷\n🩵🔹╰━━━━━━━━━━━━━━╯🔹🩵\n       👑 𝐇𝐔𝐉𝐔𝐑 👑\n💙🔹🔷💠━━━━━━━━━━━━💠🔷🔹💙`
      : '🪪 Your profile is still empty. Start chatting and HUJUR will track your progress!', mentions: [senderJid] });
  }
  return null;
}
