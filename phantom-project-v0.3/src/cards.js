const frame = ({ edge, title, heading, lines = [], commands = '', brand }) => {
  const side = (value = '') => `${edge}┃ ${value} ┃${edge}`;
  const body = lines.map(side).join('\n');
  const commandLine = commands ? `${edge}⚡ ${commands} ${edge}` : '';
  return [
    `${edge}━━━━━━━━━━━━━━━━━━${edge}`,
    `   ${title}`,
    `${edge}╔══〔 ${heading} 〕══╗${edge}`,
    body,
    commandLine,
    `${edge}╠══ 👑 𝐇𝐔𝐉𝐔𝐑 ══╣${edge}`,
    `${edge}  ${brand}  ${edge}`,
    `${edge}━━━━━━━━━━━━━━━━━━${edge}`
  ].filter(Boolean).join('\n');
};

export function profileCard({ member, level, rank, tag }) {
  const number = value => new Intl.NumberFormat('en-US').format(value || 0);
  const rankText = String(rank).padStart(2, '0');
  return [
    '🩵🔹🔷💠🔹🔹🔹🔹💠🔷..   🩵',
    '....  🫧💠💙 𝐏𝐑𝐎𝐅𝐈𝐋𝐄 💙💠.   🫧',
    '🔷╔═〔 👑 𝐌𝐄𝐌𝐁𝐄𝐑 〕═   🔷',
    `🩵║ 𓆩🦋𓆪 ${tag} 𓆩🦋𓆪 ║`,
    `💠║ 🪼 𝐋𝐄𝐕𝐄𝐋 ${level} 🪼 ║    . . .   💠`,
    '🔷╚━━━━━━━━━━━━━━╝    🔷',
    '🩵🔹╭━━━━━━━━━━━━╮.   💠',
    `💠┃ 🦋 𝐑𝐀𝐍𝐊 ➤ #${rankText} ┃ 💠`,
    `🔷┃ 💎 𝐓𝐎𝐓𝐀𝐋 𝐗𝐏 ➤ ${number(member.xp)} ┃`,
    `💠┃ 🫐 𝐌𝐄𝐒𝐒𝐀𝐆𝐄𝐒 ➤ ${number(member.messages)} ┃`,
    '🩵🔹╰━━━━━━━━━━━━╯..  🩵',
    '🔷💠   ━━━ 👑 𝐇𝐔𝐉𝐔𝐑 ━━━   💠',
    '🩵..     𝐓𝐇𝐄 𝐈𝐍𝐍𝐄𝐑 𝐂𝐈𝐑𝐂𝐋𝐄    🩵',
    '     🔷💠━━━━━━━━━━━━💠 🔷',
    '╭━━━━━━━━━━━━━━━━━━╮',
    '┃ 👤 𝐏𝐑𝐎𝐅𝐈𝐋𝐄',
    '┃ /profile — নিজের প্রোফাইল',
    '┃ /rank — নিজের র‍্যাঙ্ক',
    '┃ /birthday — জন্মদিন',
    '╰━━━━━━━━━━━━━━━━━━╯'
  ].join('\\n');
}

export function rankCard({ tag, rank, xp, level }) {
  return frame({
    edge: '💛', title: '✨👑 𝐆𝐎𝐋𝐃 𝐑𝐎𝐘𝐀𝐋 👑✨', heading: '🏆 𝐌𝐘 𝐑𝐀𝐍𝐊',
    lines: [
      `𓆩👑𓆪 @${tag} 𓆩👑𓆪`,
      `🥇 𝐑𝐀𝐍𝐊 ➤ #${rank}`,
      `💎 𝐓𝐎𝐓𝐀𝐋 𝐗𝐏 ➤ ${xp}`,
      `⚡ 𝐋𝐄𝐕𝐄𝐋 ➤ ${level}`
    ],
    commands: '/r Rank  •  /p Profile',
    brand: '𝐓𝐇𝐄 𝐈𝐍𝐍𝐄𝐑 𝐂𝐈𝐑𝐂𝐋𝐄'
  });
}

export function leaderboardCard({ rows, count }) {
  return frame({
    edge: '🧡', title: '🏆 𝐎𝐑𝐀𝐍𝐆𝐄 𝐄𝐋𝐈𝐓𝐄 🏆', heading: '👑 𝐓𝐎𝐏 𝐌𝐄𝐌𝐁𝐄𝐑𝐒',
    lines: [`👥 𝐌𝐄𝐌𝐁𝐄𝐑𝐒 ➤ ${count}`, ...(rows ? rows.split('\n').slice(0, 10).map(line => line.replace(/^[🧡║ ]+|[ 🧡║]+$/g, '')) : ['এখনো Ranking নেই।'])],
    commands: '/top Leaderboard  •  /r My Rank',
    brand: '𝐓𝐇𝐄 𝐈𝐍𝐍𝐄𝐑 𝐂𝐈𝐑𝐂𝐋𝐄'
  });
}

