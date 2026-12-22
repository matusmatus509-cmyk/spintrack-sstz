import type { ActivityRecord } from '../types';
import type { GoalMetric, PlayerGoal } from '../types/hub';
import { currentMonth, recapLabel } from './recaps.ts';
import {
  addDaysIso,
  currentSeasonLabel,
  daysInclusive,
  localTodayIso,
  monthBounds,
  seasonBounds,
  summarizePeriod,
  type PlayedSingles,
} from './performance.ts';

export const GOAL_METRIC_LABELS: Record<
  GoalMetric,
  { label: string; unit: string; minTarget: number; maxTarget: number; defaultTarget: number }
> = {
  wins: { label: 'Výhry v dvojhrách', unit: 'výhier', minTarget: 1, maxTarget: 1000, defaultTarget: 20 },
  matches: { label: 'Odohrané dvojhry', unit: 'zápasov', minTarget: 1, maxTarget: 2000, defaultTarget: 30 },
  sstzWins: { label: 'Výhry v oficiálnych súťažiach SSTZ', unit: 'výhier SSTZ', minTarget: 1, maxTarget: 500, defaultTarget: 10 },
  trainings: { label: 'Absolvované tréningy', unit: 'tréningov', minTarget: 1, maxTarget: 500, defaultTarget: 10 },
  trainingMinutes: { label: 'Hodiny na tréningu', unit: 'hodín tréningu', minTarget: 1, maxTarget: 5000, defaultTarget: 20 },
  winRate: { label: 'Úspešnosť v dvojhrách', unit: '%', minTarget: 1, maxTarget: 100, defaultTarget: 60 },
  activeDays: { label: 'Aktívne dni pri stole', unit: 'dní', minTarget: 1, maxTarget: 366, defaultTarget: 12 },
};

export interface GoalWindow {
  from: string;
  to: string;
  label: string;
  daysTotal: number;
  rolling: boolean;
}

export function goalWindow(goal: Pick<PlayerGoal, 'period' | 'month' | 'season' | 'from' | 'to'>, now: Date = new Date()): GoalWindow {
  const today = localTodayIso(now);
  if (goal.period === 'month') {
    const ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(goal.month || '')
      ? goal.month!
      : currentMonth(now);
    const { from, to } = monthBounds(ym);
    return { from, to, label: recapLabel(ym), daysTotal: daysInclusive(from, to), rolling: false };
  }
  if (goal.period === 'season') {
    const label = goal.season && /^\d{4}/.test(goal.season) ? goal.season : currentSeasonLabel(now);
    const { from, to } = seasonBounds(label);
    return { from, to, label: `Sezóna ${label}`, daysTotal: daysInclusive(from, to), rolling: false };
  }
  if (goal.period === '30days') {
    const from = addDaysIso(today, -29);
    return { from, to: today, label: 'Posledných 30 dní (klzavé)', daysTotal: 30, rolling: true };
  }
  let from = goal.from && /^\d{4}-\d{2}-\d{2}$/.test(goal.from) ? goal.from : today;
  let to = goal.to && /^\d{4}-\d{2}-\d{2}$/.test(goal.to) ? goal.to : from;
  if (to < from) [from, to] = [to, from];
  const fmt = (iso: string) => iso.split('-').reverse().join('.');
  return {
    from,
    to,
    label: from === to ? fmt(from) : `${fmt(from)} – ${fmt(to)}`,
    daysTotal: daysInclusive(from, to),
    rolling: false,
  };
}

export interface GoalProgress {
  current: number; // for winRate: integer percentage; for trainingMinutes: integer hours (decimal when needed)
  exactCurrent: number;
  target: number;
  unit: string;
  metricLabel: string;
  percent: number; // 0..100 bar width
  from: string;
  to: string;
  periodLabel: string;
  daysLeft: number;
  expectedByNow: number | null;
  pace: 'completed' | 'ahead' | 'onTrack' | 'behind' | 'pastMiss' | 'upcoming' | 'rolling';
  sampleMatches?: number;
}

