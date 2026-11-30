// # Curated questions suggest public product topics without inventing facts or
// # spending a second model request. Match the visitor's latest question first,
// # then the answer, and exclude questions already asked in this conversation.
const TOPICS = [
  {
    match: /scor|qualif|intent|urgency/i,
    questions: [
      "Which signals affect lead scores?",
      "How should I use lead scores?",
      "What are Active Job Signals?",
    ],
  },
  {
    match: /job|hiring|recruit/i,
    questions: [
      "How do Active Job Signals help qualify leads?",
      "How does company enrichment work?",
      "How does lead scoring work?",
    ],
  },
  {
    match: /investor|fund|startup/i,
    questions: [
      "How does investor discovery work?",
      "What information is available about investors?",
      "How can I export discovery results?",
    ],
  },
  {
    match: /youtube|instagram|social/i,
    questions: [
      "Which social discovery tools are available?",
      "What information can discovery tools return?",
      "How can I export discovery results?",
    ],
  },
  {
    match: /map|local business|director/i,
    questions: [
      "How does Google Maps discovery work?",
      "How does B2B directory discovery work?",
      "How can I export discovery results?",
    ],
  },
  {
    match: /price|pricing|plan|cost|bill/i,
    questions: [
      "Where can I find current pricing?",
      "What can I do with SimpleAds?",
      "How do I get started with SimpleAds?",
    ],
  },
  {
    match: /export|download|csv/i,
    questions: [
      "What export options are available?",
      "How should I use lead scores?",
      "How does company enrichment work?",
    ],
  },
  {
    match: /company|enrich|people|contact/i,
    questions: [
      "How does company enrichment work?",
      "How does people search work?",
      "How does lead scoring work?",
    ],
  },
  {
    match: /discover|tool|search/i,
    questions: [
      "Which discovery tools are available?",
      "How does people search work?",
      "How does Google Maps discovery work?",
    ],
  },
  {
    match: /pipeline|start|simpleads/i,
    questions: [
      "What are the steps in the lead pipeline?",
      "How does lead scoring work?",
      "Which discovery tools are available?",
    ],
  },
];

const normalize = (value) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function followUpQuestions(question, answer, history) {
  const asked = new Set([
    ...history
      .filter((item) => item.role === "user")
      .map((item) => normalize(item.content)),
    normalize(question),
  ]);
  const ranked = [
    ...TOPICS.filter((topic) => topic.match.test(question)),
    ...TOPICS.filter((topic) => topic.match.test(answer)),
    ...TOPICS,
  ];
  const suggestions = [];
  for (const topic of ranked) {
    for (const candidate of topic.questions) {
      const key = normalize(candidate);
      if (asked.has(key)) continue;
      asked.add(key);
      suggestions.push(candidate);
      if (suggestions.length === 3) return suggestions;
    }
  }
  return suggestions;
}
