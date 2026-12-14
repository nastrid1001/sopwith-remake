// Sopwith faithful HTML5 port
// Original: BMB Compuscience (1984)
// Port: Astrid, Dec 2026

// Constants from sw.h
const FPS = 10;
const SCR_WDTH = 320;
const SCR_HGHT = 200;
const GROUND_Y = 180;
const ANGLES = 16;
const PI = 3.14159;

// Trig tables (8-bit fixed-point, as in original)
const COS: number[] = [];
const SIN: number[] = [];
for (let i = 0; i < ANGLES; i++) {
    let angle = (2 * PI * i) / ANGLES;
    COS.push(Math.cos(angle) * 256);
    SIN.push(Math.sin(angle) * 256);
}

// Gravity table — index by angle, climbing slows, diving speeds up
const GRAVITY_TABLE = [0, 0, 0, 1, 1, 1, 2, 2, 4, 4, 6, 8, 8, 8, 6, 4];

// Canvas setup — use existing canvas from HTML
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
canvas.width = SCR_WDTH;
canvas.height = SCR_HGHT;
const ctx = canvas.getContext('2d')!;
ctx.imageSmoothingEnabled = false;

// Player state
let player = {
    x: 100,
    y: GROUND_Y - 16,
    angle: 0,
    speed: 0,
    fuel: 300,
    bombs: 5,
    rounds: 50,
    crashed: false,
};

let cameraX = 0;
let tick = 0;
let lastTime = 0;
let score = 0;

// Terrain: flat ground with some variation
const terrainWidth = 1000;
let terrain: number[] = [];
for (let i = 0; i < terrainWidth; i++) {
    let h = GROUND_Y;
    if (i > 100 && i < 200) h = GROUND_Y - 5;
    else if (i > 300 && i < 400) h = GROUND_Y + 5;
    else if (i > 500 && i < 600) h = GROUND_Y - 8;
    terrain.push(h);
}

// Game objects
let buildings: { x: number; y: number; type: string; hp: number }[] = [];
let enemies: { x: number; y: number; angle: number; state: string }[] = [];
let powerups: { x: number; y: number; type: string }[] = [];
let bombs: { x: number; y: number; dx: number; dy: number }[] = [];
let shots: { x: number; y: number; dx: number; dy: number }[] = [];
let explosions: { x: number; y: number; life: number }[] = [];

// Create initial world
buildings.push({ x: 100, y: GROUND_Y - 16, type: 'hangar', hp: 100 });
for (let i = 200; i < 500; i += 100) {
    buildings.push({ x: i, y: GROUND_Y - 16, type: 'factory', hp: 100 });
}
enemies.push({ x: 300, y: 100, angle: 8, state: 'patrol' });
enemies.push({ x: 450, y: 150, angle: 0, state: 'patrol' });
powerups.push({ x: 250, y: GROUND_Y - 8, type: 'ammo' });
powerups.push({ x: 450, y: GROUND_Y - 8, type: 'bombs' });

// Input
let input = {
    flapUp: false, flapDown: false, throttleUp: false, throttleDown: false,
    fire: false, bomb: false, flip: false, home: false,
};

window.addEventListener('keydown', (e) => {
    switch (e.code) {
        case 'Comma': input.flapUp = true; break;
        case 'Period': input.flapDown = true; break;
        case 'Slash': input.flip = true; break;
        case 'KeyB': input.bomb = true; break;
        case 'Space': input.fire = true; break;
        case 'KeyH': input.home = true; break;
        case 'KeyX': input.throttleUp = true; break;
        case 'KeyZ': input.throttleDown = true; break;
    }
});

window.addEventListener('keyup', (e) => {
    switch (e.code) {
        case 'Comma': input.flapUp = false; break;
        case 'Period': input.flapDown = false; break;
        case 'Slash': input.flip = false; break;
        case 'KeyB': input.bomb = false; break;
        case 'Space': input.fire = false; break;
        case 'KeyH': input.home = false; break;
        case 'KeyX': input.throttleUp = false; break;
        case 'KeyZ': input.throttleDown = false; break;
    }
});

