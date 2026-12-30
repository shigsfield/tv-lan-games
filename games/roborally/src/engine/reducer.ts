import {
  ALL_DIRECTIVE_IDS,
  BOT_NAME_POOL,
  DIRECTIVE_DEFS,
  EMERGENCY_REPAIR_COST,
  EMERGENCY_REPAIR_HEAL,
  FLAG_SCORE_TABLE,
  MAX_ENERGY,
  MAX_HAND_SIZE,
  MAX_SEATS,
  MIN_PLAYERS,
  REGISTER_COUNT,
  TOTAL_FLAGS,
  createBaseDeck,
  getCourse,
  getStartingEnergyByOrderIndex,
} from '../shared/constants';
import type {
  ActionLogEntry,
  AuthoritativeGameState,
  BotPersona,
  ClientGameView,
  Coord,
  DirectiveId,
  EngineResult,
  GameAction,
  HostGameView,
  NetworkView,
  PersonalCueEvent,
  PlayerState,
  PresentationEvent,
  ProgramCard,
  PublicPlayerView,
  RegisterStepSnapshot,
  RevealedCardSummary,
  RobotStepPose,
  ScoreBreakdown,
} from '../shared/types';
import {
  manhattan,
  moveRobotOneStep,
  oppositeDir,
  rotateDir,
  stepCheckpointsAndRepairs,
  stepConveyors,
  stepGears,
  stepLasers,
} from './board';
import { createCryptoSeed, shuffleWithRng } from './prng';

function createEmptyPlayer(seatIndex: number): PlayerState {
  return {
    seatIndex,
    occupied: false,
    isBot: false,
    botPersona: 'racer',
    displayName: '',
    connected: false,
    x: 0,
    y: 0,
    facing: 'N',
    archivePos: { x: 0, y: 0 },
    checkpointIndex: 0,
    damage: 0,
    energy: 0,
    rebootedThisRound: false,
    rebootCount: 0,
    laserHitCount: 0,
    pushCount: 0,
    repairCount: 0,
    directiveChoices: [],
    secretDirective: null,
    hand: [],
    program: [],
    submittedProgram: false,
    scoreHistory: [],
  };
}

export function createInitialState(seed?: number): AuthoritativeGameState {
  const initialSeed = seed ?? createCryptoSeed();
  return {
    phase: 'LOBBY',
    round: 0,
    config: {
      courseId: 'standard',
      maxRounds: 8,
      turnTimerSeconds: 60,
    },
    seed: initialSeed,
    rngState: initialSeed,
    demoStep: 0,
    eventSeq: 0,
    players: Array.from({ length: MAX_SEATS }, (_, i) => createEmptyPlayer(i)),
    turnOrder: [],
    deck: [],
    winnerByFullClear: null,
    rankings: [],
    lastHighlights: [],
    history: [],
    turnDeadlineMs: null,
  };
}

function cloneState(state: AuthoritativeGameState): AuthoritativeGameState {
  return {
    ...state,
    config: { ...state.config },
    players: state.players.map((p) => ({
      ...p,
      archivePos: { ...p.archivePos },
      directiveChoices: [...p.directiveChoices],
      hand: p.hand.map((c) => ({ ...c })),
      program: p.program.map((c) => ({ ...c })),
      scoreHistory: [...p.scoreHistory],
    })),
    turnOrder: [...state.turnOrder],
    deck: state.deck.map((c) => ({ ...c })),
    rankings: state.rankings.map((r) => ({ ...r, scoreHistory: [...r.scoreHistory] })),
    lastHighlights: state.lastHighlights.map((h) => ({ ...h })),
    history: state.history.map((h) => ({ ...h })),
  };
}

function nextEventId(state: AuthoritativeGameState, prefix: string): string {
  state.eventSeq += 1;
  return `${prefix}-${state.eventSeq}`;
}

function pushLog(
  state: AuthoritativeGameState,
  icon: ActionLogEntry['icon'],
  text: string,
  seatIndex: number | null
): void {
  state.history.push({
    id: nextEventId(state, 'log'),
    round: state.round,
    icon,
    text,
    seatIndex,
  });
  if (state.history.length > 24) {
    state.history.splice(0, state.history.length - 24);
  }
}

function snapshotPoses(players: PlayerState[], turnOrder: number[]): RobotStepPose[] {
  return turnOrder.map((seat) => {
    const p = players[seat]!;
    return {
      seatIndex: p.seatIndex,
      x: p.x,
      y: p.y,
      facing: p.facing,
      damage: p.damage,
      energy: p.energy,
      checkpointIndex: p.checkpointIndex,
      rebootedThisRound: p.rebootedThisRound,
    };
  });
}

export function isDirectiveAchieved(p: PlayerState): boolean {
  switch (p.secretDirective) {
    case 'NO_REBOOT':
      return p.rebootCount === 0;
    case 'ENERGY_HOARD':
      return p.energy >= 5;
    case 'LASER_SNIPER':
      return p.laserHitCount >= 2;
    case 'FAST_CHECK':
      return p.checkpointIndex >= 2;
    case 'PUSH_MASTER':
      return p.pushCount >= 2;
    case 'REPAIR_MASTER':
      return p.repairCount >= 3;
    default:
      return false;
  }
}