export function welcomeCard({ tag, introPrompt = true }) {
  return frame({
    edge: '💚', title: '🍀💚 𝐄𝐌𝐄𝐑𝐀𝐋𝐃 𝐑𝐎𝐘𝐀𝐋 💚🍀', heading: '🎉 𝐖𝐄𝐋𝐂𝐎𝐌𝐄',
    lines: [
      `𓆩🌿𓆪 @${tag} 𓆩🌿𓆪`,
      '🤝 নতুন Member-কে স্বাগতম!',
      '🌿 বন্ধু হও • আড্ডা দাও'
    , ...(introPrompt ? ['✍️ Intro দিতে এই মেসেজে Reply করো।', 'Name • Home • Age • Study • Birthday'] : [])],
    commands: '/p Profile  •  /help Commands',
    brand: '𝐓𝐇𝐄 𝐈𝐍𝐍𝐄𝐑 𝐂𝐈𝐑𝐂𝐋𝐄'
  });
}

export function goodbyeCard({ tag }) {
  return frame({
    edge: '🤍', title: '❄️🤍 𝐒𝐈𝐋𝐕𝐄𝐑 𝐑𝐎𝐘𝐀𝐋 🤍❄️', heading: '👋 𝐆𝐎𝐎𝐃𝐁𝐘𝐄',
    lines: [`𓆩🕊️𓆪 @${tag} 𓆩🕊️𓆪`, '🤍 গ্রুপ ছেড়ে চলে গেছে।', '🕊️ ভালো থেকো, আবার এসো!'],
    commands: '/help Rules',
    brand: '𝐓𝐇𝐄 𝐈𝐍𝐍𝐄𝐑 𝐂𝐈𝐑𝐂𝐋𝐄'
  });
}

export function quizCard({ question, number = 1 }) {
  return frame({
    edge: '💜', title: '🔮💜 𝐀𝐌𝐄𝐓𝐇𝐘𝐒𝐓 𝐐𝐔𝐈𝐙 💜🔮', heading: `🧠 𝐐𝐔𝐈𝐙 #${number}`,
    lines: [question, '⏳ সময়: ৬০ সেকেন্ড', '🏆 প্রথম সঠিক উত্তর জিতবে!'],
    commands: '/quiz নতুন Quiz',
    brand: '𝐓𝐇𝐄 𝐈𝐍𝐍𝐄𝐑 𝐂𝐈𝐑𝐂𝐋𝐄'
  });
}

export function birthdayCard({ tag, date, countdown, greeting = false }) {
  return frame({
    edge: '🩷', title: '🌸🎀 𝐏𝐈𝐍𝐊 𝐑𝐎𝐘𝐀𝐋 🎀🌸', heading: '🎂 𝐁𝐈𝐑𝐓𝐇𝐃𝐀𝐘',
    lines: [
      `𓆩🌷𓆪 @${tag} 𓆩🌷𓆪`,
      greeting ? '🎉 𝐇𝐀𝐏𝐏𝐘 𝐁𝐈𝐑𝐓𝐇𝐃𝐀𝐘!' : '🌷 𝐘𝐎𝐔𝐑 𝐒𝐏𝐄𝐂𝐈𝐀𝐋 𝐃𝐀𝐘',
      date || countdown || '🎁 শুভ জন্মদিন!'
    ],
    commands: '/birthday Birthday Info',
    brand: '𝐓𝐇𝐄 𝐈𝐍𝐍𝐄𝐑 𝐂𝐈𝐑𝐂𝐋𝐄'
  });
}

export function summaryCard({ messages, members, top }) {
  return frame({
    edge: '🩵', title: '🌊🩵 𝐓𝐄𝐀𝐋 𝐑𝐎𝐘𝐀𝐋 🩵🌊', heading: '📊 𝐆𝐑𝐎𝐔𝐏 𝐑𝐄𝐏𝐎𝐑𝐓',
    lines: [
      `👥 𝐌𝐄𝐌𝐁𝐄𝐑𝐒 ➤ ${members}`,
      `💬 𝐌𝐄𝐒𝐒𝐀𝐆𝐄𝐒 ➤ ${messages}`,
      '🏆 𝐓𝐎𝐏 𝐀𝐂𝐓𝐈𝐕𝐄',
      ...(top ? top.split('\n').slice(0, 3).map(line => line.replace(/^[🩵┃ ]+|[ 🩵┃]+$/g, '')) : ['এখনো Activity নেই।'])
    ],
    commands: '/summary Group Report',
    brand: '𝐓𝐇𝐄 𝐈𝐍𝐍𝐄𝐑 𝐂𝐈𝐑𝐂𝐋𝐄'
  });
}