// WWI Sopwith Camel aircraft sprite — layered fabric and wood look
let propAngle = 0;
function drawSopwith(x: number, y: number, angle: number, isPlayer: boolean) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-(angle / 8) * Math.PI);

    // Fabric wings (top) — khaki canvas with wood frame
    ctx.fillStyle = isPlayer ? '#8B7355' : '#6B5B45';
    ctx.fillRect(-8, -6, 20, 2);
    // Wood frame lines on wing
    ctx.strokeStyle = isPlayer ? '#A0826A' : '#80705A';
    ctx.lineWidth = 0.5;
    for (let i = -6; i < 10; i += 3) {
        ctx.beginPath();
        ctx.moveTo(i, -6);
        ctx.lineTo(i, -4);
        ctx.stroke();
    }

    // Lower wing
    ctx.fillStyle = isPlayer ? '#7B6548' : '#5B4B35';
    ctx.fillRect(-8, 2, 20, 2);
    // Wood frame on lower wing
    for (let i = -6; i < 10; i += 3) {
        ctx.beginPath();
        ctx.moveTo(i, 2);
        ctx.lineTo(i, 4);
        ctx.stroke();
    }

    // Fuselage — fabric-covered wood
    ctx.fillStyle = isPlayer ? '#9B8B6E' : '#7B6B55';
    ctx.fillRect(-6, -2, 16, 4);
    // Horizontal struts connecting wings to fuselage
    ctx.strokeStyle = '#554433';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-6, -6);
    ctx.lineTo(-6, 2);
    ctx.moveTo(10, -6);
    ctx.lineTo(10, 2);
    ctx.stroke();

    // Engine cowling (front)
    ctx.fillStyle = '#444';
    ctx.fillRect(8, -2, 4, 4);
    ctx.fillStyle = '#555';
    ctx.fillRect(10, -1, 2, 2);

    // Rotating propeller
    propAngle = (propAngle + 0.3) % (Math.PI * 2);
    ctx.save();
    ctx.translate(12, 0);
    ctx.rotate(propAngle);
    ctx.fillStyle = '#8B4513';
    ctx.fillRect(-0.5, -6, 1, 12);
    ctx.restore();

    // Cockpit (open)
    ctx.fillStyle = '#222';
    ctx.fillRect(2, -3, 4, 2);
    // Pilot head
    ctx.fillStyle = '#C4A882';
    ctx.fillRect(3, -5, 2, 2);
    // Pilot helmet
    ctx.fillStyle = '#556B2F';
    ctx.fillRect(3, -6, 2, 1);

    // Tail fin
    ctx.fillStyle = isPlayer ? '#7B6B4E' : '#5B4B3A';
    ctx.fillRect(-8, -4, 2, 6);
    // Tail rudder
    ctx.fillRect(-10, -3, 2, 4);

    // Guns (twin Vickers)
    ctx.fillStyle = '#333';
    ctx.fillRect(6, -2, 2, 1);
    ctx.fillRect(6, 0, 2, 1);

    ctx.restore();
}

function drawBuilding(x: number, y: number, type: string) {
    ctx.save();
    ctx.translate(x, y);
    if (type === 'hangar') {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, -12, 16, 12);
        ctx.fillStyle = '#0ff';
        ctx.fillRect(4, -10, 8, 10);
    } else {
        ctx.fillStyle = '#555';
        ctx.fillRect(0, -14, 16, 14);
        ctx.fillRect(4, -18, 8, 4);
        ctx.fillStyle = '#fff';
        ctx.fillRect(2, -12, 3, 4);
        ctx.fillRect(6, -12, 3, 4);
        ctx.fillRect(10, -12, 3, 4);
    }
    ctx.restore();
}

function drawBomb(x: number, y: number) {
    ctx.fillStyle = '#333';
    ctx.fillRect(x, y, 4, 8);
}

function drawShot(x: number, y: number) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, 2, 2);
}

function drawExplosion(x: number, y: number) {
    ctx.fillStyle = '#f80';
    ctx.fillRect(x - 4, y - 4, 8, 8);
    ctx.fillStyle = '#ff0';
    ctx.fillRect(x - 2, y - 2, 4, 4);
}

