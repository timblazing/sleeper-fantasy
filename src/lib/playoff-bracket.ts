import type { PlayoffRow } from "@/lib/playoff-odds";
import type { SleeperBracketGame } from "@/lib/types";

/** One side of a bracket game, resolved to a team wherever Sleeper has named one. */
export type BracketSeat = {
  rosterId: number | null;
  name: string;
  manager: string;
  avatar: string | null;
  seed: number | null;
  /** Set once the game is decided; both seats carry it so the loser can be dimmed. */
  won: boolean | null;
  /** Where an unresolved seat comes from — "Winner of R1 G2" rather than an empty box. */
  from: string | null;
  /** Points scored across the game's weeks. Null until any are on the board. */
  score: number | null;
};

export type BracketGame = {
  id: number;
  round: number;
  /** The finish this game decides, when it is a placement game. `1` is the championship. */
  placement: number | null;
  label: string;
  home: BracketSeat;
  away: BracketSeat;
  played: boolean;
  /** NFL weeks the game is scored over: two for a two-week round. Empty when the start week is unknown. */
  weeks: number[];
  /** The earlier game whose winner takes each seat, null for a seeded seat or a bye. */
  feeds: { home: number | null; away: number | null };
};

export type BracketRound = { round: number; label: string; games: BracketGame[] };

export type PlayoffBracket = {
  kind: "winners" | "losers";
  rounds: BracketRound[];
  /** True once any game in the bracket has a winner — before that it is a projection. */
  started: boolean;
  /** The winner of the title game, once it is decided. */
  champion: BracketSeat | null;
};

export type BracketOptions = {
  playoffWeekStart?: number;
  /** Sleeper's `playoff_round_type`: 0 one week a round, 1 a two-week final, 2 two weeks every round. */
  roundType?: number;
  /** Points by week, then by roster. */
  points?: Map<number, Map<number, number>>;
};

const EMPTY_SEAT: BracketSeat = { rosterId: null, name: "TBD", manager: "", avatar: null, seed: null, won: null, from: null, score: null };

/** The NFL weeks a round is scored over. */
export function roundWeeks(round: number, totalRounds: number, playoffWeekStart: number, roundType = 0): number[] {
  if (roundType === 2) {
    const first = playoffWeekStart + 2 * (round - 1);
    return [first, first + 1];
  }
  const first = playoffWeekStart + round - 1;
  return roundType === 1 && round === totalRounds ? [first, first + 1] : [first];
}

/**
 * Round labels count backwards from the final, so a 6-team bracket reads
 * "Wild card / Semifinal / Final" rather than "Round 1/2/3".
 */
function roundLabel(round: number, totalRounds: number): string {
  const fromEnd = totalRounds - round;
  if (fromEnd === 0) return "Final";
  if (fromEnd === 1) return "Semifinal";
  if (fromEnd === 2) return "Quarterfinal";
  return `Round ${round}`;
}

/** Placement games are named by the finish they decide; the rest inherit the round name. */
function gameLabel(game: SleeperBracketGame, round: number, totalRounds: number, kind: "winners" | "losers"): string {
  if (game.p === undefined) return roundLabel(round, totalRounds);
  if (game.p === 1) return kind === "winners" ? "Championship" : "Consolation final";
  if (game.p === 3) return "3rd place";
  return `${game.p}th place`;
}

/**
 * `t1_from`/`t2_from` name the game a seat is fed by, so an undecided seat can still say where
 * its occupant will come from. Sleeper types these loosely, so the read is defensive.
 */
function seatSource(game: SleeperBracketGame, side: "t1" | "t2"): { w?: number; l?: number } | null {
  const from = (game as unknown as Record<string, unknown>)[`${side}_from`];
  return from && typeof from === "object" ? from as { w?: number; l?: number } : null;
}

function seatOrigin(game: SleeperBracketGame, side: "t1" | "t2"): string | null {
  const record = seatSource(game, side);
  if (typeof record?.w === "number") return `Winner of G${record.w}`;
  if (typeof record?.l === "number") return `Loser of G${record.l}`;
  return null;
}

/** Games that belong to the knockout tree: every non-placement game plus the title game. */
const inTree = (game: { p?: number; placement?: number | null }) => (game.p ?? game.placement ?? null) === null || (game.p ?? game.placement) === 1;

/**
 * The game whose winner takes a seat. Sleeper's `t*_from` says so once the bracket is set; a
 * finished bracket can omit it, so fall back to the tree game last round that this roster won.
 */
function seatFeed(game: SleeperBracketGame, side: "t1" | "t2", games: SleeperBracketGame[]): number | null {
  const source = seatSource(game, side);
  if (source) return typeof source.w === "number" ? source.w : null;
  const rosterId = game[side];
  if (rosterId === null) return null;
  return games.find((earlier) => earlier.r === game.r - 1 && inTree(earlier) && earlier.w === rosterId)?.m ?? null;
}

/**
 * Turn Sleeper's flat bracket array into rounds of resolved games.
 *
 * Sleeper reports a bracket for a season the moment the league is created, with the seats for
 * later rounds empty and — before the regular season ends — the early seats filled from the
 * *current* standings. That is why the bracket is labelled a projection until a game is decided.
 */
