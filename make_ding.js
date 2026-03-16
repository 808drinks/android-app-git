const fs = require('fs');
const path = require('path');

// Simple WAV audio generator for a basic "ding" notification sound
function generateDingWav(filePath) {
    const frequency = 880; // A5 note
    const sampleRate = 44100;
    const duration = 0.6; // seconds
    const volume = 32767 * 0.5; // 50% max amplitude
    const numSamples = duration * sampleRate;

    const buffer = Buffer.alloc(44 + numSamples * 2);

    // RIFF header
    buffer.write('RIFF', 0);
    buffer.writeUInt32LE(36 + numSamples * 2, 4);
    buffer.write('WAVE', 8);

    // fmt sub-chunk
    buffer.write('fmt ', 12);
    buffer.writeUInt32LE(16, 16);
    buffer.writeUInt16LE(1, 20);
    buffer.writeUInt16LE(1, 22);
    buffer.writeUInt32LE(sampleRate, 24);
    buffer.writeUInt32LE(sampleRate * 2, 28);
    buffer.writeUInt16LE(2, 32);
    buffer.writeUInt16LE(16, 34);

    // data sub-chunk
    buffer.write('data', 36);
    buffer.writeUInt32LE(numSamples * 2, 40);

    // Generate bell-like ding sound
    for (let i = 0; i < numSamples; i++) {
        // Exponential decay envelope
        const envelope = Math.exp(-i / (sampleRate * 0.15));
        const sample1 = Math.sin((2 * Math.PI * frequency * i) / sampleRate);
        const sample2 = Math.sin((2 * Math.PI * (frequency * 1.5) * i) / sampleRate) * 0.3; // harmonic
        const sample = (sample1 + sample2) * volume * envelope;

        buffer.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(sample))), 44 + i * 2);
    }

    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, buffer);
    console.log(`Generated custom ding sound at: ${filePath}`);
}

generateDingWav(path.join(__dirname, 'assets', 'ding.wav'));
