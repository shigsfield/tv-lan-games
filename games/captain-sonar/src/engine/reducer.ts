import {
  ALL_SEATS,
  BOT_PERSONA_CYCLE,
  chebyshevDist,
  coordLabel,
  CORE_RESOURCE_ENERGY,
  CORE_RESOURCE_SCORE,
  DIRECTION_DEFS,
  getIslandAt,
  getResourceTier,
  getSector,
  INITIAL_ENERGY_BY_ORDER,
  isInBounds,
  isMined,
  isValidTorpedoTarget,
  isValidWater,
  listAllValidWaterCells,
  MAX_ENERGY,
  MAX_HP,
  MAX_ROUNDS,
  mineRingForRound,
  moveCoord,
  pushInwardFromMines,
  REBOOT_PENALTY_SCORE,
  REPAIR_COST,
  RING_RESOURCE_SCORE,
  SEAT_DEFS,
  SECRET_OBJECTIVE_MAP,
  SECRET_OBJECTIVES,
  SECTOR_MAP,
  SILENT_COST,
  SINK_BONUS_SCORE,
  SONAR_COST,
  TORPEDO_COST,
  TORPEDO_DIRECT_DAMAGE,
  TORPEDO_DIRECT_SCORE,
  TORPEDO_NEAR_DAMAGE,
  TORPEDO_NEAR_SCORE,
} from '../shared/constants';
import type {
  ActionPayload,
  BotPersona,
  ClientSelfView,
  ClientView,
  Coord,
  Direction,
  EngineEvent,
  FinaleScoreRow,
  GameState,
  HostView,
  PlayerState,
  PresentationState,
  PublicPlayerView,
  SeatId,
  SecretObjectiveId,
  SectorId,
  TorpedoHitEntry,
} from '../shared/types';
import type { ExtendedIntelEntry } from './deduction';
import { nextInt, shuffleWithRng } from './prng';

function createEmptyPlayer(seatId: SeatId): PlayerState {
  const def = SEAT_DEFS[seatId]!;
  return {
    seatId,
    name: def.defaultName,
    emblem: def.emblem,
    joined: false,
    isBot: false,
    botPersona: BOT_PERSONA_CYCLE[seatId % BOT_PERSONA_CYCLE.length] ?? 'tracker',
    connected: false,
    hp: MAX_HP,
    energy: 3,
    pos: null,
    trail: [],
    pendingDeploy: null,
    deployConfirmed: false,
    pendingMove: null,
    moveConfirmed: false,
    publicMoves: [],
    intelLog: [],
    resourceScore: 0,
    combatScore: 0,
    sinkBonusScore: 0,
    repairPenalty: 0,
    publicScore: 0,
    scoreHistory: [0],
    resourceTicks: 0,
    silentCount: 0,
    hitCount: 0,
    directHitCount: 0,
    sinkCount: 0,
    rebootCount: 0,
    visitedSectors: [],
    secretObjective: SECRET_OBJECTIVES[seatId % SECRET_OBJECTIVES.length]!.id,
  };
}

export function createInitialState(seed = 20261230): GameState {
  const players: Record<number, PlayerState> = {};
  for (const s of ALL_SEATS) {
    players[s] = createEmptyPlayer(s);
  }
  return {
    version: 1,
    seed: seed >>> 0,
    rngState: seed >>> 0,
    phase: 'LOBBY',
    round: 0,
    maxRounds: MAX_ROUNDS,
    mineRing: 0,
    activeSeats: [],
    turnOrder: [],
    tacticalOrder: [],
    currentTurnSeat: null,
    players,
    tacticalLog: [],
    leaderSectorPings: [],
    publicLog: [],
    lastBlast: null,
    lastHighlightSector: null,
    finaleStage: 0,
    finaleScores: [],
    winnerSeat: null,
  };
}

function recalcPublicScore(p: PlayerState): void {
  p.publicScore = Math.max(0, p.resourceScore + p.combatScore + p.sinkBonusScore - p.repairPenalty);
}

function recordVisitedSector(p: PlayerState, c: Coord): void {
  const sec = getSector(c);
  if (!p.visitedSectors.includes(sec)) {
    p.visitedSectors.push(sec);
  }
}

function pushLog(
  state: GameState,
  entry: Omit<GameState['publicLog'][number], 'id' | 'round'>
): void {
  state.publicLog.unshift({
    id: `log_${state.version}_${state.publicLog.length}_${entry.icon}`,
    round: state.round,
    ...entry,
  });
  if (state.publicLog.length > 40) {
    state.publicLog.length = 40;
  }
}

export function computeObjectiveProgress(p: PlayerState): {
  id: SecretObjectiveId;
  name: string;
  desc: string;
  bonus: number;
  progressLabel: string;
  met: boolean;
} {
  const def = SECRET_OBJECTIVE_MAP[p.secretObjective];
  switch (p.secretObjective) {
    case 'DEEP_MINER':
      return {
        ...def,
        progressLabel: `${Math.min(p.resourceTicks, 3)}/3回`,
        met: p.resourceTicks >= 3,
      };
    case 'SILENT_HUNTER':
      return {
        ...def,
        progressLabel: `${Math.min(p.silentCount, 2)}/2回`,
        met: p.silentCount >= 2,
      };
    case 'PRECISION_ACE':
      return {
        ...def,
        progressLabel: `${Math.min(p.hitCount, 2)}/2回`,
        met: p.hitCount >= 2,
      };
    case 'UNSINKABLE':
      return {
        ...def,
        progressLabel: p.rebootCount === 0 ? '達成中（再浮上0）' : `再浮上${p.rebootCount}回`,
        met: p.rebootCount === 0,
      };
    case 'FOUR_SEAS':
      return {
        ...def,
        progressLabel: `${p.visitedSectors.length}/4海域`,
        met: p.visitedSectors.length >= 4,
      };
  }
}

