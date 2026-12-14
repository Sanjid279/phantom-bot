import qrcode from 'qrcode-terminal';
import makeWASocket, { useMultiFileAuthState, DisconnectReason, Browsers } from 'baileys';
import pino from 'pino';
import 'dotenv/config';
import { recordMessage, markBirthdayPrompt, ensureMember, hasPendingBirthday, setBirthday, setIntro, addLinkWarning, getBadWords, getCustomReplies, logGroupActivity, getActivityGroups, getGroupActivitySummary, claimGroupSummary } from './database.js';
import { handleCommand, detectNaturalCommand, handleQuizAnswer } from './commands.js';
import { runBirthdayChecks, parseBirthday, formatBirthdayCountdown } from './birthday.js';
import { isAIRequest, isReplyToBot, replyWithAI, rememberGroupMessage, shouldAIJoinConversation } from './ai.js';
import { findCustomReply } from './community.js';
import { welcomeCard, goodbyeCard, summaryCard } from './cards.js';

const OWNER_JID = process.env.OWNER_JID || '';
const BOT_PHONE_NUMBER = process.env.BOT_PHONE_NUMBER || '';
const COOLDOWN = Number(process.env.XP_COOLDOWN_SECONDS || 60);

let pairingCodeRequested = false;
let birthdayInterval = null;
let summaryInterval = null;
let lastSummaryDate = ''; 
const recentMessageLog = new Map();
const LINK_PATTERN = /(?:https?:\/\/|www\.)\S+|\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|gg|me|co|app|dev|info|biz|xyz|bd|uk|us|in)\b(?:\/\S*)?/i;

function sameAccount(a, b) {
  if (!a || !b) return false;
  const digits = value => String(value).split('@')[0].split(':')[0].replace(/\D/g, '');
  return String(a) === String(b) || (digits(a).length >= 8 && digits(a) === digits(b));
}

const groupAdminCache = new Map();
const GROUP_ADMIN_CACHE_MS = 15_000;

async function isGroupAdmin(sock, groupJid, senderJid) {
  const now = Date.now();
  let cached = groupAdminCache.get(groupJid);
  if (!cached || now - cached.at >= GROUP_ADMIN_CACHE_MS) {
    const metadata = await sock.groupMetadata(groupJid);
    cached = {
      at: now,
      participants: metadata.participants.map(p => ({
        ids: [p.id, p.jid, p.phoneNumber].filter(Boolean),
        admin: p.admin === 'admin' || p.admin === 'superadmin'
      }))
    };
    groupAdminCache.set(groupJid, cached);
  }
  const member = cached.participants.find(p => p.ids.some(id => sameAccount(id, senderJid)));
  return Boolean(member?.admin);
}

const LINK_WARNINGS = {
  1: '⚠️ *1st WARNING*\nওরে দোস্ত! এগুলো ভালো না—গ্রুপে লিংক দিও না। 😅',
  2: [
    '😏 *2nd WARNING*\nদোস্ত, লিংক বিলি করার টেন্ডার কি তুমি একাই পেয়েছো নাকি? এবার থামো!',
    '😂 *2nd WARNING*\nআবার লিংক! গ্রুপটা কি তোমার বিজ্ঞাপনের বিলবোর্ড?',
    '👀 *2nd WARNING*\nলিংকটা মুছে দিলাম, এবার নিজের সম্মানটাও বাঁচাও বন্ধু!'
  ],
  3: [
    '🚨 *3rd WARNING*\nএই যে Link Minister, আরেকবার দিলে HUJUR-এর সঙ্গে মিটিং বসবে! 👻',
    '🤣 *3rd WARNING*\nতোমার লিংক-প্রেম দেখে মনে হচ্ছে Wi-Fi-ই তোমার আত্মীয়!',
    '👻 *3rd WARNING*\nদোস্ত, শেষবারের মতো বলছি—লিংক না, এবার একটু শান্তি ছড়াও!'
  ]
};


function detectSpam(groupJid, senderJid, text) {
  const key = groupJid + ':' + senderJid;
  const now = Date.now();
  const normalized = String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const recent = (recentMessageLog.get(key) || []).filter(item => now - item.at <= 10_000);
  recent.push({ text: normalized, at: now });
  recentMessageLog.set(key, recent.slice(-10));

  const repeated = recent.filter(item => item.text === normalized).length >= 3;
  const flooding = recent.filter(item => now - item.at <= 8_000).length >= 7;
  if (repeated) return 'repeated messages';
  if (flooding) return 'message flooding';
  return null;
}