export function computePlayerScore(p: PlayerState): {
  flagPoints: number;
  directiveAchieved: boolean;
  directivePoints: number;
  energyPoints: number;
  tacticalPoints: number;
  rebootPenalty: number;
  totalScore: number;
} {
  const flagPoints = FLAG_SCORE_TABLE[Math.min(TOTAL_FLAGS, p.checkpointIndex)] ?? 0;
  const directiveAchieved = isDirectiveAchieved(p);
  const directivePoints = directiveAchieved && p.secretDirective ? DIRECTIVE_DEFS[p.secretDirective].bonus : 0;
  const energyPoints = p.energy * 2;
  const tacticalPoints = p.laserHitCount * 2 + p.pushCount;
  const rebootPenalty = -4 * p.rebootCount;
  const totalScore = flagPoints + directivePoints + energyPoints + tacticalPoints + rebootPenalty;
  return {
    flagPoints,
    directiveAchieved,
    directivePoints,
    energyPoints,
    tacticalPoints,
    rebootPenalty,
    totalScore,
  };
}

export function computeRankings(state: AuthoritativeGameState): ScoreBreakdown[] {
  const orderIdx = new Map<number, number>();
  state.turnOrder.forEach((s, i) => orderIdx.set(s, i));

  const items: ScoreBreakdown[] = state.turnOrder.map((seat) => {
    const p = state.players[seat]!;
    const sc = computePlayerScore(p);
    const dirDef = p.secretDirective ? DIRECTIVE_DEFS[p.secretDirective] : null;
    return {
      seatIndex: p.seatIndex,
      displayName: p.displayName,
      isBot: p.isBot,
      rank: 1,
      fullClear: p.checkpointIndex >= TOTAL_FLAGS,
      checkpointIndex: p.checkpointIndex,
      rebootCount: p.rebootCount,
      energy: p.energy,
      flagPoints: sc.flagPoints,
      directivePoints: sc.directivePoints,
      directiveName: dirDef ? dirDef.name : '未選択',
      directiveAchieved: sc.directiveAchieved,
      energyPoints: sc.energyPoints,
      tacticalPoints: sc.tacticalPoints,
      rebootPenalty: sc.rebootPenalty,
      totalScore: sc.totalScore,
      tieBreakReason: null,
      scoreHistory: [...p.scoreHistory],
    };
  });

  items.sort((a, b) => {
    if (a.fullClear !== b.fullClear) return a.fullClear ? -1 : 1;
    if (a.totalScore !== b.totalScore) return b.totalScore - a.totalScore;
    if (a.checkpointIndex !== b.checkpointIndex) return b.checkpointIndex - a.checkpointIndex;
    if (a.rebootCount !== b.rebootCount) return a.rebootCount - b.rebootCount;
    if (a.energy !== b.energy) return b.energy - a.energy;
    return (orderIdx.get(a.seatIndex) ?? 0) - (orderIdx.get(b.seatIndex) ?? 0);
  });

  items.forEach((item, idx) => {
    item.rank = idx + 1;
    if (idx > 0) {
      const prev = items[idx - 1]!;
      if (prev.fullClear === item.fullClear && prev.totalScore === item.totalScore) {
        if (prev.checkpointIndex !== item.checkpointIndex) {
          prev.tieBreakReason = `到達旗数で上位（${prev.checkpointIndex}旗 vs ${item.checkpointIndex}旗）`;
        } else if (prev.rebootCount !== item.rebootCount) {
          prev.tieBreakReason = `リブート回数で上位（${prev.rebootCount}回 vs ${item.rebootCount}回）`;
        } else if (prev.energy !== item.energy) {
          prev.tieBreakReason = `残存エネルギーで上位（${prev.energy}E vs ${item.energy}E）`;
        } else {
          prev.tieBreakReason = '優先アンテナ順で上位';
        }
      }
    }
  });

  return items;
}

function dealHandsForRound(state: AuthoritativeGameState): void {
  const freshDeck = shuffleWithRng(createBaseDeck(), state.rngState);
  state.deck = freshDeck.result;
  state.rngState = freshDeck.nextState;

  for (const seat of state.turnOrder) {
    const p = state.players[seat]!;
    const handSize = Math.max(REGISTER_COUNT, Math.min(MAX_HAND_SIZE, MAX_HAND_SIZE - p.damage));
    p.hand = state.deck.splice(0, handSize);
    p.program = [];
    p.submittedProgram = false;
    p.rebootedThisRound = false;
  }
}

