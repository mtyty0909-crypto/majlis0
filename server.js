const express = require('express');
const app = express();
const server = require('http').createServer(app);
const io = require('socket.io')(server, { maxHttpBufferSize: 1e5 });
app.use(express.static('public'));
const MAX = 8; // أقصى عدد في الغرفة
const clean = (v, n) => String(v ?? '').trim().slice(0, n);

io.on('connection', socket => {
  socket.on('join', (data, reply) => {
    if (socket.data.room || typeof reply !== 'function') return;
    const name = clean(data?.name, 20), room = clean(data?.room, 30);
    if (!name || !room) return reply({ error: 'اكتب اسمك واسم الغرفة' });
    const ids = [...(io.sockets.adapter.rooms.get(room) || [])];
    if (ids.length >= MAX) return reply({ error: 'الغرفة ممتلئة' });
    Object.assign(socket.data, { name, room });
    socket.join(room);
    reply({ peers: ids.map(id => ({ id, name: io.sockets.sockets.get(id).data.name })) });
  });
  // تمرير إشارات الاتصال بين أعضاء الغرفة نفسها فقط
  socket.on('signal', m => {
    const to = io.sockets.sockets.get(m?.to);
    if (socket.data.room && to?.data.room === socket.data.room)
      to.emit('signal', { from: socket.id, name: socket.data.name, desc: m.desc, ice: m.ice });
  });
  socket.on('chat', text => {
    const t = clean(text, 300);
    if (t && socket.data.room) io.to(socket.data.room).emit('chat', { name: socket.data.name, text: t });
  });
  socket.on('disconnect', () => socket.data.room && io.to(socket.data.room).emit('left', socket.id));
});
server.listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
