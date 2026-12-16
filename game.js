const NINJAS = new Array(
    { name: "Kai", element: "Fuoco", color: "#ef4444" },
    { name: "Jay", element: "Fulmine", color: "#3b82f6" },
    { name: "Cole", element: "Terra", color: "#eab308" },
    { name: "Zane", element: "Ghiaccio", color: "#e2e8f0" },
    { name: "Lloyd", element: "Energia", color: "#22c55e" },
    { name: "Nya", element: "Acqua", color: "#06b6d4" }
);

const TOTAL_CELLS = 49;
const DRAGON_CELLS = new Array(5, 9, 14, 18, 23, 27, 32, 36, 41, 45);
const ROOM_PREFIX = "NINJAGO-DOJO-";

const SPECIAL_CELLS = {
    1:  { icon: "🏯", label: "PARTENZA", type: "" },
    6:  { icon: "🌉", label: "Ponte -> 12", type: "bonus" },
    19: { icon: "🍵", label: "Tè (-1 turno)", type: "trap" },
    26: { icon: "🎲", label: "Rilancia", type: "bonus" },
    31: { icon: "🐍", label: "Serpenti (max 2)", type: "trap" },
    38: { icon: "🌿", label: "Labirinto -> 28", type: "trap" },
    44: { icon: "⚔️", label: "Garmadon -> 1", type: "trap" },
    49: { icon: "⛩️", label: "SPINJITZU!", type: "finish" }
};

let gameState = {
    mode: "local",
    players: new Array(),
    currentTurn: 0,
    lastDice: "-",
    winner: null,
    isAnimating: false,
    activeEvent: null,
    turnTimeLeft: 30,
    chat: new Array()
};

let peer = null;
let connections = new Array();
let hostConn = null;
let myPeerId = null;
let turnTimerInterval = null;

function sanitizeRoomWord(raw) {
    return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function renderLocalSetup() {
    const countEl = document.getElementById("local-count");
    const box = document.getElementById("local-players-setup");
    if (!countEl || !box) return;
    const count = parseInt(countEl.value);
    box.innerHTML = "";
    for (let i = 0; i < count; i++) {
        const row = document.createElement("div");
        row.className = "setup-item";

        const inp = document.createElement("input");
        inp.type = "text";
        inp.id = "local-name-" + i;
        inp.placeholder = "Giocatore " + (i + 1);
        inp.maxLength = 16;

        const sel = document.createElement("select");
        sel.id = "local-ninja-" + i;
        NINJAS.forEach((n, idx) => {
            const opt = document.createElement("option");
            opt.value = idx;
            opt.textContent = n.name + " (" + n.element + ")";
            if (idx === i) opt.selected = true;
            sel.appendChild(opt);
        });

        row.appendChild(inp);
        row.appendChild(sel);
        box.appendChild(row);
    }
}
window.addEventListener("DOMContentLoaded", renderLocalSetup);

function getSpiralCoords(n) {
    const matrix = Array.from({ length: n }, () => Array(n).fill(0));
    let top = 0, bottom = n - 1, left = 0, right = n - 1, num = 1;
    while (top <= bottom && left <= right) {
        for (let i = left; i <= right; i++) matrix[top][i] = num++;
        top++;
        for (let i = top; i <= bottom; i++) matrix[i][right] = num++;
        right--;
        for (let i = right; i >= left; i--) matrix[bottom][i] = num++;
        bottom--;
        for (let i = bottom; i >= top; i--) matrix[i][left] = num++;
        left++;
    }
    const coords = {};
    for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
            coords[matrix[r][c]] = { row: r + 1, col: c + 1 };
        }
    }
    return coords;
}

function createPlayerObj(id, ninjaIdx, customName) {
    const ninja = NINJAS[ninjaIdx] || NINJAS[0];
    const cleanName = customName ? customName.trim() : "";
    const displayName = cleanName ? cleanName + " (" + ninja.name + ")" : ninja.name + " (" + ninja.element + ")";
    return {
        id: id,
        ninjaIdx: ninjaIdx,
        name: displayName,
        color: ninja.color,
        pos: 1,
        skipTurns: 0,
        snakeTurns: 0,
        lastMove: "Pronto alla partenza"
    };
}