export function seatJoinLobby(
  state: GameState,
  seatId: SeatId,
  rawName: string
): { state: GameState; error?: string } {
  if (state.phase !== 'LOBBY') {
    return { state, error: '試合中の新規参加はできません。別端末からの引き継ぎは4桁PINをご利用ください。' };
  }
  const existing = state.players[seatId];
  if (!existing) return { state, error: '座席が見つかりません' };
  if (existing.joined && !existing.isBot) {
    return { state, error: `${SEAT_DEFS[seatId]!.defaultName}はすでに他のプレイヤーが使用中です` };
  }
  const next = structuredClone(state);
  const p = next.players[seatId]!;
  p.joined = true;
  p.isBot = false;
  p.connected = true;
  p.name = rawName.trim().slice(0, 16) || SEAT_DEFS[seatId]!.defaultName;
  next.version += 1;
  return { state: next };
}

export function seatLeaveLobby(state: GameState, seatId: SeatId): { state: GameState; error?: string } {
  if (state.phase !== 'LOBBY') {
    return { state, error: '試合中は退席できません' };
  }
  const next = structuredClone(state);
  next.players[seatId] = createEmptyPlayer(seatId);
  next.version += 1;
  return { state: next };
}

function resetPlayerForMatch(p: PlayerState, energy: number, objectiveId: SecretObjectiveId): void {
  p.hp = MAX_HP;
  p.energy = energy;
  p.pos = null;
  p.trail = [];
  p.pendingDeploy = null;
  p.deployConfirmed = false;
  p.pendingMove = null;
  p.moveConfirmed = false;
  p.publicMoves = [];
  p.intelLog = [];
  p.resourceScore = 0;
  p.combatScore = 0;
  p.sinkBonusScore = 0;
  p.repairPenalty = 0;
  p.publicScore = 0;
  p.scoreHistory = [0];
  p.resourceTicks = 0;
  p.silentCount = 0;
  p.hitCount = 0;
  p.directHitCount = 0;
  p.sinkCount = 0;
  p.rebootCount = 0;
  p.visitedSectors = [];
  p.secretObjective = objectiveId;
}

function startNewMatch(state: GameState): { state: GameState; events: EngineEvent[]; error?: string } {
  const joinedSeats = ALL_SEATS.filter((s) => state.players[s]?.joined);
  if (joinedSeats.length < 2) {
    return { state, events: [], error: '開始するには2人以上（またはAI Bot追加）が必要です' };
  }
  const next = structuredClone(state);
  const shuffledSeats = shuffleWithRng(joinedSeats, next.rngState);
  next.rngState = shuffledSeats.state;
  const shuffledObj = shuffleWithRng(
    SECRET_OBJECTIVES.map((o) => o.id),
    next.rngState
  );
  next.rngState = shuffledObj.state;

  next.activeSeats = [...joinedSeats];
  next.turnOrder = shuffledSeats.items;
  next.tacticalOrder = [...next.turnOrder];
  next.currentTurnSeat = null;
  next.phase = 'TURN_ORDER_ROLL';
  next.round = 1;
  next.mineRing = 0;
  next.tacticalLog = [];
  next.leaderSectorPings = [];
  next.publicLog = [];
  next.lastBlast = null;
  next.lastHighlightSector = null;
  next.finaleStage = 0;
  next.finaleScores = [];
  next.winnerSeat = null;

  next.turnOrder.forEach((seatId, idx) => {
    const p = next.players[seatId]!;
    const initEn = INITIAL_ENERGY_BY_ORDER[idx] ?? 3;
    const objId = shuffledObj.items[idx % shuffledObj.items.length]!;
    resetPlayerForMatch(p, initEn, objId);
  });

  next.version += 1;
  const orderNames = next.turnOrder.map((s) => next.players[s]!.name).join(' → ');
  pushLog(next, { icon: 'ping', text: `順番抽選：${orderNames}` });

  const events: EngineEvent[] = [
    {
      kind: 'TURN_ORDER_ROLL',
      title: '手番順を抽選中',
      subtitle: `${orderNames}（後手ほど初期EN優遇）`,
      turnOrder: [...next.turnOrder],
    },
  ];
  return { state: next, events };
}

export function transitionFromTurnOrderRoll(state: GameState): GameState {
  if (state.phase !== 'TURN_ORDER_ROLL') return state;
  const next = structuredClone(state);
  next.phase = 'DEPLOY';
  next.round = 1;
  next.version += 1;
  return next;
}

function relocateRebootSub(
  state: GameState,
  victim: PlayerState,
  avoidTarget: Coord | null,
  mineRing: number,
  reasonLabel: string
): Coord {
  const pool = listAllValidWaterCells(mineRing, true).filter(
    (c) => !avoidTarget || chebyshevDist(c, avoidTarget) >= 2
  );
  const safePool = pool.length > 0 ? pool : listAllValidWaterCells(mineRing, false);
  const pick = nextInt(state.rngState, safePool.length);
  state.rngState = pick.state;
  const nextPos = safePool[pick.value] ?? { x: 4, y: 3 };
  victim.pos = nextPos;
  victim.trail.push(nextPos);
  recordVisitedSector(victim, nextPos);
  victim.hp = MAX_HP;
  victim.rebootCount += 1;
  victim.repairPenalty += REBOOT_PENALTY_SCORE;
  recalcPublicScore(victim);

  const intel: ExtendedIntelEntry = {
    id: `intel_${state.version}_${victim.seatId}_${victim.intelLog.length}`,
    round: state.round,
    kind: 'REBOOT_POS',
    center: nextPos,
    message: `${reasonLabel}のため緊急再浮上（-${REBOOT_PENALTY_SCORE}点）。新しい潜伏座標は ${coordLabel(nextPos)}（HP全回復）です。`,
  };
  victim.intelLog.unshift(intel);
  return nextPos;
}

