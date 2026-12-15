import http, { createServer } from 'http';
import fs from 'fs';
import { WebSocketServer } from 'ws';
import { Socket } from 'dgram';

const PORT = 3001;

const server = http.createServer((req,res)=>{
    fs.readFile('public/index.html',(err,data)=>{
        if(err){
            res.writeHead(500);
            res.end('Error ocurred', err);
            return
        }
        res.writeHead(200,{'Content-Type': 'text/html'}).end(data)
    });
});

const wss = new WebSocketServer({server});

wss.on('connection',(socket, req)=>{
    const username = new URL(req.url, "http://localhost")
    .searchParams.get("username",)

    wss.clients.forEach((client) =>{
            if(client.readyState === WebSocket.OPEN){
                client.send(JSON.stringify(
                    { "type": "system", "text": `${username} joined` }
                ));
            }
        });
    socket.on('message', (message)=>{
        const {username, text} = JSON.parse(message)
        wss.clients.forEach((client) =>{
            if(client.readyState === WebSocket.OPEN){
                client.send(JSON.stringify(
                    {
                    type: 'chat',
                    username,
                    text,
                }))
            }
        })
    });

    socket.on('close', (message)=>{
        wss.clients.forEach((client) =>{
            if(client.readyState === WebSocket.OPEN){
                client.send(JSON.stringify(
                    {
                    type: 'system',
                    text: `${username} left`
                    
                }))
            }
        });
    })
});


server.listen(PORT, ()=>{
    console.log(` Chat server running at http://localhost:${PORT}`)
});