function pickRandom(items) {
  return items[Math.floor(Math.random() * items.length)];
}


async function startBot() {
  pairingCodeRequested = false;
  const { state, saveCreds } = await useMultiFileAuthState('./auth_info');
  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
    browser: Browsers.macOS('Chrome')
  });

  sock.ev.on('creds.update', saveCreds);

  // Use WhatsApp's 8-character pairing code on mobile-friendly terminals.
  if (!state.creds.registered && BOT_PHONE_NUMBER) {
    setTimeout(async () => {
      try {
        const phone = BOT_PHONE_NUMBER.replace(/\\D/g, '');
        const code = await sock.requestPairingCode(phone);
        console.log('HUJUR WHATSAPP PAIRING CODE:', code);
        console.log('WhatsApp > Linked devices > Link a device > Link with phone number instead');
      } catch (error) {
        console.error('HUJUR pairing code failed:', error);
      }
    }, 3000);
  }

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
  if (qr && !state.creds.registered && !BOT_PHONE_NUMBER) {
    console.log('HUJUR QR CODE: Scan using WhatsApp Linked Devices');
    qrcode.generate(qr, { small: true });
  }

  if (connection === 'open') {
    console.log('HUJUR connected successfully.');
    if (birthdayInterval) clearInterval(birthdayInterval);
    if (summaryInterval) clearInterval(summaryInterval);
    runBirthdayChecks(sock).catch(error => console.error('HUJUR birthday check failed:', error));
    birthdayInterval = setInterval(() => runBirthdayChecks(sock).catch(console.error), 60 * 60 * 1000);
    summaryInterval = setInterval(async () => {
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
      const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
      const dateKey = values.year + '-' + values.month + '-' + values.day;
      if (values.hour !== '22' || lastSummaryDate === dateKey) return;
      lastSummaryDate = dateKey;
      for (const group of getActivityGroups()) {
        try {
          // Persist the daily send marker so a bot restart cannot resend the summary.
          if (!claimGroupSummary(group, dateKey)) continue;
          const stats = getGroupActivitySummary(group, 24);
          const top = stats.top.map((item, i) => `${['🥇','🥈','🥉'][i]} @${item.user_jid.split('@')[0]} — ${item.messages} messages`).join('\n');
          await sock.sendMessage(group, { text: summaryCard({ messages: stats.messages, members: stats.members, top: top || '🩵┃ আজ Activity কম ছিল। ┃🩵' }) + '\nআজকের আড্ডার জন্য সবাইকে ধন্যবাদ!', mentions: stats.top.map(item => item.user_jid) });
        } catch (error) { console.error('HUJUR daily summary failed:', group, error); }
      }
    }, 60 * 1000);
  }

  if (connection === 'close') {
    const statusCode = lastDisconnect?.error?.output?.statusCode;

    if (statusCode !== DisconnectReason.loggedOut) {
      setTimeout(() => startBot().catch(console.error), 1000);
    } else {
      console.log('WhatsApp logged out. Remove auth_info and pair again.');
    }
  }
});

sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
    if (!['add', 'remove'].includes(action) || typeof id !== 'string' || !Array.isArray(participants)) return;

    for (const participant of participants) {
      // Baileys v7 sends participant objects; older versions may send JID strings.
      const jid = typeof participant === 'string'
        ? participant
        : participant?.id || participant?.phoneNumber;

      if (typeof jid !== 'string' || !jid.includes('@')) {
        console.error('HUJUR: Invalid group participant payload:', participant);
        continue;
      }

      if (action === 'remove') {
        try {
          if (!sameAccount(jid, sock.user?.id)) {
            await sock.sendMessage(id, {
              text: goodbyeCard({ tag: jid.split('@')[0] }),
              mentions: [jid]
            });
          }
        } catch (error) {
          console.error('HUJUR: Could not send goodbye message:', error);
        }
        continue;
      }

      try {
        ensureMember(id, jid);
        markBirthdayPrompt(id, jid);
        await sock.sendMessage(id, {
          text: welcomeCard({ tag: jid.split('@')[0], introPrompt: true }),
          mentions: [jid]
        });
      } catch (error) {
        console.error('HUJUR: Could not process new group member:', error);
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      if (!msg.message || msg.key.fromMe) continue;
      const groupJid = msg.key.remoteJid;
      if (!groupJid?.endsWith('@g.us')) continue;
      const senderJid = msg.key.participant || msg.key.remoteJid;
      const text = msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        msg.message.imageMessage?.caption || '';
      if (!text) continue;


      // Save a member's intro only when they reply to HUJUR's welcome message.
      const contextInfo = msg.message.extendedTextMessage?.contextInfo;
      const quotedWelcome = contextInfo?.quotedMessage;
      const quotedText = quotedWelcome?.conversation ||
        quotedWelcome?.extendedTextMessage?.text || '';
      if (quotedText.includes('WELCOME TO THE CIRCLE') || quotedText.includes('WELCOME TO THE GROUP') || quotedText.includes('𝐖𝐄𝐋𝐂𝐎𝐌𝐄 𝐓𝐎 𝐓𝐇𝐄 𝐂𝐈𝐑𝐂𝐋𝐄')) {
        const fields = {};
        const fieldOrder = ['name', 'home', 'age', 'study'];
        const aliasPattern = /(?:^|\s)(name|nam|nama|নাম|home|hometown|bari|বাড়ি|বাড়ি|বাসা|গ্রাম|ঠিকানা|age|boyosh|boyos|বয়স|বয়স|study|sturdy|education|level|class|পড়াশোনা|পড়াশোনা|শিক্ষা|লেভেল|ক্লাস)\s*[:：=-]?\s*/gi;
        const fieldForAlias = alias => {
          if (/^(?:name|nam|nama|নাম)$/i.test(alias)) return 'name';
          if (/^(?:home|hometown|bari|বাড়ি|বাড়ি|বাসা|গ্রাম|ঠিকানা)$/i.test(alias)) return 'home';
          if (/^(?:age|boyosh|boyos|বয়স|বয়স)$/i.test(alias)) return 'age';
          if (/^(?:study|sturdy|education|level|class|পড়াশোনা|পড়াশোনা|শিক্ষা|লেভেল|ক্লাস)$/i.test(alias)) return 'study';
          return null;
        };
        const cleanValue = value => value
          .replace(/(?:^|\s)\d{1,2}(?:st|nd|rd|th)?\s*(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*\d{2,4})?\s*$/i, '')
          .replace(/\s+/g, ' ')
          .trim();
        const normalizedText = text.replace(/[•*]/g, ' ').replace(/\r?\n/g, ' ').trim();
        const matches = [...normalizedText.matchAll(aliasPattern)];
        for (let i = 0; i < matches.length; i++) {
          const match = matches[i];
          const field = fieldForAlias(match[1]);
          if (!field) continue;
          const valueStart = match.index + match[0].length;
          const valueEnd = i + 1 < matches.length ? matches[i + 1].index : normalizedText.length;
          const value = cleanValue(normalizedText.slice(valueStart, valueEnd));
          if (value && !fields[field]) fields[field] = value;
        }

        // Remove labelled segments before using sequence-based fallback for missing fields.
        let remainder = normalizedText;
        for (const match of matches.slice().reverse()) {
          remainder = remainder.slice(0, match.index) + ' ' + remainder.slice(match.index + match[0].length);
        }
        const birthday = parseBirthday(text);
        const birthdayPattern = /\b\d{1,2}(?:st|nd|rd|th)?\s*(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*\d{2,4})?\b/ig;
        remainder = remainder.replace(birthdayPattern, ' ').replace(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, ' ');
        const plainValues = remainder.split(/[,\n;|]+/).map(value => value.trim()).filter(Boolean);
        const meaningfulLines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
        if (matches.length === 0 && meaningfulLines.length > 1) {
          plainValues.splice(0, plainValues.length, ...meaningfulLines.filter(line => !parseBirthday(line)));
        }
        let nextField = 0;
        for (const value of plainValues) {
          while (nextField < fieldOrder.length && fields[fieldOrder[nextField]]) nextField++;
          if (nextField >= fieldOrder.length) break;
          fields[fieldOrder[nextField++]] = cleanValue(value);
        }


        const hasIntroFields = Object.keys(fields).length > 0;
        if (hasIntroFields || birthday) {
          if (hasIntroFields) setIntro(groupJid, senderJid, fields);
          if (birthday) setBirthday(groupJid, senderJid, birthday);
          await sock.sendMessage(groupJid, {
            text: '✅ *তোমার Intro আপডেট হয়েছে!*\n/intro লিখে নিজের Intro Card দেখো। 👻' +
              (birthday ? '\n🎂 Birthday-ও সংরক্ষণ করা হয়েছে!' : ''),
            mentions: [senderJid]
          }, { quoted: msg });
          continue;
        }
      }

      const naturalCommand = detectNaturalCommand(text);
      if (naturalCommand) {
        await handleCommand(sock, msg, groupJid, senderJid, naturalCommand, OWNER_JID);
        continue;
      }

      const isCommand = text.trim().startsWith('/');
      const isBotAccount = sameAccount(senderJid, sock.user?.id) || sameAccount(senderJid, sock.user?.lid);
      const isOwnerAccount = sameAccount(senderJid, OWNER_JID);
      if (!isBotAccount && !isCommand) logGroupActivity(groupJid, senderJid);
      let isAdminAccount = false;
      if (!isOwnerAccount && !isBotAccount && !isCommand) {
        try {
          isAdminAccount = await isGroupAdmin(sock, groupJid, senderJid);
        } catch (error) {
          console.error('HUJUR: Could not verify admin status for XP:', error);
          // If admin status is unknown, do not award Daily XP by mistake.
          isAdminAccount = true;
        }
      }
      // Owner and HUJUR earn no XP. Admins earn permanent Legend XP only.
      if (!isBotAccount && !isOwnerAccount) {
        recordMessage(groupJid, senderJid, COOLDOWN, !isCommand, !isAdminAccount && !isCommand);
      }
      if (!isCommand) rememberGroupMessage(groupJid, senderJid, text);
      if (isCommand) {
        await handleCommand(sock, msg, groupJid, senderJid, text, OWNER_JID);
        continue;
      }

      // Configurable group bad-word filter. Admins and Owner are exempt.
      if (!isAdminAccount && !isOwnerAccount) {
        const normalizedText = text.toLowerCase();
        const blockedWord = getBadWords(groupJid).find(word => normalizedText.includes(word));
        if (blockedWord) {
          try { await sock.sendMessage(groupJid, { delete: msg.key }); } catch (error) {
            console.error('HUJUR: Could not delete filtered message:', error);
          }
          await sock.sendMessage(groupJid, { text: '❤️🚨╭━━〔 𝐋𝐀𝐍𝐆𝐔𝐀𝐆𝐄 𝐖𝐀𝐑𝐍𝐈𝐍𝐆 〕━━╮\nগ্রুপের ভাষার নিয়ম মেনে কথা বলো। এই মেসেজটি সরানো হয়েছে।\n╰━━━━━━ ❤️ 𝐇𝐔𝐉𝐔𝐑 ❤️ ━━━━━━╯', mentions: [senderJid] }, { quoted: msg });
          continue;
        }
      }

      // Remove links posted by regular members; group admins and the configured owner are exempt.
      if (LINK_PATTERN.test(text)) {
        try {
          const exempt = sameAccount(senderJid, OWNER_JID) ||
            await isGroupAdmin(sock, groupJid, senderJid);
          if (!exempt) {
            try {
              await sock.sendMessage(groupJid, { delete: msg.key });
            } catch (deleteError) {
              console.error('HUJUR: Could not delete link. Make the bot a group admin:', deleteError);
            }
            const warningCount = addLinkWarning(groupJid, senderJid);
            const warning = warningCount === 1
              ? LINK_WARNINGS[1]
              : pickRandom(warningCount === 2 ? LINK_WARNINGS[2] : LINK_WARNINGS[3]);
            await sock.sendMessage(groupJid, {
              text: warning,
              mentions: [senderJid]
            }, { quoted: msg });

            // Three link violations: issue the third warning, then remove the member.
            if (warningCount >= 3) {
              try {
                await sock.groupParticipantsUpdate(groupJid, [senderJid], 'remove');
                await sock.sendMessage(groupJid, {
                  text: '👢 *LINK RULE: MEMBER REMOVED*\\nতিনবার সতর্ক করার পরও লিংক শেয়ার করায় সদস্যটিকে গ্রুপ থেকে সরানো হয়েছে।'
                });
              } catch (kickError) {
                console.error('HUJUR: Could not remove link violator. Check bot admin permissions and WhatsApp group role hierarchy:', kickError);
                await sock.sendMessage(groupJid, {
                  text: '⚠️ তিনটি Warning দেওয়া হয়েছে, কিন্তু সদস্যটিকে Remove করতে পারিনি। HUJUR-এর Admin permission পরীক্ষা করো।'
                });
              }
            }
            continue;
          }
        } catch (error) {
          console.error('HUJUR: Link moderation check failed:', error);
        }
      }

      // Basic anti-spam: catch repeated messages and rapid flooding; admins/owner are exempt.
      const spamReason = detectSpam(groupJid, senderJid, text);
      if (spamReason) {
        try {
          const exempt = sameAccount(senderJid, OWNER_JID) ||
            await isGroupAdmin(sock, groupJid, senderJid);
          if (!exempt) {
            try {
              await sock.sendMessage(groupJid, { delete: msg.key });
            } catch (deleteError) {
              console.error('HUJUR: Could not delete spam. Make the bot a group admin:', deleteError);
            }
            await sock.sendMessage(groupJid, {
              text: '🚫 *ANTI-SPAM WARNING*\nPlease slow down. Repeated messages and flooding are not allowed in THE INNER CIRCLE. 👻',
              mentions: [senderJid]
            }, { quoted: msg });
            continue;
          }
        } catch (error) {
          console.error('HUJUR: Anti-spam check failed:', error);
        }
      }

      if (await handleQuizAnswer(sock, msg, groupJid, senderJid, text)) continue;

      const customReply = findCustomReply(text, getCustomReplies(groupJid));
      if (customReply) {
        await sock.sendMessage(groupJid, { text: customReply }, { quoted: msg });
        continue;
      }

      // Accept birthday dates as direct replies or inside natural messages.
      const birthdayIntent = /birthday|birth day|জন্মদিন|জন্ম\s*দিন|jonmodin|jormodin|jonomdin|jonmo\s*din/i.test(text);
      const pendingBirthday = hasPendingBirthday(groupJid, senderJid);
      if (pendingBirthday || birthdayIntent) {
        const birthday = parseBirthday(text);
        if (birthday) {
          setBirthday(groupJid, senderJid, birthday);
          const [month, day] = birthday.split('-').map(Number);
          const monthName = new Intl.DateTimeFormat('bn-BD', { month: 'long', timeZone: 'UTC' })
            .format(new Date(Date.UTC(2024, month - 1, day)));
          const fmt = value => new Intl.NumberFormat('bn-BD').format(value);
          const countdown = formatBirthdayCountdown(birthday);
          await sock.sendMessage(groupJid, {
            text: `🎉 *জন্মদিন সংরক্ষণ করা হয়েছে!*
━━━━━━━━━━━━━━━━━━
🎂 জন্মদিন: *${fmt(day)} ${monthName}*
✨ তোমার বিশেষ দিনটি HUJUR মনে রাখবে।

⏳ *পরের জন্মদিন বাকি*
*${fmt(countdown.days)} দিন · ${fmt(countdown.hours)} ঘণ্টা*
*${fmt(countdown.minutes)} মিনিট · ${fmt(countdown.seconds)} সেকেন্ড*
━━━━━━━━━━━━━━━━━━
উদযাপনের প্রস্তুতি শুরু হয়ে গেল! 👻🎈`
          }, { quoted: msg });
          continue;
        } else if (birthdayIntent) {
          await sock.sendMessage(groupJid, {
            text: `🎂 জন্মদিনের কথা বুঝেছি, কিন্তু তারিখটা বুঝতে পারিনি। 😅
*৪ ফেব্রুয়ারি* অথবা *০৪/০২* এভাবে লিখে দাও।
চাইলে */birthday 04/02* লিখতেও পারো। 👻`,
            mentions: [senderJid]
          }, { quoted: msg });
        }
      }

      // HUJUR answers direct calls, and occasionally joins relevant group conversations.
      if (isAIRequest(msg, text, [sock.user?.id, sock.user?.lid])) {
        const replyToBot = isReplyToBot(msg, [sock.user?.id, sock.user?.lid]);
        void replyWithAI(sock, msg, groupJid, senderJid, text, { direct: true, replyToBot })
          .catch(error => console.error('HUJUR AI reply failed:', error));
      } else if (shouldAIJoinConversation(groupJid, text)) {
        void replyWithAI(sock, msg, groupJid, senderJid, text, { direct: false })
          .catch(error => console.error('HUJUR group AI reply failed:', error));
      }
    }
  });

  console.log('HUJUR is starting. Pairing-code setup is the next step.');
}

startBot().catch(error => {
  console.error('Could not start HUJUR:', error);
  process.exitCode = 1;
});
