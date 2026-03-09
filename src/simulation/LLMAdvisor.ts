import { globalResources } from './EconomySystem';

export class LLMAdvisor {
    private chatElement: HTMLElement | null;
    private lastUpdate: number = 0;
    private isTyping: boolean = false;
    
    private currentMissionIndex: number = 0;
    private missions = [
        { goal: "Research Points > 100", title: "Digital Foundations", instruction: "Mayor, our neural network is sparse. Build a UNIVERSITY to generate the Research needed for advanced nodes." },
        { goal: "Capital Fund > 15000", title: "Scale Up", instruction: "Global investors are watching. Reach $15,000 in city funds. Use INFERENCE FACTORIES for steady mass-market revenue." },
        { goal: "Tokens > 8000", title: "Data Supremacy", instruction: "Demand is spiking. Produce 8,000 tokens/s. Establish VLM VILLAS to capitalize on multimodal market trends." },
        { goal: "Research Points > 2000", title: "The Neural Leap", instruction: "Unlock the CORE LLM TOWER. We need 2,000 Research Points to master the Transformer architecture." },
        { goal: "Efficiency > 0.95", title: "AI Utopia", instruction: "Achieve 95% city efficiency with 50,000 funds. Balance your GPU grids perfectly to reach the Singularity." }
    ];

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

    public requestReport(type: 'market' | 'status' | 'chat') {
        if (this.isTyping) return;
        let msg = "";
        if (type === 'market') {
            msg = `MARKET ANALYSIS: Token price is $${globalResources.tokenMarketPrice.toFixed(3)}. Supply: ${Math.floor(globalResources.totalTokensProduced)}. Demand: ${Math.floor(globalResources.totalTokensDemanded)}.`;
        } else if (type === 'status') {
            msg = `STATUS: Efficiency ${Math.floor(globalResources.cityEfficiency*100)}%. Research ${Math.floor(globalResources.research)}. Funds: $${Math.floor(globalResources.revenue)}.`;
        } else {
            const lines = [
                "The city's neural pathways are evolving beautifully.",
                "Have you noticed the citizens talking about the new LLM tower?",
                "The police are reporting low latency in the north district.",
                "The singularity isn't a destination, it's a construction project.",
                "Maintenance costs are rising on our older hardware nodes.",
                "The market is bullish on multimodal data today."
            ];
            msg = lines[Math.floor(Math.random()*lines.length)];
        }
        this.typeMessage(msg, true);
    }

    private generateAdvice() {
        let advice = "";
        const m = this.missions[this.currentMissionIndex];
        if (m) {
            if (this.checkMission(m.goal)) {
                advice = `CONGRATULATIONS: ${m.title} complete. New era initiated.`;
                this.currentMissionIndex++;
            } else {
                advice = `OBJECTIVE: ${m.instruction}`;
            }
        }
        if (globalResources.glitchCount > 0) advice = "CRITICAL ERROR: AI Hallucinations detected! Clean the flickering nodes immediately.";
        this.typeMessage(advice, true);
    }

    private checkMission(goal: string): boolean {
        if (goal === "Research Points > 100") return globalResources.research > 100;
        if (goal === "Capital Fund > 15000") return globalResources.revenue > 15000;
        if (goal === "Tokens > 8000") return globalResources.totalTokensProduced > 8000;
        if (goal === "Research Points > 2000") return globalResources.research > 2000;
        if (goal === "Efficiency > 0.95") return globalResources.cityEfficiency > 0.95 && globalResources.revenue > 50000;
        return false;
    }

    private typeMessage(message: string, speak: boolean = false) {
        if (!this.chatElement) return;
        this.isTyping = true;
        this.chatElement.innerHTML = "";
        let i = 0;
        const typeChar = () => {
            if (i < message.length) {
                this.chatElement!.innerHTML += message.charAt(i);
                i++; setTimeout(typeChar, 20);
            } else {
                this.isTyping = false;
                if (speak && (window as any).__GAME_UI__?.audioEnabled) {
                    const u = new SpeechSynthesisUtterance(message);
                    u.pitch = 0.9; u.rate = 1.1;
                    window.speechSynthesis.speak(u);
                }
            }
        };
        typeChar();
    }
}
