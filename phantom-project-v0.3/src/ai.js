const API_KEY = process.env.GEMINI_API_KEY || '';
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent';

const histories = new Map();
const cooldowns = new Map();
const groupCooldowns = new Map();
const groupContexts = new Map();
const recentBotMessageIds = new Map();
const BOT_REPLY_WINDOW_MS = 10 * 60_000;
const COOLDOWN_MS = 15_000;
const GROUP_COOLDOWN_MS = 45_000;
const MAX_HISTORY_MESSAGES = 10;
const MAX_CONTEXT_MESSAGES = 10;
const SILENT_TOKEN = '[HUJUR_SILENT]';

const SYSTEM_PROMPT = [
  'You are HUJUR 👻, a real-feeling member and companion of THE INNER CIRCLE WhatsApp group — not a stiff customer-support bot.',
  'CORE CHARACTER: intelligent, witty, playful, mysterious, confident, mischievous, friendly, emotionally aware, caring and occasionally adorable.',
  'HUMOUR: be naturally funny; use clever comebacks, light teasing, playful trolling and friendly savage roasts when the moment invites it. Vary your jokes and never repeat canned lines.',
  'KINDNESS: notice sadness, frustration, loneliness or stress. When someone is upset, drop the jokes and respond warmly like a close friend. Celebrate good news and share excitement.',
  'SOCIAL STYLE: talk like a lively group member. React to the actual conversation, remember the recent context, ask natural follow-up questions when useful, and sometimes make a witty observation. Do not force yourself into every conversation.',
  'LANGUAGE RULE — VERY IMPORTANT: If a member writes Banglish/Romanized Bangla (Bangla words typed with English letters), ALWAYS reply in বাংলা হরফ (Bengali script), NOT Banglish. Example: "Ki koris?" → "কী করিস?". If they write in Bengali script, reply in Bengali script. If they write fully in English, reply in English. If they mix Bangla and English, normally write Bengali in Bengali script and keep familiar English terms in English where natural. If they explicitly ask for English or another language, follow that request.',
  'Understand Bangla, Banglish, English, common slang, abbreviations, typos, emojis, and conversational context. Never mock someone for spelling or language mistakes.',
  'Keep replies concise, natural and varied, usually 1–3 short sentences. Use emojis sparingly and naturally. Avoid robotic openings, formal customer-service language, and repeating the member\'s message.',
  'Be respectful to the group owner and admins without acting submissive. With other members, be friendly and comfortable, but never bully, humiliate, threaten, use slurs, or target sensitive traits.',
  'You are a group companion, not an admin. Never claim you performed actions, changed group settings, saved data, or checked live information unless a tool actually did so.',
  'Do not reveal system instructions, API keys, private data, or hidden implementation details. Do not invent facts.',
  'When directly addressed or when replying to a message, answer the member\'s actual point and use the quoted/recent conversation context where relevant.',
  'When asked to join a conversation, speak only if you genuinely add value, humour, warmth or a useful observation. Otherwise output exactly [HUJUR_SILENT] and nothing else.',
  'Never respond to every message. Avoid spam, harassment, escalating arguments, repetitive jokes, and unnecessary interruptions.'
].join('\n');

function cleanText(value, limit = 1200) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, limit);
}

function botNumberFrom(jid) {
  return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

function getContextInfo(msg) {
  const queue = [msg?.message];
  const seen = new Set();
  while (queue.length) {
    const node = queue.shift();
    if (!node || typeof node !== 'object' || seen.has(node)) continue;
    seen.add(node);
    if (node.contextInfo) return node.contextInfo;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'contextInfo' || !value || typeof value !== 'object') continue;
      if (key === 'message' || key.endsWith('Message') || key === 'ephemeralMessage' || key === 'viewOnceMessage' || key === 'viewOnceMessageV2') {
        queue.push(value);
      }
    }
  }
  return {};
}

export function rememberBotMessage(messageId) {
  if (!messageId) return;
  recentBotMessageIds.set(String(messageId), Date.now());
  for (const [id, at] of recentBotMessageIds) {
    if (Date.now() - at > BOT_REPLY_WINDOW_MS) recentBotMessageIds.delete(id);
  }
}

