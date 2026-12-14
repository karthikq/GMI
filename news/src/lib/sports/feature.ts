export function sportsDataEnabled(): boolean {
  return process.env.SPORTS_DATA_ENABLED === "true";
}

export function sportsDataUnavailableResponse(): Response {
  return Response.json({ error: "Public sports data is temporarily disabled." }, { status: 404 });
}