function beginMatchRoll(
  state: AuthoritativeGameState,
  events: PresentationEvent[]
): void {
  const occupiedSeats = state.players.filter((p) => p.occupied).map((p) => p.seatIndex);
  const shuffled = shuffleWithRng(occupiedSeats, state.rngState);
  state.turnOrder = shuffled.result;
  state.rngState = shuffled.nextState;
  state.round = 1;
  state.winnerByFullClear = null;
  state.rankings = [];
  state.lastHighlights = [];
  state.history = [];
  state.deck = [];
  state.turnDeadlineMs = null;

  const course = getCourse(state.config.courseId);

  state.turnOrder.forEach((seat, idx) => {
    const p = state.players[seat]!;
    const dock = course.startDocks[idx] ?? course.startDocks[0]!;
    p.x = dock.x;
    p.y = dock.y;
    p.facing = 'N';
    p.archivePos = { x: dock.x, y: dock.y };
    p.checkpointIndex = 0;
    p.damage = 0;
    p.energy = getStartingEnergyByOrderIndex(idx);
    p.rebootedThisRound = false;
    p.rebootCount = 0;
    p.laserHitCount = 0;
    p.pushCount = 0;
    p.repairCount = 0;
    p.hand = [];
    p.program = [];
    p.submittedProgram = false;
    p.secretDirective = null;
    p.scoreHistory = [];

    const dirShuffle = shuffleWithRng(ALL_DIRECTIVE_IDS, state.rngState);
    state.rngState = dirShuffle.nextState;
    p.directiveChoices = dirShuffle.result.slice(0, 3);
  });

  state.phase = 'TURN_ORDER_ROLL';
  pushLog(state, 'system', 'スタート位置と優先アンテナ順を抽選しました', null);

  events.push({
    id: nextEventId(state, 'roll'),
    kind: 'TURN_ORDER_ROLL',
    durationMs: 2400,
    title: 'スタート順＆ドック抽選',
    subtitle: '手番順・開始エネルギー（後手補正あり）を決定中…',
    turnOrderSnapshot: [...state.turnOrder],
  });
}