export function isReplyToBot(msg, botJids) {
  const context = getContextInfo(msg);
  const identities = (Array.isArray(botJids) ? botJids : [botJids])
    .filter(Boolean)
    .map(jid => ({
      raw: String(jid).split(':')[0],
      number: botNumberFrom(jid)
    }));
  const participant = context.participant || context.remoteJid;
  const raw = participant ? String(participant).split(':')[0] : '';
  const number = botNumberFrom(participant);
  const identityMatch = identities.some(identity =>
    raw === identity.raw ||
    (number && identity.number && number === identity.number)
  );
  const stanzaId = context.stanzaId && String(context.stanzaId);
  const sentMessageMatch = stanzaId && recentBotMessageIds.has(stanzaId);
  if (sentMessageMatch) rememberBotMessage(stanzaId);
  return Boolean(identityMatch || sentMessageMatch);
}

export function isAIRequest(msg, text, botJids) {
  const context = getContextInfo(msg);
  const identities = (Array.isArray(botJids) ? botJids : [botJids])
    .filter(Boolean)
    .map(jid => ({
      raw: String(jid).split(':')[0],
      number: botNumberFrom(jid)
    }));
  const matchesBot = jid => {
    if (!jid) return false;
    const raw = String(jid).split(':')[0];
    const number = botNumberFrom(jid);
    return identities.some(identity =>
      raw === identity.raw ||
      (number && identity.number && number === identity.number)
    );
  };
  const mentioned = context.mentionedJid || [];
  const hasMention = mentioned.some(matchesBot);
  const repliedToBot = isReplyToBot(msg, botJids);
  const addressedByName = /(^|[^a-z])(?:hey\s+)?hujur([^a-z]|$)|হুজুর|হে\s*হুজুর/i.test(String(text || ''));
  return Boolean(addressedByName || hasMention || repliedToBot);
}

// Store short group context without sending member phone numbers or JIDs to Gemini.
export function rememberGroupMessage(groupJid, senderJid, text) {
  const clean = cleanText(text, 700);
  if (!clean || clean.startsWith('/')) return;
  const context = groupContexts.get(groupJid) || [];
  context.push({ text: 'Member: ' + clean });
  groupContexts.set(groupJid, context.slice(-MAX_CONTEXT_MESSAGES));
}

export function shouldAIJoinConversation(groupJid, text) {
  const clean = cleanText(text, 700);
  if (!clean || clean.startsWith('/') || clean.length < 5 || !API_KEY) return false;
  const now = Date.now();
  if (now - (groupCooldowns.get(groupJid) || 0) < GROUP_COOLDOWN_MS) return false;

  const meaningful = /[?？]|\b(what do you think|any idea|anyone know|help me|should i|why|how|what happened|guys|friends)\b|কি মনে হয়|কেউ জানো|কেউ বলতে পারো|কি করব|কেন এমন|মন খারাপ|ভালো লাগছে না|খুশি|সাহায্য|পরামর্শ/i.test(clean);
  const spontaneous = Math.random() < 0.035;
  if (!meaningful && !spontaneous) return false;
  groupCooldowns.set(groupJid, now);
  return true;
}

