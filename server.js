const express = require('express');
const app = express();
const server = require('http').createServer(app);
const io = require('socket.io')(server, { maxHttpBufferSize: 1e5 });
app.use(express.static('public'));
const MAX = 8, AVATARS = ['🙂','😎','🦅','🐪','🌹','⚽','🎮','☕'];
const QUIZ = [['عاصمة اليابان؟',['طوكيو','سيول','بكين'],0],['أكبر كوكب؟',['الأرض','المشتري','زحل'],1],
 ['عدد سور القرآن؟',['110','112','114'],2],['أسرع حيوان بري؟',['الفهد','الأسد','الحصان'],0],
 ['أكبر محيط؟',['الأطلسي','الهندي','الهادئ'],2],['أيام السنة الكبيسة؟',['365','366','364'],1]];
const rooms = new Map();
const clean = (v, n) => String(v ?? '').trim().slice(0, n);
const list = () => [...rooms].map(([name, r]) => ({ name, locked: !!r.pass, count: io.sockets.adapter.rooms.get(name)?.size || 0 }));
const info = s => ({ id: s.id, name: s.data.name, avatar: s.data.avatar, hand: s.data.hand, allowed: s.data.allowed });

io.on('connection', socket => {
  socket.emit('rooms', list());
  const d = socket.data, me = () => rooms.get(d.room);
  const say = text => io.to(d.room).emit('chat', { name: 'النظام', text });
  socket.on('join', (m, reply) => {
    if (d.room || typeof reply !== 'function') return;
    const name = clean(m?.name, 20), room = clean(m?.room, 30), pass = clean(m?.pass, 30);
    if (!name || !room) return reply({ error: 'اكتب اسمك واسم الغرفة' });
    const ids = [...(io.sockets.adapter.rooms.get(room) || [])];
    if (ids.length >= MAX) return reply({ error: 'الغرفة ممتلئة' });
    if (!rooms.has(room)) rooms.set(room, { pass, owner: socket.id, queue: false, scores: {} });
    else if (rooms.get(room).pass !== pass) return reply({ error: 'كلمة السر غلط' });
    Object.assign(d, { name, room, avatar: AVATARS.includes(m.avatar) ? m.avatar : AVATARS[0], hand: false, allowed: false });
    socket.join(room);
    reply({ owner: me().owner, queue: me().queue, peers: ids.map(id => info(io.sockets.sockets.get(id))) });
    io.emit('rooms', list());
  });
  socket.on('signal', m => {
    const to = io.sockets.sockets.get(m?.to);
    if (d.room && to?.data.room === d.room) to.emit('signal', { from: info(socket), desc: m.desc, ice: m.ice });
  });
  socket.on('chat', text => {
    const t = clean(text, 300);
    if (t && d.room) io.to(d.room).emit('chat', { id: socket.id, name: d.name, text: t });
  });
  socket.on('react', e => {
    if (!d.room || !['👏','😂','❤️','🔥'].includes(e) || Date.now() - (d.last || 0) < 700) return;
    d.last = Date.now(); io.to(d.room).emit('react', { id: socket.id, e });
  });
  socket.on('gift', icon => {
    if (!d.room || !['🌹','☕','🐪','🦁','👑'].includes(icon) || Date.now() - (d.gifted || 0) < 700) return;
    d.gifted = Date.now(); io.to(d.room).emit('gift', { id: socket.id, name: d.name, icon });
  });
  socket.on('hand', () => { if (d.room) { d.hand = !d.hand; io.to(d.room).emit('state', info(socket)); } });
  socket.on('queue', () => {
    if (!d.room || me().owner !== socket.id) return;
    me().queue = !me().queue; io.to(d.room).emit('queue', me().queue);
  });
  socket.on('admin', m => {
    const to = io.sockets.sockets.get(m?.to);
    if (!d.room || me().owner !== socket.id || !to || to === socket || to.data.room !== d.room) return;
    if (m.action === 'mute') to.emit('forcemute');
    if (m.action === 'kick') { to.emit('kicked'); to.disconnect(true); }
    if (m.action === 'allow') { to.data.allowed = !to.data.allowed; to.data.hand = false; io.to(d.room).emit('state', info(to)); }
  });
  socket.on('quiz', () => {
    if (!d.room || Date.now() - (me().asked || 0) < 5000) return;
    const [q, options, answer] = QUIZ[Math.floor(Math.random() * QUIZ.length)];
    Object.assign(me(), { asked: Date.now(), answer, tried: new Set() });
    io.to(d.room).emit('quiz', { q, options });
  });
  socket.on('answer', i => {
    const r = d.room && me();
    if (!r || r.answer == null || r.tried.has(socket.id)) return;
    r.tried.add(socket.id);
    if (i !== r.answer) return socket.emit('chat', { name: 'النظام', text: 'إجابة غلط' });
    r.answer = null; r.scores[socket.id] = (r.scores[socket.id] || 0) + 1;
    say(d.name + ' جاوب صح، نقاطه ' + r.scores[socket.id]); io.to(d.room).emit('quiz', null);
  });
  socket.on('disconnecting', () => {
    const room = d.room;
    if (!room) return;
    socket.leave(room); d.room = null;
    io.to(room).emit('left', socket.id);
    const next = io.sockets.adapter.rooms.get(room)?.values().next().value;
    if (!next) rooms.delete(room);
    else if (rooms.get(room).owner === socket.id) { rooms.get(room).owner = next; io.to(room).emit('owner', next); }
    io.emit('rooms', list());
  });
});
server.listen(process.env.PORT || 3000);