function startLocalGame() {
    if (typeof initAudio === "function") initAudio();
    if (typeof startMusic === "function") startMusic();
    const count = parseInt(document.getElementById("local-count").value);
    const usedNinjas = new Array();
    gameState.mode = "local";
    gameState.players = new Array();

    for (let i = 0; i < count; i++) {
        const nameInput = document.getElementById("local-name-" + i);
        const ninjaSelect = document.getElementById("local-ninja-" + i);
        const nameVal = nameInput ? nameInput.value : "";
        let chosenIdx = ninjaSelect ? parseInt(ninjaSelect.value) : i;
        if (usedNinjas.includes(chosenIdx)) {
            chosenIdx = NINJAS.findIndex((_, idx) => !usedNinjas.includes(idx));
        }
        usedNinjas.push(chosenIdx);
        gameState.players.push(createPlayerObj("local-" + i, chosenIdx, nameVal));
    }
    showGameScreen();
    render();
}

function hostOnlineGame() {
    if (typeof initAudio === "function") initAudio();
    if (typeof startMusic === "function") startMusic();

    const infoBox = document.getElementById("host-info");
    infoBox.classList.remove("hidden");

    if (typeof Peer === "undefined") {
        infoBox.textContent = "Errore: libreria di rete non caricata. Ricarica la pagina.";
        return;
    }

    const hostInput = document.getElementById("host-room-name");
    let word = sanitizeRoomWord(hostInput ? hostInput.value : "");
    if (!word) {
        word = "NINJA" + Math.floor(10 + Math.random() * 89);
        if (hostInput) hostInput.value = word;
    }

    const fullPeerId = ROOM_PREFIX + word;
    infoBox.textContent = "Apertura stanza '" + word + "'...";
    document.getElementById("btn-host").disabled = true;
    if (hostInput) hostInput.disabled = true;
    document.getElementById("join-code").disabled = true;

    const customName = document.getElementById("online-name").value;
    const chosenIdx = parseInt(document.getElementById("online-ninja").value);

    peer = new Peer(fullPeerId);

    peer.on("open", (id) => {
        myPeerId = id;
        gameState.mode = "host";
        gameState.players = new Array(createPlayerObj(id, chosenIdx, customName));
        gameState.chat = new Array({ author: "Sensei Wu", color: "#f5b800", text: "Benvenuti nel Dojo! Scrivete qui per parlare." });
        infoBox.textContent = "Stanza Aperta! Parola: " + word;
        updateLobbyPlayers();
    });

    peer.on("error", (err) => {
        if (err.type === "unavailable-id") {
            infoBox.textContent = "La parola '" + word + "' è già in uso! Scegline un'altra.";
        } else {
            infoBox.textContent = "Errore rete (" + err.type + "). Riprova!";
        }
        document.getElementById("btn-host").disabled = false;
        if (hostInput) hostInput.disabled = false;
        document.getElementById("join-code").disabled = false;
    });

    peer.on("connection", (conn) => {
        if (gameState.players.length >= 6) return conn.close();
        connections.push(conn);

        conn.on("data", (msg) => {
            if (msg.type === "JOIN_INFO") {
                const taken = gameState.players.map(p => p.ninjaIdx);
                let finalIdx = msg.ninjaIdx;
                if (taken.includes(finalIdx)) {
                    finalIdx = NINJAS.findIndex((_, idx) => !taken.includes(idx));
                }
                const newPlayer = createPlayerObj(conn.peer, finalIdx, msg.name);
                gameState.players.push(newPlayer);
                updateLobbyPlayers();
                const startBtn = document.getElementById("btn-start-online");
                if (startBtn) startBtn.classList.remove("hidden");
                connections.forEach(c => c.send({ type: "LOBBY_UPDATE", players: gameState.players }));
            } else if (msg.type === "ROLL_REQUEST" && !gameState.isAnimating) {
                const currentPlayer = gameState.players[gameState.currentTurn];
                if (currentPlayer && currentPlayer.id === conn.peer) {
                    executeTurn();
                }
            } else if (msg.type === "RESTART_REQUEST" && gameState.winner) {
                resetMatch();
            } else if (msg.type === "CHAT_MSG") {
                appendChatMessage(msg.author, msg.color, msg.text);
            }
        });
    });
}
function updateLobbyPlayers() {
    const div = document.getElementById("connected-players");
    if (div) {
        div.textContent = "Giocatori pronti (" + gameState.players.length + "/6): " +
            gameState.players.map(p => p.name).join(", ");
    }
}

