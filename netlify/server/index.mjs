import { createServer } from 'node:http';
import { arcticRooms } from '../../arctic-server.js';

const server = createServer((_request, response) => response.writeHead(404).end());
const upgradeRoom = arcticRooms(() => []);

server.on('upgrade', (request, socket, head) => {
  if (request.url === '/play?game=arctic') upgradeRoom(request, socket, head);
  else socket.destroy();
});

export default server;