export function buildBracket(games: SleeperBracketGame[], rows: PlayoffRow[], kind: "winners" | "losers", options: BracketOptions = {}): PlayoffBracket | null {
  if (!games.length) return null;

  const byRoster = new Map(rows.map((row) => [row.rosterId, row]));
  // Seeds come from the same order the race table uses so the two views agree.
  const seedByRoster = new Map(rows.toSorted((a, b) => a.averageSeed - b.averageSeed).map((row, index) => [row.rosterId, index + 1]));
  const totalRounds = Math.max(...games.map((game) => game.r));

  const weeksOf = (round: number) => options.playoffWeekStart ? roundWeeks(round, totalRounds, options.playoffWeekStart, options.roundType) : [];
  const scoreOf = (rosterId: number, weeks: number[]): number | null => {
    const scored = weeks.map((week) => options.points?.get(week)?.get(rosterId)).filter((points) => points !== undefined);
    const total = scored.reduce((sum, points) => sum + points, 0);
    return scored.length && total > 0 ? Math.round(total * 100) / 100 : null;
  };

  const seat = (rosterId: number | null, game: SleeperBracketGame, side: "t1" | "t2"): BracketSeat => {
    if (rosterId === null) return { ...EMPTY_SEAT, from: seatOrigin(game, side) };
    const row = byRoster.get(rosterId);
    return {
      rosterId,
      name: row?.name ?? `Roster ${rosterId}`,
      manager: row?.manager ?? "",
      avatar: row?.avatar ?? null,
      seed: seedByRoster.get(rosterId) ?? null,
      won: game.w === null ? null : game.w === rosterId,
      from: null,
      score: scoreOf(rosterId, weeksOf(game.r)),
    };
  };

  const rounds: BracketRound[] = [];
  for (let round = 1; round <= totalRounds; round += 1) {
    const inRound = games.filter((game) => game.r === round).toSorted((a, b) => (a.p ?? 0) - (b.p ?? 0) || a.m - b.m);
    if (!inRound.length) continue;
    rounds.push({
      round,
      label: roundLabel(round, totalRounds),
      games: inRound.map((game) => ({
        id: game.m,
        round,
        placement: game.p ?? null,
        label: gameLabel(game, round, totalRounds, kind),
        home: seat(game.t1, game, "t1"),
        away: seat(game.t2, game, "t2"),
        played: game.w !== null,
        weeks: weeksOf(round),
        feeds: { home: seatFeed(game, "t1", games), away: seatFeed(game, "t2", games) },
      })),
    });
  }

  const final = rounds.at(-1)?.games.find((game) => game.placement === 1);
  const champion = final?.played ? [final.home, final.away].find((side) => side.won) ?? null : null;
  return { kind, rounds, started: games.some((game) => game.w !== null), champion };
}

export type BracketSlot = { game: BracketGame; /** Vertical position in card-heights, centred on its feeders. */ y: number };
export type BracketLayout = {
  columns: { round: number; label: string; weeks: number[]; slots: BracketSlot[] }[];
  /** Placement games (3rd, 5th…) sit below the tree rather than inside it. */
  placement: BracketGame[];
  /** Connector from a feeder game to the seat its winner takes. */
  edges: { from: number; to: number; side: "home" | "away" }[];
  /** Height of the tree in card slots. */
  rows: number;
};

/**
 * Place the knockout tree the way a printed bracket reads: first-round games stacked, every later
 * game centred between the games that feed it. A bye seat has no feeder, so its game centres on
 * the one feeder it has — which keeps a 6- or 12-team bracket as tight as an 8-team one.
 */
export function layoutBracket(bracket: PlayoffBracket): BracketLayout {
  const y = new Map<number, number>();
  const edges: BracketLayout["edges"] = [];
  const columns = bracket.rounds.map((round) => {
    const games = round.games.filter(inTree);
    const wanted = games.map((game, index) => {
      const feeders = (["home", "away"] as const).flatMap((side) => {
        const from = game.feeds[side];
        if (from === null || !y.has(from)) return [];
        edges.push({ from, to: game.id, side });
        return [y.get(from)!];
      });
      return { game, y: feeders.length ? feeders.reduce((sum, value) => sum + value, 0) / feeders.length : index };
    });
    // Keep a full slot between neighbours so cards never overlap.
    const slots = wanted.toSorted((a, b) => a.y - b.y).reduce<BracketSlot[]>((placed, slot) => {
      const previous = placed.at(-1);
      placed.push({ game: slot.game, y: previous ? Math.max(slot.y, previous.y + 1) : slot.y });
      return placed;
    }, []);
    for (const slot of slots) y.set(slot.game.id, slot.y);
    return { round: round.round, label: round.label, weeks: round.games[0]?.weeks ?? [], slots };
  }).filter((column) => column.slots.length);

  const placement = bracket.rounds.flatMap((round) => round.games.filter((game) => !inTree(game)));
  const rows = Math.max(1, ...[...y.values()].map((value) => value + 1));
  return { columns, placement, edges, rows };
}