function startOnlineMatch() {
    broadcastState();
    showGameScreen();
    render();
    startTurnTimer();
}

function joinOnlineGame() {
    if (typeof initAudio === "function") initAudio();
    if (typeof startMusic === "function") startMusic();

    const statusEl = document.getElementById("client-status");
    if (typeof Peer === "undefined") {
        statusEl.textContent = "Errore: libreria di rete non caricata.";
        return;
    }

    const word = sanitizeRoomWord(document.getElementById("join-code").value);
    if (!word) {
        statusEl.textContent = "Scrivi prima la parola segreta della stanza!";
        return;
    }

    const targetPeerId = ROOM_PREFIX + word;
    if (peer && peer.id === targetPeerId) {
        statusEl.textContent = "Sei già dentro questa stanza come Capo Stanza!";
        return;
    }

    const customName = document.getElementById("online-name").value;
    const chosenIdx = parseInt(document.getElementById("online-ninja").value);

    statusEl.textContent = "Cerco la stanza '" + word + "'...";
    if (peer) peer.destroy();

    peer = new Peer();
    peer.on("open", (id) => {
        myPeerId = id;
        hostConn = peer.connect(targetPeerId);

        hostConn.on("open", () => {
            hostConn.send({ type: "JOIN_INFO", name: customName, ninjaIdx: chosenIdx });
            statusEl.textContent = "Entrato in '" + word + "'! Attendi che il Capo Stanza avvii la gara.";
        });

        hostConn.on("data", (msg) => {
            if (msg.type === "LOBBY_UPDATE") {
                const names = msg.players.map(p => p.name).join(", ");
                statusEl.textContent = "Nella stanza '" + word + "' (" + msg.players.length + "/6): " + names;
            } else if (msg.type === "STATE_UPDATE") {
                if (msg.sound && typeof SFX !== "undefined" && SFX[msg.sound]) SFX[msg.sound]();
                gameState = msg.state;
                gameState.mode = "client";
                showGameScreen();
                render();
            }
        });
    });

    peer.on("error", (err) => {
        if (err.type === "peer-unavailable") {
            statusEl.textContent = "Stanza '" + word + "' non trovata! Assicurati che il tuo amico l'abbia già aperta e riprova.";
        } else {
            statusEl.textContent = "Errore di connessione (" + err.type + "). Riprova!";
        }
    });
}

function broadcastState(soundName = null) {
    connections.forEach(conn => conn.send({ type: "STATE_UPDATE", state: gameState, sound: soundName }));
}

function appendChatMessage(author, color, text) {
    if (!gameState.chat) gameState.chat = new Array();
    gameState.chat.push({ author: author, color: color, text: text });
    if (gameState.chat.length > 35) gameState.chat.shift();
    syncAndRender("step");
}

function sendChatMessage() {
    const input = document.getElementById("chat-input");
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;
    input.value = "";

    const me = gameState.players.find(p => p.id === myPeerId) || gameState.players[0];
    const author = me ? me.name : "Ninja";
    const color = me ? me.color : "#f5b800";

    if (gameState.mode === "client" && hostConn) {
        hostConn.send({ type: "CHAT_MSG", author: author, color: color, text: text });
    } else {
        appendChatMessage(author, color, text);
    }
}

function stopTurnTimer() {
    if (turnTimerInterval) {
        clearInterval(turnTimerInterval);
        turnTimerInterval = null;
    }
}

