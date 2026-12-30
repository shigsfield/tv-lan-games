import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  BORDER_MAP,
  CLAN_LIST,
  CLAN_MAP,
  MOBILE_DEFAULT_VIEWBOX,
  PROVINCE_MAP,
  PROVINCES,
  REGION_CHIPS,
  SEAT_LABELS,
  TOTAL_ROUNDS,
  getLandNeighbors,
  getTokenKindName,
  getTokenShortLabel,
} from '../../shared/constants';
import type {
  ClanId,
  ClientView,
  CombatToken,
  SeatId,
  TerritoryCardDef,
} from '../../shared/types';
import { audioManager } from '../audio/audioManager';
import { AppearanceModal } from '../components/AppearanceModal';
import { FinaleView } from '../components/FinaleView';
import { ClanCrestSvg, SeatEmblemSvg, TokenIconSvg } from '../components/MotifIcons';
import { OnboardingOverlay } from '../components/OnboardingOverlay';
import { QuickGuideModal } from '../components/QuickGuideModal';
import { RokuganMapSvg } from '../components/RokuganMapSvg';
import type { ColorMode, ColorPackId } from '../styles/colorPacks';

interface Props {
  packId: ColorPackId;
  mode: ColorMode;
  displayMode: 'mac' | 'tv';
  onChangePack: (id: ColorPackId) => void;
  onChangeMode: (m: ColorMode) => void;
  onResetTheme: () => void;
  onToggleDisplayMode: () => void;
}