// Physics
function updatePhysics() {
    if (player.crashed) return;

    if (input.flapUp) {
        player.angle = (player.angle - 1 + 16) % 16;
    }
    if (input.flapDown) {
        player.angle = (player.angle + 1) % 16;
    }

    let throttle = 0;
    if (input.throttleUp) throttle = 3;
    if (input.throttleDown) throttle = -1;

    let targetSpeed = 4 + throttle;
    targetSpeed = Math.max(0, targetSpeed);
    targetSpeed = Math.min(10, targetSpeed);
    player.speed = targetSpeed + GRAVITY_TABLE[player.angle];
    player.speed = Math.max(0, player.speed);
    player.speed = Math.min(15, player.speed);

    let cosTable = [1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0];
    let sinTable = [0, 0, 0, 0, -1, -1, -1, -1, -1, -1, 0, 0, 1, 1, 1, 1];
    let dx = cosTable[player.angle] * player.speed;
    let dy = sinTable[player.angle] * player.speed;

    player.x += dx;
    player.y += dy;

    if (player.y > GROUND_Y - 16) {
        player.y = GROUND_Y - 16;
        player.crashed = true;
    }

    cameraX = Math.floor(player.x - 100);
    player.fuel = Math.max(0, player.fuel - (player.speed > 0 ? 1 : 0));
}

function updateObjects() {
    for (let i = 0; i < bombs.length; i++) {
        let bomb = bombs[i];
        bomb.x += bomb.dx;
        bomb.y += bomb.dy + 1;
        if (bomb.y >= GROUND_Y) {
            explosions.push({ x: bomb.x, y: bomb.y, life: 10 });
            bombs.splice(i, 1);
        }
        for (let j = 0; j < buildings.length; j++) {
            let b = buildings[j];
            if (Math.abs(bomb.x - b.x - 8) < 10 && Math.abs(bomb.y - b.y) < 16) {
                b.hp -= 25;
                explosions.push({ x: bomb.x, y: bomb.y, life: 10 });
                bombs.splice(i, 1);
                if (b.hp <= 0) {
                    score += 250;
                    buildings.splice(j, 1);
                }
            }
        }
    }

    for (let i = 0; i < shots.length; i++) {
        let shot = shots[i];
        shot.x += shot.dx;
        shot.y += shot.dy;
        for (let j = 0; j < enemies.length; j++) {
            let e = enemies[j];
            if (Math.abs(shot.x - e.x) < 8 && Math.abs(shot.y - e.y) < 8) {
                score += 100;
                explosions.push({ x: shot.x, y: shot.y, life: 10 });
                shots.splice(i, 1);
                enemies.splice(j, 1);
            }
        }
    }

    for (let i = 0; i < explosions.length; i++) {
        let expl = explosions[i];
        expl.life--;
        if (expl.life <= 0) {
            explosions.splice(i, 1);
        }
    }

    for (let i = 0; i < enemies.length; i++) {
        let e = enemies[i];
        if (Math.abs(player.x - e.x) < 12 && Math.abs(player.y - e.y) < 12) {
            player.crashed = true;
        }
    }

    for (let i = 0; i < powerups.length; i++) {
        let p = powerups[i];
        if (Math.abs(player.x - p.x) < 12 && Math.abs(player.y - p.y) < 12) {
            if (p.type === 'ammo') player.rounds += 20;
            else if (p.type === 'bombs') player.bombs += 3;
            powerups.splice(i, 1);
        }
    }
}

function updateEnemies() {
    for (let i = 0; i < enemies.length; i++) {
        let e = enemies[i];
        let dx = player.x - e.x;
        let dy = player.y - e.y;
        let dist = Math.sqrt(dx * dx + dy * dy);

        if (e.state === 'patrol') {
            if (dist < 150) {
                e.state = 'chase';
            } else {
                e.y += Math.sin(tick * 0.05) * 2;
            }
        } else if (e.state === 'chase') {
            if (dist > 300) {
                e.state = 'patrol';
            }
            let targetAngle = Math.atan2(dy, dx);
            let angleDiff = targetAngle - ((e.angle / 8) * Math.PI);
            e.angle = Math.max(0, Math.min(15, e.angle + (angleDiff > 0 ? 1 : -1)));
            e.x += COS[e.angle] * 0.03 * 8;
            e.y += SIN[e.angle] * 0.03 * 8;
        }
    }
}