function startTurnTimer() {
    stopTurnTimer();
    if (gameState.mode !== "host" || gameState.winner) return;

    gameState.turnTimeLeft = 30;
    syncAndRender();

    turnTimerInterval = setInterval(() => {
        if (gameState.winner || gameState.mode !== "host") {
            stopTurnTimer();
            return;
        }
        if (gameState.isAnimating) return;

        gameState.turnTimeLeft--;
        if (gameState.turnTimeLeft <= 0) {
            stopTurnTimer();
            const p = gameState.players[gameState.currentTurn];
            if (p) p.lastMove = "⏳ Tempo scaduto! Tiro automatico...";
            executeTurn();
        } else {
            syncAndRender();
        }
    }, 1000);
}

const sleep = (ms) => new Promise(res => setTimeout(res, ms));

function onRollClick() {
    if (gameState.winner || gameState.isAnimating) return;
    if (gameState.mode === "client") {
        hostConn.send({ type: "ROLL_REQUEST" });
    } else {
        executeTurn();
    }
}

async function triggerEventBanner(icon, title, desc, type = "", duration = 3200) {
    gameState.activeEvent = { icon, title, desc, type };
    if (typeof SFX !== "undefined") {
        if (type === "bonus") SFX.bonus();
        else if (type === "trap") SFX.trap();
        else if (type === "win") SFX.win();
    }
    syncAndRender(type || null);
    if (duration > 0) {
        await sleep(duration);
        gameState.activeEvent = null;
        syncAndRender();
    }
}

function onRestartClick() {
    if (gameState.mode === "client") {
        hostConn.send({ type: "RESTART_REQUEST" });
    } else {
        resetMatch();
    }
}

function resetMatch() {
    gameState.players.forEach(p => {
        p.pos = 1;
        p.skipTurns = 0;
        p.snakeTurns = 0;
        p.lastMove = "Pronto per la rivincita!";
    });
    gameState.currentTurn = 0;
    gameState.lastDice = "-";
    gameState.winner = null;
    gameState.isAnimating = false;
    gameState.activeEvent = null;
    syncAndRender("bonus");
    startTurnTimer();
}