function computeTacticalOrderForRound(turnOrder: readonly SeatId[], round: number): SeatId[] {
  if (turnOrder.length === 0) return [];
  const offset = (round - 1) % turnOrder.length;
  return [...turnOrder.slice(offset), ...turnOrder.slice(0, offset)];
}

export function computeFinaleScores(state: GameState): FinaleScoreRow[] {
  const rows: FinaleScoreRow[] = state.activeSeats.map((seatId) => {
    const p = state.players[seatId]!;
    const obj = computeObjectiveProgress(p);
    const objectiveScore = obj.met ? obj.bonus : 0;
    const totalScore = p.publicScore + objectiveScore;
    const history = [...p.scoreHistory];
    if (history.length > 0) {
      history[history.length - 1] = history[history.length - 1]! + objectiveScore;
    } else {
      history.push(0, totalScore);
    }
    return {
      rank: 1,
      seatId,
      name: p.name,
      emblem: p.emblem,
      resourceScore: p.resourceScore,
      combatScore: p.combatScore,
      sinkBonusScore: p.sinkBonusScore,
      repairPenalty: p.repairPenalty,
      objectiveId: p.secretObjective,
      objectiveName: obj.name,
      objectiveDesc: obj.desc,
      objectiveBonus: obj.bonus,
      objectiveMet: obj.met,
      objectiveScore,
      totalScore,
      hitCount: p.hitCount,
      rebootCount: p.rebootCount,
      tieBreakReason: null,
      scoreHistory: history,
    };
  });

  // 4-tier tie-breaker: ①totalScore ②hitCount ③resourceScore ④fewest reboots
  rows.sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.hitCount !== a.hitCount) return b.hitCount - a.hitCount;
    if (b.resourceScore !== a.resourceScore) return b.resourceScore - a.resourceScore;
    if (a.rebootCount !== b.rebootCount) return a.rebootCount - b.rebootCount;
    return a.seatId - b.seatId;
  });

  rows.forEach((row, idx) => {
    row.rank = idx + 1;
    const prev = idx > 0 ? rows[idx - 1] : undefined;
    if (prev && prev.totalScore === row.totalScore) {
      if (prev.hitCount > row.hitCount) {
        prev.tieBreakReason = prev.tieBreakReason ?? '同点判定：魚雷命中数の差で上位';
        row.tieBreakReason = '同点判定：魚雷命中数の差で下位';
      } else if (prev.resourceScore > row.resourceScore) {
        prev.tieBreakReason = prev.tieBreakReason ?? '同点判定：海底資源点の差で上位';
        row.tieBreakReason = '同点判定：海底資源点の差で下位';
      } else if (prev.rebootCount < row.rebootCount) {
        prev.tieBreakReason = prev.tieBreakReason ?? '同点判定：緊急再浮上の少なさで上位';
        row.tieBreakReason = '同点判定：緊急再浮上の少なさで下位';
      }
    }
  });

  return rows;
}

