const express = require('express');
const app = express();
const path = require('path');
const fs = require('fs');
// Nově importujeme 'http' a 'socket.io'
const http = require('http');
const server = http.createServer(app);
const io = require('socket.io')(server);

app.use(express.json());
app.use(express.static('public')); 

let users = []; 
// Nově přidáme proměnnou pro aktivní uživatele v chatu (kdo je online)
let activeUsers = {}; 
const LOG_FILE = 'admin_logs.txt';

function findUserByCode(code) {
    return users.find(u => u.userCode === code);
}

// REGISTRACE (stejné)
app.post('/api/register', (req, res) => {
    const { username, password } = req.body;
    const userCode = Math.random().toString(36).substring(2, 8).toUpperCase();
    
    const newUser = {
        username, password, userCode, friends: [], pendingRequests: []
    };
    users.push(newUser);
    const logEntry = `[${new Date().toLocaleString()}] Nový uživatel: ${username}, Kód: ${userCode}\n`;
    fs.appendFileSync(LOG_FILE, logEntry);
    res.json({ success: true, userCode: userCode });
});

// PŘIHLÁŠENÍ (stejné)
app.post('/api/login', (req, res) => {
    const { code } = req.body;
    const user = findUserByCode(code);
    if (user) {
        res.json({ success: true, username: user.username, userCode: user.userCode });
    } else {
        res.status(401).json({ success: false, message: "Neplatný kód." });
    }
});

// ADMIN LOGS (stejné)
app.get('/admin-logs', (req, res) => {
    try {
        const logs = fs.readFileSync(LOG_FILE, 'utf-8');
        res.type('text/plain').send(logs);
    } catch (error) {
        res.status(500).send("Chyba při čtení logů.");
    }
});

// ODESLÁNÍ ŽÁDOSTI O CHAT (stejné)
app.post('/api/request-chat', (req, res) => {
    const { fromCode, toCode } = req.body;
    const sender = findUserByCode(fromCode);
    const receiver = findUserByCode(toCode);
    if (!sender || !receiver) return res.status(404).json({ success: false, message: "Jeden z kódů je neplatný." });
    if (receiver.pendingRequests.includes(fromCode) || receiver.friends.includes(fromCode)) return res.json({ success: false, message: "Žádost již byla odeslána nebo jste již přátelé." });
    receiver.pendingRequests.push(fromCode);
    res.json({ success: true, message: "Žádost odeslána. Čeká na schválení." });
});

// ZÍSKÁNÍ SEZNAMU PŘÁTEL A ŽÁDOSTÍ (stejné, jen přidáme jména přátel)
app.post('/api/get-status', (req, res) => {
    const { myCode } = req.body;
    const user = findUserByCode(myCode);
    if (user) {
        // Nově vrátíme i jména přátel pro zobrazení v seznamu
        const friendDetails = user.friends.map(fCode => {
            const friendUser = findUserByCode(fCode);
            return friendUser ? { code: fCode, username: friendUser.username } : { code: fCode, username: 'Neznámý' };
        });
        res.json({ success: true, friends: friendDetails, requests: user.pendingRequests });
    } else {
        res.status(401).json({ success: false });
    }
});

// SCHVÁLENÍ ŽÁDOSTI O CHAT (stejné)
app.post('/api/accept-chat', (req, res) => {
    const { myCode, friendCode } = req.body;
    const me = findUserByCode(myCode);
    const friend = findUserByCode(friendCode);

    if (!me || !friend) return res.status(404).json({ success: false, message: "Uživatel nenalezen." });

    me.pendingRequests = me.pendingRequests.filter(code => code !== friendCode);
    me.friends.push(friendCode);
    friend.friends.push(myCode);

    res.json({ success: true, message: "Uživatel přidán mezi přátele." });
});

// NOVINKA: ODMÍTNUTÍ ŽÁDOSTI (přidáno na backend)
app.post('/api/deny-chat', (req, res) => {
    const { myCode, friendCode } = req.body;
    const me = findUserByCode(myCode);
    if (me) {
        me.pendingRequests = me.pendingRequests.filter(code => code !== friendCode);
        res.json({ success: true, message: "Žádost odmítnuta." });
    } else {
         res.status(404).json({ success: false });
    }
});


// --- NOVINKA: LOGIKA REAL-TIME CHATU S SOCKET.IO ---
io.on('connection', (socket) => {
    // Když se uživatel připojí, pošle nám svůj kód
    socket.on('user-connected', (userCode) => {
        activeUsers[userCode] = socket.id; // Uložíme si ID socketu k uživatelskému kódu
        console.log(`Uživatel ${userCode} připojen.`);
    });

    // Když uživatel odešle zprávu
    socket.on('chat-message', ({ fromCode, toCode, message }) => {
        const receiverSocketId = activeUsers[toCode];
        // Pokud je příjemce online, pošleme mu zprávu přímo
        if (receiverSocketId) {
            io.to(receiverSocketId).emit('receive-message', { fromCode, message });
        }
        // Tady by se zprávy v reálu ukládaly do DB, abychom je viděli po přihlášení
    });

    // Když se uživatel odpojí
    socket.on('disconnect', () => {
        for (const code in activeUsers) {
            if (activeUsers[code] === socket.id) {
                delete activeUsers[code];
                console.log(`Uživatel ${code} odpojen.`);
                break;
            }
        }
    });
});
// ----------------------------------------------------


// Server teď poslouchá na instanci 'server', ne 'app'
server.listen(3000, () => console.log('Server běží na http://localhost:3000'));
