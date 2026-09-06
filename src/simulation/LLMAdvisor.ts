import { globalResources } from './EconomySystem';
import { buildSnapshot, answerQuestion } from './AdvisorContext';
import { primaryMission } from './MissionSystem';
import { voiceSystem } from '../ui/VoiceSystem';

/**
 * AI City Advisor (Phase 11).
 *
 * The advisor is grounded: every sentence it produces is assembled from
 * AdvisorContext, which reads live CityState. It has no canned lines about
 * "neural pathways evolving beautifully" any more, because it can no longer
 * say anything the city is not actually doing.
 */
export class LLMAdvisor {
    private chatElement: HTMLElement | null;
    private lastUpdate = 0;
    private isTyping = false;
    /** Stops the advisor repeating the same finding every twelve seconds. */
    private lastTopic = '';

    constructor() {
        this.chatElement = document.getElementById('advisor-chat');
        this.generateAdvice();
    }

    public update(time: number) {
        if (time - this.lastUpdate > 12 && !this.isTyping) {
            this.lastUpdate = time;
            this.generateAdvice();
        }
    }

    /** Buttons in the advisor panel map onto these. */
    public requestReport(type: 'market' | 'status' | 'chat' | 'money' | 'build' | 'grow' | 'agi') {
        if (this.isTyping) return;
        const s = globalResources;
        const snap = buildSnapshot(s);
        let msg: string;

        switch (type) {
            case 'market':
                msg = `Token price is $${snap.tokenPrice.toFixed(3)}. You are producing `
                    + `${Math.round(snap.tokensPerSec).toLocaleString()} tokens a second against `
                    + `${Math.round(s.totalTokensDemanded).toLocaleString()} of demand, which is what is holding the price there. `
                    + `Net cash flow is ${snap.moneyRate >= 0 ? '+' : ''}$${Math.round(snap.moneyRate)} a second.`;
                break;
            case 'status':
                msg = `Population ${Math.floor(snap.population).toLocaleString()} of `
                    + `${Math.floor(snap.housingCapacity).toLocaleString()} homes, ${snap.employmentPct}% employed, `
                    + `${snap.happinessPct}% happy. Grid is ${snap.gridLabel.toLowerCase()} at ${snap.gridLoadPct}%. `
                    + `Traffic ${snap.trafficLabel.toLowerCase()}. City efficiency ${snap.efficiencyPct}%. `
                    + `${snap.agentsDeployed} of ${snap.agentCapacity} agent slots filled. Era: ${snap.era}.`;
                break;
            case 'money': msg = answerQuestion(s, 'money'); break;
            case 'build': msg = answerQuestion(s, 'build'); break;
            case 'grow':  msg = answerQuestion(s, 'grow');  break;
            case 'agi':   msg = answerQuestion(s, 'agi');   break;
            default: {
                // "Talk" reports whatever is most notable right now, rather
                // than picking from a bag of flavour text.
                if (snap.activeEvent) {
                    msg = `We are in the middle of ${snap.activeEvent}. Deal with the panel before it expires — `
                        + `the default outcome is the worst one.`;
                } else if (snap.bottlenecks.length) {
                    const b = snap.bottlenecks[0];
                    msg = `${b.finding} ${b.action}`;
                } else {
                    msg = `Nothing is limiting the city. ${Math.floor(snap.researchPoints)} research points are unspent, `
                        + `and AGI is ${snap.agiProgressPct}% complete.`;
                }
            }
        }
        this.typeMessage(msg, true);
    }

    private generateAdvice() {
        const s = globalResources;
        const snap = buildSnapshot(s);

        // Priority: a running event, then the worst bottleneck, then the
        // current objective. Never a generic line.
        let advice: string;
        let topic: string;

        if (snap.activeEvent) {
            advice = `${snap.activeEvent} is running. Pick an option — doing nothing keeps the default penalty.`;
            topic = `event:${snap.activeEvent}`;
        } else if (snap.bottlenecks.length && snap.bottlenecks[0].severity >= 50) {
            const b = snap.bottlenecks[0];
            advice = `${b.finding} ${b.action}`;
            topic = `bottleneck:${b.id}`;
        } else {
            const mission = primaryMission(s);
            if (mission) {
                advice = `Objective: ${mission.objective}. ${mission.brief}`;
                topic = `mission:${mission.id}`;
            } else {
                advice = `The city is stable at ${snap.efficiencyPct}% efficiency. `
                       + `AGI is ${snap.agiProgressPct}% complete.`;
                topic = 'idle';
            }
        }

        // Skip the update entirely if it would repeat the last one verbatim —
        // an advisor that says the same sentence forever reads as broken.
        if (topic === this.lastTopic && Math.random() < 0.7) return;
        this.lastTopic = topic;
        this.typeMessage(advice, true);
    }

    /**
     * Render a line of advice.
     *
     * With audio on, the voice drives the reveal clause by clause so speech and
     * text land together. With audio off, the original character timer runs.
     */
    private typeMessage(message: string, speak = false) {
        if (!this.chatElement) return;
        this.isTyping = true;
        this.chatElement.textContent = '';

        const audioOn = speak && (window as any).__GAME_UI__?.audioEnabled;

        if (audioOn) {
            voiceSystem.speak(message, {
                warmth: 0.85,
                onProgress: (soFar) => { if (this.chatElement) this.chatElement.textContent = soFar; },
                onDone: () => {
                    this.isTyping = false;
                    if (this.chatElement) this.chatElement.textContent = message;
                },
            });
            // A muted or backgrounded tab can drop the utterance silently, and
            // a latched `isTyping` would mute the advisor for the whole session.
            const guardMs = 1200 + message.length * 90;
            setTimeout(() => {
                if (!this.isTyping) return;
                this.isTyping = false;
                if (this.chatElement) this.chatElement.textContent = message;
            }, guardMs);
            return;
        }

        let i = 0;
        const typeChar = () => {
            if (i < message.length) {
                this.chatElement!.textContent += message.charAt(i);
                i++; setTimeout(typeChar, 18);
            } else {
                this.isTyping = false;
            }
        };
        typeChar();
    }
}
