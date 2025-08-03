// Simple WebSocket server for ScrumCircle
const WebSocket = require('ws');
const { v4: uuidv4 } = require('uuid');

const wss = new WebSocket.Server({ port: 8080 });

// In-memory room structure: { [roomCode]: { users: [{ id, name, card }], sockets: Set<WebSocket>, revealed: boolean, hostId: string, taskCode: string } }
const rooms = {};
function broadcastRoom(roomCode) {
  const room = rooms[roomCode];
  if (!room) return;
  const userList = room.users.map(u => ({ id: u.id, name: u.name }));
  const message = JSON.stringify({ type: 'userList', users: userList });
  for (const ws of room.sockets) {
    if (ws.readyState === WebSocket.OPEN) ws.send(message);
  }
}

function broadcastCard(roomCode, userId, card) {
  const room = rooms[roomCode];
  if (!room) return;
  const message = JSON.stringify({ type: 'cardSelected', userId, card });
  for (const ws of room.sockets) {
    if (ws.readyState === WebSocket.OPEN) ws.send(message);
  }
}

function broadcastReveal(roomCode) {
  const room = rooms[roomCode];
  if (!room) return;
  const message = JSON.stringify({ type: 'revealCards' });
  for (const ws of room.sockets) {
    if (ws.readyState === WebSocket.OPEN) ws.send(message);
  }
}

function broadcastReset(roomCode) {
  const room = rooms[roomCode];
  if (!room) return;
  const message = JSON.stringify({ type: 'resetCards' });
  for (const ws of room.sockets) {
    if (ws.readyState === WebSocket.OPEN) ws.send(message);
  }
}

function broadcastTaskCode(roomCode, taskCode) {
  const room = rooms[roomCode];
  if (!room) return;
  const message = JSON.stringify({ type: 'taskCodeUpdated', taskCode });
  for (const ws of room.sockets) {
    if (ws.readyState === WebSocket.OPEN) ws.send(message);
  }
}

wss.on('connection', (ws) => {
  let currentRoom = null;
  let userId = uuidv4();
  let userName = null;

  ws.on('message', (msg) => {
    try {
      const data = JSON.parse(msg);
      if (data.type === 'createRoom') {
        const code = data.roomCode;
        if (!rooms[code]) rooms[code] = { users: [], sockets: new Set(), revealed: false, hostId: userId, taskCode: 'TASK-1234' };
        currentRoom = code;
        rooms[code].sockets.add(ws);
        ws.send(JSON.stringify({ type: 'roomCreated', roomCode: code }));
        ws.send(JSON.stringify({ type: 'userId', userId }));
        ws.send(JSON.stringify({ type: 'host', hostId: userId }));
        ws.send(JSON.stringify({ type: 'taskCodeUpdated', taskCode: rooms[code].taskCode }));
      } else if (data.type === 'joinRoom') {
        const code = data.roomCode;
        const name = data.name;
        if (!rooms[code]) rooms[code] = { users: [], sockets: new Set(), revealed: false, hostId: null, taskCode: 'TASK-1234' };
        currentRoom = code;
        userName = name;
        rooms[code].users.push({ id: userId, name });
        rooms[code].sockets.add(ws);
        console.log(`[JOIN] Room: ${code} | User: ${name} (${userId}) joined`);
        ws.send(JSON.stringify({ type: 'userId', userId }));
        ws.send(JSON.stringify({ type: 'taskCodeUpdated', taskCode: rooms[code].taskCode }));
        
        // If this room has no host yet, or if this user was the original creator, make them host
        if (!rooms[code].hostId) {
          rooms[code].hostId = userId;
          ws.send(JSON.stringify({ type: 'host', hostId: userId }));
        } else {
          ws.send(JSON.stringify({ type: 'host', hostId: rooms[code].hostId }));
        }
        broadcastRoom(code);
      } else if (data.type === 'cardSelected') {
        const code = data.roomCode;
        const { userId: uid, card } = data;
        const room = rooms[code];
        if (room) {
          const user = room.users.find(u => u.id === uid);
          if (user) {
            user.card = card;
            console.log(`[VOTE] Room: ${code} | User: ${user.name} (${uid}) | Vote: ${card}`);
          }
          broadcastCard(code, uid, card);
        }
      } else if (data.type === 'revealCards') {
        const code = data.roomCode;
        const room = rooms[code];
        if (room) {
          room.revealed = true;
          console.log(`[REVEAL] Room: ${code} | All votes revealed`);
          console.log(`[VOTES] Room: ${code} | Final votes:`, room.users.map(u => `${u.name}: ${u.card || 'no vote'}`).join(', '));
          broadcastReveal(code);
        }
      } else if (data.type === 'resetCards') {
        const code = data.roomCode;
        const room = rooms[code];
        if (room) {
          room.revealed = false;
          room.users.forEach(user => user.card = undefined);
          console.log(`[RESET] Room: ${code} | All votes reset for new round`);
          broadcastReset(code);
        }
      } else if (data.type === 'updateTaskCode') {
        const code = data.roomCode;
        const { taskCode } = data;
        const room = rooms[code];
        if (room) {
          room.taskCode = taskCode;
          console.log(`[TASK] Room: ${code} | Task code updated to: ${taskCode}`);
          broadcastTaskCode(code, taskCode);
        }
      }
    } catch (e) {
      ws.send(JSON.stringify({ type: 'error', message: 'Invalid message' }));
    }
  });

  ws.on('close', () => {
    if (currentRoom && rooms[currentRoom]) {
      rooms[currentRoom].users = rooms[currentRoom].users.filter(u => u.id !== userId);
      rooms[currentRoom].sockets.delete(ws);
      broadcastRoom(currentRoom);
    }
  });
});

console.log('WebSocket server running on ws://localhost:8080');
