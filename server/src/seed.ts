/**
 * Seeds the database with 3 test users and a few sample chats.
 * WARNING: wipes the users, conversations and messages collections first.
 *
 *   npm run seed
 */
import bcrypt from 'bcryptjs';
import mongoose, { type Types } from 'mongoose';
import { env } from './config/env.js';
import { Conversation, directKeyFor } from './models/Conversation.js';
import { Message } from './models/Message.js';
import { RevokedToken } from './models/RevokedToken.js';
import { User } from './models/User.js';

const PASSWORD = 'Password123!';

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

interface SeedMessage {
  from: Types.ObjectId;
  text: string;
  at: Date;
  type?: 'text' | 'system';
  /** Recipients who have received / read the message. */
  delivered?: Types.ObjectId[];
  seen?: Types.ObjectId[];
}

async function insertMessages(conversationId: Types.ObjectId, messages: SeedMessage[]) {
  const docs = await Message.insertMany(
    messages.map((m) => ({
      conversation: conversationId,
      sender: m.from,
      type: m.type ?? 'text',
      content: m.text,
      deliveredTo: (m.delivered ?? []).map((user) => ({ user, at: m.at })),
      seenBy: (m.seen ?? []).map((user) => ({ user, at: m.at })),
      createdAt: m.at,
      updatedAt: m.at,
    })),
    // keep our back-dated createdAt values instead of "now"
    { timestamps: false },
  );
  const last = docs[docs.length - 1]!;
  return { lastMessage: last._id, lastMessageAt: messages[messages.length - 1]!.at };
}

/** Unread = messages from others that this member hasn't seen. */
function unreadFor(userId: Types.ObjectId, messages: SeedMessage[]) {
  return messages.filter(
    (m) => (m.type ?? 'text') !== 'system' && !m.from.equals(userId) && !(m.seen ?? []).some((u) => u.equals(userId)),
  ).length;
}

