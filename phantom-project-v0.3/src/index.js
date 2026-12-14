import qrcode from 'qrcode-terminal';
import makeWASocket, { useMultiFileAuthState, DisconnectReason, Browsers } from 'baileys';
import pino from 'pino';
import 'dotenv/config';
import { recordMessage, markBirthdayPrompt, ensureMember, hasPendingBirthday, setBirthday, setIntro, addLinkWarning } from './database.js';
import { handleCommand, detectNaturalCommand } from './commands.js';
import { runBirthdayChecks, parseBirthday, formatBirthdayCountdown } from './birthday.js';
import { isAIRequest, replyWithAI, rememberGroupMessage, shouldAIJoinConversation } from './ai.js';

const OWNER_JID = process.env.OWNER_JID || '';
const BOT_PHONE_NUMBER = process.env.BOT_PHONE_NUMBER || '';
const COOLDOWN = Number(process.env.XP_COOLDOWN_SECONDS || 60);

let pairingCodeRequested = false;
let birthdayInterval = null;
const recentMessageLog = new Map();
const LINK_PATTERN = /(?:https?:\/\/|www\.)\S+|\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|gg|me|co|app|dev|info|biz|xyz|bd|uk|us|in)\b(?:\/\S*)?/i;

function sameAccount(a, b) {
  if (!a || !b) return false;
  const digits = value => String(value).split('@')[0].split(':')[0].replace(/\D/g, '');
  return String(a) === String(b) || (digits(a).length >= 8 && digits(a) === digits(b));
}

async function isGroupAdmin(sock, groupJid, senderJid) {
  const metadata = await sock.groupMetadata(groupJid);
  const member = metadata.participants.find(p =>
    p.id === senderJid || p.jid === senderJid || p.phoneNumber === senderJid ||
    sameAccount(p.id, senderJid) || sameAccount(p.jid, senderJid) || sameAccount(p.phoneNumber, senderJid)
  );
  return Boolean(member && (member.admin === 'admin' || member.admin === 'superadmin'));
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

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
  if (qr && !state.creds.registered) {
    console.log('HUJUR QR CODE: Scan using WhatsApp Linked Devices');
    qrcode.generate(qr, { small: true });
  }

  if (connection === 'open') {
    console.log('HUJUR connected successfully.');
    if (birthdayInterval) clearInterval(birthdayInterval);
    runBirthdayChecks(sock).catch(error => console.error('HUJUR birthday check failed:', error));
    birthdayInterval = setInterval(() => runBirthdayChecks(sock).catch(console.error), 60 * 60 * 1000);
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
              text: `👋 *UNTIL NEXT TIME, @${jid.split('@')[0]}!*\nThe Inner Circle will keep your place warm. Take care out there. 👻`,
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
          text: `👻 *WELCOME TO THE GROUP, @${jid.split('@')[0]}!*

Before joining the chaos, give us a little intro! 😄

*এই মেসেজের Reply দিয়ে লিখো:*
- Name:
- Home:
- Age:
- Study:
- Birthday: 15 February

HUJUR তোমার তথ্য ও Birthday সংরক্ষণ করবে। পরে একই Welcome Message-এর Reply দিয়ে আপডেট করতে পারবে! 👻`,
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
      if (quotedText.includes('WELCOME TO THE GROUP')) {
        const fields = {};
        const labels = [
          ['name', /^(?:name|নাম)\\s*[:：-]?\\s*(.*)$/i],
          ['home', /^(?:home|hometown|বাড়ি|বাড়ি|বাসা|গ্রাম|ঠিকানা)\\s*[:：-]?\\s*(.*)$/i],
          ['age', /^(?:age|বয়স|বয়স)\\s*[:：-]?\\s*(.*)$/i],
          ['study', /^(?:study|sturdy|education|পড়াশোনা|পড়াশোনা|শিক্ষা)\\s*[:：-]?\\s*(.*)$/i]
        ];
        const plainValues = [];
        for (const line of text.split(/\\r?\\n/)) {
          const clean = line.trim().replace(/^[•*-]\\s*/, '');
          if (!clean) continue;
          let matched = false;
          for (const [key, pattern] of labels) {
            const match = clean.match(pattern);
            if (match) {
              if (match[1].trim()) fields[key] = match[1].trim();
              matched = true;
              break;
            }
          }
          if (!matched && !parseBirthday(clean)) plainValues.push(clean);
        }
        // Also accept a simple four-line reply: Name, Home, Age, Study.
        const fieldOrder = ['name', 'home', 'age', 'study'];
        for (let i = 0; i < fieldOrder.length && i < plainValues.length; i++) {
          const key = fieldOrder[i];
          if (!fields[key]) fields[key] = plainValues[i];
        }
        const birthday = parseBirthday(text);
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
      recordMessage(groupJid, senderJid, COOLDOWN, !isCommand);
      if (!isCommand) rememberGroupMessage(groupJid, senderJid, text);
      if (isCommand) {
        await handleCommand(sock, msg, groupJid, senderJid, text, OWNER_JID);
        continue;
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
        await replyWithAI(sock, msg, groupJid, senderJid, text, { direct: true });
      } else if (shouldAIJoinConversation(groupJid, text)) {
        await replyWithAI(sock, msg, groupJid, senderJid, text, { direct: false });
      }
    }
  });

  console.log('HUJUR is starting. Pairing-code setup is the next step.');
}

startBot().catch(error => {
  console.error('Could not start HUJUR:', error);
  process.exitCode = 1;
});