function advanceRoundOrFinale(next: GameState, events: EngineEvent[]): void {
  // Record end-of-round public score snapshot for every active seat
  for (const s of next.activeSeats) {
    const p = next.players[s]!;
    p.scoreHistory.push(p.publicScore);
  }

  if (next.round >= next.maxRounds) {
    next.finaleScores = computeFinaleScores(next);
    next.winnerSeat = next.finaleScores[0]?.seatId ?? null;
    next.phase = 'FINALE';
    next.finaleStage = 1;
    next.currentTurnSeat = null;
    pushLog(next, { icon: 'ping', text: '全8ラウンド終了！最終結果の開示に進みます' });
    return;
  }

  // Round 5+ anti-snowball Leader Hydrophone & Trailing Supply (evaluated at end of round >= 4)
  if (next.round >= 4) {
    const sorted = [...next.activeSeats]
      .map((s) => next.players[s]!)
      .sort((a, b) => b.publicScore - a.publicScore);
    const leader = sorted[0];
    const runnerUp = sorted[1];
    if (leader && runnerUp && leader.publicScore - runnerUp.publicScore >= 4 && leader.pos) {
      const sec = getSector(leader.pos);
      next.leaderSectorPings.push({
        round: next.round,
        seatId: leader.seatId,
        sector: sec,
      });
      next.lastHighlightSector = sec;
      pushLog(next, {
        icon: 'ping',
        seatId: leader.seatId,
        text: `首位探知：${leader.name}が［${SECTOR_MAP[sec].name}］で高出力反応`,
      });
    }
    if (leader) {
      for (const p of sorted) {
        if (leader.publicScore - p.publicScore >= 4) {
          const gained = p.energy < MAX_ENERGY ? 1 : 0;
          if (gained > 0) {
            p.energy = Math.min(MAX_ENERGY, p.energy + 1);
            const intel: ExtendedIntelEntry = {
              id: `intel_${next.version}_${p.seatId}_sup_${next.round}`,
              round: next.round,
              kind: 'LEADER_SUPPLY',
              message: `後方支援：首位との差を埋めるためエネルギー +1（現在 ${p.energy} EN）`,
            };
            p.intelLog.unshift(intel);
            events.push({
              kind: 'PERSONAL_INTEL',
              seatId: p.seatId,
              title: '後方支援バッテリー到着',
              subtitle: `エネルギー +1（現在 ${p.energy} EN）`,
            });
          }
        }
      }
    }
  }

  next.round += 1;
  const prevRing = next.mineRing;
  const newRing = mineRingForRound(next.round);
  next.mineRing = newRing;
  next.phase = 'NAVIGATION';
  next.currentTurnSeat = null;

  for (const s of next.activeSeats) {
    const p = next.players[s]!;
    p.pendingMove = null;
    p.moveConfirmed = false;
  }

  if (newRing > prevRing) {
    const affectedNames: string[] = [];
    for (const s of next.activeSeats) {
      const p = next.players[s]!;
      if (!p.pos) continue;
      if (isMined(p.pos, newRing)) {
        const pushed = pushInwardFromMines(p.pos, newRing);
        p.pos = pushed;
        p.trail.push(pushed);
        recordVisitedSector(p, pushed);
        p.hp -= 1;
        affectedNames.push(p.name);
        if (p.hp <= 0) {
          const rebooted = relocateRebootSub(next, p, null, newRing, '機雷接触');
          p.publicMoves.push({
            round: next.round,
            direction: 'REBOOT',
            resourcePing: 'NONE',
            mineEvaded: true,
          });
          events.push({
            kind: 'PERSONAL_INTEL',
            seatId: s,
            title: '機雷接触で緊急再浮上',
            subtitle: `新座標 ${coordLabel(rebooted)}（HP 4回復 / -2点）`,
          });
          pushLog(next, {
            icon: 'reboot',
            seatId: s,
            text: `${p.name}が機雷接触で緊急再浮上（-${REBOOT_PENALTY_SCORE}点）`,
          });
        } else {
          // Record mineEvaded marker via a subtle public log + flag on the upcoming round move
          p.intelLog.unshift({
            id: `intel_${next.version}_${s}_mine_${next.round}`,
            round: next.round,
            kind: 'LEADER_SUPPLY',
            message: `機雷封鎖を検知！内側 ${coordLabel(pushed)} へ緊急退避（残HP ${p.hp}）`,
          });
          events.push({
            kind: 'PERSONAL_INTEL',
            seatId: s,
            title: '機雷封鎖で退避',
            subtitle: `1ダメージを受け ${coordLabel(pushed)} へ退避`,
          });
        }
      }
    }
    const ringLabel = newRing === 1 ? '外周1列（A/J列・1/10行）' : '外周2列（A〜B/I〜J列・1〜2/9〜10行）';
    pushLog(next, {
      icon: 'mine',
      text: `機雷封鎖拡大：${ringLabel}が進入不可に${affectedNames.length > 0 ? `（退避：${affectedNames.join('・')}）` : ''}`,
    });
    events.push({
      kind: 'MINEFIELD_SHRINK',
      title: `機雷封鎖エリア拡大（第${newRing}段階）`,
      subtitle:
        affectedNames.length > 0
          ? `${ringLabel}が封鎖。${affectedNames.join('・')}が機雷接触（1ダメージ・内側退避）`
          : `${ringLabel}が封鎖されました。戦域が中央へ収束します！`,
      newMineRing: newRing,
    });
  }
}

