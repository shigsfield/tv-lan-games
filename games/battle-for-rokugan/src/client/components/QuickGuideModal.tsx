import { CLAN_LIST } from '../../shared/constants';
import { ClanCrestSvg, TokenIconSvg } from './MotifIcons';

export function QuickGuideModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 700 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2>早見ガイド</h2>
          <button type="button" className="btn btn-neutral btn-sm" onClick={onClose}>閉じる</button>
        </div>

        <section className="surface" style={{ padding: 14, marginBottom: 12 }}>
          <h3 style={{ marginBottom: 6 }}>勝利条件と名誉計算（全5ラウンド終了後）</h3>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.88rem', lineHeight: 1.65 }}>
            <li>支配中の州にある「花」の合計（名誉印の加点含む）</li>
            <li>表向き支配トークン 1枚につき <strong className="num">+1</strong> 名誉（影の地は0点）</li>
            <li>通常地方（2〜3州）を全支配ごとに <strong className="num">+5</strong> 名誉（影の地は0点）</li>
            <li>秘密目標の達成ボーナス（<strong className="num">+6〜+9</strong> 名誉）</li>
            <li>同点判定：①支配地方数 → ②支配州数 → ③表向き支配数 → ④合戦勝利数</li>
          </ul>
        </section>

        <section className="surface" style={{ padding: 14, marginBottom: 12 }}>
          <h3 style={{ marginBottom: 8 }}>戦闘トークンの種類</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 8, fontSize: '0.84rem' }}>
            {[
              { kind: 'army' as const, title: '陸軍（1〜5 / 獅子6）', desc: '陸境で隣接州へ攻撃、または自領中央で防衛' },
              { kind: 'navy' as const, title: '海軍（1〜2 / 蟹3）', desc: '海境で沿岸（港含む）攻撃、または沿岸自領を守備' },
              { kind: 'shinobi' as const, title: '忍び（1〜2 / 蠍3）', desc: '距離無視でどの非封鎖州の中央にも攻防配置可' },
              { kind: 'blessing' as const, title: '加護（+1〜+3）', desc: '表向きで自駒に重ね、斥候・修験者・能力を無効化' },
              { kind: 'diplomacy' as const, title: '外交', desc: '自領を永久の「平和」州にし攻撃・侵攻を封じる' },
              { kind: 'raid' as const, title: '襲撃', desc: '隣接自領か自忍びと同州なら「焦土」化（外交に優先）' },
              { kind: 'bluff' as const, title: 'おとり', desc: '任意の伏せ駒に見せかける。解決時に手元へ戻る' },
            ].map((item) => (
              <div key={item.kind} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <TokenIconSvg kind={item.kind} size={18} />
                <div>
                  <div>{item.title}</div>
                  <div className="muted" style={{ fontSize: '0.78rem' }}>{item.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="surface" style={{ padding: 14, marginBottom: 12 }}>
          <h3 style={{ marginBottom: 6 }}>解決フェーズの厳密な順序</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: '0.82rem' }}>
            {['①一斉公開', '②おとり・無効駒除去', '③襲撃（焦土化）', '④外交（平和化）', '⑤合戦・防衛成功', '⑥地方札の獲得／返却'].map((s) => (
              <span key={s} className="chip" style={{ backgroundColor: 'var(--neutral-0)' }}>{s}</span>
            ))}
          </div>
        </section>

        <section className="surface" style={{ padding: 14 }}>
          <h3 style={{ marginBottom: 8 }}>全7大氏族の固有能力・固有駒</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8, fontSize: '0.82rem' }}>
            {CLAN_LIST.map((clan) => (
              <div key={clan.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: 8, borderRadius: 12, background: 'var(--neutral-0)' }}>
                <ClanCrestSvg clanId={clan.id} size={22} />
                <div>
                  <div>{clan.name} — 固有：{clan.specialToken.label}</div>
                  <div className="muted" style={{ fontSize: '0.76rem' }}>{clan.abilityName}：{clan.abilityShort}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