const TOKEN_STORAGE_KEY = 'rokugan_seat_token';
const mkId = () => `pl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

type PlayTab = 'hand' | 'map' | 'tactics' | 'sim';
type AbilityMode = null | 'scout' | 'shugenja' | 'first_peek' | 'first_discard' | 'scorpion_peek' | 'phoenix_swap' | { kind: 'territory'; card: TerritoryCardDef } | { kind: 'shadow'; card: TerritoryCardDef };

function getStoredToken(): string | undefined {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || undefined;
  } catch {
    return undefined;
  }
}

function storeToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function PlayView({
  packId,
  mode,
  onChangePack,
  onChangeMode,
  onResetTheme,
}: Props) {
  const socketRef = useRef<Socket | null>(null);
  const [view, setView] = useState<ClientView | null>(null);
  const [connected, setConnected] = useState(false);
  const [playerName, setPlayerName] = useState(() => {
    try {
      return localStorage.getItem('rokugan_player_name') || '';
    } catch {
      return '';
    }
  });
  const [reclaimPin, setReclaimPin] = useState('');
  const [reclaimSeat, setReclaimSeat] = useState<SeatId | null>(null);
  const [muted, setMuted] = useState(() => audioManager.isMuted());
  const [showAppearance, setShowAppearance] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [confirmLobby, setConfirmLobby] = useState(false);
  const [reasonMsg, setReasonMsg] = useState<string | null>(null);
  const [personalNotice, setPersonalNotice] = useState<{ title: string; subtitle?: string } | null>(null);

  // Active play controls
  const [tab, setTab] = useState<PlayTab>('hand');
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [attachedBlessingId, setAttachedBlessingId] = useState<string | null>(null);
  const [pendingMove, setPendingMove] = useState<{
    placement: 'border' | 'province';
    targetId: string;
    attackTargetProvinceId?: string;
    label: string;
  } | null>(null);
  const [abilityMode, setAbilityMode] = useState<AbilityMode>(null);
  const [phoenixHandTokenId, setPhoenixHandTokenId] = useState<string | null>(null);

  // Map zoom / pan / fullscreen state
  const [regionKey, setRegionKey] = useState<string>('all');
  const [zoom, setZoom] = useState<1 | 1.6 | 2.2>(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [fullscreenMap, setFullscreenMap] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  // Zero-downtime simulator state
  const [simProvId, setSimProvId] = useState<string>('emerald_city');
  const [simAtkStr, setSimAtkStr] = useState<number>(3);
  const [simBlessStr, setSimBlessStr] = useState<number>(0);

  const prevTurnRef = useRef<boolean>(false);

  // Phone audio mode: personal cue SFX ONLY (no BGM loop)
  useEffect(() => {
    audioManager.setPhoneMode(true);
    const unlockOnce = () => audioManager.unlock();
    window.addEventListener('pointerdown', unlockOnce, { once: true });
    return () => window.removeEventListener('pointerdown', unlockOnce);
  }, []);

  const showReason = (msg: string) => {
    setReasonMsg(msg);
    audioManager.playSfx('error');
    setTimeout(() => setReasonMsg((cur) => (cur === msg ? null : cur)), 3200);
  };

  // Socket.io lifecycle + auto-reconnect on connect & visibilitychange
  useEffect(() => {
    const sock = io({ auth: { role: 'client', token: getStoredToken() } });
    socketRef.current = sock;

    sock.on('connect', () => {
      setConnected(true);
      sock.emit('sync:request');
    });
    sock.on('disconnect', () => setConnected(false));
    sock.on('state:client', (v: ClientView) => {
      setView(v);
    });
    sock.on('notice:personal', (notice: { kind: string; title: string; subtitle?: string }) => {
      setPersonalNotice({ title: notice.title, ...(notice.subtitle ? { subtitle: notice.subtitle } : {}) });
      audioManager.playSfx('scout');
      navigator.vibrate?.([40, 30, 40]);
    });
    sock.on('session:revoked', (payload: { reason?: string }) => {
      storeToken(null);
      showReason(payload.reason ?? '別の端末へ席が移動しました');
    });

    const onVis = () => {
      if (document.visibilityState === 'visible') {
        const tok = getStoredToken();
        sock.auth = { role: 'client', token: tok };
        if (!sock.connected) sock.connect();
        else sock.emit('sync:request');
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      document.removeEventListener('visibilitychange', onVis);
      sock.disconnect();
      socketRef.current = null;
    };
  }, []);

  const mySeat = view?.viewerSeat ?? null;
  const me = view && mySeat !== null ? view.players[mySeat] : null;
  const isMyTurn = Boolean(
    view &&
      mySeat !== null &&
      !view.activePresentation &&
      ((view.phase === 'PLACEMENT' && view.currentTurnSeat === mySeat) ||
        (view.phase === 'UPKEEP_DRAGON' && view.currentTurnSeat === mySeat) ||
        (view.phase === 'UPKEEP_TERRITORY' && view.currentTurnSeat === mySeat) ||
        (view.phase === 'SETUP_CHOICE' && me && (!me.secretObjective || me.setupPicksRemaining > 0)))
  );

  // Cue SFX + vibration when my turn arrives
  useEffect(() => {
    if (isMyTurn && !prevTurnRef.current) {
      audioManager.playSfx('turn');
      navigator.vibrate?.(55);
    }
    prevTurnRef.current = isMyTurn;
  }, [isMyTurn]);

  const sendAction = (payload: Record<string, unknown>, onOk?: () => void) => {
    socketRef.current?.emit(
      'action:submit',
      { ...payload, actionId: mkId() },
      (res: { ok?: boolean; error?: string }) => {
        if (!res?.ok) {
          showReason(res?.error ?? '操作を実行できませんでした');
        } else {
          audioManager.playSfx('place');
          onOk?.();
        }
      }
    );
  };

  const handleJoinSeat = (seatId: SeatId) => {
    const clean = playerName.trim() || `大名${SEAT_LABELS[seatId]}`;
    try {
      localStorage.setItem('rokugan_player_name', clean);
    } catch {
      // ignore
    }
    socketRef.current?.emit(
      'seat:join',
      { seatId, name: clean },
      (res: { ok?: boolean; token?: string; view?: ClientView; error?: string }) => {
        if (!res?.ok || !res.token) {
          showReason(res?.error ?? '着席できませんでした');
          return;
        }
        storeToken(res.token);
        if (socketRef.current) socketRef.current.auth = { role: 'client', token: res.token };
        if (res.view) setView(res.view);
        audioManager.playSfx('turn');
      }
    );
  };

  const handleReclaimSeat = (seatId: SeatId) => {
    if (!/^\d{4}$/.test(reclaimPin)) {
      showReason('TV画面に表示されている4桁PINを入力してください');
      return;
    }
    socketRef.current?.emit(
      'seat:reclaim',
      { seatId, pin: reclaimPin },
      (res: { ok?: boolean; token?: string; view?: ClientView; error?: string }) => {
        if (!res?.ok || !res.token) {
          showReason(res?.error ?? 'PINが一致しません');
          return;
        }
        storeToken(res.token);
        if (socketRef.current) socketRef.current.auth = { role: 'client', token: res.token };
        if (res.view) setView(res.view);
        setReclaimPin('');
        setReclaimSeat(null);
        audioManager.playSfx('turn');
      }
    );
  };

  const selectedToken: CombatToken | null =
    view?.myHand.find((t) => t.id === selectedTokenId) ?? null;

  const seatClans: Record<number, ClanId> = {};
  if (view) {
    for (const p of view.players) seatClans[p.seatId] = p.clanId;
  }

  // Compute cropped/zoomed SVG viewBox for mobile ergonomics
  const computedViewBox = useMemo(() => {
    const baseStr =
      regionKey === 'all'
        ? MOBILE_DEFAULT_VIEWBOX
        : (REGION_CHIPS.find((c) => c.key === regionKey)?.viewBox ?? MOBILE_DEFAULT_VIEWBOX);
    const [bx, by, bw, bh] = baseStr.split(' ').map(Number) as [number, number, number, number];
    const zw = bw / zoom;
    const zh = bh / zoom;
    const cx = bx + bw / 2 - pan.x;
    const cy = by + bh / 2 - pan.y;
    const clampedX = Math.max(0, Math.min(1000 - zw, cx - zw / 2));
    const clampedY = Math.max(0, Math.min(660 - zh, cy - zh / 2));
    return `${Math.round(clampedX)} ${Math.round(clampedY)} ${Math.round(zw)} ${Math.round(zh)}`;
  }, [regionKey, zoom, pan]);

  const onPanStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (zoom === 1) return;
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
  };
  const onPanMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || zoom === 1) return;
    const dx = (e.clientX - dragRef.current.startX) * (1.6 / zoom);
    const dy = (e.clientY - dragRef.current.startY) * (1.6 / zoom);
    setPan({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy });
  };
  const onPanEnd = () => {
    dragRef.current = null;
  };

  // Client-side validation helper mirroring engine rules for instant disabled-reason feedback
  const handleMapProvinceTap = (provinceId: string) => {
    if (!view || mySeat === null || !me) return;
    const pDef = PROVINCE_MAP[provinceId];
    const ps = view.provinces[provinceId];
    if (!pDef || !ps) return;

    if (view.activePresentation) {
      showReason('TV画面の演出が終わるまでお待ちください');
      return;
    }

    if (view.phase === 'SETUP_CHOICE') {
      if (me.setupPicksRemaining <= 0) {
        showReason('初期拠点の選択は完了しています');
        return;
      }
      if (ps.ownerSeat !== null) {
        showReason('すでに他家が確保している州です');
        return;
      }
      setPendingMove({
        placement: 'province',
        targetId: provinceId,
        label: `初期拠点「${pDef.name}」を確保`,
      });
      return;
    }

    if (abilityMode && typeof abilityMode === 'object') {
      if (abilityMode.kind === 'territory') {
        sendAction(
          { type: 'PLAY_TERRITORY_CARD', cardId: abilityMode.card.id, targetProvinceId: provinceId },
          () => setAbilityMode(null)
        );
      } else {
        sendAction(
          { type: 'USE_SHADOWLANDS_CARD', cardId: abilityMode.card.id, targetProvinceId: provinceId },
          () => setAbilityMode(null)
        );
      }
      return;
    }

    if (view.phase !== 'PLACEMENT' || view.currentTurnSeat !== mySeat) {
      showReason('今は他のプレイヤーの手番です');
      return;
    }
    if (!selectedToken) {
      showReason('先に「配置」タブで手札の駒を選んでください');
      return;
    }
    if (selectedToken.kind === 'blessing') {
      showReason('加護は盤面にある自分の伏せ駒をタップして乗せてください');
      return;
    }
    if (ps.specialToken === 'scorched' || ps.specialToken === 'peace') {
      showReason('焦土・平和印のある州には配置できません');
      return;
    }
    if (selectedToken.kind === 'army' && ps.ownerSeat !== mySeat) {
      showReason('陸軍で攻撃するなら州と州の間の丸い「陸境」をタップしてください');
      return;
    }
    if (selectedToken.kind === 'navy' && (ps.ownerSeat !== mySeat || (!pDef.isCoastal && ps.specialToken !== 'harbor'))) {
      showReason('海軍で攻撃するなら海沿いの「海」印をタップしてください（防衛は沿岸自領のみ）');
      return;
    }
    if (selectedToken.kind === 'diplomacy' && ps.ownerSeat !== mySeat) {
      showReason('外交トークンは自分の支配している州にのみ置けます');
      return;
    }
    if (selectedToken.kind === 'raid' && ps.ownerSeat === mySeat) {
      showReason('自領に襲撃トークンは置けません');
      return;
    }
    if (selectedToken.kind === 'raid') {
      const hasAdj = getLandNeighbors(provinceId).some((n) => view.provinces[n]?.ownerSeat === mySeat);
      const hasShin = view.placedTokens.some(
        (pt) => pt.placement === 'province' && pt.targetId === provinceId && pt.ownerSeat === mySeat && pt.token?.kind === 'shinobi'
      );
      if (!hasAdj && !hasShin) {
        showReason('襲撃は自領に隣接するか、自分の忍びがいる州でのみ発動します');
        return;
      }
    }

    const blessLabel = attachedBlessingId ? '＋加護' : '';
    setPendingMove({
      placement: 'province',
      targetId: provinceId,
      label: `「${pDef.name}」中央に ${getTokenShortLabel(selectedToken)}${blessLabel}`,
    });
  };

  const handleMapBorderTap = (borderId: string, provinceA: string, provinceB?: string) => {
    if (!view || mySeat === null || !me) return;
    if (view.activePresentation) {
      showReason('TV画面の演出が終わるまでお待ちください');
      return;
    }
    if (view.phase !== 'PLACEMENT' || view.currentTurnSeat !== mySeat) {
      showReason('今はあなたの配置手番ではありません');
      return;
    }
    if (!selectedToken) {
      showReason('先に手札から陸軍・海軍・おとりを選んでください');
      return;
    }
    const b = BORDER_MAP[borderId];
    if (!b) return;
    if (selectedToken.kind === 'shinobi' || selectedToken.kind === 'diplomacy' || selectedToken.kind === 'raid') {
      showReason(`${getTokenKindName(selectedToken.kind)}は州の中央をタップして配置します`);
      return;
    }
    if (selectedToken.kind === 'blessing') {
      showReason('加護は自分の伏せ駒をタップしてください');
      return;
    }
    if (b.kind === 'coastal') {
      if (selectedToken.kind === 'army') {
        showReason('海境には陸軍を置けません（海軍を使用）');
        return;
      }
      if (view.provinces[provinceA]?.ownerSeat === mySeat) {
        showReason('自領の海境には攻撃できません（中央に置いて防衛）');
        return;
      }
      setPendingMove({
        placement: 'border',
        targetId: borderId,
        attackTargetProvinceId: provinceA,
        label: `海から「${PROVINCE_MAP[provinceA]?.name}」へ ${getTokenShortLabel(selectedToken)}`,
      });
      return;
    }
    // Land border
    if (selectedToken.kind === 'navy') {
      showReason('陸境には海軍を置けません（陸軍を使用）');
      return;
    }
    const ownA = view.provinces[provinceA]?.ownerSeat === mySeat;
    const ownB = provinceB ? view.provinces[provinceB]?.ownerSeat === mySeat : false;
    if (!ownA && !ownB && !me.isRonin && selectedToken.kind === 'army') {
      showReason('自領と隣接する陸境からのみ進軍できます');
      return;
    }
    if (ownA && ownB) {
      showReason('両方とも自領のため攻撃できません');
      return;
    }
    const targetProv = ownA ? provinceB! : provinceA;
    setPendingMove({
      placement: 'border',
      targetId: borderId,
      attackTargetProvinceId: targetProv,
      label: `「${PROVINCE_MAP[targetProv]?.name}」へ ${getTokenShortLabel(selectedToken)} で進軍`,
    });
  };

  const handleMapTokenTap = (placedTokenId: string) => {
    if (!view || mySeat === null) return;
    const pt = view.placedTokens.find((t) => t.id === placedTokenId);
    if (!pt) return;

    if (abilityMode === 'scout') {
      sendAction({ type: 'USE_SCOUT', placedTokenId }, () => setAbilityMode(null));
      return;
    }
    if (abilityMode === 'shugenja') {
      sendAction({ type: 'USE_SHUGENJA', placedTokenId }, () => setAbilityMode(null));
      return;
    }
    if (abilityMode === 'first_peek') {
      sendAction({ type: 'USE_FIRST_PLAYER_CARD', targetPlacedTokenId: placedTokenId, mode: 'peek' }, () => setAbilityMode(null));
      return;
    }
    if (abilityMode === 'first_discard') {
      sendAction({ type: 'USE_FIRST_PLAYER_CARD', targetPlacedTokenId: placedTokenId, mode: 'discard' }, () => setAbilityMode(null));
      return;
    }
    if (abilityMode === 'scorpion_peek') {
      sendAction({ type: 'USE_SCORPION_PEEK', placedTokenId }, () => setAbilityMode(null));
      return;
    }
    if (abilityMode === 'phoenix_swap') {
      if (!phoenixHandTokenId) {
        showReason('先に入れ替えたい手札の駒を選んでください');
        return;
      }
      sendAction({ type: 'USE_PHOENIX_SWAP', handTokenId: phoenixHandTokenId, placedTokenId }, () => {
        setAbilityMode(null);
        setPhoenixHandTokenId(null);
      });
      return;
    }
    if (abilityMode && typeof abilityMode === 'object' && abilityMode.kind === 'shadow') {
      sendAction({ type: 'USE_SHADOWLANDS_CARD', cardId: abilityMode.card.id, targetPlacedTokenId: placedTokenId }, () => setAbilityMode(null));
      return;
    }

    if (selectedToken?.kind === 'blessing') {
      if (pt.ownerSeat !== mySeat) {
        showReason('加護は自分の駒にのみ乗せられます');
        return;
      }
      if (pt.blessing) {
        showReason('すでに加護が乗っています');
        return;
      }
      setPendingMove({
        placement: 'province',
        targetId: placedTokenId,
        label: `自分の駒に「加護 +${selectedToken.strength}」を付与`,
      });
      return;
    }

    showReason(
      pt.token
        ? `この駒は「${getTokenShortLabel(pt.token)}」です`
        : '相手の裏向き駒です（「戦術」タブの斥候や修験者で干渉できます）'
    );
  };

  const confirmPendingMove = () => {
    if (!pendingMove || !view) return;
    if (view.phase === 'SETUP_CHOICE') {
      sendAction({ type: 'PICK_SETUP_PROVINCE', provinceId: pendingMove.targetId }, () => setPendingMove(null));
      return;
    }
    if (!selectedToken) return;
    sendAction(
      {
        type: 'PLACE_COMBAT_TOKEN',
        tokenId: selectedToken.id,
        placement: pendingMove.placement,
        targetId: pendingMove.targetId,
        ...(pendingMove.attackTargetProvinceId ? { attackTargetProvinceId: pendingMove.attackTargetProvinceId } : {}),
        ...(attachedBlessingId && selectedToken.kind !== 'blessing' ? { blessingTokenId: attachedBlessingId } : {}),
      },
      () => {
        setPendingMove(null);
        setSelectedTokenId(null);
        setAttachedBlessingId(null);
        setFullscreenMap(false);
      }
    );
  };

  const renderMapBlock = (isFull: boolean) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: isFull ? 1 : undefined, minHeight: isFull ? 0 : undefined }}>
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
        {REGION_CHIPS.map((rc) => (
          <button
            key={rc.key}
            type="button"
            className={`btn btn-sm ${regionKey === rc.key ? 'btn-blue' : 'btn-neutral'}`}
            style={{ flexShrink: 0, minHeight: 34, padding: '4px 10px' }}
            onClick={() => {
              setRegionKey(rc.key);
              setPan({ x: 0, y: 0 });
            }}
          >
            {rc.label}
          </button>
        ))}
        <button
          type="button"
          className="btn btn-sm btn-neutral"
          style={{ flexShrink: 0, minHeight: 34, padding: '4px 10px' }}
          onClick={() => {
            setZoom((z) => (z === 1 ? 1.6 : z === 1.6 ? 2.2 : 1));
            setPan({ x: 0, y: 0 });
          }}
        >
          拡大 {zoom}×
        </button>
      </div>

      <div
        className={isFull ? 'fullscreen-map-canvas' : 'map-frame'}
        style={isFull ? undefined : { height: '42dvh', minHeight: 260, touchAction: zoom > 1 ? 'none' : 'manipulation' }}
        onPointerDown={onPanStart}
        onPointerMove={onPanMove}
        onPointerUp={onPanEnd}
        onPointerCancel={onPanEnd}
      >
        {view && (
          <RokuganMapSvg
            provinces={view.provinces}
            placedTokens={view.placedTokens}
            seatClans={seatClans}
            territoryCardOwners={view.territoryCardOwners}
            highlightProvinceIds={view.lastMove?.provinceIds ?? []}
            highlightBorderIds={view.lastMove?.borderIds ?? []}
            selectedProvinceId={pendingMove?.placement === 'province' ? pendingMove.targetId : null}
            selectedBorderId={pendingMove?.placement === 'border' ? pendingMove.targetId : null}
            viewBox={computedViewBox}
            interactive
            showTerritoryLabels={zoom >= 1.6}
            onProvinceClick={handleMapProvinceTap}
            onBorderClick={handleMapBorderTap}
            onTokenClick={handleMapTokenTap}
          />
        )}
      </div>
    </div>
  );

  const takenClans = new Set(view ? view.players.filter((p) => p.joined && p.seatId !== mySeat).map((p) => p.clanId) : []);

  return (
    <div className="play-root">
      {/* Compact Header */}
      <header className="play-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          {me ? (
            <>
              <SeatEmblemSvg emblem={me.emblem} color={`var(--player-${me.seatId})`} size={16} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '0.94rem' }}>
                {me.name}（{CLAN_MAP[me.clanId].shortName}）
              </span>
            </>
          ) : (
            <span style={{ fontSize: '0.96rem' }}>ロクガン参加</span>
          )}
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 99,
              flexShrink: 0,
              backgroundColor: connected ? 'var(--mark-green)' : 'var(--coral)',
            }}
          />
        </div>
        <div style={{ display: 'flex', gap: 5 }}>
          <button type="button" className="btn btn-sm btn-neutral" style={{ padding: '4px 9px', minHeight: 34 }} onClick={() => setShowGuide(true)}>
            早見
          </button>
          <button type="button" className="btn btn-sm btn-neutral" style={{ padding: '4px 9px', minHeight: 34 }} onClick={() => setShowAppearance(true)}>
            外観
          </button>
          <button
            type="button"
            className="btn btn-sm btn-neutral"
            style={{ padding: '4px 9px', minHeight: 34 }}
            onClick={() => setMuted(audioManager.toggleMute())}
          >
            {muted ? '消音' : '音'}
          </button>
          {view && view.phase !== 'LOBBY' && mySeat !== null && (
            <button type="button" className="btn btn-sm btn-coral" style={{ padding: '4px 9px', minHeight: 34 }} onClick={() => setConfirmLobby(true)}>
              中断
            </button>
          )}
        </div>
      </header>

      {/* Toasts */}
      {reasonMsg && <div className="reason-toast">{reasonMsg}</div>}
      {personalNotice && (
        <div className="notice-toast" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <div>{personalNotice.title}</div>
            {personalNotice.subtitle && <div style={{ fontSize: '0.82rem' }}>{personalNotice.subtitle}</div>}
          </div>
          <button type="button" className="btn btn-sm btn-neutral" onClick={() => setPersonalNotice(null)}>OK</button>
        </div>
      )}

      {/* Wait / Connection state */}
      {!view ? (
        <div className="surface" style={{ padding: 24, textAlign: 'center' }}>接続中…</div>
      ) : mySeat === null ? (
        /* Unseated: First-come Lobby Join OR Mid-Game 4-Digit PIN Reclaim */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2>{view.phase === 'LOBBY' ? '席を選んで参加' : '4桁PINで途中再参加'}</h2>
            {view.phase === 'LOBBY' && (
              <input
                type="text"
                placeholder="名前を入力（例：たろう）"
                value={playerName}
                maxLength={16}
                onChange={(e) => setPlayerName(e.target.value)}
                style={{
                  width: '100%',
                  minHeight: 44,
                  padding: '8px 12px',
                  borderRadius: 12,
                  border: '1px solid var(--neutral-2)',
                  background: 'var(--neutral-0)',
                  color: 'var(--neutral-4)',
                  fontSize: '1rem',
                  fontFamily: 'var(--font-ui)',
                }}
              />
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {view.players.map((p) => {
                const canJoin = view.phase === 'LOBBY' && !p.joined;
                const canReclaim = p.joined && !p.isBot;
                return (
                  <div
                    key={p.seatId}
                    style={{
                      padding: 12,
                      borderRadius: 14,
                      background: 'var(--neutral-0)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <SeatEmblemSvg emblem={p.emblem} color={p.joined ? `var(--player-${p.seatId})` : 'var(--neutral-2)'} size={16} />
                        <span>席 {SEAT_LABELS[p.seatId]}</span>
                        {p.joined && <span className="muted">{p.name}（{CLAN_MAP[p.clanId].shortName}）</span>}
                      </span>
                      {canJoin && (
                        <button type="button" className="btn btn-sm btn-green" onClick={() => handleJoinSeat(p.seatId)}>
                          着席する
                        </button>
                      )}
                      {canReclaim && (
                        <button
                          type="button"
                          className="btn btn-sm btn-blue"
                          onClick={() => setReclaimSeat((cur) => (cur === p.seatId ? null : p.seatId))}
                        >
                          再参加
                        </button>
                      )}
                    </div>
                    {reclaimSeat === p.seatId && (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          type="tel"
                          inputMode="numeric"
                          maxLength={4}
                          placeholder="TVの4桁PIN"
                          value={reclaimPin}
                          onChange={(e) => setReclaimPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          className="num"
                          style={{
                            flex: 1,
                            minHeight: 44,
                            padding: '6px 10px',
                            borderRadius: 10,
                            border: '1px solid var(--neutral-2)',
                            background: 'var(--neutral-1)',
                            color: 'var(--neutral-4)',
                            fontSize: '1.1rem',
                          }}
                        />
                        <button type="button" className="btn btn-sm btn-yellow" onClick={() => handleReclaimSeat(p.seatId)}>
                          引き継ぐ
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <button type="button" className="btn btn-neutral btn-sm" onClick={() => setShowOnboarding(true)}>
              ルール説明＆AIデモを見る
            </button>
          </div>
        </div>
      ) : view.phase === 'LOBBY' && me ? (
        /* Seated in Lobby: Choose Clan */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2>氏族を選ぶ</h2>
              <button
                type="button"
                className="btn btn-sm btn-neutral"
                onClick={() => {
                  socketRef.current?.emit('seat:leave', () => {
                    storeToken(null);
                  });
                }}
              >
                退席
              </button>
            </div>
            <p className="muted" style={{ fontSize: '0.82rem' }}>TV画面から「開戦する」を押すと始まります</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {CLAN_LIST.map((clan) => {
                const isMine = me.clanId === clan.id;
                const isTaken = takenClans.has(clan.id);
                return (
                  <button
                    key={clan.id}
                    type="button"
                    className={`btn ${isMine ? 'btn-blue' : 'btn-neutral'}`}
                    style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '10px 12px', borderRadius: 14, height: 'auto', whiteSpace: 'normal' }}
                    disabled={isTaken}
                    onClick={() => sendAction({ type: 'SELECT_CLAN', clanId: clan.id })}
                  >
                    <ClanCrestSvg clanId={clan.id} size={22} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '0.92rem' }}>
                        {clan.name} {isTaken ? '（選択済）' : isMine ? '（選択中）' : ''}
                      </div>
                      <div style={{ fontSize: '0.74rem', opacity: 0.85 }}>
                        固有：{clan.specialToken.label} / {clan.abilityName}：{clan.abilityShort}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : view.phase === 'FINALE' ? (
        <FinaleView scores={view.finaleScores} stage={view.finaleStage} isHost={false} />
      ) : view.phase === 'SETUP_CHOICE' && me ? (
        /* Setup: Secret Objective Choice + 2 Starting Provinces */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {!me.secretObjective ? (
            <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h2>秘密目標を1つ選ぶ</h2>
              <p className="muted" style={{ fontSize: '0.82rem' }}>他のプレイヤーには試合終了まで秘密です</p>
              {view.mySecretObjectiveOptions.map((obj) => (
                <button
                  key={obj.id}
                  type="button"
                  className="btn btn-yellow"
                  style={{ flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left', borderRadius: 16, padding: 14, whiteSpace: 'normal' }}
                  onClick={() => sendAction({ type: 'CHOOSE_SECRET_OBJECTIVE', objectiveId: obj.id })}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                    <span>{obj.name}</span>
                    <span className="num">+{obj.honor}</span>
                  </div>
                  <span style={{ fontSize: '0.8rem', opacity: 0.85 }}>{obj.shortDesc}</span>
                </button>
              ))}
            </div>
          ) : me.setupPicksRemaining > 0 ? (
            <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h2>初期拠点をあと <span className="num">{me.setupPicksRemaining}</span> 州選ぶ</h2>
              <p className="muted" style={{ fontSize: '0.8rem' }}>
                残りの州は本拠地の周囲へ自動配置されます（空いている州をタップ）
              </p>
              {renderMapBlock(false)}
              {pendingMove && (
                <div className="sticky-confirm-bar">
                  <div>{pendingMove.label}</div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="btn btn-neutral" style={{ flex: 1 }} onClick={() => setPendingMove(null)}>取消</button>
                    <button type="button" className="btn btn-green" style={{ flex: 1 }} onClick={confirmPendingMove}>確定</button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="surface" style={{ padding: 18, textAlign: 'center' }}>
              <p>準備完了！他の大名の選択を待っています…</p>
            </div>
          )}
        </div>
      ) : me ? (
        /* Active Game: 4-tab Phone Controller */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Turn Status Banner */}
          <div
            className={isMyTurn ? 'pulse-turn' : undefined}
            style={{
              padding: '8px 12px',
              borderRadius: 14,
              backgroundColor: view.activePresentation
                ? 'var(--yellow)'
                : isMyTurn
                  ? 'var(--blue)'
                  : 'var(--neutral-1)',
              color: view.activePresentation
                ? 'var(--yellow-fg)'
                : isMyTurn
                  ? 'var(--blue-fg)'
                  : 'var(--neutral-4)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '0.86rem',
            }}
          >
            <span>
              {view.activePresentation
                ? 'TV画面の演出中…'
                : isMyTurn
                  ? 'あなたの手番です！'
                  : view.waitingMessage}
            </span>
            <span className="num">R{view.round}/{TOTAL_ROUNDS}</span>
          </div>

          {/* Dragon Upkeep Prompt */}
          {view.phase === 'UPKEEP_DRAGON' && view.currentTurnSeat === mySeat && (
            <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h3>龍の慧眼：山札に戻す1枚を選択</h3>
              <div className="hand-grid">
                {view.myHand.map((tok) => (
                  <button
                    key={tok.id}
                    type="button"
                    className="token-btn"
                    disabled={tok.kind === 'bluff'}
                    onClick={() => {
                      if (tok.kind === 'bluff') {
                        showReason('おとりは山札に戻せません');
                        return;
                      }
                      sendAction({ type: 'DRAGON_RETURN_TOKEN', tokenId: tok.id });
                    }}
                  >
                    <TokenIconSvg kind={tok.kind} size={20} />
                    <span className="num" style={{ fontSize: '0.86rem' }}>{getTokenShortLabel(tok)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Territory Card Upkeep Prompt */}
          {view.phase === 'UPKEEP_TERRITORY' && view.currentTurnSeat === mySeat && (
            <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h3>地方札の発動またはパス</h3>
              {view.myTerritoryCards
                .filter((c) => !c.isShadowlands)
                .map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    className="btn btn-purple"
                    style={{ flexDirection: 'column', alignItems: 'flex-start', borderRadius: 14, whiteSpace: 'normal', textAlign: 'left' }}
                    onClick={() => {
                      if (card.needsProvince) {
                        setAbilityMode({ kind: 'territory', card });
                        setTab('map');
                        showReason(`「${card.name}」の対象州をマップでタップしてください`);
                      } else {
                        sendAction({ type: 'PLAY_TERRITORY_CARD', cardId: card.id });
                      }
                    }}
                  >
                    <span>{card.name}</span>
                    <span style={{ fontSize: '0.76rem', opacity: 0.9 }}>{card.shortDesc}</span>
                  </button>
                ))}
              <button
                type="button"
                className="btn btn-neutral"
                onClick={() => sendAction({ type: 'PASS_TERRITORY_PHASE' })}
              >
                パス（配置フェーズへ）
              </button>
            </div>
          )}

          {/* 4-Tab Bar */}
          <div className="play-tabs">
            {(
              [
                ['hand', '配置'],
                ['map', '盤面'],
                ['tactics', '戦術'],
                ['sim', '試算'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={`btn play-tab ${tab === k ? 'btn-blue' : 'btn-neutral'}`}
                onClick={() => setTab(k)}
              >
                {label}
              </button>
            ))}
          </div>

          {abilityMode && (
            <div className="notice-toast" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: '0.82rem' }}>
                能力ターゲット選択中 — マップの州または駒をタップしてください
              </span>
              <button type="button" className="btn btn-sm btn-neutral" onClick={() => setAbilityMode(null)}>取消</button>
            </div>
          )}

          {tab === 'hand' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="surface" style={{ padding: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontSize: '0.88rem' }}>手札（残り <span className="num">{view.myHand.length}</span> 枚）</span>
                  <span className="muted num" style={{ fontSize: '0.76rem' }}>
                    {(view.placementTurnsTakenBySeat[mySeat] ?? 0)}/5手
                  </span>
                </div>
                <div className="hand-grid">
                  {view.myHand.map((tok) => {
                    const selected = selectedTokenId === tok.id;
                    return (
                      <button
                        key={tok.id}
                        type="button"
                        className={`token-btn ${selected ? 'selected' : ''}`}
                        onClick={() => {
                          setSelectedTokenId(selected ? null : tok.id);
                          setAttachedBlessingId(null);
                          setPendingMove(null);
                          audioManager.playSfx('tap');
                        }}
                      >
                        <TokenIconSvg kind={tok.kind} size={20} />
                        <span className="num" style={{ fontSize: '0.9rem' }}>{getTokenShortLabel(tok)}</span>
                        {tok.isClanSpecial && <span style={{ fontSize: '0.68rem', opacity: 0.85 }}>固有</span>}
                      </button>
                    );
                  })}
                </div>

                {/* Optional Blessing attach shortcut */}
                {selectedToken &&
                  (selectedToken.kind === 'army' || selectedToken.kind === 'navy' || selectedToken.kind === 'shinobi') &&
                  view.myHand.some((t) => t.kind === 'blessing') && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10, alignItems: 'center' }}>
                      <span className="muted" style={{ fontSize: '0.78rem' }}>同時加護：</span>
                      {view.myHand
                        .filter((t) => t.kind === 'blessing')
                        .map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            className={`btn btn-sm ${attachedBlessingId === b.id ? 'btn-yellow' : 'btn-neutral'}`}
                            onClick={() => setAttachedBlessingId((cur) => (cur === b.id ? null : b.id))}
                          >
                            +{b.strength}
                          </button>
                        ))}
                    </div>
                  )}
              </div>

              {selectedToken && (
                <div className="surface" style={{ padding: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: '0.84rem' }}>
                    選択中：<strong>{getTokenShortLabel(selectedToken)}</strong> — 下のマップで配置先をタップ
                  </span>
                  <button type="button" className="btn btn-sm btn-blue" onClick={() => setFullscreenMap(true)}>
                    全画面
                  </button>
                </div>
              )}

              {renderMapBlock(false)}
            </div>
          )}

          {tab === 'map' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="muted" style={{ fontSize: '0.8rem' }}>
                  {selectedToken ? `選択中：${getTokenShortLabel(selectedToken)}` : '駒は「配置」タブで選択'}
                </span>
                <button type="button" className="btn btn-sm btn-blue" onClick={() => setFullscreenMap(true)}>
                  全画面で操作
                </button>
              </div>
              {renderMapBlock(false)}
            </div>
          )}

          {tab === 'tactics' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {view.mySecretObjective && (
                <div className="surface" style={{ padding: 12 }}>
                  <div className="muted" style={{ fontSize: '0.76rem' }}>あなたの秘密目標（非公開）</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>{view.mySecretObjective.name}</span>
                    <span className="chip" style={{ background: 'var(--yellow)', color: 'var(--yellow-fg)' }}>
                      +{view.mySecretObjective.honor}
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: '0.8rem', marginTop: 2 }}>{view.mySecretObjective.shortDesc}</div>
                </div>
              )}

              <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <h3 style={{ fontSize: '0.94rem' }}>使い切り札・氏族能力</h3>
                <button
                  type="button"
                  className="btn btn-purple"
                  disabled={me.scoutCards <= 0 || !isMyTurn || view.phase !== 'PLACEMENT'}
                  onClick={() => {
                    setAbilityMode('scout');
                    setTab('map');
                    showReason('偵察する他家の裏向き駒をタップしてください');
                  }}
                >
                  斥候札で覗き見（残り {me.scoutCards}）
                </button>
                <button
                  type="button"
                  className="btn btn-coral"
                  disabled={me.shugenjaCards <= 0 || !isMyTurn || view.phase !== 'PLACEMENT'}
                  onClick={() => {
                    setAbilityMode('shugenja');
                    setTab('map');
                    showReason('除去する他家の裏向き駒をタップしてください');
                  }}
                >
                  修験者札で撃破（残り {me.shugenjaCards}）
                </button>
                {me.hasFirstPlayerCard && (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-yellow btn-sm"
                      style={{ flex: 1 }}
                      disabled={view.myFirstPlayerUsedThisRound || !isMyTurn || view.phase !== 'PLACEMENT'}
                      onClick={() => { setAbilityMode('first_peek'); setTab('map'); }}
                    >
                      先手札：偵察
                    </button>
                    <button
                      type="button"
                      className="btn btn-yellow btn-sm"
                      style={{ flex: 1 }}
                      disabled={view.myFirstPlayerUsedThisRound || !isMyTurn || view.phase !== 'PLACEMENT'}
                      onClick={() => { setAbilityMode('first_discard'); setTab('map'); }}
                    >
                      先手札：除去
                    </button>
                  </div>
                )}

                {me.clanId === 'scorpion' && (
                  <button
                    type="button"
                    className="btn btn-blue"
                    disabled={view.myClanAbilityUsedThisRound || !isMyTurn || view.phase !== 'PLACEMENT'}
                    onClick={() => { setAbilityMode('scorpion_peek'); setTab('map'); }}
                  >
                    蠍の密偵：他家の裏向き駒を見る
                  </button>
                )}

                {me.clanId === 'phoenix' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div className="muted" style={{ fontSize: '0.78rem' }}>鳳凰の転移：入れ替える手札を選択→盤面の自駒をタップ</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {view.myHand.filter((t) => t.kind !== 'blessing').map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          className={`btn btn-sm ${phoenixHandTokenId === t.id ? 'btn-blue' : 'btn-neutral'}`}
                          disabled={view.myClanAbilityUsedThisRound || !isMyTurn || view.phase !== 'PLACEMENT'}
                          onClick={() => {
                            setPhoenixHandTokenId(t.id);
                            setAbilityMode('phoenix_swap');
                            setTab('map');
                          }}
                        >
                          {getTokenShortLabel(t)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {view.myTerritoryCards.filter((c) => c.isShadowlands).map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    className="btn btn-coral"
                    disabled={view.myShadowlandsUsedThisTurn || !isMyTurn || view.phase !== 'PLACEMENT'}
                    onClick={() => {
                      if (card.effect === 'shadow_south_oni') {
                        sendAction({ type: 'USE_SHADOWLANDS_CARD', cardId: card.id });
                      } else {
                        setAbilityMode({ kind: 'shadow', card });
                        setTab('map');
                      }
                    }}
                  >
                    影：{card.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'sim' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* Zero-downtime Battle Strength Simulator */}
              <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <h3 style={{ fontSize: '0.94rem' }}>合戦シミュレーション（他手番の予習）</h3>
                <select
                  value={simProvId}
                  onChange={(e) => setSimProvId(e.target.value)}
                  style={{
                    minHeight: 40,
                    padding: '6px 10px',
                    borderRadius: 10,
                    border: '1px solid var(--neutral-2)',
                    background: 'var(--neutral-0)',
                    color: 'var(--neutral-4)',
                  }}
                >
                  {PROVINCES.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}（花{p.flowers}・城+{p.printedDefense}）</option>
                  ))}
                </select>
                {(() => {
                  const pDef = PROVINCE_MAP[simProvId]!;
                  const ps = view.provinces[simProvId]!;
                  const defOwner = ps.ownerSeat !== null ? view.players[ps.ownerSeat] : null;
                  const mult = defOwner?.clanId === 'crab' ? 2 : 1;
                  const printed = me.clanId === 'unicorn' ? 0 : pDef.printedDefense;
                  const spec = ps.specialToken === 'def1_hon1' ? 1 : ps.specialToken === 'def2_hon1' ? 2 : 0;
                  const baseDef = printed + ps.faceupTokens * mult + spec;
                  const atk = simAtkStr + simBlessStr;
                  const wins = me.clanId === 'crane' ? atk >= baseDef : atk > baseDef;
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.84rem' }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span>攻撃駒</span>
                        <input type="range" min={1} max={6} value={simAtkStr} onChange={(e) => setSimAtkStr(Number(e.target.value))} style={{ flex: 1 }} />
                        <span className="num">{simAtkStr}</span>
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span>加護</span>
                        <input type="range" min={0} max={3} value={simBlessStr} onChange={(e) => setSimBlessStr(Number(e.target.value))} style={{ flex: 1 }} />
                        <span className="num">+{simBlessStr}</span>
                      </div>
                      <div style={{ padding: 10, borderRadius: 12, background: 'var(--neutral-0)', display: 'flex', justifyContent: 'space-between' }}>
                        <span className="num">攻 {atk} vs 既知防 {baseDef}</span>
                        <span style={{ color: wins ? 'var(--text-green)' : 'var(--text-coral)' }}>
                          {wins ? '無防備なら突破' : '要増援'}
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="surface" style={{ padding: 12 }}>
                <h3 style={{ fontSize: '0.92rem', marginBottom: 6 }}>自分の現在スコア（秘密目標除く）</h3>
                <div className="num" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem' }}>
                  <span>花 {me.liveFlowerHonor}</span>
                  <span>表 {me.liveFaceupHonor}</span>
                  <span>地方 {me.liveTerritoryHonor}</span>
                  <span>計 {me.liveFlowerHonor + me.liveFaceupHonor + me.liveTerritoryHonor}</span>
                </div>
              </div>
            </div>
          )}

          {/* Two-step Action Preview & Confirm Sticky Footer */}
          {pendingMove && !fullscreenMap && (
            <div className="sticky-confirm-bar">
              <div style={{ fontSize: '0.9rem' }}>{pendingMove.label}</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-neutral" style={{ flex: 1 }} onClick={() => setPendingMove(null)}>
                  キャンセル
                </button>
                <button type="button" className="btn btn-green" style={{ flex: 1 }} onClick={confirmPendingMove}>
                  確定する
                </button>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* Fullscreen Mobile Map Modal (88dvh+ with sticky confirm) */}
      {fullscreenMap && (
        <div className="fullscreen-map-modal">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.92rem' }}>
              {selectedToken ? `選択中：${getTokenShortLabel(selectedToken)}` : '盤面確認'}
            </span>
            <button type="button" className="btn btn-sm btn-neutral" onClick={() => setFullscreenMap(false)}>
              閉じる
            </button>
          </div>
          {reasonMsg && <div className="reason-toast">{reasonMsg}</div>}
          {renderMapBlock(true)}
          {pendingMove && (
            <div className="sticky-confirm-bar">
              <div style={{ fontSize: '0.88rem' }}>{pendingMove.label}</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-neutral" style={{ flex: 1 }} onClick={() => setPendingMove(null)}>取消</button>
                <button type="button" className="btn btn-green" style={{ flex: 1 }} onClick={confirmPendingMove}>確定</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modals */}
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
      {showOnboarding && <OnboardingOverlay onClose={() => setShowOnboarding(false)} />}

      {confirmLobby && (
        <div className="modal-backdrop" onClick={() => setConfirmLobby(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 380 }}>
            <h3 style={{ marginBottom: 8 }}>試合を中断してホームへ戻りますか？</h3>
            <p className="muted" style={{ fontSize: '0.84rem', marginBottom: 14 }}>全端末がロビーへ戻ります。</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-neutral" onClick={() => setConfirmLobby(false)}>続ける</button>
              <button
                type="button"
                className="btn btn-coral"
                onClick={() => {
                  setConfirmLobby(false);
                  sendAction({ type: 'RETURN_TO_LOBBY' });
                }}
              >
                戻る
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
