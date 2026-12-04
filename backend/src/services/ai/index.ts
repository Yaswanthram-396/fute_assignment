import { OpenAiChangeAnalyzer } from './openaiChangeAnalyzer';
import type { ChangeAnalyzer } from './types';

let analyzer: ChangeAnalyzer | undefined;

export function getChangeAnalyzer(): ChangeAnalyzer {
  analyzer ??= new OpenAiChangeAnalyzer();
  return analyzer;
}

// Test hook: swap in a fake so no real OpenAI call is ever made.
export function setChangeAnalyzer(next: ChangeAnalyzer | undefined): void {
  analyzer = next;
}
