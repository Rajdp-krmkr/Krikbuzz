const BUCKETS = ["0-5", "6-10", "11+"];

export function isLegalDelivery(ball) {
  return ball.legal === true;
}

export function runsBucket(runs) {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

export function predictionPoints(predicted, actual) {
  if (predicted === actual) return 10;
  const predictedIndex = BUCKETS.indexOf(predicted);
  const actualIndex = BUCKETS.indexOf(actual);
  if (predictedIndex === -1 || actualIndex === -1) return 0;
  if (Math.abs(predictedIndex - actualIndex) === 1) return 3;
  return 0;
}

function formatOvers(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

function runRate(runs, legalBalls) {
  if (legalBalls === 0) return 0;
  return Math.round((runs / (legalBalls / 6)) * 100) / 100;
}

function batterStats(map, name) {
  if (!map.has(name)) {
    map.set(name, { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false });
  }
  return map.get(name);
}

function bowlerStats(map, name) {
  if (!map.has(name)) {
    map.set(name, { name, runs: 0, wickets: 0, legalBalls: 0 });
  }
  return map.get(name);
}

function emptyScorecard() {
  return {
    innings: 1,
    battingTeam: null,
    bowlingTeam: null,
    runs: 0,
    wickets: 0,
    overs: "0.0",
    legalBalls: 0,
    runRate: 0,
    striker: null,
    nonStriker: null,
    bowler: null,
    thisOver: [],
    batting: [],
    bowling: [],
    target: null,
    status: "not_started",
  };
}

function firstInningsTotal(balls, innings) {
  if (innings !== 2) return null;
  return balls
    .filter((ball) => ball.innings === 1)
    .reduce((total, ball) => total + (ball.runs ?? 0), 0);
}

function thisOverToken(ball) {
  if (!isLegalDelivery(ball)) {
    if (ball.extraType === "wide") return "Wd";
    if (ball.extraType === "no-ball") return "Nb";
    return "Ex";
  }
  if (ball.wicket) return "W";
  return String(ball.runs ?? 0);
}

export function computeScorecard(balls) {
  if (!balls.length) return emptyScorecard();

  const ordered = [...balls].sort((a, b) => a.seq - b.seq);
  const innings = ordered[ordered.length - 1].innings;
  const inningsBalls = ordered.filter((ball) => ball.innings === innings);

  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;
  let legalInCurrentOver = 0;
  const battingMap = new Map();
  const bowlingMap = new Map();
  let striker = null;
  let nonStriker = null;
  let bowler = null;

  for (const ball of inningsBalls) {
    const ballRuns = ball.runs ?? 0;
    const extras = ball.extras ?? 0;
    const batsmanRuns = ballRuns - extras;

    totalRuns += ballRuns;
    bowler = ball.bowler;
    const bowlerFigures = bowlerStats(bowlingMap, ball.bowler);
    bowlerFigures.runs += ballRuns;

    if (ball.batsman) {
      if (!striker) striker = ball.batsman;
      else if (!nonStriker && ball.batsman !== striker) nonStriker = ball.batsman;
    }

    if (isLegalDelivery(ball)) {
      legalBalls += 1;
      legalInCurrentOver += 1;

      const batter = batterStats(battingMap, ball.batsman);
      batter.balls += 1;
      if (batsmanRuns > 0) {
        batter.runs += batsmanRuns;
        if (batsmanRuns === 4) batter.fours += 1;
        if (batsmanRuns === 6) batter.sixes += 1;
      }

      bowlerFigures.legalBalls += 1;

      if (batsmanRuns % 2 === 1) {
        [striker, nonStriker] = [nonStriker, striker];
      }
    }

    if (ball.wicket) {
      wickets += 1;
      const batter = batterStats(battingMap, ball.batsman);
      batter.out = true;
      if (ball.batsman === striker) striker = null;
      else if (ball.batsman === nonStriker) nonStriker = null;
      if (isLegalDelivery(ball)) bowlerFigures.wickets += 1;
    }

    if (isLegalDelivery(ball) && legalInCurrentOver === 6) {
      legalInCurrentOver = 0;
      [striker, nonStriker] = [nonStriker, striker];
    }
  }

  const currentOver = inningsBalls[inningsBalls.length - 1].over;
  const thisOver = inningsBalls
    .filter((ball) => ball.over === currentOver)
    .map(thisOverToken);

  const batting = [...battingMap.values()].sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name));
  const bowling = [...bowlingMap.values()]
    .map((figures) => ({
      name: figures.name,
      overs: formatOvers(figures.legalBalls),
      runs: figures.runs,
      wickets: figures.wickets,
      legalBalls: figures.legalBalls,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const chaseTarget = firstInningsTotal(ordered, innings);

  return {
    innings,
    battingTeam: null,
    bowlingTeam: null,
    runs: totalRuns,
    wickets,
    overs: formatOvers(legalBalls),
    legalBalls,
    runRate: runRate(totalRuns, legalBalls),
    striker,
    nonStriker,
    bowler,
    thisOver,
    batting,
    bowling,
    target: chaseTarget === null ? null : chaseTarget + 1,
    status: "live",
  };
}