export function applyAction(
  state: GameState,
  actorSeat: SeatId | null,
  action: ActionPayload
): { state: GameState; events: EngineEvent[]; error?: string } {
  // Host-friendly global controls
  if (action.type === 'RETURN_TO_LOBBY') {
    const next = createInitialState((state.rngState + 997) >>> 0);
    // Preserve joined seats & names in lobby
    for (const s of ALL_SEATS) {
      const old = state.players[s]!;
      if (old.joined) {
        const fresh = createEmptyPlayer(s);
        fresh.joined = true;
        fresh.isBot = old.isBot;
        fresh.botPersona = old.botPersona;
        fresh.name = old.name;
        fresh.connected = old.connected;
        next.players[s] = fresh;
      }
    }
    next.version = state.version + 1;
    return { state: next, events: [] };
  }

  if (action.type === 'REMATCH') {
    return startNewMatch(state);
  }

  if (action.type === 'ADD_BOT') {
    if (state.phase !== 'LOBBY') {
      return { state, events: [], error: 'ロビー中のみAIを追加できます' };
    }
    const existing = state.players[action.seatId];
    if (!existing) return { state, events: [], error: '座席が見つかりません' };
    if (existing.joined && !existing.isBot) {
      return { state, events: [], error: '人間プレイヤーの席は上書きできません' };
    }
    const next = structuredClone(state);
    const p = next.players[action.seatId]!;
    const persona: BotPersona = action.persona ?? (existing.isBot ? existing.botPersona : BOT_PERSONA_CYCLE[action.seatId % 3] ?? 'tracker');
    p.joined = true;
    p.isBot = true;
    p.botPersona = persona;
    p.connected = true;
    p.name = SEAT_DEFS[action.seatId]!.defaultName;
    next.version += 1;
    return { state: next, events: [] };
  }

  if (action.type === 'REMOVE_BOT') {
    if (state.phase !== 'LOBBY') {
      return { state, events: [], error: 'ロビー中のみAIを外せます' };
    }
    const existing = state.players[action.seatId];
    if (!existing || !existing.isBot) {
      return { state, events: [], error: 'AI席ではありません' };
    }
    const next = structuredClone(state);
    next.players[action.seatId] = createEmptyPlayer(action.seatId);
    next.version += 1;
    return { state: next, events: [] };
  }

  if (action.type === 'START_MATCH') {
    if (state.phase !== 'LOBBY') {
      return { state, events: [], error: 'すでに試合が進行中です' };
    }
    return startNewMatch(state);
  }

  if (action.type === 'ADVANCE_FINALE') {
    if (state.phase !== 'FINALE') {
      return { state, events: [], error: '決着画面ではありません' };
    }
    const next = structuredClone(state);
    next.finaleStage = Math.min(5, next.finaleStage + 1);
    next.version += 1;
    return { state: next, events: [] };
  }

  // Player-scoped actions below require a valid active seat
  if (actorSeat === null || !state.activeSeats.includes(actorSeat)) {
    return { state, events: [], error: '参加中のプレイヤー操作が必要です' };
  }

  if (action.type === 'SUBMIT_DEPLOY') {
    if (state.phase !== 'DEPLOY') {
      return { state, events: [], error: '初期潜伏フェーズではありません' };
    }
    const coord = action.coord;
    if (!isInBounds(coord)) return { state, events: [], error: '海域の外は選べません' };
    const isle = getIslandAt(coord);
    if (isle) return { state, events: [], error: `島（${isle.name}）の上には潜伏できません` };
    if (getResourceTier(coord) === 'CORE') {
      return { state, events: [], error: '中央コア（E5〜F6）は初期配置に選べません' };
    }
    const next = structuredClone(state);
    const p = next.players[actorSeat]!;
    if (p.deployConfirmed) {
      return { state, events: [], error: 'すでに配置を確定済みです' };
    }
    p.pendingDeploy = coord;
    p.pos = coord;
    p.trail = [coord];
    p.deployConfirmed = true;
    recordVisitedSector(p, coord);
    next.version += 1;

    const allDone = next.activeSeats.every((s) => next.players[s]!.deployConfirmed);
    if (allDone) {
      next.phase = 'NAVIGATION';
      pushLog(next, { icon: 'move', text: '全艦が潜伏完了！第1ラウンドの同時潜航を開始します' });
    }
    return { state: next, events: [] };
  }

  if (action.type === 'SUBMIT_MOVE') {
    if (state.phase !== 'NAVIGATION') {
      return { state, events: [], error: '潜航移動フェーズではありません' };
    }
    const currentP = state.players[actorSeat]!;
    if (currentP.moveConfirmed) {
      return { state, events: [], error: 'すでに今ラウンドの移動を確定済みです' };
    }
    if (!currentP.pos) {
      return { state, events: [], error: '自艦の位置が未設定です' };
    }
    const dest = moveCoord(currentP.pos, action.direction);
    if (!isInBounds(dest)) {
      return { state, events: [], error: `海域端のため${DIRECTION_DEFS[action.direction].label}へ移動できません` };
    }
    const isle = getIslandAt(dest);
    if (isle) {
      return { state, events: [], error: `島（${isle.name}）があるため${DIRECTION_DEFS[action.direction].label}へ移動できません` };
    }
    if (isMined(dest, state.mineRing)) {
      return { state, events: [], error: `機雷封鎖海域のため${DIRECTION_DEFS[action.direction].label}へ移動できません` };
    }
    if (action.silent && currentP.energy < SILENT_COST) {
      return {
        state,
        events: [],
        error: `無音潜航にはENが${SILENT_COST}必要です（あと${SILENT_COST - currentP.energy}不足）`,
      };
    }

    const next = structuredClone(state);
    const p = next.players[actorSeat]!;
    p.pendingMove = { direction: action.direction, silent: action.silent };
    p.moveConfirmed = true;
    next.version += 1;

    const allMoved = next.activeSeats.every((s) => next.players[s]!.moveConfirmed);
    const events: EngineEvent[] = [];

    if (allMoved) {
      const moveSummary: Array<{ seatId: SeatId; direction: Direction | 'SILENT'; resourcePing: 'NONE' | 'RING' | 'CORE' }> = [];
      let anyCore = false;

      for (const s of next.activeSeats) {
        const sp = next.players[s]!;
        const mv = sp.pendingMove!;
        const np = moveCoord(sp.pos!, mv.direction);
        sp.pos = np;
        sp.trail.push(np);
        recordVisitedSector(sp, np);

        if (mv.silent) {
          sp.energy = Math.max(0, sp.energy - SILENT_COST);
          sp.silentCount += 1;
        } else {
          sp.energy = Math.min(MAX_ENERGY, sp.energy + 1);
        }

        const tier = getResourceTier(np);
        if (tier === 'CORE') {
          sp.resourceScore += CORE_RESOURCE_SCORE;
          sp.energy = Math.min(MAX_ENERGY, sp.energy + CORE_RESOURCE_ENERGY);
          sp.resourceTicks += 1;
          anyCore = true;
        } else if (tier === 'RING') {
          sp.resourceScore += RING_RESOURCE_SCORE;
          sp.resourceTicks += 1;
        }
        recalcPublicScore(sp);

        // Did this sub evade mines at start of this round?
        const hadMineEvade = sp.intelLog.some(
          (i) => i.round === next.round && i.kind === 'LEADER_SUPPLY' && i.message.includes('機雷封鎖を検知')
        );

        const pubDir: Direction | 'SILENT' = mv.silent ? 'SILENT' : mv.direction;
        sp.publicMoves.push({
          round: next.round,
          direction: pubDir,
          resourcePing: tier,
          ...(hadMineEvade ? { mineEvaded: true } : {}),
        });
        moveSummary.push({ seatId: s, direction: pubDir, resourcePing: tier });

        const dirText = mv.silent ? '無音潜航（方角秘匿）' : `${DIRECTION_DEFS[mv.direction].arrow}${DIRECTION_DEFS[mv.direction].label}へ移動`;
        const pingText = tier === 'CORE' ? '・コア反応 +2点/+1EN' : tier === 'RING' ? '・資源反応 +1点' : '';
        pushLog(next, {
          icon: mv.silent ? 'silent' : tier !== 'NONE' ? 'resource' : 'move',
          seatId: s,
          text: `${sp.name}：${dirText}${pingText}`,
        });

        sp.pendingMove = null;
        sp.moveConfirmed = false;
      }

      next.tacticalOrder = computeTacticalOrderForRound(next.turnOrder, next.round);
      next.currentTurnSeat = next.tacticalOrder[0] ?? null;
      next.phase = 'TACTICAL';

      events.push({
        kind: 'NAVIGATION_REVEAL',
        title: `第${next.round}ラウンド 移動報告`,
        subtitle: anyCore
          ? '中央コアの海底資源センサーが反応！各艦の報告を確認してください'
          : '全艦が潜航を完了。ソナー履歴と地形から位置を推理しましょう',
        moveSummary,
        highlightCore: anyCore,
      });
    }

    return { state: next, events };
  }

  if (action.type === 'SUBMIT_TACTICAL') {
    if (state.phase !== 'TACTICAL') {
      return { state, events: [], error: '戦術アクションフェーズではありません' };
    }
    if (state.currentTurnSeat !== actorSeat) {
      return { state, events: [], error: '今はあなたの戦術手番ではありません' };
    }
    const next = structuredClone(state);
    const p = next.players[actorSeat]!;
    const events: EngineEvent[] = [];
    const tac = action.tactical;

    if (tac.kind === 'TORPEDO') {
      if (p.energy < TORPEDO_COST) {
        return {
          state,
          events: [],
          error: `魚雷発射にはENが${TORPEDO_COST}必要です（あと${TORPEDO_COST - p.energy}不足）`,
        };
      }
      if (!p.pos) return { state, events: [], error: '自艦の位置が未設定です' };
      const check = isValidTorpedoTarget(p.pos, tac.target, next.mineRing);
      if (!check.ok) return { state, events: [], error: check.reason ?? 'この座標には撃てません' };

      p.energy -= TORPEDO_COST;
      const hits: TorpedoHitEntry[] = [];
      const verdictParts: string[] = [];

      for (const s of next.activeSeats) {
        if (s === actorSeat) continue;
        const victim = next.players[s]!;
        if (!victim.pos) continue;
        const cheb = chebyshevDist(victim.pos, tac.target);
        if (cheb === 0) {
          victim.hp -= TORPEDO_DIRECT_DAMAGE;
          p.combatScore += TORPEDO_DIRECT_SCORE;
          p.hitCount += 1;
          p.directHitCount += 1;
          const sunk = victim.hp <= 0;
          if (sunk) {
            p.sinkBonusScore += SINK_BONUS_SCORE;
            p.sinkCount += 1;
            const newPos = relocateRebootSub(next, victim, tac.target, next.mineRing, `${p.name}の魚雷直撃`);
            events.push({
              kind: 'PERSONAL_INTEL',
              seatId: s,
              title: '魚雷直撃・緊急再浮上',
              subtitle: `新座標 ${coordLabel(newPos)}（HP 4回復 / -2点）`,
            });
          } else {
            events.push({
              kind: 'PERSONAL_INTEL',
              seatId: s,
              title: '魚雷が直撃！',
              subtitle: `${TORPEDO_DIRECT_DAMAGE}ダメージ（残りHP ${victim.hp}）`,
            });
          }
          hits.push({ targetSeat: s, impact: 'DIRECT', sunk });
          verdictParts.push(
            sunk ? `${victim.name}：直撃・再浮上(+${TORPEDO_DIRECT_SCORE + SINK_BONUS_SCORE}点)` : `${victim.name}：直撃(${TORPEDO_DIRECT_DAMAGE}dmg)`
          );
        } else if (cheb === 1) {
          victim.hp -= TORPEDO_NEAR_DAMAGE;
          p.combatScore += TORPEDO_NEAR_SCORE;
          p.hitCount += 1;
          const sunk = victim.hp <= 0;
          if (sunk) {
            p.sinkBonusScore += SINK_BONUS_SCORE;
            p.sinkCount += 1;
            const newPos = relocateRebootSub(next, victim, tac.target, next.mineRing, `${p.name}の至近弾`);
            events.push({
              kind: 'PERSONAL_INTEL',
              seatId: s,
              title: '至近弾で緊急再浮上',
              subtitle: `新座標 ${coordLabel(newPos)}（HP 4回復 / -2点）`,
            });
          } else {
            events.push({
              kind: 'PERSONAL_INTEL',
              seatId: s,
              title: '至近弾を受けた！',
              subtitle: `${TORPEDO_NEAR_DAMAGE}ダメージ（残りHP ${victim.hp}）`,
            });
          }
          hits.push({ targetSeat: s, impact: 'NEAR', sunk });
          verdictParts.push(
            sunk ? `${victim.name}：至近・再浮上(+${TORPEDO_NEAR_SCORE + SINK_BONUS_SCORE}点)` : `${victim.name}：至近(${TORPEDO_NEAR_DAMAGE}dmg)`
          );
        }
      }

      recalcPublicScore(p);
      next.tacticalLog.push({
        round: next.round,
        seatId: actorSeat,
        kind: 'TORPEDO',
        target: tac.target,
        hits,
      });
      next.lastBlast = {
        attackerSeat: actorSeat,
        target: tac.target,
        hits,
        round: next.round,
      };
      next.lastHighlightSector = getSector(tac.target);

      const subtitle = verdictParts.length > 0 ? verdictParts.join(' ／ ') : 'ハズレ（周囲1マスに反応なし）';
      pushLog(next, {
        icon: 'torpedo',
        seatId: actorSeat,
        text: `${p.name}が${coordLabel(tac.target)}へ魚雷 → ${subtitle}`,
      });
      events.push({
        kind: 'TORPEDO_STRIKE',
        title: `${coordLabel(tac.target)} に魚雷着弾！`,
        subtitle,
        blastTarget: tac.target,
        blastHits: hits,
        highlightSector: getSector(tac.target),
      });
    } else if (tac.kind === 'SONAR') {
      if (p.energy < SONAR_COST) {
        return {
          state,
          events: [],
          error: `ソナー探査にはENが${SONAR_COST}必要です（あと${SONAR_COST - p.energy}不足）`,
        };
      }
      if (!isValidWater(tac.target, next.mineRing)) {
        return { state, events: [], error: '島や機雷封鎖海域は探査中心に選べません' };
      }
      p.energy -= SONAR_COST;
      const tacticalIndex = next.tacticalLog.length;
      const detectedSeats: SeatId[] = [];
      for (const s of next.activeSeats) {
        if (s === actorSeat) continue;
        const enemy = next.players[s]!;
        if (enemy.pos && chebyshevDist(enemy.pos, tac.target) <= 1) {
          detectedSeats.push(s);
        }
      }
      const sector = getSector(tac.target);
      next.tacticalLog.push({
        round: next.round,
        seatId: actorSeat,
        kind: 'SONAR',
        // Omit target coordinate from public tacticalLog so scan center stays private!
        sonarSector: sector,
      });
      next.lastHighlightSector = sector;

      const detNames = detectedSeats.map((s) => next.players[s]!.name);
      const privateMsg =
        detNames.length > 0
          ? `${coordLabel(tac.target)}周辺（3×3）で反応あり：${detNames.join('・')}`
          : `${coordLabel(tac.target)}周辺（3×3）に敵影なし`;

      const intel: ExtendedIntelEntry = {
        id: `intel_${next.version}_${actorSeat}_sonar_${tacticalIndex}`,
        round: next.round,
        kind: 'SONAR_RESULT',
        center: tac.target,
        detectedSeats,
        tacticalIndex,
        message: privateMsg,
      };
      p.intelLog.unshift(intel);

      pushLog(next, {
        icon: 'sonar',
        seatId: actorSeat,
        text: `${p.name}が［${SECTOR_MAP[sector].name}］でソナー探査を実施（結果は本人のみ）`,
      });
      events.push({
        kind: 'SONAR_SCAN',
        title: `${p.name}のソナー探査`,
        subtitle: `［${SECTOR_MAP[sector].name}］をスキャン（探査結果は本人のスマホへ秘匿通知）`,
        highlightSector: sector,
      });
      events.push({
        kind: 'PERSONAL_INTEL',
        seatId: actorSeat,
        title: 'ソナー探査結果（秘匿）',
        subtitle: privateMsg,
      });
    } else if (tac.kind === 'REPAIR') {
      if (p.energy < REPAIR_COST) {
        return {
          state,
          events: [],
          error: `応急修理にはENが${REPAIR_COST}必要です（あと${REPAIR_COST - p.energy}不足）`,
        };
      }
      if (p.hp >= MAX_HP) {
        return { state, events: [], error: '船体HPはすでに満タン（4/4）です' };
      }
      p.energy -= REPAIR_COST;
      p.hp = Math.min(MAX_HP, p.hp + 1);
      next.tacticalLog.push({ round: next.round, seatId: actorSeat, kind: 'REPAIR', healed: 1 });
      pushLog(next, {
        icon: 'repair',
        seatId: actorSeat,
        text: `${p.name}が応急修理（HP ${p.hp}/${MAX_HP}）`,
      });
    } else {
      // CHARGE
      p.energy = Math.min(MAX_ENERGY, p.energy + 1);
      next.tacticalLog.push({ round: next.round, seatId: actorSeat, kind: 'CHARGE' });
      pushLog(next, {
        icon: 'charge',
        seatId: actorSeat,
        text: `${p.name}が蓄電待機（EN ${p.energy}/${MAX_ENERGY}）`,
      });
    }

    next.version += 1;

    // Advance tactical turn
    const curIdx = next.tacticalOrder.indexOf(actorSeat);
    const nextSeat = curIdx >= 0 ? next.tacticalOrder[curIdx + 1] : undefined;
    if (nextSeat !== undefined) {
      next.currentTurnSeat = nextSeat;
    } else {
      advanceRoundOrFinale(next, events);
    }

    return { state: next, events };
  }

  return { state, events: [], error: '未対応の操作です' };
}

