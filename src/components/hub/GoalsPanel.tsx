import React, { useMemo, useState } from 'react';
import { Plus, Target, Trash2, CalendarPlus, CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { GoalMetric, GoalPeriodType, PlayerGoal } from '../../types/hub';
import {
  GOAL_METRIC_LABELS,
  GOAL_TEMPLATES,
  evaluateGoal,
} from '../../utils/goals';
import { addDaysIso, collectPlayedSingles, localTodayIso } from '../../utils/performance';
import { currentMonth } from '../../utils/recaps';

export const GoalsPanel: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const {
    goals,
    addGoal,
    updateGoal,
    deleteGoal,
    activities,
    matches,
    ignoredMerges,
    planTrainingForGoal,
  } = useApp();
  const played = useMemo(
    () => collectPlayedSingles(activities, matches, ignoredMerges),
    [activities, matches, ignoredMerges],
  );
  const today = localTodayIso();

  const [formOpen, setFormOpen] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [metric, setMetric] = useState<GoalMetric>('wins');
  const [title, setTitle] = useState('20 výhier za mesiac');
  const [target, setTarget] = useState(20);
  const [period, setPeriod] = useState<GoalPeriodType>('month');
  const [month, setMonth] = useState(() => goals.find((g) => g.period === 'month')?.month || today.slice(0, 7));
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(() => addDaysIso(today, 29));
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  // Per-goal inline planner state
  const [plannerFor, setPlannerFor] = useState<string | null>(null);
  const [planDate, setPlanDate] = useState(today);
  const [planTime, setPlanTime] = useState('18:00');
  const [planDuration, setPlanDuration] = useState(60);
  const [planFeedback, setPlanFeedback] = useState<string>('');

  const applyTemplate = (t: (typeof GOAL_TEMPLATES)[number]) => {
    setEditingGoalId(null);
    setMetric(t.metric);
    setTitle(t.title);
    setTarget(t.target);
    setPeriod(t.period);
    setFormOpen(true);
  };

  const startEditGoal = (goal: PlayerGoal) => {
    setEditingGoalId(goal.id);
    setTitle(goal.title);
    setMetric(goal.metric);
    setTarget(goal.target);
    setPeriod(goal.period);
    setMonth(goal.month || today.slice(0, 7));
    setFrom(goal.from || today);
    setTo(goal.to || addDaysIso(today, 29));
    setFormOpen(true);
  };

  const onMetricChange = (next: GoalMetric) => {
    setMetric(next);
    const meta = GOAL_METRIC_LABELS[next];
    setTarget(meta.defaultTarget);
  };

  const submitGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const safeTarget = Math.max(
      GOAL_METRIC_LABELS[metric].minTarget,
      Math.min(GOAL_METRIC_LABELS[metric].maxTarget, Math.round(Number(target) || 1)),
    );
    const cleanTitle = title.trim() || GOAL_METRIC_LABELS[metric].label;
    const payload = {
      title: cleanTitle,
      metric,
      target: safeTarget,
      period,
      month: period === 'month' ? month || currentMonth() : undefined,
      from: period === 'custom' ? from : undefined,
      to: period === 'custom' ? to : undefined,
    };
    if (editingGoalId) {
      updateGoal(editingGoalId, payload);
      setEditingGoalId(null);
    } else {
      addGoal(payload);
    }
    setFormOpen(false);
  };

  const openPlanner = (goal: PlayerGoal) => {
    const p = evaluateGoal(goal, played, activities);
    const suggested = p.to >= today ? (today > p.from ? addDaysIso(today, 1) : p.from) : today;
    const safeDate = suggested > p.to ? today : suggested;
    setPlanDate(safeDate >= p.from && safeDate <= p.to ? safeDate : today);
    setPlanTime('18:00');
    setPlanDuration(60);
    setPlannerFor(plannerFor === goal.id ? null : goal.id);
    setPlanFeedback('');
  };

  const sortedGoals = useMemo(() => {
    return goals
      .map((goal) => ({ goal, progress: evaluateGoal(goal, played, activities) }))
      .sort((a, b) => {
        const activeA = a.progress.to >= today ? 0 : 1;
        const activeB = b.progress.to >= today ? 0 : 1;
        return activeA - activeB || b.progress.percent - a.progress.percent;
      });
  }, [goals, played, activities, today]);

  return (
    <div className="hub-stack">
      {!compact && (
        <section className="glass-panel hub-card">
          <div className="hub-section-head">
            <div>
              <span className="eyebrow">MOTIVÁCIA A SÚSTREDENIE</span>
              <h2><Target size={21} /> Ciele hráča</h2>
            </div>
            <button type="button" className="btn-primary hub-btn-small" onClick={() => {
              if (!formOpen || editingGoalId) {
                setEditingGoalId(null);
                setMetric('wins');
                setTitle('20 výhier za mesiac');
                setTarget(20);
                setPeriod('month');
                setFormOpen(true);
              } else {
                setFormOpen(false);
              }
            }}>
              {formOpen ? <ChevronUp size={16} /> : <Plus size={16} />} {formOpen ? 'Skryť formulár' : 'Nový cieľ'}
            </button>
          </div>
          <p className="hub-muted-text">
            Postup sa počíta automaticky z tvojich skutočne odohraných zápasov a absolvovaných tréningov z denníka.
            Plánované zápasy ani budúce tréningy sa do výsledkov nepripočítavajú, kým ich neoznačíš ako absolvované.
          </p>
          <div className="hub-chip-row">
            {GOAL_TEMPLATES.map((t) => (
              <button key={t.title} type="button" className="hub-chip" onClick={() => applyTemplate(t)}>
                <Plus size={13} /> {t.title}
              </button>
            ))}
          </div>

          {formOpen && (
            <form className="hub-form-grid hub-top-gap" onSubmit={submitGoal}>
              <label className="hub-span-2">
                Názov cieľa
                <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={90} required />
              </label>
              <label>
                Sledovaná metrika
                <select value={metric} onChange={(e) => onMetricChange(e.target.value as GoalMetric)}>
                  {(Object.keys(GOAL_METRIC_LABELS) as GoalMetric[]).map((key) => (
                    <option key={key} value={key}>{GOAL_METRIC_LABELS[key].label}</option>
                  ))}
                </select>
              </label>
              <label>
                Cieľová hodnota ({GOAL_METRIC_LABELS[metric].unit})
                <input
                  type="number"
                  min={GOAL_METRIC_LABELS[metric].minTarget}
                  max={GOAL_METRIC_LABELS[metric].maxTarget}
                  value={target}
                  onChange={(e) => setTarget(Number(e.target.value))}
                  required
                />
              </label>
              <label>
                Obdobie
                <select value={period} onChange={(e) => setPeriod(e.target.value as GoalPeriodType)}>
                  <option value="month">Konkrétny mesiac</option>
                  <option value="30days">Klzavých posledných 30 dní</option>
                  <option value="season">Táto sezóna SSTZ (júl–jún)</option>
                  <option value="custom">Vlastné od – do</option>
                </select>
              </label>
              {period === 'month' && (
                <label>
                  Mesiac
                  <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} required />
                </label>
              )}
              {period === 'custom' && (
                <>
                  <label>
                    Od dátumu
                    <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required />
                  </label>
                  <label>
                    Do dátumu
                    <input type="date" value={to} onChange={(e) => setTo(e.target.value)} required />
                  </label>
                </>
              )}
              <div className="hub-span-2 hub-row-end">
                <button type="submit" className="btn-primary"><Target size={16} /> {editingGoalId ? 'Uložiť zmeny cieľa' : 'Uložiť cieľ'}</button>
              </div>
            </form>
          )}
        </section>
      )}

      {sortedGoals.length === 0 ? (
        <section className="glass-panel hub-empty">
          <Target size={34} />
          <h3>Zatiaľ nemáš nastavený žiadny cieľ</h3>
          <p className="hub-muted-text">Začni s obľúbeným cieľom „20 výhier za mesiac“ a sleduj postup automaticky.</p>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              addGoal({
                title: '20 výhier za mesiac',
                metric: 'wins',
                target: 20,
                period: 'month',
                month: today.slice(0, 7),
              });
            }}
          >
            <Plus size={16} /> Vytvoriť cieľ „20 výhier za mesiac“
          </button>
        </section>
      ) : (
        sortedGoals.map(({ goal, progress }) => {
          const paceLabel: Record<string, { text: string; cls: string }> = {
            completed: { text: 'Splnené 🎉', cls: 'is-good' },
            ahead: { text: 'Pred tempom', cls: 'is-good' },
            onTrack: { text: 'Podľa tempa', cls: 'is-ok' },
            behind: { text: 'Za plánom', cls: 'is-warn' },
            pastMiss: { text: 'Obdobie skončilo', cls: 'is-muted' },
            upcoming: { text: 'Začína neskôr', cls: 'is-muted' },
            rolling: { text: 'Klzavé 30 dní', cls: 'is-ok' },
          };
          const badge = paceLabel[progress.pace] || paceLabel.onTrack;
          return (
            <section key={goal.id} className="glass-panel hub-card hub-goal-card">
              <div className="hub-goal-header">
                <div>
                  <strong className="hub-goal-title">{goal.title}</strong>
                  <small className="hub-muted-text">
                    {progress.metricLabel} · {progress.periodLabel}
                    {progress.sampleMatches != null ? ` (${progress.sampleMatches} odohraných zápasov)` : ''}
                  </small>
                </div>
                <span className={`hub-badge ${badge.cls}`}>{badge.text}</span>
              </div>

              <div className="hub-goal-numbers">
                <div>
                  <b>
                    {goal.metric === 'trainingMinutes' ? progress.exactCurrent : Math.round(progress.exactCurrent)}
                  </b>
                  <span className="hub-muted-text"> / {progress.target} {progress.unit}</span>
                </div>
                <strong className="hub-pct">{progress.percent} %</strong>
              </div>
              <div className="hub-progress-track" role="progressbar" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100} aria-label={goal.title}>
                <div className="hub-progress-fill" style={{ width: `${progress.percent}%` }} />
              </div>

              <p className="hub-muted-text hub-small-note">
                {progress.pace === 'completed'
                  ? 'Gratulujeme, tento cieľ máš splnený!'
                  : progress.pace === 'pastMiss'
                    ? 'Toto obdobie už skončilo — na rovnaké obdobie môžeš založiť nový cieľ.'
                    : progress.expectedByNow != null
                      ? `Pre rovnomerné tempo by si mal mať dnes asi ${progress.expectedByNow} z ${progress.target}. Do konca obdobia ostáva ${progress.daysLeft} dní.`
                      : progress.pace === 'upcoming'
                        ? `Cieľ sa sleduje od ${progress.from.split('-').reverse().join('.')}.`
                        : `Prehľad za ${progress.from.split('-').reverse().join('.')} – ${progress.to.split('-').reverse().join('.')}.`}
              </p>

              <div className="hub-actions-row">
                <button type="button" className="btn-primary hub-btn-small" onClick={() => openPlanner(goal)}>
                  <CalendarPlus size={15} /> Naplánovať tréning
                </button>
                <button type="button" className="btn-secondary hub-btn-small" onClick={() => startEditGoal(goal)}>
                  Upraviť
                </button>
                {confirmDelete === goal.id ? (
                  <>
                    <button type="button" className="btn-secondary hub-btn-small" onClick={() => { deleteGoal(goal.id); setConfirmDelete(null); }}>
                      Potvrdiť zmazanie
                    </button>
                    <button type="button" className="btn-secondary hub-btn-small" onClick={() => setConfirmDelete(null)}>Späť</button>
                  </>
                ) : (
                  <button type="button" className="btn-secondary hub-btn-small" onClick={() => setConfirmDelete(goal.id)} aria-label={`Vymazať cieľ ${goal.title}`}>
                    <Trash2 size={14} /> Vymazať
                  </button>
                )}
              </div>

              {plannerFor === goal.id && (
                <form
                  className="hub-planner-box"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const activityId = planTrainingForGoal(planDate, planTime, planDuration, `Naviazane na cieľ: ${goal.title}`);
                    void activityId;
                    setPlannerFor(null);
                    setPlanFeedback(`Tréning je naplánovaný na ${planDate.split('-').reverse().join('.')} o ${planTime}. Nájdeš ho v denníku aj medzi pripomienkami.`);
                  }}
                >
                  <strong><CalendarPlus size={15} /> Kedy si doplníš tréning k tomuto cieľu?</strong>
                  <div className="hub-form-grid">
                    <label>
                      Dátum
                      <input type="date" value={planDate} onChange={(e) => setPlanDate(e.target.value)} required />
                    </label>
                    <label>
                      Čas začiatku
                      <input type="time" value={planTime} onChange={(e) => setPlanTime(e.target.value)} required />
                    </label>
                    <label>
                      Trvanie (min)
                      <input type="number" min={15} max={360} step={15} value={planDuration} onChange={(e) => setPlanDuration(Number(e.target.value))} required />
                    </label>
                  </div>
                  <div className="hub-actions-row">
                    <button type="submit" className="btn-primary hub-btn-small">Pridať do plánu</button>
                    <button type="button" className="btn-secondary hub-btn-small" onClick={() => setPlannerFor(null)}>Zrušiť</button>
                  </div>
                </form>
              )}
            </section>
          );
        })
      )}

      {planFeedback && (
        <div className="hub-success-box" role="status">
          <CheckCircle2 size={18} /> <span>{planFeedback}</span>
        </div>
      )}
      <p className="hub-muted-text hub-footnote">
        Prepojenie: naplánovaný tréning sa ukladá ako plánovaná aktivita v denníku, dostáva svoju pripomienku v sekcii Pripomienky a do cieľov, štatistík ani PDF sa započíta až po potvrdení „Absolvované“.
      </p>
    </div>
  );
};