async function movePlayerAnimated(player, steps, forward = true) {
    for (let s = 0; s < steps; s++) {
        if (forward) {
            if (player.pos < TOTAL_CELLS) {
                player.pos++;
            } else {
                forward = false;
                player.pos--;
            }
        } else {
            if (player.pos > 1) player.pos--;
        }
        if (typeof SFX !== "undefined") SFX.step();
        syncAndRender("step");
        await sleep(320);
    }
}
async function executeTurn() {
    stopTurnTimer();
    const p = gameState.players[gameState.currentTurn];

    if (p.skipTurns > 0) {
        p.skipTurns--;
        p.lastMove = "🍵 Beve il tè e salta il turno";
        gameState.isAnimating = true;
        await triggerEventBanner("🍵", p.name, "Si riposa alla Sala da Tè e salta il turno!", "trap", 3000);
        gameState.isAnimating = false;
        nextTurn();
        return;
    }

    if (p.snakeTurns > 0) {
        p.snakeTurns--;
        gameState.isAnimating = true;
        if (p.snakeTurns > 0) {
            p.lastMove = "🐍 Fossa Serpenti (resta fermo 1 turno)";
            await triggerEventBanner("🐍", p.name, "Ancora nella Fossa dei Serpenti! Resta fermo 1 altro turno.", "trap", 3200);
            gameState.isAnimating = false;
            nextTurn();
            return;
        } else {
            p.lastMove = "🐍 Libero dalla Fossa dei Serpenti!";
            await triggerEventBanner("⚔️", p.name, "Si libera dai serpenti e può tirare il dado!", "bonus", 2800);
        }
    }

    gameState.isAnimating = true;
    syncAndRender();

    const diceEl = document.getElementById("dice-display");
    if (diceEl) diceEl.classList.add("dice-rolling");
    for (let i = 0; i < 8; i++) {
        gameState.lastDice = Math.floor(Math.random() * 6) + 1;
        if (typeof SFX !== "undefined") SFX.dice();
        render();
        await sleep(95);
    }
    if (diceEl) diceEl.classList.remove("dice-rolling");

    const dice = Math.floor(Math.random() * 6) + 1;
    gameState.lastDice = dice;
    let extraRoll = false;

    p.lastMove = "🎲 Tira " + dice + " e avanza";
    syncAndRender();
    await sleep(450);
    await movePlayerAnimated(p, dice, true);
    p.lastMove = "🎲 Tira " + dice + " -> Casella " + p.pos;
    await sleep(350);

    if (DRAGON_CELLS.includes(p.pos)) {
        p.lastMove = "🐉 Drago Elementale! Vola avanti di " + dice;
        await triggerEventBanner("🐉", "Drago Elementale!", p.name + " cavalca il drago e avanza di altre " + dice + " caselle!", "bonus", 3200);
        await movePlayerAnimated(p, dice, true);
        p.lastMove = "🐉 Volo del Drago (+" + dice + ") -> Casella " + p.pos;
        await sleep(350);
    }

    if (p.pos === 6) {
        p.pos = 12;
        p.lastMove = "🌉 Ponte di Corda -> Casella 12";
        await triggerEventBanner("🌉", "Ponte di Corda!", p.name + " attraversa il burrone e salta alla casella 12!", "bonus", 3200);
    } else if (p.pos === 19) {
        p.skipTurns = 1;
        p.lastMove = "🍵 Sala da Tè (-1 turno)";
        await triggerEventBanner("🍵", "Sala da Tè di Mistaké", p.name + " si ferma a bere il tè: salterà il prossimo turno.", "trap", 3200);
    } else if (p.pos === 26) {
        extraRoll = true;
        p.lastMove = "✨ Dadi del Destino: Tira ancora!";
        await triggerEventBanner("✨", "Dadi del Destino!", p.name + " trova una pergamena e ottiene un tiro extra!", "bonus", 3200);
    } else if (p.pos === 31) {
        gameState.players.forEach(other => {
            if (other.id !== p.id && other.snakeTurns > 0) {
                other.snakeTurns = 0;
                other.lastMove = "🔓 Liberato da " + p.name + "!";
            }
        });
        p.snakeTurns = 2;
        p.lastMove = "🐍 Fossa dei Serpenti (fermo 2 turni)";
        await triggerEventBanner("🐍", "Fossa dei Serpenti!", p.name + " cade nella fossa! Fermo per 2 turni (o finché non arriva un altro ninja).", "trap", 3800);
    } else if (p.pos === 38) {
        p.pos = 28;
        p.lastMove = "🌿 Labirinto di Hiroshii -> Casella 28";
        await triggerEventBanner("🌿", "Labirinto di Hiroshii!", p.name + " si perde nella giungla e torna alla casella 28!", "trap", 3200);
    } else if (p.pos === 44) {
        p.pos = 1;
        p.lastMove = "⚔️ Sconfitto da Garmadon -> Casella 1";
        await triggerEventBanner("⚔️", "Imboscata di Garmadon!", "Lord Garmadon sconfigge " + p.name + ": ritorno alla casella 1!", "trap", 3500);
    }

    gameState.isAnimating = false;

    if (p.pos === TOTAL_CELLS) {
        gameState.winner = p.name;
        p.lastMove = "🏆 MAESTRO DELLO SPINJITZU!";
        await triggerEventBanner("🏆", "VITTORIA!", p.name + " raggiunge il Monastero ed è il Maestro dello Spinjitzu!", "win", 0);
    } else if (!extraRoll) {
        nextTurn();
    } else if (gameState.mode === "host") {
        startTurnTimer();
    } else {
        syncAndRender();
    }
}

function nextTurn(soundName = null) {
    gameState.currentTurn = (gameState.currentTurn + 1) % gameState.players.length;
    if (gameState.mode === "host") {
        startTurnTimer();
    } else {
        syncAndRender(soundName);
    }
}