function resolveAllRegisters(
  state: AuthoritativeGameState,
  events: PresentationEvent[],
  cues: Array<{ seatIndex: number; cue: PersonalCueEvent }>
): void {
  const course = getCourse(state.config.courseId);
  const allRobots = state.turnOrder.map((s) => state.players[s]!);
  const orderRank = new Map<number, number>();
  state.turnOrder.forEach((s, i) => orderRank.set(s, i));

  for (let regIndex = 0; regIndex < REGISTER_COUNT; regIndex++) {
    const beforeRobots = snapshotPoses(state.players, state.turnOrder);
    const revealedCards: RevealedCardSummary[] = [];
    const highlights: Coord[] = [];
    const narrationLines: string[] = [];
    const rebootedInReg = new Set<number>();

    const entries = state.turnOrder.map((seat) => {
      const p = state.players[seat]!;
      const card = p.program[regIndex]!;
      return { player: p, card };
    });

    // Sort by priority desc, then distance to antenna asc, then turnOrder index
    entries.sort((a, b) => {
      if (a.card.priority !== b.card.priority) return b.card.priority - a.card.priority;
      const da = manhattan(a.player, course.antenna);
      const db = manhattan(b.player, course.antenna);
      if (da !== db) return da - db;
      return (orderRank.get(a.player.seatIndex) ?? 0) - (orderRank.get(b.player.seatIndex) ?? 0);
    });

    // Sub-step A: Execute programmed cards
    for (const { player, card } of entries) {
      if (player.rebootedThisRound) {
        revealedCards.push({ seatIndex: player.seatIndex, card, skippedByReboot: true });
        continue;
      }
      revealedCards.push({ seatIndex: player.seatIndex, card, skippedByReboot: false });

      let pushedNames: string[] = [];
      let rebootedNames: string[] = [];
      const steps =
        card.kind === 'MOVE_1' ? 1 : card.kind === 'MOVE_2' ? 2 : card.kind === 'MOVE_3' ? 3 : 0;

      if (steps > 0) {
        for (let s = 0; s < steps && !player.rebootedThisRound; s++) {
          const mv = moveRobotOneStep(course, player, player.facing, allRobots);
          highlights.push(...mv.highlights);
          for (const ps of mv.pushedSeats) {
            const name = state.players[ps]?.displayName ?? '';
            if (name && !pushedNames.includes(name)) pushedNames.push(name);
          }
          for (const rs of mv.rebootedSeats) {
            rebootedInReg.add(rs);
            const name = state.players[rs]?.displayName ?? '';
            if (name && !rebootedNames.includes(name)) rebootedNames.push(name);
          }
          if (!mv.moved) break;
        }
        if (pushedNames.length > 0) {
          const line = `${player.displayName}が${card.label}で${pushedNames.join('・')}を押した`;
          narrationLines.push(line);
          pushLog(state, 'push', line, player.seatIndex);
        } else {
          narrationLines.push(`${player.displayName}: ${card.label}`);
        }
        if (rebootedNames.length > 0) {
          const rLine = `${rebootedNames.join('・')}が落下して再起動（リブート）`;
          narrationLines.push(rLine);
          pushLog(state, 'reboot', rLine, null);
        }
      } else if (card.kind === 'BACK_1') {
        const mv = moveRobotOneStep(course, player, oppositeDir(player.facing), allRobots);
        highlights.push(...mv.highlights);
        for (const rs of mv.rebootedSeats) {
          rebootedInReg.add(rs);
          const name = state.players[rs]?.displayName ?? '';
          if (name) {
            const rLine = `${name}が後退で落下して再起動`;
            narrationLines.push(rLine);
            pushLog(state, 'reboot', rLine, rs);
          }
        }
        narrationLines.push(`${player.displayName}: 後退 1`);
      } else if (card.kind === 'TURN_RIGHT') {
        player.facing = rotateDir(player.facing, 1);
      } else if (card.kind === 'TURN_LEFT') {
        player.facing = rotateDir(player.facing, -1);
      } else if (card.kind === 'U_TURN') {
        player.facing = rotateDir(player.facing, 2);
      } else if (card.kind === 'CHARGE_REPAIR') {
        player.damage = Math.max(0, player.damage - 1);
        player.energy = Math.min(MAX_ENERGY, player.energy + 1);
        player.repairCount += 1;
        highlights.push({ x: player.x, y: player.y });
        const line = `${player.displayName}が充電リペア（損傷-1 / E+1）`;
        narrationLines.push(line);
        pushLog(state, 'repair', line, player.seatIndex);
      }
    }

    // Sub-step B: Express conveyors, then all conveyors
    const convFast = stepConveyors(course, allRobots, true);
    const convAll = stepConveyors(course, allRobots, false);
    highlights.push(...convFast.highlights, ...convAll.highlights);
    for (const rs of [...convFast.rebootedSeats, ...convAll.rebootedSeats]) {
      rebootedInReg.add(rs);
      const name = state.players[rs]?.displayName ?? '';
      if (name) {
        const line = `${name}がコンベアで落下し再起動`;
        narrationLines.push(line);
        pushLog(state, 'reboot', line, rs);
      }
    }
    if (convFast.movedSeats.length > 0 || convAll.movedSeats.length > 0) {
      const movedCount = new Set([...convFast.movedSeats, ...convAll.movedSeats]).size;
      narrationLines.push(`コンベアで${movedCount}機が運ばれた`);
    }

    // Sub-step C: Gears
    const rotated = stepGears(course, allRobots);
    if (rotated.length > 0) {
      narrationLines.push(`回転ギアで${rotated.length}機が旋回`);
    }

    // Sub-step D: Wall & Robot lasers
    const laserRes = stepLasers(course, allRobots);
    highlights.push(...laserRes.highlights);
    const robotHits = laserRes.beams.filter((b) => b.hitSeat !== null);
    if (robotHits.length > 0) {
      const hitNames = Array.from(
        new Set(robotHits.map((b) => state.players[b.hitSeat!]?.displayName ?? '').filter(Boolean))
      );
      const hasBounty = robotHits.some((b) => b.leaderBounty);
      const line = `レーザー命中: ${hitNames.join('・')}${hasBounty ? '（先頭ボーナス+1E）' : ''}`;
      narrationLines.push(line);
      pushLog(state, 'laser', line, null);
    }
    for (const rs of laserRes.rebootedSeats) {
      rebootedInReg.add(rs);
      const name = state.players[rs]?.displayName ?? '';
      if (name) {
        const line = `${name}が損傷5で緊急再起動`;
        narrationLines.push(line);
        pushLog(state, 'reboot', line, rs);
      }
    }

    // Sub-step E: Checkpoints & Repair pads
    const cpRes = stepCheckpointsAndRepairs(course, allRobots);
    highlights.push(...cpRes.highlights);
    for (const seat of cpRes.capturedSeats) {
      const p = state.players[seat]!;
      const line = `${p.displayName}が第${p.checkpointIndex}旗に到達！（+1E）`;
      narrationLines.push(line);
      pushLog(state, 'flag', line, seat);
      if (!p.isBot) {
        cues.push({
          seatIndex: seat,
          cue: {
            id: nextEventId(state, 'cue'),
            kind: 'reward',
            message: `第${p.checkpointIndex}旗に到達しました！（エネルギー+1）`,
          },
        });
      }
    }
    if (cpRes.winnerByFullClear !== null) {
      state.winnerByFullClear = cpRes.winnerByFullClear;
    }

    if (narrationLines.length === 0) {
      narrationLines.push('各ロボットが位置を調整');
    }

    const afterRobots = snapshotPoses(state.players, state.turnOrder);
    const snapshot: RegisterStepSnapshot = {
      round: state.round,
      registerNumber: regIndex + 1,
      beforeRobots,
      afterRobots,
      revealedCards,
      laserBeams: laserRes.beams,
      highlights: highlights.slice(-16),
      narrationLines: narrationLines.slice(0, 4),
      flagCapturedSeats: cpRes.capturedSeats,
      rebootedSeats: Array.from(rebootedInReg),
    };
    state.lastHighlights = highlights.slice(-12);

    events.push({
      id: nextEventId(state, 'reg'),
      kind: 'REGISTER_STEP',
      durationMs: 2200,
      title: `ラウンド ${state.round} — レジスター ${regIndex + 1} / 5`,
      subtitle: narrationLines[0] ?? '動作を実行中',
      registerSnapshot: snapshot,
    });

    if (state.winnerByFullClear !== null) {
      break;
    }
  }

  // Record end-of-round score history (masked until FINALE)
  for (const seat of state.turnOrder) {
    const p = state.players[seat]!;
    p.scoreHistory.push(computePlayerScore(p).totalScore);
    p.rebootedThisRound = false;
    p.submittedProgram = false;
    p.program = [];
  }

  if (state.winnerByFullClear !== null || state.round >= state.config.maxRounds) {
    state.phase = 'FINALE';
    state.rankings = computeRankings(state);
    state.turnDeadlineMs = null;
    const champ = state.rankings[0];
    if (champ) {
      pushLog(
        state,
        'system',
        state.winnerByFullClear !== null
          ? `${champ.displayName}が全3旗を完走して優勝！`
          : `最終ラウンド終了！優勝: ${champ.displayName}（${champ.totalScore}点）`,
        champ.seatIndex
      );
    }
    events.push({
      id: nextEventId(state, 'finale'),
      kind: 'ROUND_FINALE',
      durationMs: 1800,
      title: state.winnerByFullClear !== null ? '全旗完走ゴール！' : '全ラウンド終了！',
      subtitle: champ ? `暫定トップの集計を開示します` : '最終結果を集計しています',
    });
  } else {
    state.round += 1;
    dealHandsForRound(state);
    pushLog(state, 'system', `ラウンド ${state.round} の手札を配りました`, null);
    for (const seat of state.turnOrder) {
      const p = state.players[seat]!;
      if (!p.isBot) {
        cues.push({
          seatIndex: seat,
          cue: {
            id: nextEventId(state, 'cue'),
            kind: 'turnArrive',
            message: `ラウンド ${state.round}：カードを5枚組んでください`,
          },
        });
      }
    }
  }
}

