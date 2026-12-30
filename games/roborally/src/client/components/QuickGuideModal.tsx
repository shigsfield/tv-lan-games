import React from 'react';
import { CARD_INFO, TIE_BREAK_RULES_JP } from '../../shared/constants';

export const QuickGuideModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="surface modal-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="早見ガイド">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <h2>早見ガイド</h2>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            閉じる
          </button>
        </div>

        <div className="surface-inset" style={{ padding: 12, display: 'grid', gap: 6 }}>
          <h3>勝利条件</h3>
          <p style={{ fontSize: 14 }}>
            チェックポイント旗を <strong>旗1 → 旗2 → 旗3</strong> の順番どおりに踏めば即ゴールです。最大ラウンド終了時は合計スコアで決着します。
          </p>
        </div>

        <div className="surface-inset" style={{ padding: 12, display: 'grid', gap: 6 }}>
          <h3>カードの種類</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 6 }}>
            {Object.entries(CARD_INFO).map(([k, info]) => (
              <div key={k} style={{ fontSize: 13 }}>
                <span className="num" style={{ marginRight: 6 }}>{info.shortLabel}</span>
                <span>{info.label}: </span>
                <span className="muted">{info.desc}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="surface-inset" style={{ padding: 12, display: 'grid', gap: 6 }}>
          <h3>工場の床ギミック（毎レジスター終了時）</h3>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, display: 'grid', gap: 4 }}>
            <li><strong>コンベア（»）</strong>：矢印方向へ1マス移動（二重矢印の急行は2マス）。</li>
            <li><strong>回転ギア（↻ / ↺）</strong>：その場のロボットを90度回転させます。</li>
            <li><strong>レーザー</strong>：壁とロボット正面から発射。命中すると損傷+1。トップ走行中の機に当てるとボーナス+1E。</li>
            <li><strong>穴（ピット） / 損傷5</strong>：脱落せず、チェックポイントに損傷2で再起動（リブート）します。</li>
            <li><strong>修理パッド（＋）</strong>：レジスター終了時に損傷-1・エネルギー+1。</li>
            <li><strong>緊急修理（スマホ）</strong>：プログラム提出前にエネルギー2で損傷を最大2回復します。</li>
          </ul>
        </div>

        <div className="surface-inset" style={{ padding: 12, display: 'grid', gap: 6 }}>
          <h3>得点内訳と同点判定（タイブレーク）</h3>
          <p style={{ fontSize: 13 }}>
            旗1到達: 15点 / 旗2: 35点 / 旗3完走: 60点 ＋ 秘密指令: 8点 ＋ 残エネルギー×2点 ＋ レーザー命中×2点 ＋ プッシュ×1点 − リブート×4点
          </p>
          <div style={{ fontSize: 12 }} className="muted">
            {TIE_BREAK_RULES_JP.join(' → ')}
          </div>
        </div>
      </div>
    </div>
  );
};