function toPublicPlayerView(p: PlayerState, state: GameState): PublicPlayerView {
  const view: PublicPlayerView = {
    seatId: p.seatId,
    name: p.name,
    emblem: p.emblem,
    joined: p.joined,
    isBot: p.isBot,
    botPersona: p.botPersona,
    connected: p.connected,
    hp: p.hp,
    energy: p.energy,
    deployConfirmed: p.deployConfirmed,
    moveConfirmed: p.moveConfirmed,
    publicMoves: p.publicMoves,
    resourceScore: p.resourceScore,
    combatScore: p.combatScore,
    sinkBonusScore: p.sinkBonusScore,
    repairPenalty: p.repairPenalty,
    publicScore: p.publicScore,
    resourceTicks: p.resourceTicks,
    silentCount: p.silentCount,
    hitCount: p.hitCount,
    sinkCount: p.sinkCount,
    rebootCount: p.rebootCount,
  };
  if (state.phase === 'FINALE' && state.finaleStage >= 4 && p.joined) {
    const obj = computeObjectiveProgress(p);
    view.revealedObjective = {
      id: obj.id,
      name: obj.name,
      desc: obj.desc,
      bonus: obj.bonus,
      met: obj.met,
    };
  }
  return view;
}

export function buildWaitingText(state: GameState, presentation: PresentationState | null): string {
  if (presentation) {
    return `TV演出中：${presentation.title}`;
  }
  switch (state.phase) {
    case 'LOBBY': {
      const count = ALL_SEATS.filter((s) => state.players[s]?.joined).length;
      return count < 2 ? `参加待ち（現在 ${count}/4 隻・2隻以上で開始可能）` : `開始準備完了（${count}/4 隻参加中）`;
    }
    case 'TURN_ORDER_ROLL':
      return '手番順の抽選結果を表示中';
    case 'DEPLOY': {
      const waiting = state.activeSeats
        .filter((s) => !state.players[s]!.deployConfirmed)
        .map((s) => state.players[s]!.name);
      return waiting.length > 0 ? `初期潜伏待ち：${waiting.join('・')}` : '第1ラウンド開始準備中';
    }
    case 'NAVIGATION': {
      const waiting = state.activeSeats
        .filter((s) => !state.players[s]!.moveConfirmed)
        .map((s) => state.players[s]!.name);
      return waiting.length > 0 ? `同時潜航の入力待ち：${waiting.join('・')}` : '移動報告を集計中';
    }
    case 'TACTICAL': {
      const seat = state.currentTurnSeat;
      if (seat === null) return '戦術アクション進行中';
      return `${state.players[seat]!.name}の戦術アクション待ち（魚雷・ソナー・修理・蓄電）`;
    }
    case 'FINALE':
      return state.finaleStage >= 5 ? '全結果開示完了！再戦またはロビーへ戻れます' : `最終結果を開示中（${state.finaleStage}/5）`;
  }
}

