import React from 'react';
import { CHAIN_IDS, CHAINS, SECRET_GOALS, SECRET_GOAL_IDS, formatMoney, getChainFinancials } from '../../shared/constants';

interface QuickGuideModalProps {
  open: boolean;
  onClose: () => void;
  myGoalId?: string | null;
}

export const QuickGuideModal: React.FC<QuickGuideModalProps> = ({ open, onClose, myGoalId }) => {
  if (!open) return null;

  const sizeRows = [2, 3, 4, 5, 6, 11, 21, 31, 41];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="ルール早見ガイド">
      <div className="modal-sheet">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>早見ガイド</h2>
          <button type="button" className="btn btn-neutral btn-sm" onClick={onClose}>
            閉じる
          </button>
        </div>

        <section className="surface" style={{ padding: 12 }}>
          <div style={{ fontSize: 14, marginBottom: 6 }}>手番の流れ</div>
          <ol style={{ margin: 0, paddingLeft: 20, fontSize: 13 }}>
            <li>手札からタイルを1枚配置（設立・拡大・合併）</li>
            <li>設立なら無料1株、合併なら吸収ホテルの1位/2位ボーナス支給</li>
            <li>存続ホテルの株を最大3枚まで購入（買わずに終了も可）</li>
          </ol>
        </section>

        <section className="surface" style={{ padding: 12 }}>
          <div style={{ fontSize: 14, marginBottom: 6 }}>株価・株主ボーナス早見表（1位/2位）</div>
          <div className="table-scroll">
            <table className="data-table" style={{ fontSize: 12 }}>
              <thead>
                <tr>
                  <th>区画数</th>
                  <th style={{ textAlign: 'left' }}>手頃</th>
                  <th style={{ textAlign: 'left' }}>中堅</th>
                  <th style={{ textAlign: 'left' }}>高級</th>
                </tr>
              </thead>
              <tbody>
                {sizeRows.map((sz) => {
                  const t1 = getChainFinancials('todai', sz);
                  const t2 = getChainFinancials('hansen', sz);
                  const t3 = getChainFinancials('okan', sz);
                  const label =
                    sz === 6 ? '6〜10' : sz === 11 ? '11〜20*' : sz === 21 ? '21〜30*' : sz === 31 ? '31〜40*' : sz === 41 ? '41+*' : `${sz}`;
                  return (
                    <tr key={sz}>
                      <td className="num">{label}</td>
                      <td className="num" style={{ textAlign: 'left' }}>
                        {t1.price}G <span className="muted">({t1.majorityBonus}/{t1.minorityBonus})</span>
                      </td>
                      <td className="num" style={{ textAlign: 'left' }}>
                        {t2.price}G <span className="muted">({t2.majorityBonus}/{t2.minorityBonus})</span>
                      </td>
                      <td className="num" style={{ textAlign: 'left' }}>
                        {t3.price}G <span className="muted">({t3.majorityBonus}/{t3.minorityBonus})</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
            *11区画以上は「安全圏」となり吸収されません。同数1位は（1位+2位）を山分け（10G単位切捨）。
          </div>
        </section>

        <section className="surface" style={{ padding: 12 }}>
          <div style={{ fontSize: 14, marginBottom: 6 }}>ホテル種別と終了条件</div>
          <div style={{ fontSize: 13, display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            {CHAIN_IDS.map((id) => (
              <span key={id} className="mono-badge" style={{ backgroundColor: 'var(--neutral-0)' }}>
                {CHAINS[id].shortName}（{CHAINS[id].tierLabel}）
              </span>
            ))}
          </div>
          <div style={{ fontSize: 12 }} className="muted">
            終了条件: いずれか1社が41区画以上、または存続中の全ホテルが安全圏（11区画以上）。同点時は①安全圏の筆頭ボーナス合計②精算株数③後の手番順。
          </div>
        </section>

        {myGoalId && SECRET_GOAL_IDS.includes(myGoalId as typeof SECRET_GOAL_IDS[number]) && (
          <section className="surface" style={{ padding: 12 }}>
            <div style={{ fontSize: 14, marginBottom: 4 }}>
              あなたの秘密の投資方針: {SECRET_GOALS[myGoalId as keyof typeof SECRET_GOALS].name}（+{formatMoney(SECRET_GOALS[myGoalId as keyof typeof SECRET_GOALS].bonus)}）
            </div>
            <div className="muted" style={{ fontSize: 12 }}>
              {SECRET_GOALS[myGoalId as keyof typeof SECRET_GOALS].detail}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