function syncAndRender(soundName = null) {
    if (gameState.mode === "host") broadcastState(soundName);
    render();
}

function showGameScreen() {
    document.getElementById("lobby").classList.remove("active");
    document.getElementById("game-screen").classList.add("active");
}

function getDirectionArrow(curr, next) {
    if (!next) return "";
    if (next.col > curr.col) return "→";
    if (next.col < curr.col) return "←";
    if (next.row > curr.row) return "↓";
    if (next.row < curr.row) return "↑";
    return "";
}

function getBiomeInfo(cellNum) {
    if (cellNum <= 13) return { cls: "biome-1", name: "🏯 Villaggio di Ignacia" };
    if (cellNum <= 26) return { cls: "biome-2", name: "🌿 Giungla di Hiroshi" };
    if (cellNum <= 38) return { cls: "biome-3", name: "🐍 Caverne dei Serpenti" };
    return { cls: "biome-4", name: "⛩️ Vetta del Monastero" };
}

function drawBoardPaths(coords) {
    const svg = document.getElementById("board-svg");
    if (!svg) return;
    svg.innerHTML = "";
    const ns = "http://w3.org";
    const toXY = (c) => ({ x: (c.col - 0.5) * 100, y: (c.row - 0.5) * 100 });

    let pts = "";
    for (let i = 1; i <= TOTAL_CELLS; i++) {
        const p = toXY(coords[i]);
        pts += p.x + "," + p.y + " ";
    }
    const spiralLine = document.createElementNS(ns, "polyline");
    spiralLine.setAttribute("points", pts.trim());
    spiralLine.setAttribute("fill", "none");
    spiralLine.setAttribute("stroke", "rgba(253, 224, 71, 0.22)");
    spiralLine.setAttribute("stroke-width", "6");
    spiralLine.setAttribute("stroke-linecap", "round");
    spiralLine.setAttribute("stroke-linejoin", "round");
    svg.appendChild(spiralLine);

    const jumps = new Array(
        { from: 6, to: 12, color: "#34d399" },
        { from: 38, to: 28, color: "#fb7185" }
    );
    jumps.forEach(j => {
        const p1 = toXY(coords[j.from]);
        const p2 = toXY(coords[j.to]);
        const line = document.createElementNS(ns, "line");
        line.setAttribute("x1", p1.x);
        line.setAttribute("y1", p1.y);
        line.setAttribute("x2", p2.x);
        line.setAttribute("y2", p2.y);
        line.setAttribute("stroke", j.color);
        line.setAttribute("stroke-width", "4");
        line.setAttribute("stroke-dasharray", "8 6");
        line.setAttribute("opacity", "0.75");
        svg.appendChild(line);
    });
}

