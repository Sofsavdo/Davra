/**
 * Risk classifier for text that passed the word filter (TZ 7.1: insults, threats, sexual content,
 * self-harm). The provider is undecided and sending minors' messages to a third party is a legal
 * question (Q12), so only the interface and a local stub exist; no text leaves the server.
 */

export type RiskLevel = 'low' | 'medium' | 'high';

export interface ClassifierVerdict {
  risk: RiskLevel;
  categories: string[];
}

export abstract class ContentClassifier {
  abstract classify(text: string, context: { lang?: string }): Promise<ClassifierVerdict>;
}

// TODO(TZ 7.1): Q12 — plug in the real provider once the owner and the lawyer approve it.
/** Local stub: everything is low risk. High-risk detection is dictionary-only until Q12 is decided. */
export class StubContentClassifier extends ContentClassifier {
  classify(): Promise<ClassifierVerdict> {
    return Promise.resolve({ risk: 'low', categories: [] });
  }
}
