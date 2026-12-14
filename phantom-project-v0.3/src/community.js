const polls = new Map();

export function createPoll(groupJid, question, options) {
  const existing = polls.get(groupJid);\n  if (existing && Date.now() - existing.startedAt <= 24 * 60 * 60 * 1000) return false;\n  if (existing) polls.delete(groupJid);
  const cleanOptions = options.map(value => value.trim()).filter(Boolean).slice(0, 5);
  if (!question.trim() || cleanOptions.length < 2 || cleanOptions.length > 5) return false;
  polls.set(groupJid, { question: question.trim(), options: cleanOptions, votes: new Map(), startedAt: Date.now() });
  return true;
}

export function votePoll(groupJid, userJid, choice) {
  const poll = polls.get(groupJid);
  if (!poll) return { error: 'কোনো Poll চলছে না।' };
  if (Date.now() - poll.startedAt > 24 * 60 * 60 * 1000) {
    polls.delete(groupJid);
    return { error: 'Poll-এর সময় শেষ। নতুন Poll শুরু করো।' };
  }
  const index = Number(choice) - 1;
  if (!Number.isInteger(index) || index < 0 || index >= poll.options.length) {
    return { error: 'সঠিক Option নম্বর দাও।' };
  }
  poll.votes.set(userJid, index);
  return { poll, changed: true };
}

export function getPoll(groupJid) {
  const poll = polls.get(groupJid);
  if (!poll) return null;
  const counts = poll.options.map((_, index) => [...poll.votes.values()].filter(vote => vote === index).length);
  return { question: poll.question, options: poll.options, counts, total: poll.votes.size };
}

export function findCustomReply(text, replies) {
  const value = String(text || '').trim().toLowerCase();
  if (!value) return null;
  const found = replies.find(item => item.trigger_text === value);
  if (found) return found.reply_text;
  if (/^chi chi chi re noni chi$/i.test(value)) return '😂 Chi chi chi re noni chi! HUJUR হাজির! 👻';
  return null;
}