function fireShot() {
    let cosTable = [1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0];
    let sinTable = [0, 0, 0, 0, -1, -1, -1, -1, -1, -1, 0, 0, 1, 1, 1, 1];
    let dx = cosTable[player.angle] * 5;
    let dy = sinTable[player.angle] * 5;
    shots.push({ x: player.x + 8, y: player.y, dx, dy });
}

function dropBomb() {
    if (player.bombs > 0) {
        bombs.push({ x: player.x + 8, y: player.y + 8, dx: 0, dy: 2 });
        player.bombs--;
    }
}

// Game loop
function gameLoop(time: number) {
    if (time - lastTime < 1000 / FPS) {
        requestAnimationFrame(gameLoop);
        return;
    }
    lastTime = time;
    tick++;

    if (input.fire && player.rounds > 0) {
        fireShot();
        player.rounds--;
    }

    if (input.bomb && player.bombs > 0) {
        dropBomb();
        player.bombs--;
        input.bomb = false;
    }

    updatePhysics();
    updateObjects();
    updateEnemies();

    // Clear screen — sepia sky
    ctx.fillStyle = '#C4A882';
    ctx.fillRect(0, 0, SCR_WDTH, SCR_HGHT);

    // Sky — lighter at top, darker near horizon (WWI postcard look)
    ctx.fillStyle = '#D4C0A0';
    ctx.fillRect(0, 0, SCR_WDTH, GROUND_Y - 30);
    ctx.fillStyle = '#C4A882';
    ctx.fillRect(0, GROUND_Y - 30, SCR_WDTH, 30);

    // Terrain — sepia grass tones
    for (let x = 0; x < SCR_WDTH; x++) {
        let terrainX = Math.floor(x + cameraX);
        if (terrainX >= 0 && terrainX < terrain.length) {
            let h = terrain[terrainX];
            ctx.fillStyle = '#9B8B6E';
            ctx.fillRect(x, h - 10, 1, SCR_HGHT - (h - 10));
            // Slightly lighter top layer
            ctx.fillStyle = '#A99B7E';
            ctx.fillRect(x, h - 10, 1, 3);
        }
    }

    // Buildings
    for (let b of buildings) {
        let screenX = b.x - cameraX;
        if (screenX > -20 && screenX < SCR_WDTH + 20) {
            drawBuilding(screenX, b.y, b.type);
        }
    }

    // Enemies
    for (let e of enemies) {
        let screenX = e.x - cameraX;
        if (screenX > -20 && screenX < SCR_WDTH + 20) {
            drawSopwith(screenX, e.y, e.angle, false);
        }
    }

    // Powerups
    for (let p of powerups) {
        let screenX = p.x - cameraX;
        if (screenX > -20 && screenX < SCR_WDTH + 20) {
            if (p.type === 'ammo') {
                ctx.fillStyle = '#0f0';
                ctx.fillRect(screenX, p.y, 8, 8);
                ctx.fillStyle = '#fff';
                ctx.fillRect(screenX + 2, p.y + 2, 4, 4);
            } else {
                ctx.fillStyle = '#f00';
                ctx.fillRect(screenX, p.y, 8, 8);
            }
        }
    }

    // Bombs, shots, explosions
    for (let b of bombs) {
        let screenX = b.x - cameraX;
        drawBomb(screenX, b.y);
    }
    for (let s of shots) {
        let screenX = s.x - cameraX;
        drawShot(screenX, s.y);
    }
    for (let e of explosions) {
        let screenX = e.x - cameraX;
        drawExplosion(screenX, e.y);
    }

    // Player
    if (!player.crashed) {
        drawSopwith(player.x - cameraX, player.y, player.angle, true);
    }

    // HUD
    ctx.fillStyle = '#fff';
    ctx.font = '8px monospace';
    ctx.fillText(`Fuel: ${player.fuel}`, 5, 10);
    ctx.fillText(`Bombs: ${player.bombs}`, 5, 20);
    ctx.fillText(`Rounds: ${player.rounds}`, 5, 30);
    ctx.fillText(`Score: ${score}`, 5, 40);
    if (player.crashed) {
        ctx.fillText('CRASHED', 120, 100);
    }

    requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);