import qrcode from 'qrcode-terminal';
import makeWASocket, { useMultiFileAuthState, DisconnectReason, Browsers } from 'baileys';
import pino from 'pino';
import 'dotenv/config';
import { recordMessage, markBirthdayPrompt, ensureMember, hasPendingBirthday, setBirthday } from './database.js';
import { handleCommand } from './commands.js';
import { runBirthdayChecks, parseBirthday, formatBirthdayCountdown } from './birthday.js';
import { isAIRequest, replyWithAI } from './ai.js';

const OWNER_JID = process.env.OWNER_JID || '';
const BOT_PHONE_NUMBER = process.env.BOT_PHONE_NUMBER || '';
const COOLDOWN = Number(process.env.XP_COOLDOWN_SECONDS || 60);

let pairingCodeRequested = false;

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
    console.log('PHANTOM QR CODE: Scan using WhatsApp Linked Devices');
    qrcode.generate(qr, { small: true });
  }

  if (connection === 'open') {
    console.log('PHANTOM connected successfully.');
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
    if (action !== 'add' || typeof id !== 'string' || !Array.isArray(participants)) return;

    for (const participant of participants) {
      // Baileys v7 sends participant objects; older versions may send JID strings.
      const jid = typeof participant === 'string'
        ? participant
        : participant?.id || participant?.phoneNumber;

      if (typeof jid !== 'string' || !jid.includes('@')) {
        console.error('PHANTOM: Invalid group participant payload:', participant);
        continue;
      }

      try {
        ensureMember(id, jid);
        markBirthdayPrompt(id, jid);
        await sock.sendMessage(id, {
          text: `👻 *WELCOME TO THE INNER CIRCLE, @${jid.split('@')[0]}!*\n━━━━━━━━━━━━━━━━━━\nGlad to have you here. Your story starts now. ✨\n\n🎂 *When's your birthday?*\nReply with a date like *4 February* or *04/02*.\nLet's make sure PHANTOM never misses your day! 🎉`,
          mentions: [jid]
        });
      } catch (error) {
        console.error('PHANTOM: Could not process new group member:', error);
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

      const isCommand = text.trim().startsWith('/');
      recordMessage(groupJid, senderJid, COOLDOWN, !isCommand);
      if (isCommand) {
        await handleCommand(sock, msg, groupJid, senderJid, text, OWNER_JID);
        continue;
      }

      // Accept birthday dates as direct replies or inside natural messages.
      const birthdayIntent = /birthday|birth day|জন্মদিন|জন্ম\\s*দিন|jonmodin|jormodin|jonomdin|jonmo\\s*din/i.test(text);
      const pendingBirthday = hasPendingBirthday(groupJid, senderJid);
      if (pendingBirthday || birthdayIntent) {
        const birthday = parseBirthday(text);
        if (birthday) {
          setBirthday(groupJid, senderJid, birthday);
          const [month, day] = birthday.split('-').map(Number);
          const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' })
            .format(new Date(Date.UTC(2024, month - 1, day)));
          const fmt = value => new Intl.NumberFormat('en-GB').format(value);
          const countdown = formatBirthdayCountdown(birthday);
          await sock.sendMessage(groupJid, {
            text: `🎉 *BIRTHDAY LOCKED IN!*
━━━━━━━━━━━━━━━━━━
🎂 Saved date: *${day} ${monthName}*
✨ Your special day is now on PHANTOM's radar.

⏳ *Countdown to your next birthday*
*${fmt(countdown.days)} days · ${fmt(countdown.hours)} hours*
*${fmt(countdown.minutes)} minutes · ${fmt(countdown.seconds)} seconds*
━━━━━━━━━━━━━━━━━━
The celebration is already waiting for you. 👻🎈`,
            mentions: [senderJid]
          }, { quoted: msg });
        } else if (birthdayIntent) {
          await sock.sendMessage(groupJid, {
            text: `🎂 I got your birthday message, but couldn't read the date. 😅
Try: *4 February* or *04/02*.
You can also type: */birthday 04/02* 👻`,
            mentions: [senderJid]
          }, { quoted: msg });
        }
      }

      // AI only responds when a member addresses PHANTOM directly.
      if (isAIRequest(msg, text, sock.user?.id)) {
        await replyWithAI(sock, msg, groupJid, senderJid, text);
      }
    }
  });

  setInterval(() => runBirthdayChecks(sock).catch(console.error), 60 * 60 * 1000);
  console.log('PHANTOM is starting. Pairing-code setup is the next step.');
}

startBot().catch(error => {
  console.error('Could not start PHANTOM:', error);
  process.exitCode = 1;
});