/**
 * Strictly filtered TV/Host projection. NEVER includes any player's true coordinate,
 * trail, pending move/deploy, private sonar log, or unrevealed secret objective.
 */
export function toHostView(
  state: GameState,
  reclaimPins: Record<number, string>,
  lanUrls: string[],
  presentation: PresentationState | null
): HostView {
  const safePins: Record<number, string> = {};
  for (const s of ALL_SEATS) {
    if (state.players[s]?.joined && !state.players[s]?.isBot) {
      safePins[s] = reclaimPins[s] ?? '----';
    }
  }
  return {
    version: state.version,
    phase: state.phase,
    round: state.round,
    maxRounds: state.maxRounds,
    mineRing: state.mineRing,
    activeSeats: [...state.activeSeats],
    turnOrder: [...state.turnOrder],
    tacticalOrder: [...state.tacticalOrder],
    currentTurnSeat: state.currentTurnSeat,
    players: ALL_SEATS.map((s) => toPublicPlayerView(state.players[s]!, state)),
    tacticalLog: state.tacticalLog.slice(-24),
    leaderSectorPings: [...state.leaderSectorPings],
    publicLog: state.publicLog.slice(0, 20),
    lastBlast: state.lastBlast,
    lastHighlightSector: state.lastHighlightSector,
    finaleStage: state.finaleStage,
    finaleScores: state.phase === 'FINALE' ? state.finaleScores : [],
    reclaimPins: safePins,
    lanUrls,
    presentation,
    waitingText: buildWaitingText(state, presentation),
  };
}

