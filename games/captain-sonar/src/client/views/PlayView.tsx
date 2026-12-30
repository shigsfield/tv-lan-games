import { useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { deduceCandidateCells } from '../../engine/deduction';
import {
  ALL_DIRECTIONS,
  ALL_SEATS,
  coordKey,
  coordLabel,
  DIRECTION_DEFS,
  getIslandAt,
  getResourceTier,
  isMined,
  isValidTorpedoTarget,
  isValidWater,
  MAX_ENERGY,
  MAX_HP,
  moveCoord,
  REPAIR_COST,
  SEAT_DEFS,
  SECTOR_DEFS,
  SILENT_COST,
  SONAR_COST,
  TORPEDO_COST,
} from '../../shared/constants';
import type { ActionPayload, ClientView, Coord, Direction, SeatId, SectorId } from '../../shared/types';
import { audioManager } from '../audio/audioManager';
import { AppearanceModal } from '../components/AppearanceModal';
import { FinaleView } from '../components/FinaleView';
import { SubEmblemSvg } from '../components/MotifIcons';
import { OceanMapSvg } from '../components/OceanMapSvg';
import { OnboardingOverlay } from '../components/OnboardingOverlay';
import { QuickGuideModal } from '../components/QuickGuideModal';
import type { ColorMode, ColorPackId } from '../styles/colorPacks';

const TOKEN_STORAGE_KEY = 'sonar_seat_token';

interface Props {
  packId: ColorPackId;
  mode: ColorMode;
  displayMode: 'mac' | 'tv';
  onChangePack: (id: ColorPackId) => void;
  onChangeMode: (mode: ColorMode) => void;
  onResetTheme: () => void;
  onToggleDisplayMode: () => void;
}

function makeActionId(seat: number, prefix: string): string {
  return `p${seat}_${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

type TacticalTool = 'TORPEDO' | 'SONAR' | 'REPAIR' | 'CHARGE';
type PlayTab = 'action' | 'deduce' | 'intel' | 'goal';

export function PlayView({ packId, mode, onChangePack, onChangeMode, onResetTheme }: Props) {
  const [view, setView] = useState<ClientView | null>(null);
  const [playerName, setPlayerName] = useState('');
  const [lobbyTab, setLobbyTab] = useState<'join' | 'reclaim'>('join');
  const [reclaimSeat, setReclaimSeat] = useState<SeatId>(0);
  const [reclaimPin, setReclaimPin] = useState('');
  const [activeTab, setActiveTab] = useState<PlayTab>('action');

  // 2-step confirmation state
  const [selectedDeploy, setSelectedDeploy] = useState<Coord | null>(null);
  const [selectedDir, setSelectedDir] = useState<Direction | null>(null);
  const [selectedSilent, setSelectedSilent] = useState(false);
  const [tacticalTool, setTacticalTool] = useState<TacticalTool>('TORPEDO');
  const [selectedTarget, setSelectedTarget] = useState<Coord | null>(null);

  // Mobile map ergonomics
  const [zoom, setZoom] = useState<1 | 1.6 | 2.2>(1);
  const [focusArea, setFocusArea] = useState<'ALL' | 'SELF' | 'CORE' | SectorId>('ALL');
  const [fullscreenMap, setFullscreenMap] = useState(false);

  // Deduction overlay toggles & personal memo pins
  const [visibleRivals, setVisibleRivals] = useState<number[]>([]);
  const [memoMode, setMemoMode] = useState(false);
  const [memoMarks, setMemoMarks] = useState<string[]>([]);

  // Feedback & Modals
  const [reasonToast, setReasonToast] = useState<string | null>(null);
  const [personalToast, setPersonalToast] = useState<{ title: string; subtitle?: string } | null>(null);
  const [muted, setMuted] = useState(() => audioManager.isMuted());
  const [showAppearance, setShowAppearance] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showRules, setShowRules] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const prevNeedsActionRef = useRef(false);
  const hasInteractedRef = useRef(false);

  const safeVibrate = (pattern: number[]) => {
    if (!hasInteractedRef.current) return;
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // ignore
    }
  };

  const flashReason = (msg: string) => {
    setReasonToast(msg);
    audioManager.playSfx('error');
    setTimeout(() => {
      setReasonToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  };

  useEffect(() => {
    audioManager.setPhoneMode(true);
    const markInteracted = () => {
      hasInteractedRef.current = true;
    };
    window.addEventListener('pointerdown', markInteracted, { once: true, passive: true });
    let savedToken: string | undefined;
    try {
      savedToken = localStorage.getItem(TOKEN_STORAGE_KEY) || undefined;
    } catch {
      savedToken = undefined;
    }

    const socket = io({
      auth: { role: 'client', ...(savedToken ? { token: savedToken } : {}) },
      reconnection: true,
    });
    socketRef.current = socket;

    socket.on('state:client', (next: ClientView) => {
      setView(next);
      if (next.needsAction && !prevNeedsActionRef.current) {
        audioManager.playSfx('turn');
        safeVibrate([40, 40, 40]);
      }
      prevNeedsActionRef.current = next.needsAction;
    });

    socket.on('notice:personal', (notice: { kind: string; title: string; subtitle?: string }) => {
      setPersonalToast({ title: notice.title, ...(notice.subtitle ? { subtitle: notice.subtitle } : {}) });
      audioManager.playSfx('ping');
      safeVibrate([60, 40, 80]);
      setTimeout(() => {
        setPersonalToast((cur) => (cur?.title === notice.title ? null : cur));
      }, 5000);
    });

    socket.on('session:revoked', (info: { reason?: string }) => {
      try {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
      } catch {
        // ignore
      }
      setReasonToast(info.reason ?? '別の端末がこの席を引き継ぎました');
    });

    socket.on('connect', () => {
      socket.emit('sync:request');
    });

    const onVis = () => {
      if (document.visibilityState === 'visible') {
        socket.emit('sync:request');
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      window.removeEventListener('pointerdown', markInteracted);
      document.removeEventListener('visibilitychange', onVis);
      socket.disconnect();
    };
  }, []);

  // Reset preview selections cleanly when phase/round shifts
  useEffect(() => {
    if (!view) return;
    setSelectedDir(null);
    setSelectedSilent(false);
    setSelectedTarget(null);
    if (view.phase !== 'DEPLOY') setSelectedDeploy(null);
  }, [view?.phase, view?.round]);

  // Compute honest candidate coordinate sets for all rivals
  const rivalDeductions = useMemo(() => {
    if (!view || view.viewerSeat === null || !view.self) return [];
    return view.activeSeats
      .filter((s) => s !== view.viewerSeat)
      .map((s) => {
        const p = view.players.find((pl) => pl.seatId === s)!;
        const cells = deduceCandidateCells({
          targetSeat: s,
          publicMoves: p.publicMoves,
          tacticalLog: view.tacticalLog,
          leaderSectorPings: view.leaderSectorPings,
          currentRound: view.round,
          currentMineRing: view.mineRing,
          personalIntel: view.self?.intelLog ?? [],
        });
        return { seatId: s, name: p.name, emblem: p.emblem, cells };
      });
  }, [view]);

  const activeOverlays = useMemo(
    () =>
      rivalDeductions
        .filter((d) => visibleRivals.includes(d.seatId))
        .map((d) => ({ seatId: d.seatId, cells: d.cells })),
    [rivalDeductions, visibleRivals]
  );

  const toggleRivalOverlay = (seatId: number) => {
    audioManager.playSfx('tap');
    setVisibleRivals((prev) =>
      prev.includes(seatId) ? prev.filter((id) => id !== seatId) : [...prev, seatId]
    );
  };

  const sendAction = (action: ActionPayload) => {
    audioManager.unlock();
    socketRef.current?.emit('action:submit', action, (res?: { ok?: boolean; error?: string }) => {
      if (res && !res.ok && res.error) {
        flashReason(res.error);
      } else {
        audioManager.playSfx(
          action.type === 'SUBMIT_MOVE' && action.silent
            ? 'silent'
            : action.type === 'SUBMIT_TACTICAL' && action.tactical.kind === 'TORPEDO'
              ? 'torpedo'
              : 'confirm'
        );
        setSelectedDir(null);
        setSelectedSilent(false);
        setSelectedTarget(null);
        setSelectedDeploy(null);
        setFullscreenMap(false);
      }
    });
  };

  const handleJoinSeat = (seatId: SeatId) => {
    audioManager.unlock();
    const defName = SEAT_DEFS[seatId]!.defaultName;
    socketRef.current?.emit(
      'seat:join',
      { seatId, name: playerName.trim() || defName },
      (res?: { ok?: boolean; token?: string; view?: ClientView; error?: string }) => {
        if (res?.ok && res.token) {
          try {
            localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
          } catch {
            // ignore
          }
          (socketRef.current!.auth as Record<string, unknown>).token = res.token;
          if (res.view) setView(res.view);
          audioManager.playSfx('confirm');
        } else {
          flashReason(res?.error ?? '参加できませんでした');
        }
      }
    );
  };

  const handleReclaim = () => {
    audioManager.unlock();
    if (!/^\d{4}$/.test(reclaimPin)) {
      flashReason('TV画面に表示されている4桁の数字を入力してください');
      return;
    }
    socketRef.current?.emit(
      'seat:reclaim',
      { seatId: reclaimSeat, pin: reclaimPin },
      (res?: { ok?: boolean; token?: string; view?: ClientView; error?: string }) => {
        if (res?.ok && res.token) {
          try {
            localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
          } catch {
            // ignore
          }
          (socketRef.current!.auth as Record<string, unknown>).token = res.token;
          if (res.view) setView(res.view);
          setReclaimPin('');
          audioManager.playSfx('confirm');
        } else {
          flashReason(res?.error ?? '引き継ぎに失敗しました');
        }
      }
    );
  };

  const handleMapTap = (coord: Coord) => {
    if (!view || !view.self) return;
    audioManager.unlock();
    if (memoMode) {
      const k = coordKey(coord);
      setMemoMarks((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
      audioManager.playSfx('tap');
      return;
    }
    if (view.phase === 'DEPLOY' && !view.self.deployConfirmed) {
      const isle = getIslandAt(coord);
      if (isle) {
        flashReason(`島（${isle.name}）の上には潜伏できません`);
        return;
      }
      if (getResourceTier(coord) === 'CORE') {
        flashReason('中央コア（E5〜F6）は初期配置に選べません');
        return;
      }
      setSelectedDeploy(coord);
      audioManager.playSfx('tap');
      return;
    }
    if (view.phase === 'TACTICAL' && view.currentTurnSeat === view.viewerSeat) {
      if (tacticalTool === 'TORPEDO') {
        if (view.self.energy < TORPEDO_COST) {
          flashReason(`魚雷発射にはENが${TORPEDO_COST}必要です（あと${TORPEDO_COST - view.self.energy}不足）`);
          return;
        }
        if (view.self.pos) {
          const check = isValidTorpedoTarget(view.self.pos, coord, view.mineRing);
          if (!check.ok) {
            flashReason(check.reason ?? 'この座標には撃てません');
            return;
          }
        }
        setSelectedTarget(coord);
        audioManager.playSfx('tap');
      } else if (tacticalTool === 'SONAR') {
        if (view.self.energy < SONAR_COST) {
          flashReason(`ソナー探査にはENが${SONAR_COST}必要です（あと${SONAR_COST - view.self.energy}不足）`);
          return;
        }
        if (!isValidWater(coord, view.mineRing)) {
          flashReason('島や機雷封鎖海域は探査中心に選べません');
          return;
        }
        setSelectedTarget(coord);
        audioManager.playSfx('tap');
      }
    }
  };

  const handleToggleMute = () => {
    setMuted(audioManager.toggleMute());
  };

  if (!view) {
    return (
      <div className="play-root" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <p className="muted">接続中...</p>
      </div>
    );
  }

  // Unseated view: first-come join (lobby) OR 4-digit PIN reclaim (ALWAYS accessible mid-game!)
  if (view.viewerSeat === null || !view.self) {
    const isLobby = view.phase === 'LOBBY';
    const joinedHumans = view.players.filter((p) => p.joined && !p.isBot);

    return (
      <div className="play-root" onClick={() => audioManager.unlock()}>
        <div className="play-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <SubEmblemSvg emblem="orca" color="var(--blue)" size={24} />
            <strong style={{ fontSize: '1.05rem' }}>キャプテン・ソナー</strong>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-sm btn-neutral" onClick={() => setShowAppearance(true)}>外観</button>
            <button type="button" className="btn btn-sm btn-neutral" onClick={handleToggleMute}>{muted ? '消音' : '音ON'}</button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button
            type="button"
            className={`btn btn-sm ${lobbyTab === 'join' ? 'btn-blue' : 'btn-neutral'}`}
            onClick={() => setLobbyTab('join')}
          >
            新規参加
          </button>
          <button
            type="button"
            className={`btn btn-sm ${lobbyTab === 'reclaim' ? 'btn-purple' : 'btn-neutral'}`}
            onClick={() => setLobbyTab('reclaim')}
          >
            PINで途中復帰
          </button>
        </div>

        {reasonToast && <div className="reason-toast">{reasonToast}</div>}

        {lobbyTab === 'join' ? (
          <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {isLobby ? (
              <>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.88rem' }}>
                  <span>表示名（空欄なら艦名）</span>
                  <input
                    className="input-field"
                    value={playerName}
                    maxLength={16}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder="例：たろう"
                  />
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {ALL_SEATS.map((seatId) => {
                    const p = view.players.find((pl) => pl.seatId === seatId)!;
                    const def = SEAT_DEFS[seatId]!;
                    const taken = p.joined;
                    return (
                      <button
                        key={seatId}
                        type="button"
                        className="surface"
                        style={{
                          padding: 12,
                          border: 'none',
                          cursor: taken ? 'not-allowed' : 'pointer',
                          opacity: taken ? 0.55 : 1,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 6,
                          color: 'var(--neutral-4)',
                          backgroundColor: 'var(--neutral-0)',
                        }}
                        onClick={() => {
                          if (taken) {
                            flashReason(`${p.name}は既に使用中です`);
                            return;
                          }
                          handleJoinSeat(seatId);
                        }}
                      >
                        <SubEmblemSvg emblem={def.emblem} color={def.tokenVar} size={28} />
                        <span style={{ fontSize: '0.92rem' }}>{taken ? p.name : def.defaultName}</span>
                        <span className="muted" style={{ fontSize: '0.74rem' }}>{taken ? (p.isBot ? 'AI席' : '使用中') : 'タップで参加'}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <p style={{ fontSize: '0.9rem' }}>
                  試合が進行中です。別スマホから再参加・引き継ぎする場合は「PINで途中復帰」タブをお使いください。
                </p>
                <button type="button" className="btn btn-purple" onClick={() => setLobbyTab('reclaim')}>
                  PINで席を引き継ぐ
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p className="muted" style={{ fontSize: '0.84rem' }}>
              TV画面に表示されている自分の席の4桁PINを入力すると、いつでも別スマホへ引き継げます。
            </p>
            {joinedHumans.length === 0 ? (
              <p className="muted" style={{ fontSize: '0.86rem' }}>現在、引き継ぎ可能な人間プレイヤー席がありません。</p>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {joinedHumans.map((p) => {
                    const def = SEAT_DEFS[p.seatId]!;
                    return (
                      <button
                        key={p.seatId}
                        type="button"
                        className={`btn btn-sm ${reclaimSeat === p.seatId ? 'btn-purple' : 'btn-neutral'}`}
                        onClick={() => setReclaimSeat(p.seatId)}
                      >
                        <SubEmblemSvg emblem={def.emblem} color={def.tokenVar} size={18} />
                        {p.name}
                      </button>
                    );
                  })}
                </div>
                <input
                  className="input-field num"
                  inputMode="numeric"
                  maxLength={4}
                  value={reclaimPin}
                  onChange={(e) => setReclaimPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="4桁PIN（例：4829）"
                />
                <button type="button" className="btn btn-purple" onClick={handleReclaim}>
                  この席を引き継ぐ
                </button>
              </>
            )}
          </div>
        )}

        <button type="button" className="btn btn-neutral" onClick={() => setShowRules(true)}>
          ルール説明・AI実践デモを見る
        </button>

        {showAppearance && (
          <AppearanceModal
            packId={packId}
            mode={mode}
            onChangePack={onChangePack}
            onChangeMode={onChangeMode}
            onReset={onResetTheme}
            onClose={() => setShowAppearance(false)}
          />
        )}
        {showRules && <OnboardingOverlay initialTab="slides" onClose={() => setShowRules(false)} />}
      </div>
    );
  }

  const self = view.self;
  const meDef = SEAT_DEFS[self.seatId]!;
  const myPlayer = view.players.find((p) => p.seatId === self.seatId)!;
  const isMyTactical = view.phase === 'TACTICAL' && view.currentTurnSeat === self.seatId;
  const pres = view.presentation;

  // Map preview props
  const mapPreviewKind =
    view.phase === 'DEPLOY'
      ? 'DEPLOY'
      : isMyTactical && (tacticalTool === 'TORPEDO' || tacticalTool === 'SONAR')
        ? tacticalTool
        : null;
  const mapPreviewCoord = view.phase === 'DEPLOY' ? selectedDeploy : selectedTarget;

  const renderMapControls = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 4 }}>
          {([1, 1.6, 2.2] as const).map((z) => (
            <button
              key={z}
              type="button"
              className={`btn btn-sm ${zoom === z ? 'btn-blue' : 'btn-neutral'}`}
              style={{ minHeight: 34, padding: '3px 9px', fontSize: '0.76rem' }}
              onClick={() => setZoom(z)}
            >
              {z === 1 ? '全体' : `${z}×`}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            className={`btn btn-sm ${memoMode ? 'btn-purple' : 'btn-neutral'}`}
            style={{ minHeight: 34, padding: '3px 9px', fontSize: '0.76rem' }}
            onClick={() => setMemoMode((m) => !m)}
          >
            {memoMode ? '★メモ中' : 'メモ'}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-neutral"
            style={{ minHeight: 34, padding: '3px 9px', fontSize: '0.76rem' }}
            onClick={() => setFullscreenMap((f) => !f)}
          >
            {fullscreenMap ? '縮小' : '全画面'}
          </button>
        </div>
      </div>

      <div className="sector-chip-row">
        {[
          { id: 'ALL' as const, label: '全海域' },
          ...(self.pos ? [{ id: 'SELF' as const, label: '自艦' }] : []),
          { id: 'CORE' as const, label: '中央資源' },
          ...SECTOR_DEFS.map((s) => ({ id: s.id, label: s.shortName })),
        ].map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={`btn btn-sm ${focusArea === chip.id ? 'btn-blue' : 'btn-neutral'}`}
            style={{ minHeight: 32, padding: '2px 10px', fontSize: '0.74rem' }}
            onClick={() => setFocusArea(chip.id)}
          >
            {chip.label}
          </button>
        ))}
      </div>
    </div>
  );

  const renderConfirmFooter = () => {
    if (view.phase === 'DEPLOY' && !self.deployConfirmed && selectedDeploy) {
      return (
        <div className="sticky-confirm-bar">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.9rem' }}>
            <span>初期潜伏位置：<strong className="num">{coordLabel(selectedDeploy)}</strong></span>
            <button type="button" className="btn btn-sm btn-neutral" onClick={() => setSelectedDeploy(null)}>取消</button>
          </div>
          <button
            type="button"
            className="btn btn-green"
            onClick={() => sendAction({ actionId: makeActionId(self.seatId, 'dep'), type: 'SUBMIT_DEPLOY', coord: selectedDeploy })}
          >
            この海域に潜伏を確定
          </button>
        </div>
      );
    }

    if (view.phase === 'NAVIGATION' && !self.moveConfirmed && selectedDir && self.pos) {
      const dest = moveCoord(self.pos, selectedDir);
      const tier = getResourceTier(dest);
      const enDelta = selectedSilent ? -SILENT_COST : 1;
      const tierNote = tier === 'CORE' ? ' ／ コア+2点・+1EN' : tier === 'RING' ? ' ／ 資源+1点' : '';
      return (
        <div className="sticky-confirm-bar">
          <div style={{ fontSize: '0.88rem' }}>
            {DIRECTION_DEFS[selectedDir].arrow}{DIRECTION_DEFS[selectedDir].label}へ移動（<span className="num">{coordLabel(dest)}</span>）・
            {selectedSilent ? '無音（方角秘匿）' : '通常'}（EN {enDelta > 0 ? `+${enDelta}` : enDelta}{tierNote}）
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-neutral" onClick={() => setSelectedDir(null)}>取消</button>
            <button
              type="button"
              className="btn btn-green"
              style={{ flex: 1 }}
              onClick={() =>
                sendAction({
                  actionId: makeActionId(self.seatId, 'mv'),
                  type: 'SUBMIT_MOVE',
                  direction: selectedDir,
                  silent: selectedSilent,
                })
              }
            >
              潜航を確定
            </button>
          </div>
        </div>
      );
    }

    if (isMyTactical && (tacticalTool === 'TORPEDO' || tacticalTool === 'SONAR') && selectedTarget) {
      return (
        <div className="sticky-confirm-bar">
          <div style={{ fontSize: '0.88rem' }}>
            {tacticalTool === 'TORPEDO'
              ? `魚雷発射：${coordLabel(selectedTarget)}（周囲1マス爆風 / -${TORPEDO_COST}EN）`
              : `ソナー探査：${coordLabel(selectedTarget)}中心（3×3秘匿 / -${SONAR_COST}EN）`}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-neutral" onClick={() => setSelectedTarget(null)}>取消</button>
            <button
              type="button"
              className={`btn ${tacticalTool === 'TORPEDO' ? 'btn-coral' : 'btn-purple'}`}
              style={{ flex: 1 }}
              onClick={() =>
                sendAction({
                  actionId: makeActionId(self.seatId, tacticalTool),
                  type: 'SUBMIT_TACTICAL',
                  tactical: { kind: tacticalTool, target: selectedTarget },
                })
              }
            >
              {tacticalTool === 'TORPEDO' ? '魚雷を発射！' : 'ソナーを探査'}
            </button>
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="play-root" onClick={() => audioManager.unlock()}>
      {/* Header */}
      <div className="play-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <SubEmblemSvg emblem={meDef.emblem} color={meDef.tokenVar} size={22} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.96rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {myPlayer.name}
              {self.pos && <span className="num muted" style={{ marginLeft: 6, fontSize: '0.84rem' }}>{coordLabel(self.pos)}</span>}
            </div>
            <div className="num" style={{ fontSize: '0.76rem', display: 'flex', gap: 8 }}>
              <span>HP {self.hp}/{MAX_HP}</span>
              <span>EN {self.energy}/{MAX_ENERGY}</span>
              <span>{self.publicScore}点</span>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <button type="button" className="btn btn-sm btn-neutral" style={{ padding: '4px 8px' }} onClick={() => setShowGuide(true)}>早見</button>
          <button type="button" className="btn btn-sm btn-neutral" style={{ padding: '4px 8px' }} onClick={() => setShowAppearance(true)}>外観</button>
          <button type="button" className="btn btn-sm btn-neutral" style={{ padding: '4px 8px' }} onClick={handleToggleMute}>{muted ? '消音' : '音'}</button>
        </div>
      </div>

      {/* Phase / Waiting bar */}
      <div
        className={`surface ${view.needsAction ? 'pulse-turn' : ''}`}
        style={{
          padding: '8px 12px',
          fontSize: '0.84rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          backgroundColor: view.needsAction ? 'color-mix(in srgb, var(--blue) 22%, var(--neutral-1))' : 'var(--neutral-1)',
        }}
      >
        <span>{view.phase === 'LOBBY' ? 'TV画面で開始をお待ちください' : view.waitingText}</span>
        {view.round > 0 && <span className="num muted">R{view.round}/{view.maxRounds}</span>}
      </div>

      {personalToast && (
        <div className="notice-toast">
          <div><strong>{personalToast.title}</strong></div>
          {personalToast.subtitle && <div style={{ fontSize: '0.84rem' }}>{personalToast.subtitle}</div>}
        </div>
      )}
      {reasonToast && <div className="reason-toast">{reasonToast}</div>}

      {view.phase === 'LOBBY' ? (
        <div className="surface" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2>参加完了！</h2>
          <p className="muted" style={{ fontSize: '0.88rem' }}>
            TV画面でホストが「作戦開始」を押すと、手番順の抽選が始まります。待っている間にルールや早見表も確認できます。
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="btn btn-sm btn-purple" onClick={() => setShowRules(true)}>ルール・AIデモ</button>
            <button
              type="button"
              className="btn btn-sm btn-coral"
              onClick={() => {
                socketRef.current?.emit('seat:leave', () => {
                  try {
                    localStorage.removeItem(TOKEN_STORAGE_KEY);
                  } catch {
                    // ignore
                  }
                });
              }}
            >
              退席する
            </button>
          </div>
        </div>
      ) : view.phase === 'FINALE' ? (
        <FinaleView scores={view.finaleScores} stage={view.finaleStage} isHost={false} />
      ) : (
        <>
          {/* Mobile Tabs */}
          <div className="play-tabs">
            {([
              { id: 'action' as const, label: '作戦盤' },
              { id: 'deduce' as const, label: '推理' },
              { id: 'intel' as const, label: `極秘(${self.intelLog.length})` },
              { id: 'goal' as const, label: '目標' },
            ]).map((t) => (
              <button
                key={t.id}
                type="button"
                className={`btn play-tab ${activeTab === t.id ? 'btn-blue' : 'btn-neutral'}`}
                onClick={() => setActiveTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {activeTab === 'action' && (
            <>
              {/* Compact controls + 44dvh+ ocean map */}
              {renderMapControls()}
              <div className="map-frame" style={{ height: '44dvh', minHeight: 280 }}>
                <OceanMapSvg
                  mode="phone"
                  mineRing={view.mineRing}
                  round={view.round}
                  myPos={self.pos}
                  myEmblem={meDef.emblem}
                  mySeatId={self.seatId}
                  myTrail={self.trail}
                  previewMoveDir={view.phase === 'NAVIGATION' ? selectedDir : null}
                  previewCoord={mapPreviewCoord}
                  previewKind={mapPreviewKind}
                  lastBlast={view.lastBlast}
                  highlightSector={pres?.highlightSector ?? view.lastHighlightSector}
                  candidateOverlays={activeOverlays}
                  memoMarks={memoMarks}
                  onCellTap={handleMapTap}
                  focusArea={focusArea}
                  zoom={zoom}
                />
              </div>

              {/* Phase Controls */}
              {pres ? (
                <div className="surface" style={{ padding: 14, textAlign: 'center' }}>
                  <p>TV画面の演出にご注目ください…</p>
                  <p className="muted" style={{ fontSize: '0.82rem', marginTop: 4 }}>{pres.title}</p>
                </div>
              ) : view.phase === 'DEPLOY' ? (
                <div className="surface" style={{ padding: 12, fontSize: '0.88rem' }}>
                  {self.deployConfirmed ? (
                    <span>初期潜伏（<span className="num">{self.pos ? coordLabel(self.pos) : '—'}</span>）完了。他艦を待っています…</span>
                  ) : (
                    <span>マップの海マス（島・中央コアE5〜F6以外）をタップして、秘密の初期座標を選んでください。</span>
                  )}
                </div>
              ) : view.phase === 'NAVIGATION' ? (
                <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {self.moveConfirmed ? (
                    <span style={{ fontSize: '0.9rem' }}>今ラウンドの潜航を確定済みです。全艦の入力完了を待っています…</span>
                  ) : (
                    <>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${!selectedSilent ? 'btn-blue' : 'btn-neutral'}`}
                          style={{ flex: 1 }}
                          onClick={() => setSelectedSilent(false)}
                        >
                          通常潜航（+1EN）
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${selectedSilent ? 'btn-purple' : 'btn-neutral'}`}
                          style={{ flex: 1 }}
                          onClick={() => {
                            if (self.energy < SILENT_COST) {
                              flashReason(`無音潜航にはENが${SILENT_COST}必要です（あと${SILENT_COST - self.energy}不足）`);
                              return;
                            }
                            setSelectedSilent(true);
                          }}
                        >
                          無音潜航（-{SILENT_COST}EN）
                        </button>
                      </div>

                      <div className="dir-pad">
                        <div />
                        {(['N'] as Direction[]).map((d) => renderDirBtn(d))}
                        <div />
                        {(['W'] as Direction[]).map((d) => renderDirBtn(d))}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.78rem' }} className="muted num">
                          {self.pos ? coordLabel(self.pos) : '—'}
                        </div>
                        {(['E'] as Direction[]).map((d) => renderDirBtn(d))}
                        <div />
                        {(['S'] as Direction[]).map((d) => renderDirBtn(d))}
                        <div />
                      </div>
                    </>
                  )}
                </div>
              ) : isMyTactical ? (
                <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${tacticalTool === 'TORPEDO' ? 'btn-coral' : 'btn-neutral'}`}
                      onClick={() => {
                        if (self.energy < TORPEDO_COST) {
                          flashReason(`魚雷発射にはENが${TORPEDO_COST}必要です（あと${TORPEDO_COST - self.energy}不足）`);
                          return;
                        }
                        setTacticalTool('TORPEDO');
                        setSelectedTarget(null);
                      }}
                    >
                      魚雷（-{TORPEDO_COST}EN）
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${tacticalTool === 'SONAR' ? 'btn-purple' : 'btn-neutral'}`}
                      onClick={() => {
                        if (self.energy < SONAR_COST) {
                          flashReason(`ソナー探査にはENが${SONAR_COST}必要です（あと${SONAR_COST - self.energy}不足）`);
                          return;
                        }
                        setTacticalTool('SONAR');
                        setSelectedTarget(null);
                      }}
                    >
                      ソナー（-{SONAR_COST}EN）
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-green"
                      onClick={() => {
                        if (self.energy < REPAIR_COST) {
                          flashReason(`応急修理にはENが${REPAIR_COST}必要です（あと${REPAIR_COST - self.energy}不足）`);
                          return;
                        }
                        if (self.hp >= MAX_HP) {
                          flashReason('HPはすでに満タン（4/4）です');
                          return;
                        }
                        sendAction({
                          actionId: makeActionId(self.seatId, 'repair'),
                          type: 'SUBMIT_TACTICAL',
                          tactical: { kind: 'REPAIR' },
                        });
                      }}
                    >
                      応急修理（-{REPAIR_COST}EN）
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-yellow"
                      onClick={() =>
                        sendAction({
                          actionId: makeActionId(self.seatId, 'charge'),
                          type: 'SUBMIT_TACTICAL',
                          tactical: { kind: 'CHARGE' },
                        })
                      }
                    >
                      蓄電待機（+1EN）
                    </button>
                  </div>
                  <p className="muted" style={{ fontSize: '0.8rem' }}>
                    {tacticalTool === 'TORPEDO'
                      ? '上のマップで赤い射程内（距離2〜5マス）をタップすると爆風3×3をプレビューします。'
                      : '上のマップで探査中心をタップすると周囲3×3を秘匿スキャンします。'}
                  </p>
                </div>
              ) : (
                <div className="surface" style={{ padding: 12, fontSize: '0.86rem' }}>
                  <span>他の潜水艦の戦術アクション中です。今のうちに「推理」タブで敵の位置を絞り込めます！</span>
                </div>
              )}

              {renderConfirmFooter()}
            </>
          )}

          {activeTab === 'deduce' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span style={{ fontSize: '0.88rem' }}>敵艦の位置候補（公開情報＋自分のソナーから自動算出）</span>
                <p className="muted" style={{ fontSize: '0.78rem' }}>
                  オンにした敵艦の候補マスが作戦盤・推理マップに色付きで重なります。
                </p>
                {rivalDeductions.map((d) => {
                  const active = visibleRivals.includes(d.seatId);
                  return (
                    <button
                      key={d.seatId}
                      type="button"
                      className={`btn btn-sm ${active ? 'btn-blue' : 'btn-neutral'}`}
                      style={{ justifyContent: 'space-between' }}
                      onClick={() => toggleRivalOverlay(d.seatId)}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <SubEmblemSvg emblem={d.emblem} color={`var(--player-${d.seatId})`} size={18} />
                        {d.name}
                      </span>
                      <span className="num">候補 {d.cells.length} マス {active ? '表示中' : ''}</span>
                    </button>
                  );
                })}
              </div>

              <div className="map-frame" style={{ height: '42dvh', minHeight: 260 }}>
                <OceanMapSvg
                  mode="phone"
                  mineRing={view.mineRing}
                  round={view.round}
                  myPos={self.pos}
                  myEmblem={meDef.emblem}
                  mySeatId={self.seatId}
                  myTrail={self.trail}
                  candidateOverlays={activeOverlays}
                  memoMarks={memoMarks}
                  onCellTap={(c) => {
                    const k = coordKey(c);
                    setMemoMarks((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
                    audioManager.playSfx('tap');
                  }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem' }}>
                <span className="muted">マスをタップすると★メモピンを付け外しできます</span>
                {memoMarks.length > 0 && (
                  <button type="button" className="btn btn-sm btn-neutral" onClick={() => setMemoMarks([])}>メモ消去</button>
                )}
              </div>
            </div>
          )}

          {activeTab === 'intel' && (
            <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h3>あなただけの極秘ログ</h3>
              {self.intelLog.length === 0 ? (
                <p className="muted" style={{ fontSize: '0.86rem' }}>
                  まだ極秘通知はありません。ソナー探査の結果や緊急再浮上後の新座標はここに記録されます。
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {self.intelLog.map((item) => (
                    <div key={item.id} style={{ padding: 10, borderRadius: 12, backgroundColor: 'var(--neutral-0)', fontSize: '0.86rem' }}>
                      <div className="num muted" style={{ fontSize: '0.74rem' }}>R{item.round}</div>
                      <div>{item.message}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'goal' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="chip" style={{ backgroundColor: 'var(--yellow)', color: 'var(--yellow-fg)', alignSelf: 'flex-start' }}>
                  秘密目標（+{self.secretObjective.bonus}点）
                </span>
                <h3>{self.secretObjective.name}</h3>
                <p style={{ fontSize: '0.88rem' }}>{self.secretObjective.desc}</p>
                <div className="num" style={{ fontSize: '0.9rem', color: self.secretObjective.met ? 'var(--text-green)' : 'var(--neutral-3)' }}>
                  進捗：{self.secretObjective.progressLabel} {self.secretObjective.met ? '（達成！）' : ''}
                </div>
              </div>

              <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <h3>訪問済みの海域</h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {SECTOR_DEFS.map((s) => {
                    const visited = self.visitedSectors.includes(s.id);
                    return (
                      <span
                        key={s.id}
                        className="chip"
                        style={{
                          backgroundColor: visited ? 'var(--green)' : 'var(--neutral-0)',
                          color: visited ? 'var(--green-fg)' : 'var(--neutral-3)',
                        }}
                      >
                        {s.shortName} {visited ? '済' : '未'}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Fullscreen Map Modal */}
      {fullscreenMap && (
        <div className="fullscreen-map-modal">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <strong>全画面マップ</strong>
            <button type="button" className="btn btn-sm btn-neutral" onClick={() => setFullscreenMap(false)}>閉じる</button>
          </div>
          {renderMapControls()}
          <div className="fullscreen-map-canvas">
            <OceanMapSvg
              mode="phone"
              mineRing={view.mineRing}
              round={view.round}
              myPos={self.pos}
              myEmblem={meDef.emblem}
              mySeatId={self.seatId}
              myTrail={self.trail}
              previewMoveDir={view.phase === 'NAVIGATION' ? selectedDir : null}
              previewCoord={mapPreviewCoord}
              previewKind={mapPreviewKind}
              lastBlast={view.lastBlast}
              candidateOverlays={activeOverlays}
              memoMarks={memoMarks}
              onCellTap={handleMapTap}
              focusArea={focusArea}
              zoom={zoom}
            />
          </div>
          {renderConfirmFooter()}
        </div>
      )}

      {showAppearance && (
        <AppearanceModal
          packId={packId}
          mode={mode}
          onChangePack={onChangePack}
          onChangeMode={onChangeMode}
          onReset={onResetTheme}
          onClose={() => setShowAppearance(false)}
        />
      )}
      {showGuide && <QuickGuideModal onClose={() => setShowGuide(false)} />}
      {showRules && <OnboardingOverlay initialTab="slides" onClose={() => setShowRules(false)} />}
    </div>
  );

  function renderDirBtn(dir: Direction) {
    const def = DIRECTION_DEFS[dir];
    const dest = self.pos ? moveCoord(self.pos, dir) : null;
    const ok = dest ? isValidWater(dest, view!.mineRing) : false;
    const isle = dest ? getIslandAt(dest) : undefined;
    const mined = dest ? isMined(dest, view!.mineRing) : false;
    const isSelected = selectedDir === dir;

    return (
      <button
        key={dir}
        type="button"
        className={`btn ${isSelected ? 'btn-blue' : 'btn-neutral'}`}
        style={{
          minHeight: 52,
          opacity: ok ? 1 : 0.45,
          padding: '8px 6px',
        }}
        onClick={() => {
          if (!ok) {
            if (isle) flashReason(`島（${isle.name}）があるため${def.label}へ進めません`);
            else if (mined) flashReason(`機雷封鎖海域のため${def.label}へ進めません`);
            else flashReason(`海域端のため${def.label}へ進めません`);
            return;
          }
          setSelectedDir(dir);
          audioManager.playSfx('tap');
        }}
      >
        {def.arrow}{def.label}
      </button>
    );
  }
}

// Re-export ALL_DIRECTIONS reference to keep unused check clear
void ALL_DIRECTIONS;