export function applyAction(inputState: AuthoritativeGameState, action: GameAction): EngineResult {
  const state = cloneState(inputState);
  const events: PresentationEvent[] = [];
  const cues: Array<{ seatIndex: number; cue: PersonalCueEvent }> = [];

  const fail = (error: string): EngineResult => ({ state: inputState, events: [], cues: [], error });

  switch (action.type) {
    case 'CLAIM_SEAT': {
      if (state.phase !== 'LOBBY') return fail('試合開始後は新しい席に座れません（PINで再参加してください）');
      const p = state.players[action.seatIndex];
      if (!p) return fail('無効な座席です');
      if (p.occupied) return fail('その席はすでに埋まっています');
      const trimmed = action.displayName.trim();
      if (!trimmed || trimmed.length > 12) return fail('名前は1〜12文字で入力してください');
      p.occupied = true;
      p.isBot = false;
      p.displayName = trimmed;
      p.connected = true;
      return { state, events, cues };
    }

    case 'RELEASE_SEAT': {
      if (state.phase !== 'LOBBY') return fail('試合進行中は離席できません');
      const p = state.players[action.seatIndex];
      if (!p || !p.occupied || p.isBot) return fail('離席できる座席ではありません');
      state.players[action.seatIndex] = createEmptyPlayer(action.seatIndex);
      return { state, events, cues };
    }

    case 'ADD_BOT': {
      if (state.phase !== 'LOBBY') return fail('ロビー画面でのみAIボットを追加できます');
      let targetIdx = action.seatIndex;
      if (targetIdx === undefined) {
        targetIdx = state.players.findIndex((p) => !p.occupied);
      }
      if (targetIdx === -1 || targetIdx < 0 || targetIdx >= MAX_SEATS) {
        return fail('空いている席がありません');
      }
      const p = state.players[targetIdx]!;
      if (p.occupied) return fail('その席はすでに埋まっています');
      const persona: BotPersona = action.persona ?? (['racer', 'tactician', 'careful'][targetIdx % 3] as BotPersona);
      p.occupied = true;
      p.isBot = true;
      p.botPersona = persona;
      p.displayName = BOT_NAME_POOL[targetIdx] ?? `ロボAI${targetIdx + 1}`;
      p.connected = true;
      return { state, events, cues };
    }

    case 'REMOVE_BOT': {
      if (state.phase !== 'LOBBY') return fail('ロビー画面でのみAIボットを削除できます');
      const p = state.players[action.seatIndex];
      if (!p || !p.occupied || !p.isBot) return fail('その席はAIボットではありません');
      state.players[action.seatIndex] = createEmptyPlayer(action.seatIndex);
      return { state, events, cues };
    }

    case 'FILL_BOTS': {
      if (state.phase !== 'LOBBY') return fail('ロビー画面でのみAI補完できます');
      const target = Math.max(MIN_PLAYERS, Math.min(MAX_SEATS, action.targetCount ?? 4));
      let count = state.players.filter((p) => p.occupied).length;
      for (let i = 0; i < MAX_SEATS && count < target; i++) {
        const p = state.players[i]!;
        if (!p.occupied) {
          p.occupied = true;
          p.isBot = true;
          p.botPersona = (['racer', 'tactician', 'careful'][i % 3] as BotPersona);
          p.displayName = BOT_NAME_POOL[i] ?? `ロボAI${i + 1}`;
          p.connected = true;
          count++;
        }
      }
      return { state, events, cues };
    }

    case 'CONFIGURE': {
      if (state.phase !== 'LOBBY') return fail('ロビー画面でのみ設定を変更できます');
      if (action.courseId) state.config.courseId = action.courseId;
      if (action.maxRounds) state.config.maxRounds = action.maxRounds;
      if (action.turnTimerSeconds !== undefined) state.config.turnTimerSeconds = action.turnTimerSeconds;
      return { state, events, cues };
    }

    case 'OPEN_BRIEFING': {
      if (state.phase !== 'LOBBY') return fail('ロビー画面からのみルール説明を開けます');
      state.phase = 'BRIEFING';
      state.demoStep = 0;
      return { state, events, cues };
    }

    case 'SET_DEMO_STEP': {
      if (state.phase !== 'BRIEFING') return fail('ルール説明中ではありません');
      state.demoStep = Math.max(0, Math.min(5, action.step));
      return { state, events, cues };
    }

    case 'FINISH_BRIEFING': {
      if (state.phase !== 'BRIEFING') return fail('ルール説明中ではありません');
      const occupiedCount = state.players.filter((p) => p.occupied).length;
      if (occupiedCount < MIN_PLAYERS) {
        state.phase = 'LOBBY';
        return { state, events, cues };
      }
      beginMatchRoll(state, events);
      return { state, events, cues };
    }

    case 'START_MATCH': {
      if (state.phase !== 'LOBBY') return fail('すでに進行中です');
      const occupiedCount = state.players.filter((p) => p.occupied).length;
      if (occupiedCount < MIN_PLAYERS) {
        return fail('開始するには最低2名（AI含む）が必要です');
      }
      if (action.skipBriefing) {
        beginMatchRoll(state, events);
      } else {
        state.phase = 'BRIEFING';
        state.demoStep = 0;
      }
      return { state, events, cues };
    }

    case 'COMPLETE_ROLL': {
      if (state.phase !== 'TURN_ORDER_ROLL') return fail('抽選フェーズではありません');
      state.phase = 'DIRECTIVE_SELECT';
      for (const seat of state.turnOrder) {
        const p = state.players[seat]!;
        if (!p.isBot) {
          cues.push({
            seatIndex: seat,
            cue: {
              id: nextEventId(state, 'cue'),
              kind: 'actionRequired',
              message: '秘密指令を3択から1つ選んでください',
            },
          });
        }
      }
      return { state, events, cues };
    }

    case 'SELECT_DIRECTIVE': {
      if (state.phase !== 'DIRECTIVE_SELECT') return fail('秘密指令の選択フェーズではありません');
      const p = state.players[action.seatIndex];
      if (!p || !p.occupied) return fail('無効な座席です');
      if (p.secretDirective !== null) return fail('すでに秘密指令を確定しています');
      if (!p.directiveChoices.includes(action.directiveId)) {
        return fail('候補に含まれていない秘密指令です');
      }
      p.secretDirective = action.directiveId;

      const allSelected = state.turnOrder.every((s) => state.players[s]!.secretDirective !== null);
      if (allSelected) {
        state.phase = 'PROGRAMMING';
        dealHandsForRound(state);
        pushLog(state, 'system', '全員の秘密指令が確定。ラウンド1開始！', null);
        for (const seat of state.turnOrder) {
          const pl = state.players[seat]!;
          if (!pl.isBot) {
            cues.push({
              seatIndex: seat,
              cue: {
                id: nextEventId(state, 'cue'),
                kind: 'turnArrive',
                message: 'ラウンド 1：手札から5枚並べて確定してください',
              },
            });
          }
        }
      }
      return { state, events, cues };
    }

    case 'USE_EMERGENCY_REPAIR': {
      if (state.phase !== 'PROGRAMMING') return fail('プログラミング中のみ緊急修理できます');
      const p = state.players[action.seatIndex];
      if (!p || !p.occupied) return fail('無効な座席です');
      if (p.submittedProgram) return fail('提出後は緊急修理できません');
      if (p.damage <= 0) return fail('損傷が0のため緊急修理は不要です');
      if (p.energy < EMERGENCY_REPAIR_COST) {
        return fail(`エネルギーがあと${EMERGENCY_REPAIR_COST - p.energy}不足しています（必要: 2E）`);
      }

      p.energy -= EMERGENCY_REPAIR_COST;
      const healed = Math.min(EMERGENCY_REPAIR_HEAL, p.damage);
      p.damage -= healed;
      p.repairCount += 1;

      // Deal bonus cards up to 9 - damage
      const targetHand = Math.max(REGISTER_COUNT, Math.min(MAX_HAND_SIZE, MAX_HAND_SIZE - p.damage));
      while (p.hand.length < targetHand && state.deck.length > 0) {
        const nextCard = state.deck.shift();
        if (nextCard) p.hand.push(nextCard);
      }

      pushLog(
        state,
        'repair',
        `${p.displayName}が緊急修理（損傷-${healed} / 手札${p.hand.length}枚）`,
        p.seatIndex
      );
      return { state, events, cues };
    }

    case 'SUBMIT_PROGRAM': {
      if (state.phase !== 'PROGRAMMING') return fail('プログラミングフェーズではありません');
      const p = state.players[action.seatIndex];
      if (!p || !p.occupied) return fail('無効な座席です');
      if (p.submittedProgram) return fail('すでにプログラムを提出済みです');

      const ids = action.cardIds;
      if (new Set(ids).size !== REGISTER_COUNT) {
        return fail('同じカードを重複してセットできません');
      }
      const chosen: ProgramCard[] = [];
      for (const id of ids) {
        const card = p.hand.find((c) => c.id === id);
        if (!card) return fail('手札にないカードが含まれています');
        chosen.push(card);
      }
      p.program = chosen;
      p.submittedProgram = true;

      const allSubmitted = state.turnOrder.every((s) => state.players[s]!.submittedProgram);
      if (allSubmitted) {
        resolveAllRegisters(state, events, cues);
      }
      return { state, events, cues };
    }

    case 'RETURN_HOME': {
      state.phase = 'LOBBY';
      state.round = 0;
      state.turnOrder = [];
      state.deck = [];
      state.winnerByFullClear = null;
      state.rankings = [];
      state.lastHighlights = [];
      state.history = [];
      state.turnDeadlineMs = null;
      for (const p of state.players) {
        if (p.occupied) {
          p.x = 0;
          p.y = 0;
          p.facing = 'N';
          p.archivePos = { x: 0, y: 0 };
          p.checkpointIndex = 0;
          p.damage = 0;
          p.energy = 0;
          p.rebootedThisRound = false;
          p.rebootCount = 0;
          p.laserHitCount = 0;
          p.pushCount = 0;
          p.repairCount = 0;
          p.directiveChoices = [];
          p.secretDirective = null;
          p.hand = [];
          p.program = [];
          p.submittedProgram = false;
          p.scoreHistory = [];
        }
      }
      return { state, events, cues };
    }

    case 'REMATCH': {
      const occupiedCount = state.players.filter((p) => p.occupied).length;
      if (occupiedCount < MIN_PLAYERS) {
        return fail('再戦するには最低2名必要です');
      }
      beginMatchRoll(state, events);
      return { state, events, cues };
    }
  }
}

