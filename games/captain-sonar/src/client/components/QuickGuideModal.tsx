import {
  CORE_RESOURCE_ENERGY,
  CORE_RESOURCE_SCORE,
  REBOOT_PENALTY_SCORE,
  REPAIR_COST,
  RING_RESOURCE_SCORE,
  SILENT_COST,
  SINK_BONUS_SCORE,
  SONAR_COST,
  TORPEDO_COST,
  TORPEDO_DIRECT_DAMAGE,
  TORPEDO_DIRECT_SCORE,
  TORPEDO_NEAR_DAMAGE,
  TORPEDO_NEAR_SCORE,
} from '../../shared/constants';

export function QuickGuideModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="早見ガイド" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <h2 style={{ fontSize: '1.2rem' }}>早見ガイド</h2>
          <button type="button" className="btn btn-neutral btn-sm" onClick={onClose}>閉じる</button>
        </div>

        <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <h3>勝利条件・同点判定</h3>
          <p style={{ fontSize: '0.88rem' }}>
            全8ラウンド終了時の合計得点で決着します。HP0になっても脱落せず、-{REBOOT_PENALTY_SCORE}点で別海域へ緊急再浮上（HP全回復）して続行できます。
          </p>
          <p className="muted" style={{ fontSize: '0.8rem' }}>
            同点時：①魚雷命中数 → ②海底資源点 → ③緊急再浮上の少なさ
          </p>
        </div>

        <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h3>エネルギー（最大6 EN）と行動</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px 12px', fontSize: '0.86rem' }}>
            <span>通常潜航（方角を公開）</span><span className="num">+1 EN</span>
            <span>無音潜航（方角を「？」で秘匿）</span><span className="num">-{SILENT_COST} EN</span>
            <span>魚雷発射（距離2〜5／周囲1マス爆風）</span><span className="num">-{TORPEDO_COST} EN</span>
            <span>ソナー探査（3×3を本人のみ秘匿確認）</span><span className="num">-{SONAR_COST} EN</span>
            <span>応急修理（HP +1 回復）</span><span className="num">-{REPAIR_COST} EN</span>
            <span>蓄電待機（戦術アクションを充電に）</span><span className="num">+1 EN</span>
          </div>
        </div>

        <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h3>得点とダメージ</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px 12px', fontSize: '0.86rem' }}>
            <span>魚雷 直撃（同マス）</span><span className="num">{TORPEDO_DIRECT_DAMAGE}dmg / +{TORPEDO_DIRECT_SCORE}点</span>
            <span>魚雷 至近弾（周囲1マス）</span><span className="num">{TORPEDO_NEAR_DAMAGE}dmg / +{TORPEDO_NEAR_SCORE}点</span>
            <span>緊急再浮上させた撃破ボーナス</span><span className="num">+{SINK_BONUS_SCORE}点</span>
            <span>中央コア（E5〜F6・反応公開）</span><span className="num">+{CORE_RESOURCE_SCORE}点 / +{CORE_RESOURCE_ENERGY}EN</span>
            <span>資源外周（D4〜G7・反応公開）</span><span className="num">+{RING_RESOURCE_SCORE}点</span>
            <span>自分が緊急再浮上した修理減点</span><span className="num">-{REBOOT_PENALTY_SCORE}点</span>
          </div>
        </div>

        <div className="surface" style={{ padding: 14, fontSize: '0.84rem' }}>
          <h3>機雷封鎖スケジュール</h3>
          <p className="muted" style={{ marginTop: 4 }}>
            第1〜3R：全海域（10×10） ／ 第4〜6R：外周1列が封鎖（8×8） ／ 第7〜8R：外周2列が封鎖（6×6）
          </p>
        </div>
      </div>
    </div>
  );
}