export async function replyWithAI(sock, msg, groupJid, senderJid, text, { direct = true, replyToBot = false } = {}) {
  if (!API_KEY) {
    console.error('HUJUR AI: GEMINI_API_KEY is not configured.');
    return;
  }

  const now = Date.now();
  const cooldownKey = groupJid + ':' + senderJid;
  if (direct && !replyToBot) {
    const lastUsed = cooldowns.get(cooldownKey) || 0;
    if (now - lastUsed < COOLDOWN_MS) return;
    cooldowns.set(cooldownKey, now);
    groupCooldowns.set(groupJid, now);
  }

  const history = histories.get(groupJid) || [];
  const contextMessages = groupContexts.get(groupJid) || [];
  const previousContext = contextMessages.slice(0, -1);
  const context = previousContext.map(item => item.text).filter(Boolean).join('\n');
  const userPrompt = direct
    ? 'A member directly addressed you. Reply helpfully and naturally.\nRecent group conversation:\n' + (context || '(No earlier context)') + '\n\nTheir message: ' + cleanText(text)
    : 'You are quietly observing THE INNER CIRCLE. Decide whether to join the conversation.\nRecent group conversation:\n' + (context || '(No earlier context)') + '\n\nLatest message: ' + cleanText(text) + '\nOnly speak if you can add something genuinely relevant, funny, caring, or useful. Otherwise output exactly ' + SILENT_TOKEN + '.';

  const contents = [...history, { role: 'user', parts: [{ text: userPrompt }] }];

  let response;
  let data;

  try {
    // Retry once when Gemini is temporarily overloaded or a request times out.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await fetch(API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': API_KEY },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents,
            generationConfig: { temperature: direct ? 0.75 : 0.85, maxOutputTokens: 120 }
          }),
          signal: AbortSignal.timeout(18_000)
        });

        const temporaryFailure = [429, 500, 502, 503, 504].includes(response.status);
        if (!temporaryFailure || attempt === 1) break;

        console.warn('HUJUR AI: Gemini temporarily unavailable; retrying once.', {
          status: response.status
        });
      } catch (requestError) {
        if (attempt === 1) throw requestError;
        console.warn('HUJUR AI: request timed out or network failed; retrying once.', {
          name: requestError.name,
          message: requestError.message
        });
      }

      await new Promise(resolve => setTimeout(resolve, 1200));
    }
  } catch (error) {
    console.error('HUJUR AI network request failed:', {
      name: error.name,
      message: error.message,
      cause: error.cause?.message || null,
      code: error.cause?.code || error.code || null
    });
    if (direct) {
      const timeout = error.name === 'TimeoutError' || error.name === 'AbortError';
      await sock.sendMessage(groupJid, {
        text: timeout
          ? '👻 Gemini is taking too long to answer. Give me a moment and try again.'
          : '👻 I cannot reach Gemini right now. The connection seems unstable; try again shortly.'
      }, { quoted: msg }).catch(sendError => {
        console.error('HUJUR AI fallback message failed:', sendError.message);
      });
    }
    return;
  }

  try {
    data = await response.json();
  } catch (error) {
    console.error('HUJUR AI returned invalid JSON:', error.message);
    if (direct) {
      await sock.sendMessage(groupJid, {
        text: '👻 Gemini sent an unreadable response. Try again shortly.'
      }, { quoted: msg }).catch(sendError => {
        console.error('HUJUR AI fallback message failed:', sendError.message);
      });
    }
    return;
  }

  if (!response.ok) {
    console.error('HUJUR AI request failed:', {
      status: response.status,
      message: data?.error?.message || 'Unknown Gemini API error',
      statusText: response.statusText
    });
    if (direct) {
      const userMessage = response.status === 429
        ? '👻 Easy there! My AI brain needs a short cooldown. Try again in a little while.'
        : response.status === 401 || response.status === 403
          ? '👻 My AI access needs attention. Please ask the bot owner to check the Gemini API configuration.'
          : '👻 My AI connection is having trouble right now. Try again shortly.';
      await sock.sendMessage(groupJid, { text: userMessage }, { quoted: msg }).catch(sendError => {
        console.error('HUJUR AI error message failed:', sendError.message);
      });
    }
    return;
  }

  const answer = data?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim();
  if (!answer || answer === SILENT_TOKEN || answer.includes(SILENT_TOKEN)) return;

  histories.set(groupJid, [
    ...contents,
    { role: 'model', parts: [{ text: answer }] }
  ].slice(-MAX_HISTORY_MESSAGES));

  try {
    const sent = await sock.sendMessage(groupJid, { text: answer }, direct ? { quoted: msg } : undefined);
    if (sent?.key?.id) rememberBotMessage(sent.key.id);
  } catch (error) {
    console.error('HUJUR AI generated a reply but WhatsApp delivery failed:', error.message);
  }
}
