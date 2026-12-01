// Shared editor's-picks constants — kept free of database imports so the
// admin client bundle can use them too.

export const EDITORS_PICKS_LIMIT = 12;

export type EditorsPicksConfig = { enabled: boolean; slugs: string[] };