export function evaluateGoal(
  goal: PlayerGoal,
  playedSingles: PlayedSingles[],
  activities: ActivityRecord[],
  now: Date = new Date(),
): GoalProgress {
  const win = goalWindow(goal, now);
  const today = localTodayIso(now);
  const summary = summarizePeriod(
    playedSingles,
    activities,
    win.from,
    win.to,
    today,
  );
  const exactCurrent =
    goal.metric === 'wins'
      ? summary.wins
      : goal.metric === 'matches'
        ? summary.played
        : goal.metric === 'sstzWins'
          ? summary.sstzWins
          : goal.metric === 'trainings'
            ? summary.trainings
            : goal.metric === 'trainingMinutes'
              ? Math.round((summary.trainingMinutes / 60) * 10) / 10
              : goal.metric === 'winRate'
                ? summary.winRate ?? 0
                : summary.activeDays;

  const target = Math.max(1, Number(goal.target) || 1);
  const meta = GOAL_METRIC_LABELS[goal.metric] || GOAL_METRIC_LABELS.wins;
  const current = exactCurrent;
  const percent = Math.max(0, Math.min(100, Math.round((100 * exactCurrent) / target)));
  const completed = goal.metric === 'winRate' ? summary.played > 0 && exactCurrent >= target : exactCurrent >= target;
  const isPercentage = goal.metric === 'winRate';

  const daysLeft = today > win.to ? 0 : daysInclusive(today, win.to);
  const elapsedDays =
    today < win.from
      ? 0
      : win.rolling
        ? daysInclusive(win.from, today)
        : daysInclusive(win.from, today > win.to ? win.to : today);
  const expectedByNow =
    win.rolling || isPercentage || completed || today < win.from || today > win.to
      ? null
      : Math.round(((target * elapsedDays) / Math.max(1, win.daysTotal)) * 10) / 10;

  let pace: GoalProgress['pace'];
  if (completed) pace = 'completed';
  else if (win.rolling) pace = 'rolling';
  else if (today < win.from) pace = 'upcoming';
  else if (today > win.to) pace = 'pastMiss';
  else if (goal.metric === 'winRate') pace = expectedPaceSimple(exactCurrent, target);
  else if (expectedByNow !== null && exactCurrent >= expectedByNow * 1.1) pace = 'ahead';
  else if (expectedByNow !== null && exactCurrent >= expectedByNow * 0.85) pace = 'onTrack';
  else pace = 'behind';

  return {
    current,
    exactCurrent,
    target,
    unit: meta.unit,
    metricLabel: meta.label,
    percent,
    from: win.from,
    to: win.to,
    periodLabel: win.label,
    daysLeft,
    expectedByNow,
    pace,
    sampleMatches: isPercentage ? summary.played : undefined,
  };
}

function expectedPaceSimple(current: number, target: number): 'onTrack' | 'behind' {
  return current >= target * 0.85 ? 'onTrack' : 'behind';
}

export const GOAL_TEMPLATES: {
  title: string;
  metric: GoalMetric;
  target: number;
  period: PlayerGoal['period'];
}[] = [
  { title: '20 výhier za mesiac', metric: 'wins', target: 20, period: 'month' },
  { title: '10 tréningov za mesiac', metric: 'trainings', target: 10, period: 'month' },
  { title: '20 hodín tréningu za mesiac', metric: 'trainingMinutes', target: 20, period: 'month' },
  { title: '10 výhier na súťažiach SSTZ za mesiac', metric: 'sstzWins', target: 10, period: 'month' },
  { title: '60 % úspešnosť v sezóne', metric: 'winRate', target: 60, period: 'season' },
  { title: '12 aktívnych dní za mesiac', metric: 'activeDays', target: 12, period: 'month' },
];
