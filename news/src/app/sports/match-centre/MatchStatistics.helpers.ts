export function parseCricketOvers(source: string): { label: string; legalBalls: number } | null {
  const match = source.match(/^\s*(\d+)(?:\.(\d+))?\s*(?:ov(?:ers?)?)?\s*$/i);
  if (!match) return null;
  const completedOvers = Number(match[1]);
  const ballText = match[2] ?? "0";
  const balls = Number(ballText);
  if (!Number.isInteger(completedOvers) || !Number.isInteger(balls) || balls > 5) return null;
  return {
    label: `${completedOvers}${match[2] === undefined ? "" : `.${match[2]}`}`,
    legalBalls: completedOvers * 6 + balls,
  };
}