function buildPublicPlayers(state: AuthoritativeGameState, activePresentation: PresentationEvent | null): PublicPlayerView[] {
  const revealSecrets = state.phase === 'FINALE';
  const poseMap = new Map<number, RobotStepPose>();
  if (activePresentation?.kind === 'REGISTER_STEP' && activePresentation.registerSnapshot) {
    for (const r of activePresentation.registerSnapshot.afterRobots) {
      poseMap.set(r.seatIndex, r);
    }
  }

  return state.players.map((p) => {
    const pose = poseMap.get(p.seatIndex);
    const pub: PublicPlayerView = {
      seatIndex: p.seatIndex,
      occupied: p.occupied,
      isBot: p.isBot,
      botPersona: p.botPersona,
      displayName: p.displayName,
      connected: p.connected,
      x: pose ? pose.x : p.x,
      y: pose ? pose.y : p.y,
      facing: pose ? pose.facing : p.facing,
      archivePos: { ...p.archivePos },
      checkpointIndex: pose ? pose.checkpointIndex : p.checkpointIndex,
      damage: pose ? pose.damage : p.damage,
      energy: pose ? pose.energy : p.energy,
      rebootedThisRound: pose ? pose.rebootedThisRound : p.rebootedThisRound,
      rebootCount: p.rebootCount,
      laserHitCount: p.laserHitCount,
      pushCount: p.pushCount,
      repairCount: p.repairCount,
      hasSelectedDirective: p.secretDirective !== null,
      submittedProgram: p.submittedProgram,
      handCount: p.hand.length,
    };
    if (revealSecrets) {
      pub.secretDirective = p.secretDirective;
      pub.scoreHistory = [...p.scoreHistory];
    }
    return pub;
  });
}