async function seed() {
  await mongoose.connect(env.MONGODB_URI);
  console.log(`Connected to ${mongoose.connection.name}. Clearing old data…`);

  await Promise.all([User.deleteMany({}), Conversation.deleteMany({}), Message.deleteMany({}), RevokedToken.deleteMany({})]);
  await Promise.all([User.syncIndexes(), Conversation.syncIndexes(), Message.syncIndexes()]);

  const password = await bcrypt.hash(PASSWORD, 12);
  const [ali, sara, omar] = await User.create([
    { name: 'Ali Khan', email: 'ali@example.com', password, emailVerified: true, lastSeen: minutesAgo(5) },
    { name: 'Sara Ahmed', email: 'sara@example.com', password, emailVerified: true, lastSeen: minutesAgo(30) },
    { name: 'Omar Farooq', email: 'omar@example.com', password, emailVerified: true, lastSeen: minutesAgo(180) },
  ]);
  if (!ali || !sara || !omar) throw new Error('Failed to create users');

  // ── Ali ↔ Sara: a longer chat, everything read except Sara's last two ──
  const aliSaraMessages: SeedMessage[] = [
    { from: sara._id, text: 'Hey Ali! Did you get a chance to look at the design draft?', at: minutesAgo(1440), delivered: [ali._id], seen: [ali._id] },
    { from: ali._id, text: 'Yes! Looks great. Small note: the sidebar feels a bit cramped on mobile.', at: minutesAgo(1435), delivered: [sara._id], seen: [sara._id] },
    { from: sara._id, text: "Good catch, I'll widen it.", at: minutesAgo(1430), delivered: [ali._id], seen: [ali._id] },
    { from: ali._id, text: 'Also, can we use the green accent for unread badges?', at: minutesAgo(1428), delivered: [sara._id], seen: [sara._id] },
    { from: sara._id, text: 'Sure 👍', at: minutesAgo(1427), delivered: [ali._id], seen: [ali._id] },
    ...Array.from({ length: 30 }, (_, i): SeedMessage => {
      const fromAli = i % 2 === 0;
      return {
        from: fromAli ? ali._id : sara._id,
        text: fromAli ? `Progress update #${i / 2 + 1}: another screen done ✅` : `Nice, thanks for the update (${Math.ceil(i / 2)})`,
        at: minutesAgo(1400 - i * 30),
        delivered: [fromAli ? sara._id : ali._id],
        seen: [fromAli ? sara._id : ali._id],
      };
    }),
    { from: ali._id, text: 'Shall we sync tomorrow at 10?', at: minutesAgo(40), delivered: [sara._id], seen: [sara._id] },
    { from: sara._id, text: 'Works for me.', at: minutesAgo(12), delivered: [ali._id] },
    { from: sara._id, text: "I'll bring the updated mockups 🎨", at: minutesAgo(11), delivered: [ali._id] },
  ];
  const aliSara = await Conversation.create({
    type: 'direct',
    directKey: directKeyFor(String(ali._id), String(sara._id)),
    createdBy: sara._id,
    members: [
      { user: ali._id, role: 'member', joinedAt: minutesAgo(1500) },
      { user: sara._id, role: 'member', joinedAt: minutesAgo(1500) },
    ],
  });
  await Conversation.updateOne(
    { _id: aliSara._id },
    {
      ...(await insertMessages(aliSara._id, aliSaraMessages)),
      members: [
        { user: ali._id, role: 'member', joinedAt: minutesAgo(1500), unreadCount: unreadFor(ali._id, aliSaraMessages) },
        { user: sara._id, role: 'member', joinedAt: minutesAgo(1500), unreadCount: unreadFor(sara._id, aliSaraMessages) },
      ],
    },
  );

  // ── Ali ↔ Omar: Omar's last message has not even been delivered (Ali "offline") ──
  const aliOmarMessages: SeedMessage[] = [
    { from: ali._id, text: 'Omar, are you joining the call later?', at: minutesAgo(300), delivered: [omar._id], seen: [omar._id] },
    { from: omar._id, text: "Yes, I'll be there.", at: minutesAgo(290), delivered: [ali._id], seen: [ali._id] },
    { from: ali._id, text: 'Great, see you then!', at: minutesAgo(285), delivered: [omar._id] },
  ];
  const aliOmar = await Conversation.create({
    type: 'direct',
    directKey: directKeyFor(String(ali._id), String(omar._id)),
    createdBy: ali._id,
    members: [
      { user: ali._id, role: 'member', joinedAt: minutesAgo(400) },
      { user: omar._id, role: 'member', joinedAt: minutesAgo(400) },
    ],
  });
  await Conversation.updateOne(
    { _id: aliOmar._id },
    {
      ...(await insertMessages(aliOmar._id, aliOmarMessages)),
      members: [
        { user: ali._id, role: 'member', joinedAt: minutesAgo(400), unreadCount: unreadFor(ali._id, aliOmarMessages) },
        { user: omar._id, role: 'member', joinedAt: minutesAgo(400), unreadCount: unreadFor(omar._id, aliOmarMessages) },
      ],
    },
  );

  // ── Group: Weekend Plans (Ali is admin) ──
  const groupMessages: SeedMessage[] = [
    { from: ali._id, text: 'Ali Khan created the group "Weekend Plans"', at: minutesAgo(200), type: 'system' },
    { from: ali._id, text: 'Hiking on Saturday? ⛰️', at: minutesAgo(199), delivered: [sara._id, omar._id], seen: [sara._id, omar._id] },
    { from: sara._id, text: "I'm in! What time?", at: minutesAgo(190), delivered: [ali._id, omar._id], seen: [ali._id, omar._id] },
    { from: omar._id, text: '7am start so we beat the heat?', at: minutesAgo(180), delivered: [ali._id, sara._id], seen: [ali._id] },
    { from: sara._id, text: 'Oof, early. But okay 😅', at: minutesAgo(25), delivered: [ali._id] },
  ];
  const group = await Conversation.create({
    type: 'group',
    name: 'Weekend Plans',
    createdBy: ali._id,
    members: [
      { user: ali._id, role: 'admin', joinedAt: minutesAgo(201) },
      { user: sara._id, role: 'member', joinedAt: minutesAgo(201) },
      { user: omar._id, role: 'member', joinedAt: minutesAgo(201) },
    ],
  });
  await Conversation.updateOne(
    { _id: group._id },
    {
      ...(await insertMessages(group._id, groupMessages)),
      members: [ali, sara, omar].map((u) => ({
        user: u._id,
        role: u._id.equals(ali._id) ? 'admin' : 'member',
        joinedAt: minutesAgo(201),
        unreadCount: unreadFor(u._id, groupMessages),
      })),
    },
  );

  console.log('\n✅ Seed complete. Log in with any of these (password for all: %s):', PASSWORD);
  console.table([ali, sara, omar].map((u) => ({ name: u.name, email: u.email })));
}

seed()
  .catch((err) => {
    console.error('❌ Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