export function warningCard({ tag, reason, count = 1 }) {
  return frame({
    edge: '❤️', title: '🚨❤️ 𝐂𝐑𝐈𝐌𝐒𝐎𝐍 𝐑𝐎𝐘𝐀𝐋 ❤️🚨', heading: '⚠️ 𝐖𝐀𝐑𝐍𝐈𝐍𝐆',
    lines: [
      `𓆩⚠️𓆪 @${tag} 𓆩⚠️𓆪`,
      `🚨 𝐖𝐀𝐑𝐍𝐈𝐍𝐆 ➤ ${count}/03`,
      `📌 𝐑𝐄𝐀𝐒𝐎𝐍 ➤ ${reason}`
    ],
    commands: '/warns Warning History',
    brand: '𝐓𝐇𝐄 𝐈𝐍𝐍𝐄𝐑 𝐂𝐈𝐑𝐂𝐋𝐄'
  });
}

export function pollCard({ question, options, total }) {
  return frame({
    edge: '🧡', title: '🔶🧡 𝐀𝐌𝐁𝐄𝐑 𝐑𝐎𝐘𝐀𝐋 🧡🔶', heading: '🗳️ 𝐆𝐑𝐎𝐔𝐏 𝐏𝐎𝐋𝐋',
    lines: [
      question.trim(),
      ...options.slice(0, 5).map((option, i) => `${i + 1}. ${option.trim()}`),
      `🗳️ 𝐓𝐎𝐓𝐀𝐋 𝐕𝐎𝐓𝐄 ➤ ${total ?? 0}`
    ],
    commands: '/vote Number  •  /pollresult Results',
    brand: '𝐓𝐇𝐄 𝐈𝐍𝐍𝐄𝐑 𝐂𝐈𝐑𝐂𝐋𝐄'
  });
}

export function dailyCard({ reward, streak, xp, claimed = true }) {
  return frame({
    edge: '💛', title: '🎁💛 𝐆𝐎𝐋𝐃 𝐑𝐄𝐖𝐀𝐑𝐃 💛🎁', heading: claimed ? '🎁 𝐃𝐀𝐈𝐋𝐘 𝐆𝐈𝐅𝐓' : '⏳ 𝐀𝐋𝐑𝐄𝐀𝐃𝐘 𝐂𝐋𝐀𝐈𝐌𝐄𝐃',
    lines: claimed
      ? [`🎉 𝐄𝐀𝐑𝐍𝐄𝐃 ➤ +${reward} XP`, `🔥 𝐒𝐓𝐑𝐄𝐀𝐊 ➤ ${streak} DAYS`, `💎 𝐓𝐎𝐓𝐀𝐋 ➤ ${xp} XP`]
      : ['আজকের Reward নেওয়া হয়েছে।', `🔥 𝐒𝐓𝐑𝐄𝐀𝐊 ➤ ${streak} DAYS`, `💎 𝐓𝐎𝐓𝐀𝐋 ➤ ${xp} XP`, 'আগামীকাল আবার /daily লেখো।'],
    commands: '/daily Claim Reward',
    brand: '𝐓𝐇𝐄 𝐈𝐍𝐍𝐄𝐑 𝐂𝐈𝐑𝐂𝐋𝐄'
  });
}

export function achievementCard({ lines, unlocked, total }) {
  return frame({
    edge: '💜', title: '🪻💜 𝐀𝐌𝐄𝐓𝐇𝐘𝐒𝐓 𝐇𝐎𝐍𝐎𝐔𝐑𝐒 💜🪻', heading: '🏅 𝐀𝐂𝐇𝐈𝐄𝐕𝐄𝐌𝐄𝐍𝐓𝐒',
    lines: [
      ...(lines ? lines.split('\n').slice(0, 8).map(line => line.replace(/^[💜║ ]+|[ 💜║]+$/g, '')) : ['এখনো Badge নেই।']),
      `🏆 𝐔𝐍𝐋𝐎𝐂𝐊𝐄𝐃 ➤ ${unlocked}/${total}`
    ],
    commands: '/achievements My Badges',
    brand: '𝐓𝐇𝐄 𝐈𝐍𝐍𝐄𝐑 𝐂𝐈𝐑𝐂𝐋𝐄'
  });
}