export function buildWaitingLabel(
  state: AuthoritativeGameState,
  activePresentation: PresentationEvent | null
): string {
  if (activePresentation) {
    if (activePresentation.kind === 'TURN_ORDER_ROLL') {
      return 'テレビ画面でスタート順とドックを抽選中…';
    }
    if (activePresentation.kind === 'REGISTER_STEP' && activePresentation.registerSnapshot) {
      return `テレビ画面でレジスター ${activePresentation.registerSnapshot.registerNumber} / 5 を実行中…`;
    }
    return 'テレビ画面で最終結果を集計中…';
  }

  switch (state.phase) {
    case 'LOBBY': {
      const n = state.players.filter((p) => p.occupied).length;
      return n < MIN_PLAYERS ? `あと${MIN_PLAYERS - n}名の参加またはAI追加を待っています` : `${n}名が準備完了 — 試合を開始できます`;
    }
    case 'BRIEFING':
      return 'ルール説明＆AI実践デモを表示中';
    case 'TURN_ORDER_ROLL':
      return 'スタート順を抽選中…';
    case 'DIRECTIVE_SELECT': {
      const pending = state.turnOrder
        .filter((s) => state.players[s]!.secretDirective === null)
        .map((s) => state.players[s]!.displayName);
      return pending.length > 0 ? `秘密指令の選択待ち: ${pending.join('・')}` : '全員の選択が完了しました';
    }
    case 'PROGRAMMING': {
      const pending = state.turnOrder
        .filter((s) => !state.players[s]!.submittedProgram)
        .map((s) => state.players[s]!.displayName);
      return pending.length > 0 ? `プログラム入力待ち: ${pending.join('・')}` : '全員提出完了！実行準備中…';
    }
    case 'FINALE':
      return state.rankings[0] ? `優勝: ${state.rankings[0].displayName}（${state.rankings[0].totalScore}点）` : '決着';
  }
}