function render() {
    const coords = getSpiralCoords(7);
    drawBoardPaths(coords);

    const board = document.getElementById("board");
    if (!board) return;
    board.innerHTML = "";
    const activePlayer = gameState.players[gameState.currentTurn];

    for (let i = 1; i <= TOTAL_CELLS; i++) {
        const curr = coords[i];
        const prev = coords[i - 1];
        const next = coords[i + 1];
        const biome = getBiomeInfo(i);
        const ring = Math.min(curr.row - 1, 7 - curr.row, curr.col - 1, 7 - curr.col);

        const cell = document.createElement("div");
        cell.className = "cell " + biome.cls + " ring-" + ring;
        if (activePlayer && activePlayer.pos === i) cell.classList.add("active-cell");
        cell.style.gridRow = curr.row;
        cell.style.gridColumn = curr.col;

        const hasNeighbor = (dr, dc) => {
            const r = curr.row + dr, c = curr.col + dc;
            return (prev && prev.row === r && prev.col === c) || (next && next.row === r && next.col === c);
        };
        if (!hasNeighbor(-1, 0)) cell.classList.add("wall-top");
        if (!hasNeighbor(1, 0)) cell.classList.add("wall-bottom");
        if (!hasNeighbor(0, -1)) cell.classList.add("wall-left");
        if (!hasNeighbor(0, 1)) cell.classList.add("wall-right");

        let icon = "";
        let label = "";
        if (DRAGON_CELLS.includes(i)) {
            cell.classList.add("dragon");
            icon = "🐉";
            label = "Drago";
        } else if (SPECIAL_CELLS[i]) {
            if (SPECIAL_CELLS[i].type) cell.classList.add(SPECIAL_CELLS[i].type);
            icon = SPECIAL_CELLS[i].icon;
            label = SPECIAL_CELLS[i].label;
        }

        const headerDiv = document.createElement("div");
        headerDiv.className = "cell-header";

        const numSpan = document.createElement("span");
        numSpan.className = "cell-num";
        numSpan.textContent = i;

        const arrowSpan = document.createElement("span");
        arrowSpan.className = "cell-arrow";
        arrowSpan.textContent = getDirectionArrow(curr, next);

        headerDiv.appendChild(numSpan);
        headerDiv.appendChild(arrowSpan);

        const centerDiv = document.createElement("div");
        centerDiv.className = "cell-center";
        if (icon) {
            const iconDiv = document.createElement("div");
            iconDiv.className = "cell-icon";
            iconDiv.textContent = icon;
            centerDiv.appendChild(iconDiv);
        }
        if (label) {
            const lblDiv = document.createElement("div");
            lblDiv.className = "cell-label";
            lblDiv.textContent = label;
            centerDiv.appendChild(lblDiv);
        }

        const tokensDiv = document.createElement("div");
        tokensDiv.className = "tokens";
        gameState.players.filter(p => p.pos === i).forEach(p => {
            const tok = document.createElement("div");
            tok.className = "token";
            tok.style.background = p.color;
            tok.title = p.name;
            tokensDiv.appendChild(tok);
        });

        cell.appendChild(headerDiv);
        cell.appendChild(centerDiv);
        cell.appendChild(tokensDiv);
        board.appendChild(cell);
    }

    const toast = document.getElementById("event-toast");
    if (toast) {
        if (gameState.activeEvent) {
            toast.className = "event-toast " + (gameState.activeEvent.type || "");
            document.getElementById("toast-icon").textContent = gameState.activeEvent.icon;
            document.getElementById("toast-title").textContent = gameState.activeEvent.title;
            document.getElementById("toast-desc").textContent = gameState.activeEvent.desc;
        } else {
            toast.className = "event-toast hidden";
        }
    }

    const banner = document.getElementById("turn-banner");
    const biomeBanner = document.getElementById("biome-banner");
    const timerEl = document.getElementById("turn-timer");
    const rollBtn = document.getElementById("roll-btn");
    const restartBtn = document.getElementById("restart-btn");

    if (banner && rollBtn) {
        banner.innerHTML = "";
        if (gameState.winner) {
            banner.textContent = "🏆 VINCITORE: " + gameState.winner;
            if (biomeBanner) biomeBanner.textContent = "⛩️ Maestro dello Spinjitzu";
            rollBtn.classList.add("hidden");
            if (restartBtn) restartBtn.classList.remove("hidden");
        } else if (activePlayer) {
            rollBtn.classList.remove("hidden");
            if (restartBtn) restartBtn.classList.add("hidden");

            banner.appendChild(document.createTextNode("Turno di: "));
            const nameSpan = document.createElement("span");
            nameSpan.style.color = activePlayer.color;
            nameSpan.textContent = activePlayer.name;
            banner.appendChild(nameSpan);
            if (biomeBanner) biomeBanner.textContent = getBiomeInfo(activePlayer.pos).name;

            if (gameState.isAnimating) {
                rollBtn.disabled = true;
            } else if (gameState.mode === "local") {
                rollBtn.disabled = false;
            } else {
                rollBtn.disabled = (activePlayer.id !== myPeerId);
            }
        }
    }

    if (timerEl) {
        if (gameState.mode !== "local" && !gameState.winner) {
            timerEl.classList.remove("hidden");
            timerEl.textContent = "⏳ " + gameState.turnTimeLeft + "s";
            if (gameState.turnTimeLeft <= 5) timerEl.classList.add("urgent");
            else timerEl.classList.remove("urgent");
        } else {
            timerEl.classList.add("hidden");
        }
    }

    const diceDisplay = document.getElementById("dice-display");
    if (diceDisplay) diceDisplay.textContent = "🎲 " + gameState.lastDice;

    const cardsEl = document.getElementById("players-cards");
    if (cardsEl) {
        cardsEl.innerHTML = "";
        gameState.players.forEach((p, idx) => {
            const card = document.createElement("div");
            card.className = "player-card" + (idx === gameState.currentTurn && !gameState.winner ? " is-turn" : "");
            card.style.borderLeftColor = p.color;

            const topRow = document.createElement("div");
            topRow.className = "pc-header";
            const nameEl = document.createElement("span");
            nameEl.style.color = p.color;
            nameEl.textContent = p.name;
            const posEl = document.createElement("span");
            posEl.className = "pc-pos";
            posEl.textContent = "Casella " + p.pos;
            topRow.appendChild(nameEl);
            topRow.appendChild(posEl);

            const moveEl = document.createElement("div");
            moveEl.className = "pc-move";
            moveEl.textContent = p.lastMove;

            card.appendChild(topRow);
            card.appendChild(moveEl);
            cardsEl.appendChild(card);
        });
    }

    const arenaEl = document.getElementById("arena-container");
    const chatPanel = document.getElementById("chat-panel");
    const chatBox = document.getElementById("chat-messages");

    if (arenaEl && chatPanel) {
        if (gameState.mode !== "local") {
            arenaEl.classList.add("with-chat");
            chatPanel.classList.remove("hidden");
        } else {
            arenaEl.classList.remove("with-chat");
            chatPanel.classList.add("hidden");
        }
    }

    if (chatBox && gameState.chat) {
        chatBox.innerHTML = "";
        gameState.chat.forEach(m => {
            const item = document.createElement("div");
            item.className = "chat-msg";
            item.style.borderLeftColor = m.color;

            const auth = document.createElement("div");
            auth.className = "chat-msg-author";
            auth.style.color = m.color;
            auth.textContent = m.author;

            const body = document.createElement("div");
            body.textContent = m.text;

            item.appendChild(auth);
            item.appendChild(body);
            chatBox.appendChild(item);
        });
        chatBox.scrollTop = chatBox.scrollHeight;
    }
}

