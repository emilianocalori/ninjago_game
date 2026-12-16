let soundEnabled = true;
let musicEnabled = true;
let audioCtx = null;
let musicTimer = null;
let stepIndex = 0;

// Fraseggio pentatonico orientale in Re minore (0 = pausa)
const KOTO_PHRASE = new Array(
    293.66, 0, 349.23, 392.00, 440.00, 0, 523.25, 440.00,
    587.33, 523.25, 440.00, 392.00, 349.23, 0, 392.00, 293.66
);

function initAudio() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === "suspended") {
        audioCtx.resume();
    }
}

function playTaiko(isAccent) {
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(isAccent ? 120 : 90, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.22);

    gain.gain.setValueAtTime(isAccent ? 0.14 : 0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
}

function playWoodblock() {
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.04);

    gain.gain.setValueAtTime(0.03, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
}

function playKotoNote(freq) {
    const now = audioCtx.currentTime;
    // Doppio oscillatore leggermente scordato per effetto corda orientale
    [-5, 5].forEach(detune => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime(detune, now);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.038, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.45);

        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.48);
    });
}

function playDrone(freq) {
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.035, now + 0.3);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.8);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 1.85);
}

function startMusic() {
    if (!musicEnabled || musicTimer) return;
    initAudio();

    const tick = () => {
        if (!musicEnabled || !audioCtx) return;
        const beat = stepIndex % 16;

        // 1. Bordone grave ogni 8 battiti
        if (beat === 0) playDrone(73.42); // D2
        if (beat === 8) playDrone(110.00); // A2

        // 2. Percussioni Taiko e legnetti
        if (beat === 0 || beat === 8) playTaiko(true);
        else if (beat === 6 || beat === 14) playTaiko(false);
        else if (beat % 2 === 1) playWoodblock();

        // 3. Melodia Koto
        const note = KOTO_PHRASE[beat];
        if (note > 0) playKotoNote(note);

        stepIndex++;

        // Accelera il ritmo se un ninja è vicino al Monastero (> casella 38)
        const isFinalRush = typeof gameState !== "undefined" &&
            gameState.players &&
            gameState.players.some(p => p.pos >= 39) &&
            !gameState.winner;

        musicTimer = setTimeout(tick, isFinalRush ? 240 : 310);
    };

    tick();
}

function stopMusic() {
    if (musicTimer) {
        clearTimeout(musicTimer);
        musicTimer = null;
    }
}

function toggleMusic() {
    musicEnabled = !musicEnabled;
    const btn = document.getElementById("music-btn");
    btn.textContent = musicEnabled ? "🎵" : "🔇";
    btn.style.opacity = musicEnabled ? "1" : "0.5";
    if (musicEnabled) startMusic();
    else stopMusic();
}

function toggleSound() {
    soundEnabled = !soundEnabled;
    const btn = document.getElementById("sound-btn");
    btn.textContent = soundEnabled ? "🔊" : "🔇";
    btn.style.opacity = soundEnabled ? "1" : "0.5";
}

function playTone(freq, type, duration, delay = 0) {
    if (!soundEnabled) return;
    initAudio();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime + delay);
    gain.gain.setValueAtTime(0.12, audioCtx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(audioCtx.currentTime + delay);
    osc.stop(audioCtx.currentTime + delay + duration);
}

const SFX = {
    step: () => playTone(440, "sine", 0.08),
    dice: () => playTone(260, "triangle", 0.06),
    bonus: () => {
        playTone(523, "sine", 0.12, 0);
        playTone(659, "sine", 0.12, 0.1);
        playTone(784, "sine", 0.25, 0.2);
    },
    trap: () => {
        playTone(300, "sawtooth", 0.15, 0);
        playTone(210, "sawtooth", 0.3, 0.15);
    },
    win: () => {
        playTone(523, "triangle", 0.15, 0);
        playTone(659, "triangle", 0.15, 0.15);
        playTone(784, "triangle", 0.15, 0.3);
        playTone(1046, "triangle", 0.5, 0.45);
    }
};