/**
 * Strictly filtered per-phone projection. Only viewerSeat receives `self` (pos, trail,
 * private sonar intel, secret objective). Rival coordinates never leave the server.
 */
export function toClientView(
  state: GameState,
  viewerSeat: SeatId | null,
  presentation: PresentationState | null
): ClientView {
  let self: ClientSelfView | null = null;
  let needsAction = false;

  if (viewerSeat !== null && state.players[viewerSeat]?.joined) {
    const p = state.players[viewerSeat]!;
    const obj = computeObjectiveProgress(p);
    self = {
      seatId: viewerSeat,
      pos: p.pos,
      trail: [...p.trail],
      pendingDeploy: p.pendingDeploy,
      deployConfirmed: p.deployConfirmed,
      pendingMove: p.pendingMove,
      moveConfirmed: p.moveConfirmed,
      hp: p.hp,
      energy: p.energy,
      publicScore: p.publicScore,
      intelLog: p.intelLog.slice(0, 20),
      visitedSectors: [...p.visitedSectors],
      secretObjective: obj,
    };
    if (!presentation) {
      if (state.phase === 'DEPLOY' && !p.deployConfirmed) needsAction = true;
      else if (state.phase === 'NAVIGATION' && !p.moveConfirmed) needsAction = true;
      else if (state.phase === 'TACTICAL' && state.currentTurnSeat === viewerSeat) needsAction = true;
    }
  }

  return {
    version: state.version,
    phase: state.phase,
    round: state.round,
    maxRounds: state.maxRounds,
    mineRing: state.mineRing,
    activeSeats: [...state.activeSeats],
    turnOrder: [...state.turnOrder],
    tacticalOrder: [...state.tacticalOrder],
    currentTurnSeat: state.currentTurnSeat,
    viewerSeat,
    self,
    players: ALL_SEATS.map((s) => toPublicPlayerView(state.players[s]!, state)),
    tacticalLog: state.tacticalLog.slice(-24),
    leaderSectorPings: [...state.leaderSectorPings],
    publicLog: state.publicLog.slice(0, 20),
    lastBlast: state.lastBlast,
    lastHighlightSector: state.lastHighlightSector,
    finaleStage: state.finaleStage,
    finaleScores: state.phase === 'FINALE' ? state.finaleScores : [],
    presentation,
    waitingText: buildWaitingText(state, presentation),
    needsAction,
  };
}