export function toHostView(
  state: AuthoritativeGameState,
  reclaimPins: Record<number, string>,
  activePresentation: PresentationEvent | null,
  network: NetworkView
): HostGameView {
  const isRegStep = activePresentation?.kind === 'REGISTER_STEP' && activePresentation.registerSnapshot;
  const displayRound = isRegStep ? activePresentation.registerSnapshot!.round : state.round;
  const displayHighlights = isRegStep
    ? activePresentation.registerSnapshot!.highlights
    : state.lastHighlights;
  const hideFinale = activePresentation !== null && state.phase === 'FINALE';

  return {
    phase: hideFinale ? 'PROGRAMMING' : state.phase,
    round: displayRound,
    config: { ...state.config },
    demoStep: state.demoStep,
    players: buildPublicPlayers(state, activePresentation),
    turnOrder: [...state.turnOrder],
    reclaimPins: { ...reclaimPins },
    winnerByFullClear: hideFinale ? null : state.winnerByFullClear,
    rankings: hideFinale ? [] : state.rankings.map((r) => ({ ...r, scoreHistory: [...r.scoreHistory] })),
    lastHighlights: displayHighlights.map((h) => ({ ...h })),
    history: state.history.map((h) => ({ ...h })),
    waitingLabel: buildWaitingLabel(state, activePresentation),
    turnDeadlineMs: state.turnDeadlineMs,
    activePresentation,
    network,
  };
}

export function toClientView(
  state: AuthoritativeGameState,
  viewerSeat: number | null,
  waitingForTv: boolean,
  activePresentation: PresentationEvent | null,
  personalCue: PersonalCueEvent | null
): ClientGameView {
  const isRegStep = activePresentation?.kind === 'REGISTER_STEP' && activePresentation.registerSnapshot;
  const displayRound = isRegStep ? activePresentation.registerSnapshot!.round : state.round;
  const displayHighlights = isRegStep
    ? activePresentation.registerSnapshot!.highlights
    : state.lastHighlights;
  const hideFinale = waitingForTv && state.phase === 'FINALE';

  const me = viewerSeat !== null ? state.players[viewerSeat] : null;
  const maskPrivate = waitingForTv || !me;

  return {
    phase: hideFinale ? 'PROGRAMMING' : state.phase,
    round: displayRound,
    config: { ...state.config },
    demoStep: state.demoStep,
    seatIndex: viewerSeat,
    players: buildPublicPlayers(state, activePresentation),
    turnOrder: [...state.turnOrder],
    winnerByFullClear: hideFinale ? null : state.winnerByFullClear,
    rankings: hideFinale ? [] : state.rankings.map((r) => ({ ...r, scoreHistory: [...r.scoreHistory] })),
    lastHighlights: displayHighlights.map((h) => ({ ...h })),
    history: state.history.map((h) => ({ ...h })),
    waitingLabel: buildWaitingLabel(state, activePresentation),
    waitingForTv,
    turnDeadlineMs: state.turnDeadlineMs,
    activePresentation,
    personalCue,
    myHand: maskPrivate ? [] : me.hand.map((c) => ({ ...c })),
    myProgram: maskPrivate ? [] : me.program.map((c) => ({ ...c })),
    mySubmittedProgram: maskPrivate ? false : me.submittedProgram,
    myDirectiveChoices: maskPrivate ? [] : [...me.directiveChoices],
    mySecretDirective: !me ? null : me.secretDirective,
  };
}
