import type { Metadata } from "next";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { KnockoutBracket } from "@/components/knockout-bracket";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { PlayoffRace } from "@/components/playoff-race";
import { getPlayoffPicture } from "@/lib/playoff-odds";

export const metadata: Metadata = { title: "Playoffs" };

export default async function PlayoffsPage({ params, searchParams }: { params: Promise<{ leagueId: string }>; searchParams: Promise<{ username?: string | string[] }> }) {
  const [{ leagueId }, query] = await Promise.all([params, searchParams]);
  const username = typeof query.username === "string" ? query.username : undefined;
  const picture = await getPlayoffPicture(leagueId, username).catch(() => null);
  const myRosterId = picture?.myRosterId ?? picture?.rows.find((row) => row.isUser)?.rosterId;
  const brackets = [picture?.winnersBracket, picture?.losersBracket].filter((bracket) => !!bracket?.rounds.length);
  // The race only matters while the field is still being decided.
  const race = picture && picture.weeksRemaining > 0 ? <PlayoffRace leagueId={leagueId} picture={picture} username={username} /> : null;

  return (
    <PageContainer className="flex flex-col gap-5">
      <PageHeader title="Playoffs" description={picture ? `${picture.leagueName} · ${picture.season} bracket, scores and road to the title.` : "Bracket, scores and road to the title."} />
      {race}
      {brackets.length ? null : (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No bracket yet</EmptyTitle>
            <EmptyDescription>Sleeper publishes it once the league is set up.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {brackets.map((bracket) => bracket ? <KnockoutBracket bracket={bracket} currentWeek={picture?.currentWeek} key={bracket.kind} leagueId={leagueId} myRosterId={myRosterId} username={username} /> : null)}
    </PageContainer>
  );
}
