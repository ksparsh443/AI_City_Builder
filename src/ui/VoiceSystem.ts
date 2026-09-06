/**
 * Advisor voice.
 *
 * Three things were wrong with speaking straight through
 * `speechSynthesis.speak(new SpeechSynthesisUtterance(text))`:
 *
 *  1. It picked whatever voice the platform defaulted to, which on Windows is
 *     the flat "Microsoft David" formant voice.
 *  2. It spoke the whole paragraph as one utterance, so there was no breath
 *     between sentences and the delivery ran flat.
 *  3. The caller only started it once the typewriter had finished, so a long
 *     line began speaking two seconds after it appeared.
 *
 * This module fixes all three: it ranks the installed voices and keeps the best
 * natural one, splits a line into clauses so each gets its own contour, and
 * exposes an `onBoundary` callback so the caller can drive the on-screen text
 * from the voice rather than from a fixed timer.
 */

/** Voice families ranked best-first. Substring match, case-insensitive. */
const PREFERRED_VOICES = [
    'natural',      // Microsoft Natural (Aria, Jenny, Guy) — by far the softest
    'neural',
    'google uk english female',
    'google us english',
    'samantha',     // macOS / iOS
    'karen', 'moira', 'serena',
    'zira', 'hazel',
    'female',
];

export interface SpeakOptions {
    /** 0 = flat delivery, 1 = full warmth. Drives pitch drift and pauses. */
    warmth?: number;
    /** Called as each clause starts, with the text spoken so far. */
    onProgress?: (spokenSoFar: string) => void;
    /** Called once the whole line has finished. */
    onDone?: () => void;
}

export class VoiceSystem {
    private voice: SpeechSynthesisVoice | null = null;
    private supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

    constructor() {
        if (!this.supported) return;
        this.pickVoice();
        // Chromium populates the voice list asynchronously, so the first call
        // usually finds nothing and this event is what actually resolves it.
        window.speechSynthesis.addEventListener('voiceschanged', () => this.pickVoice());
    }

    private pickVoice() {
        const voices = window.speechSynthesis.getVoices();
        if (!voices.length) return;

        const english = voices.filter(v => v.lang.toLowerCase().startsWith('en'));
        const pool = english.length ? english : voices;

        for (const want of PREFERRED_VOICES) {
            const hit = pool.find(v => v.name.toLowerCase().includes(want));
            if (hit) { this.voice = hit; return; }
        }
        this.voice = pool.find(v => v.localService === false) ?? pool[0];
    }

    /**
     * Split on sentence and clause boundaries. Each fragment becomes its own
     * utterance, which is what buys the delivery its pauses and its varied
     * pitch — a single long utterance is read at one unvarying contour.
     */
    private clauses(text: string): string[] {
        return text
            .split(/(?<=[.!?:;,—])\s+/)
            .map(s => s.trim())
            .filter(Boolean);
    }

    /**
     * Speak a line. Returns immediately; progress arrives through the callbacks.
     *
     * Speech starts on the first clause rather than after the full line, so the
     * voice and the on-screen text run together instead of the audio trailing
     * the typewriter by a couple of seconds.
     */
    public speak(text: string, opts: SpeakOptions = {}) {
        const warmth = opts.warmth ?? 0.8;
        if (!this.supported || !text.trim()) { opts.onDone?.(); return; }

        window.speechSynthesis.cancel();

        const parts = this.clauses(text);
        let spoken = '';

        parts.forEach((part, i) => {
            const u = new SpeechSynthesisUtterance(part);
            if (this.voice) u.voice = this.voice;

            // A soft, unhurried delivery: below-neutral rate, a pitch that
            // drifts down across the line the way a person's does, and a volume
            // short of full so it sits under the music rather than over it.
            const progress = parts.length > 1 ? i / (parts.length - 1) : 0;
            u.rate = 0.92 - warmth * 0.07;
            u.pitch = 1.06 - progress * 0.16 * warmth;
            u.volume = 0.85;

            u.onstart = () => {
                spoken += (spoken ? ' ' : '') + part;
                opts.onProgress?.(spoken);
            };
            if (i === parts.length - 1) u.onend = () => opts.onDone?.();

            window.speechSynthesis.speak(u);
        });
    }

    public cancel() {
        if (this.supported) window.speechSynthesis.cancel();
    }
}

/** One shared voice for the whole game — two would talk over each other. */
export const voiceSystem = new VoiceSystem();
