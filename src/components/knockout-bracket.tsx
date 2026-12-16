import type { CSSProperties } from "react";
import { TrophyIcon } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { PanelHeader } from "@/components/panel-header";
import { TeamLink } from "@/components/team-link";
import { layoutBracket, type BracketGame, type BracketSeat, type PlayoffBracket } from "@/lib/playoff-bracket";
import { cn } from "@/lib/utils";

// Fixed geometry keeps the connectors exact; wide brackets scroll sideways rather than squeeze.
const CARD_W = 232;
const CARD_H = 92;
const ROW_GAP = 20;
const COL_GAP = 48;
const SLOT = CARD_H + ROW_GAP;
const SEAT_TOP = 24 + 34 / 2; // header + half a seat row

const initials = (name: string) => name.split(/\s|&/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
const weeksLabel = (weeks: number[]) => (weeks.length ? `Wk ${weeks.join("–")}` : "");

type Ctx = { leagueId: string; username?: string; myRosterId?: number; currentWeek?: number };

function Seat({ seat, ctx }: { seat: BracketSeat; ctx: Ctx }) {
  const pending = seat.rosterId === null;
  const mine = seat.rosterId !== null && seat.rosterId === ctx.myRosterId;
  return (
    <div className={cn("flex h-[34px] items-center gap-2 px-2.5", seat.won === false && "opacity-50", mine && "bg-primary/10")}>
      <span className="w-4 shrink-0 text-center text-xs tabular-nums text-muted-foreground">{seat.seed ?? ""}</span>
      <Avatar className="size-5 shrink-0">
        {seat.avatar ? <AvatarImage alt="" src={`https://sleepercdn.com/avatars/thumbs/${seat.avatar}`} /> : null}
        <AvatarFallback className="text-[0.5625rem]">{pending ? "?" : initials(seat.name)}</AvatarFallback>
      </Avatar>
      {pending ? (
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{seat.from ?? "TBD"}</span>
      ) : (
        <TeamLink className={cn("min-w-0 flex-1 truncate text-xs", seat.won ? "font-semibold" : "font-medium")} leagueId={ctx.leagueId} rosterId={seat.rosterId} username={ctx.username}>{seat.name}</TeamLink>
      )}
      <span className={cn("shrink-0 text-xs tabular-nums", seat.won ? "font-semibold" : "text-muted-foreground")}>{seat.score?.toFixed(2) ?? "–"}</span>
      <span aria-hidden="true" className={cn("w-1.5 shrink-0 text-[0.5rem] text-primary", !seat.won && "invisible")}>◀</span>
    </div>
  );
}

function status(game: BracketGame, currentWeek?: number): string {
  if (game.played) return "Final";
  if (currentWeek !== undefined && game.weeks.includes(currentWeek)) return game.home.score !== null || game.away.score !== null ? "Live" : "This week";
  return weeksLabel(game.weeks);
}

function Game({ game, ctx, className, style }: { game: BracketGame; ctx: Ctx; className?: string; style?: CSSProperties }) {
  const state = status(game, ctx.currentWeek);
  const result = game.played ? `${[game.home, game.away].find((seat) => seat.won)?.name} won` : state;
  return (
    <li
      aria-label={`${game.label}: ${game.home.name} ${game.home.score ?? ""} vs ${game.away.name} ${game.away.score ?? ""}. ${result}`}
      className={cn("overflow-hidden rounded-lg bg-card ring-1 ring-border", className)}
      style={{ width: CARD_W, height: CARD_H, ...style }}
    >
      <div className="flex h-6 items-center justify-between border-b px-2.5 text-[0.6875rem] text-muted-foreground">
        <span className="truncate">{game.label}</span>
        <span className={cn("shrink-0 tabular-nums", state === "Live" && "font-medium text-positive")}>{state}</span>
      </div>
      <div className="divide-y">
        <Seat ctx={ctx} seat={game.home} />
        <Seat ctx={ctx} seat={game.away} />
      </div>
    </li>
  );
}

function Champion({ seat, ctx }: { seat: BracketSeat | null; ctx: Ctx }) {
  return (
    <div className="flex flex-col items-center gap-1.5 text-center" style={{ width: 120 }}>
      <TrophyIcon aria-hidden="true" className={cn("size-6", seat ? "text-amber-500" : "text-muted-foreground/50")} />
      {seat ? (
        <TeamLink className="max-w-full truncate text-xs font-semibold" leagueId={ctx.leagueId} rosterId={seat.rosterId} username={ctx.username}>{seat.name}</TeamLink>
      ) : (
        <span className="text-xs text-muted-foreground">Champion TBD</span>
      )}
    </div>
  );
}

/**
 * A printed-bracket view: a column per round, each game centred between the games that feed it
 * and joined to them by connectors. Placement games sit underneath. The connected team's road is
 * drawn in the primary colour.
 */
export function KnockoutBracket({ bracket, leagueId, username, myRosterId, currentWeek, className }: { bracket: PlayoffBracket; leagueId: string; username?: string; myRosterId?: number; currentWeek?: number; className?: string }) {
  const ctx: Ctx = { leagueId, username, myRosterId, currentWeek };
  const winners = bracket.kind === "winners";
  const layout = layoutBracket(bracket);
  const position = new Map(layout.columns.flatMap((column, index) => column.slots.map((slot) => [slot.game.id, { x: index * (CARD_W + COL_GAP), top: slot.y * SLOT, game: slot.game }] as const)));
  const treeWidth = layout.columns.length * (CARD_W + COL_GAP) - COL_GAP;
  const height = layout.rows * SLOT - ROW_GAP;
  const final = layout.columns.at(-1)?.slots[0];
  const showChampion = winners && final?.game.placement === 1;
  const width = treeWidth + (showChampion ? COL_GAP + 120 : 0);

  return (
    <Card className={className}>
      <PanelHeader
        title={winners ? "Playoff bracket" : "Consolation bracket"}
        description={winners ? "Seeded from the regular-season standings" : "Teams outside the playoff field playing for placement"}
        actions={!bracket.started ? <Badge variant="outline">Projection</Badge> : undefined}
      />
      <CardContent className="flex flex-col gap-5">
        <div aria-label={winners ? "Playoff bracket" : "Consolation bracket"} className="overflow-x-auto pb-1" role="region" tabIndex={0}>
          <div className="flex gap-12 pb-2" style={{ width }}>
            {layout.columns.map((column) => (
              <h3 className="type-label shrink-0 text-muted-foreground" key={column.round} style={{ width: CARD_W }}>
                {column.label} <span className="font-normal">· {weeksLabel(column.weeks)}</span>
              </h3>
            ))}
          </div>
          <div className="relative" style={{ width, height }}>
            <svg aria-hidden="true" className="absolute inset-0 overflow-visible" height={height} width={width}>
              {layout.edges.map((edge) => {
                const from = position.get(edge.from);
                const to = position.get(edge.to);
                if (!from || !to) return null;
                const seat = edge.side === "home" ? to.game.home : to.game.away;
                const mine = myRosterId !== undefined && seat.rosterId === myRosterId;
                const x1 = from.x + CARD_W;
                const y1 = from.top + CARD_H / 2;
                const x2 = to.x;
                const y2 = to.top + SEAT_TOP + (edge.side === "away" ? 34 : 0);
                const mid = x1 + COL_GAP / 2;
                return (
                  <path
                    className={mine ? "stroke-primary" : "stroke-border"}
                    d={`M${x1} ${y1} H${mid} V${y2} H${x2}`}
                    fill="none"
                    key={`${edge.from}-${edge.to}`}
                    strokeWidth={mine ? 2 : 1.5}
                  />
                );
              })}
              {showChampion && final ? (
                <path className="stroke-border" d={`M${treeWidth} ${final.y * SLOT + CARD_H / 2} H${treeWidth + COL_GAP}`} fill="none" strokeWidth={1.5} />
              ) : null}
            </svg>
            <ol className="contents">
              {[...position.values()].map(({ x, top, game }) => (
                <Game className="absolute" ctx={ctx} game={game} key={game.id} style={{ left: x, top }} />
              ))}
            </ol>
            {showChampion && final ? (
              <div className="absolute -translate-y-1/2" style={{ left: treeWidth + COL_GAP, top: final.y * SLOT + CARD_H / 2 }}>
                <Champion ctx={ctx} seat={bracket.champion} />
              </div>
            ) : null}
          </div>
        </div>
        {layout.placement.length ? (
          <div className="flex flex-col gap-3 border-t pt-4">
            <h3 className="type-label text-muted-foreground">Placement games</h3>
            <ol className="flex flex-wrap gap-3">
              {layout.placement.map((game) => <Game ctx={ctx} game={game} key={game.id} />)}
            </ol>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
