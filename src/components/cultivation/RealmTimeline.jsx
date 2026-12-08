import React from 'react';
import Icon from '../ui/Icon';
import { useCultivationContext } from '../../context/CultivationContext';

const REALM_DATA = [
  {
    key: 'ngung_khi',
    order: 1,
    name: 'Ngưng Khí Kỳ',
    icon: 'wave',
    getDetails: (cultivation) => {
      const level = cultivation?.ngungKhiLevel || 1;
      const path = cultivation?.ngungKhiActivePath === 'the' ? 'Hải Sơn' : 'Hóa Hải';
      return {
        completedText: '10 Tầng Khí Hải · Viên Mãn',
        currentText: `Tầng ${level}/10 Khí Hải (${path})`,
        lockedText: '10 Tầng Khí Hải',
      };
    },
  },
  {
    key: 'truc_co',
    order: 2,
    name: 'Trúc Cơ Kỳ',
    icon: 'yin-yang',
    getDetails: (cultivation) => {
      const opened = cultivation?.phapKhieu !== undefined ? cultivation.phapKhieu : 0;
      const percent = Math.min(100, Math.round((opened / 120) * 100));
      return {
        completedText: '120/120 Pháp Khiếu · Viên Mãn',
        currentText: `${opened}/120 Pháp Khiếu`,
        lockedText: '120 Pháp Khiếu',
        hasProgress: true,
        progressPercent: percent,
        has121Badge: cultivation?.has121st,
        is121Ready: opened >= 120 && !cultivation?.has121st && !cultivation?.failed121st,
      };
    },
  },
  {
    key: 'kim_dan',
    order: 3,
    name: 'Kim Đan Kỳ',
    icon: 'crown',
    getDetails: (cultivation) => {
      const maxCung = cultivation?.maxThienCung || 13;
      const realized = cultivation?.realizedThienCung || 0;
      const lampCount = (cultivation?.absorbedLamps || []).length;
      const selfCount = maxCung - lampCount;
      const isAll = realized >= selfCount;
      return {
        completedText: 'Thập Tam Cung · Viên Mãn',
        currentText: isAll ? 'Đang thai nghén Đạo Anh' : `${realized}/${maxCung} Cung Thật`,
        lockedText: 'Thập Tam Thiên Cung',
      };
    },
  },
  {
    key: 'nguyen_anh',
    order: 4,
    getName: (cultivation) => (cultivation?.realm === 'gia_anh' ? 'Giả Anh Kỳ' : 'Nguyên Anh Kỳ'),
    icon: 'meditation',
    getDetails: (cultivation) => {
      const daoAnhCount = cultivation?.daoAnhs?.length || 13;
      return {
        completedText: `${daoAnhCount} Đạo Anh · Viên Mãn`,
        currentText: `${daoAnhCount} Đạo Anh Trận`,
        lockedText: 'Cửu Thiên Đạo Anh',
      };
    },
  },
  {
    key: 'linh_tang',
    order: 5,
    name: 'Linh Tàng Kỳ',
    icon: 'shield',
    getDetails: (cultivation) => {
      const tangs = cultivation?.linhTangs || [];
      const openedCount = tangs.filter((t) => t.isGateOpen).length;
      const percent = Math.min(100, Math.round((openedCount / 5) * 100));
      return {
        completedText: `${openedCount}/5 Tàng Môn · Viên Mãn`,
        currentText: `${openedCount}/5 Tàng Môn`,
        lockedText: 'Bí Tàng Nhục Thân',
        hasProgress: true,
        progressPercent: percent,
      };
    },
  },
];

const REALM_RANKS = {
  ngung_khi: 1,
  truc_co: 2,
  kim_dan: 3,
  gia_anh: 4,
  nguyen_anh: 4,
  linh_tang: 5,
};

export default function RealmTimeline() {
  const { cultivation, activeRealmView, setActiveRealmView } = useCultivationContext();
  const currentRealm = cultivation?.realm || 'truc_co';
  const activeView = activeRealmView || currentRealm;
  const currentRank = REALM_RANKS[currentRealm] || 1;

  return (
    <nav aria-labelledby="cultivation-path-heading">
      <ol className="ink-realm-path">
        {REALM_DATA.map((item) => {
          const isCompleted = item.order < currentRank;
          const isCurrent = item.order === currentRank;
          const isViewing = activeView === item.key || (item.key === 'nguyen_anh' && activeView === 'gia_anh');
          const details = item.getDetails(cultivation);
          const displayName = item.getName ? item.getName(cultivation) : item.name;
          const status = isCurrent ? 'Hiện tại' : isCompleted ? 'Đã đạt' : 'Chưa mở';

          return (
            <li key={item.key} className="ink-realm-item">
              <button
                type="button"
                className="ink-realm"
                data-realm-status={isCurrent ? 'current' : isCompleted ? 'completed' : 'locked'}
                onClick={() => setActiveRealmView(item.key)}
                aria-current={isCurrent ? 'step' : undefined}
                aria-pressed={isViewing}
              >
                <span className="ink-realm-seal" aria-hidden="true">
                  <Icon name={item.icon} size={15} />
                </span>
                <span className="ink-realm-copy">
                  <span className="ink-realm-title">{displayName}</span>
                  <span className="ink-realm-detail">
                    {isCompleted ? details.completedText : isCurrent ? details.currentText : details.lockedText}
                  </span>
                  {(isViewing || details.has121Badge || details.is121Ready) && (
                    <span className="ink-realm-marks">
                      {isViewing && <span className="ink-view-mark"><Icon name="eye" size={12} /> Đang xem</span>}
                      {details.has121Badge && <span className="ink-extreme-mark"><Icon name="sparkles" size={11} /> Cực Cảnh 121</span>}
                      {details.is121Ready && <span className="ink-extreme-mark" title="Sẵn sàng đột phá"><Icon name="bolt" size={11} /> Cực Cảnh 121</span>}
                    </span>
                  )}
                  {details.hasProgress && (isCurrent || isViewing) && (
                    <span className="ink-realm-progress" aria-hidden="true">
                      <span style={{ width: `${details.progressPercent}%` }} />
                    </span>
                  )}
                </span>
                <span className="ink-realm-status">
                  {!isCurrent && <Icon name={isCompleted ? 'check' : 'lock'} size={11} />}
                  {status}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