function goHome() {
    if (gameState.isAnimating) return;
    stopTurnTimer();
    if (typeof stopMusic === "function") stopMusic();

    if (hostConn) {
        hostConn.close();
        hostConn = null;
    }
    if (connections && connections.length > 0) {
        connections.forEach(c => c.close());
        connections = new Array();
    }
    if (peer) {
        peer.destroy();
        peer = null;
    }
    myPeerId = null;

    gameState = {
        mode: "local",
        players: new Array(),
        currentTurn: 0,
        lastDice: "-",
        winner: null,
        isAnimating: false,
        activeEvent: null,
        turnTimeLeft: 30,
        chat: new Array()
    };

    const btnHost = document.getElementById("btn-host");
    if (btnHost) btnHost.disabled = false;
    const hostInput = document.getElementById("host-room-name");
    if (hostInput) hostInput.disabled = false;
    const joinInput = document.getElementById("join-code");
    if (joinInput) joinInput.disabled = false;
    const hostInfo = document.getElementById("host-info");
    if (hostInfo) hostInfo.classList.add("hidden");
    const btnStartOnline = document.getElementById("btn-start-online");
    if (btnStartOnline) btnStartOnline.classList.add("hidden");
    const connPlayers = document.getElementById("connected-players");
    if (connPlayers) connPlayers.textContent = "";
    const clientStatus = document.getElementById("client-status");
    if (clientStatus) clientStatus.textContent = "";

    document.getElementById("game-screen").classList.remove("active");
    document.getElementById("lobby").classList.add("active");
}


