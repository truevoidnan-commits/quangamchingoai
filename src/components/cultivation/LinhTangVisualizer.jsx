import Icon, { toIconKey } from '../ui/Icon';
import React, { useState, useRef, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { useCultivationContext } from '../../context/CultivationContext';
import { 
  EXP_PER_THIEN_DAO, 
  EXP_PER_DI_TIEN_LUU, 
  THIEN_MENH_PER_THAN_TANG, 
  LIFE_LAMPS 
} from '../../lib/cultivation';
import { getLampImageUrl } from '../../lib/artifactIcons';
import { DAO_ANH_LIST, getDaoAnhElementType } from '../../lib/daoAnhData';
import { resolveGateArtwork } from './linhTangArtwork';
import styles from './LinhTangVisualizer.module.css';
import divineRimDesktop from '../../assets/images/linh_tang/divine-gate-rim-desktop.webp';
import divineRimTablet from '../../assets/images/linh_tang/divine-gate-rim-tablet.webp';
import divineRimMobile from '../../assets/images/linh_tang/divine-gate-rim-mobile.webp';

const SACRED_GATE_ARTIFACTS = [
  { 
    id: 'am_duong_hon_don_nguyen_can', 
    name: 'Thái Cổ Hỗn Độn Nguyên Căn', 
    artId: 'am_duong_hon_don_nguyen_can', 
    desc: 'Gốc rễ thái sơ hỗn độn đúc thành thế giới nguyên sơ, vạn pháp bất xâm' 
  },
  { 
    id: 'tao_hoa_ngoc_diep', 
    name: 'Huyền Thiên Tạo Hóa Ngọc Điệp', 
    artId: 'tao_hoa_ngoc_diep', 
    desc: 'Mảnh vỡ ngọc điệp ghi chép ba ngàn đại đạo thiên quy, dung dưỡng linh tàng' 
  },
  { 
    id: 'hon_don_diet_the_loi_tri', 
    name: 'Cửu Tiêu Lôi Trì Đài', 
    artId: 'hon_don_diet_the_loi_tri', 
    desc: 'Đài lôi kiếp viễn cổ tích tụ thiên uy diệt thế, tinh luyện nhục thân càn khôn' 
  },
  { 
    id: 'thao_tu_kiem_quyet', 
    name: 'Thảo Tự Trảm Tiên Kiếm Thai', 
    artId: 'thao_tu_kiem_quyet', 
    desc: 'Phôi kiếm sát phạt cực hạn trảm toái hư không quy tắc, vạn kiếp bất diệt' 
  },
  { 
    id: 'de_kiem', 
    name: 'Đế Kiếm', 
    artId: 'de_kiem', 
    desc: 'Thanh kiếm chí tôn khắc họa Nhật Nguyệt Sơn Hà, trấn áp Thần Linh tàn diện' 
  },
  { 
    id: 'tam_sinh_luan_hoi_an', 
    name: 'Hư Không Trấn Thế Ấn', 
    artId: 'tam_sinh_luan_hoi_an', 
    desc: 'Bảo ấn phong cấm vạn dặm càn khôn, trấn áp căn cơ vững như thái sơn' 
  },
  { 
    id: 'thai_so_than_vuong_the', 
    name: 'Thái Sơ Thần Vương Đỉnh', 
    artId: 'thai_so_than_vuong_the', 
    desc: 'Thần đỉnh viễn cổ tôi luyện huyết nhục, đúc thành Bất Hoại Thần Tàng' 
  },
  { 
    id: 'ngu_hanh_dai_dong_thien', 
    name: 'Ngũ Hành Đại Động Thiên', 
    artId: 'ngu_hanh_dai_dong_thien', 
    desc: 'Sinh hoá ngũ hành âm dương càn khôn, sinh sôi bất tức, tự thành vũ trụ' 
  },
];

const GATE_NUMERALS = ['I', 'II', 'III', 'IV', 'V'];

function DivineGateRim() {
  return (
    <picture className={styles.divineGateRim} data-thanh-mon-rim="" aria-hidden="true">
      <source media="(max-width: 767px)" srcSet={divineRimMobile} />
      <source media="(max-width: 1024px)" srcSet={divineRimTablet} />
      <img src={divineRimDesktop} alt="" draggable={false} />
    </picture>
  );
}

export default function LinhTangVisualizer() {
  const context = useCultivationContext();
  const {
    cultivation,
    initNextLinhTang,
    attachThienDaoFromInventory,
    convertBiTangToThanTang,
    toggleDiTienLuu,
    assignLampHuyenLo,
    unassignLampHuyenLo,
  } = context;

  const currentRealm = cultivation?.realm || 'truc_co';
  const isActualLinhTang = currentRealm === 'linh_tang';
  const linhTangs = cultivation?.linhTangs || [];
  const totalThienMenh = cultivation?.totalThienMenh || 0;
  const thienDaoPhoiCount = cultivation?.inventoryThienDaoPhoi || 0;

  const [selectedTangId, setSelectedTangId] = useState(null);
  const [initSlotIndex, setInitSlotIndex] = useState(null);
  const [mobileActiveSlot, setMobileActiveSlot] = useState(1);
  const gatesRowRef = useRef(null);
  const gateItemRefs = useRef([]);

  const scrollToSlot = (slotNum) => {
    setMobileActiveSlot(slotNum);
    const targetEl = gateItemRefs.current[slotNum - 1];
    if (targetEl && gatesRowRef.current) {
      const row = gatesRowRef.current;
      const left = targetEl.offsetLeft - (row.clientWidth - targetEl.offsetWidth) / 2;
      row.scrollTo({ left, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }
  };

  const handleNextSlot = () => {
    const next = Math.min(5, mobileActiveSlot + 1);
    scrollToSlot(next);
  };

  const handlePrevSlot = () => {
    const prev = Math.max(1, mobileActiveSlot - 1);
    scrollToSlot(prev);
  };

  const handleRowScroll = () => {
    if (!gatesRowRef.current) return;
    const row = gatesRowRef.current;
    const scrollLeft = row.scrollLeft;
    const centerPoint = scrollLeft + row.clientWidth / 2;

    let closestSlot = 1;
    let minDistance = Infinity;

    gateItemRefs.current.forEach((el, idx) => {
      if (!el) return;
      const elCenter = el.offsetLeft + el.offsetWidth / 2;
      const dist = Math.abs(centerPoint - elCenter);
      if (dist < minDistance) {
        minDistance = dist;
        closestSlot = idx + 1;
      }
    });

    if (closestSlot !== mobileActiveSlot) {
      setMobileActiveSlot(closestSlot);
    }
  };

  const absorbedLamps = cultivation?.absorbedLamps || [];
  const assignedHuyenLo = cultivation?.assignedHuyenLo || {};
  const selectedTang = linhTangs.find(t => t.id === selectedTangId);

  const cleanName = (name) => {
    if (!name) return '';
    return name.replace(/[\[\]]/g, '').trim();
  };


  return (
    <div className={styles.container}>
      {/* SÂN KHẤU 5 CỰ TỌA TÀNG MÔN */}
      <section className={styles.pantheonStage} aria-label="Năm Tàng Môn">
        <div className={styles.mobileNavigatorBar}>
          {Array.from({ length: 5 }).map((_, idx) => {
            const sNum = idx + 1;
            const t = linhTangs.find(item => item.id === sNum);
            const isSlotOpen = t?.isGateOpen;
            const isSelected = mobileActiveSlot === sNum;
            const isThan = t?.type === 'than_tang';

            return (
              <button
                key={sNum}
                type="button"
                onClick={() => scrollToSlot(sNum)}
                aria-label={`Tòa ${GATE_NUMERALS[idx]} ${isSlotOpen ? 'Mở' : 'Khóa'}`}
                aria-pressed={isSelected}
                className={`
                  ${styles.mobileGateTab} 
                  ${isSelected ? (isThan ? styles.mobileGateTabSelectedGold : styles.mobileGateTabSelected) : ''}
                `}
              >
                <span className={styles.mobileGateTabRoman}>{GATE_NUMERALS[idx]}</span>
                <span className={isSlotOpen ? styles.gateOpenStatus : styles.gateClosedStatus}>
                  {isSlotOpen ? 'Mở' : 'Khóa'}
                </span>
              </button>
            );
          })}
        </div>

        <div 
          ref={gatesRowRef}
          onScroll={handleRowScroll}
          className={styles.gatesRow}
        >
          {Array.from({ length: 5 }).map((_, index) => {
            const slotNum = index + 1;
            const tang = linhTangs.find(t => t.id === slotNum);

            // 1. CỰ TỌA CHƯA KHAI MỞ
            if (!tang || !tang.isInitialized) {
              const prevTang = linhTangs.find(t => t.id === slotNum - 1);
              const canOpen = prevTang && prevTang.isGateOpen && isActualLinhTang;
              const uninitArt = resolveGateArtwork(null, false);

              return (
                <div 
                  key={slotNum} 
                  ref={el => gateItemRefs.current[index] = el}
                  className={`
                    ${styles.celestialGateEntity} 
                  `}
                  onClick={() => {
                    if (canOpen) setInitSlotIndex(slotNum);
                  }}
                  title={canOpen ? 'Nhấp để chọn bảo vật khai tạng!' : 'Cần nuôi Tòa trước đạt viên mãn'}
                >
                  <div className={`
                    ${styles.gateArchFrame} 
                    ${styles.gateArchFrameUninit}
                    ${canOpen ? styles.gateArchFrameCanOpen : ''}
                  `}>
                    <div className={styles.portalArtCanvas}>
                      <div className={styles.gateClosedPicture}>
                        <img src={uninitArt} alt="Chưa Khai Mở" className={styles.portalArtImage} />
                      </div>
                      <div className={styles.artVignetteOverlay} />
                      <div className={styles.closedGateChainsLayer}>
                        <div 
                          className={styles.closedSealingAmulet} 
                          style={{ borderColor: canOpen ? '#38bdf8' : '#64748b', color: canOpen ? '#38bdf8' : '#94a3b8' }}
                        >
                          {canOpen ? '啟' : '封'}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className={styles.gateLabelBlock}>
                    <div className={styles.gateTierIndex}>TÒA {['I', 'II', 'III', 'IV', 'V'][index]}</div>
                    <div className={`${styles.gateMainName} ${styles.gateMainNameLocked}`}>
                      Chưa Khai Mở
                    </div>
                    <div className={styles.gateStatusRow}>
                        <div className={styles.gateBadgesRow}>
                          <span className={`${styles.typePill} ${styles.typePillLocked}`}>
                            {canOpen ? 'SẴN SÀNG' : 'PHONG CẤM'}
                          </span>
                        </div>

                        {canOpen ? (
                          <button
                            className={styles.pedestalInitBtn}
                            onClick={(e) => {
                              e.stopPropagation();
                              setInitSlotIndex(slotNum);
                            }}
                          >
                            + Khai Mở
                          </button>
                        ) : (
                          <div className={styles.stateTextLocked}>[ Hỗn Độn Phong Cấm ]</div>
                        )}
                      </div>
                  </div>
                </div>
              );
            }

            // 2. CỰ TỌA ĐÃ KHAI MỞ
            const isThanTang = tang.type === 'than_tang';
            const isGateOpen = tang.isGateOpen;
            const percentThienDao = Math.min(100, Math.floor(((tang.exp || 0) / (tang.maxExp || EXP_PER_THIEN_DAO)) * 100));
            const hasHuyenLo = Boolean(assignedHuyenLo[tang.id]);
            const assignedLamp = hasHuyenLo ? LIFE_LAMPS.find(l => l.id === assignedHuyenLo[tang.id]) : null;
            const gateArtUrl = resolveGateArtwork(tang, isGateOpen);
            const gateName = cleanName(tang.name);
            const sourceName = cleanName(tang.sourceDaoAnhName).replace(/\s+Đạo Anh$/i, '');
            const nameWithoutType = gateName.replace(/\s+(Bí Tàng|Thần Tàng)$/i, '');
            const repeatsSource = sourceName && nameWithoutType.localeCompare(sourceName, 'vi', { sensitivity: 'accent' }) === 0;

            return (
              <div 
                key={slotNum} 
                ref={el => gateItemRefs.current[index] = el}
                className={`
                  ${styles.celestialGateEntity} 
                  ${selectedTangId === tang.id ? styles.selectedGateEntity : ''}
                `}
                onClick={() => setSelectedTangId(tang.id)}
                onKeyDown={event => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  setSelectedTangId(tang.id);
                }}
                role="button"
                tabIndex={0}
                aria-label={`Tòa ${slotNum}: ${cleanName(tang.name)}`}
                title="Nhấp để vào Tế Đàn quản lý"
              >
                {/* VÒM CỔNG TRỜI VĨ ĐẠI */}
                <div className={`
                  ${styles.gateArchFrame} 
                  ${isThanTang ? (tang.isThanLinhThai ? styles.gateArchFrameThanThai : styles.gateArchFrameThanTang) : ''}
                `}>
                  {/* CANVAS BỨC TRANH AI TRONG LÒNG CỔNG (TRONG TRẺO, KHÔNG BỊ ĐÈ EMOJI VƯƠNG MIỆN HAY VÒNG ĐỨT) */}
                  <div className={styles.portalArtCanvas}>
                    {isGateOpen ? (
                      <img src={gateArtUrl} alt={tang.name} className={styles.portalArtImage} />
                    ) : (
                      <div className={styles.gateClosedPicture}>
                        <img src={gateArtUrl} alt={tang.name} className={styles.portalArtImage} />
                      </div>
                    )}
                    <div className={isThanTang ? styles.artVignetteOverlayThanTang : styles.artVignetteOverlay} />

                    {/* NẾU CỔNG ĐÓNG (DƯỠNG ĐẠO) */}
                    {!isGateOpen && (
                      <div className={styles.closedGateChainsLayer}>
                        <div className={`${styles.closedSealingAmulet} ${isThanTang ? styles.closedSealingAmuletThanTang : ''}`}>
                          {isThanTang ? '神' : '道'}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* CỔ ĐỈNH THẦN HỎA LÔ (THIẾT KẾ ĐỈNH ĐỒNG 3 CHÂN UY LỰC, BỎ DÒNG +20%) */}
                  {hasHuyenLo && (
                    <div className={styles.sacredFurnacePedestal} title={`Hỏa Lò: ${assignedLamp?.name}`}>
                      <div className={styles.cauldronFlame}>
                        <div className={styles.flameOuter} />
                        <div className={styles.flameCore} />
                      </div>
                      <div className={styles.ancientCauldron}>
                        <div className={styles.cauldronHandleLeft} />
                        <div className={styles.cauldronHandleRight} />
                        <div className={styles.cauldronBody} />
                        <div className={styles.cauldronLegs}>
                          <span className={styles.leg} />
                          <span className={styles.legCenter} />
                          <span className={styles.leg} />
                        </div>
                      </div>
                    </div>
                  )}
                  {isThanTang && <DivineGateRim />}
                </div>

                {/* THÔNG TIN CHÂN BỆ ĐÁ (TINH GIẢN, KHÔNG CẮT CHỮ, KHÔNG EMOJI) */}
                <div className={styles.gateLabelBlock}>
                  <div className={styles.gateTierIndex}>TÒA {['I', 'II', 'III', 'IV', 'V'][index]}</div>
                  
                  <div 
                    className={`${styles.gateMainName} ${isThanTang ? styles.gateMainNameGold : ''}`}
                    title={gateName}
                  >
                    {nameWithoutType}
                  </div>
                  {sourceName && !repeatsSource && (
                    <div
                      className={styles.gateSource}
                      title={`Đúc từ Đạo Anh: ${tang.sourceDaoAnhName}`}
                    >
                      {sourceName}
                    </div>
                  )}

                  <div className={styles.gateStatusRow}>
                  {/* 1 HUY HIỆU DUY NHẤT CÂN ĐỐI */}
                  <div className={styles.gateBadgesRow}>
                    {isThanTang ? (
                      tang.isThanLinhThai ? (
                        <span className={styles.typePillThanThai}>
                          THẦN TÀNG · THẦN THÁI
                        </span>
                      ) : (
                        <span className={styles.typePillThanTang}>
                          THẦN TÀNG
                        </span>
                      )
                    ) : (
                      <span className={styles.typePillBiTang}>
                        BÍ TÀNG
                      </span>
                    )}
                  </div>

                  {/* NẾU CHƯA VIÊN MÃN THÌ HIỆN TIẾN ĐỘ DƯỠNG ĐẠO */}
                  {!isGateOpen && (
                    <div className={styles.gateProgressGroup}>
                      <div className={styles.stateTextProgress}>
                        Dưỡng Đạo: {percentThienDao}%
                      </div>
                      <div className={styles.pedestalProgressTrack}>
                        <div 
                          className={`${styles.pedestalProgressBar} ${isThanTang ? styles.pedestalProgressBarGold : ''}`}
                          style={{ width: `${percentThienDao}%` }}
                        />
                      </div>
                    </div>
                  )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <p className={styles.mobileSwipeHint}>Vuốt ngang để chuyển Tòa</p>
      </section>

      {initSlotIndex && (
        <LinhTangFoundry
          slot={initSlotIndex}
          onClose={() => setInitSlotIndex(null)}
          onConfirm={artifact => initNextLinhTang(initSlotIndex, artifact)}
        />
      )}

      {/* MODAL 2: TẾ ĐÀN QUẢN LÝ CHI TIẾT TÀNG MÔN */}
      {selectedTang && (() => {
        const isThanTang = selectedTang.type === 'than_tang';
        const isGateOpen = selectedTang.isGateOpen;
        const gateArtUrl = resolveGateArtwork(selectedTang, isGateOpen);
        const cleanDaoAnhName = (selectedTang.sourceDaoAnhName || '').replace(/[\[\]]/g, '').replace(/Đạo Anh/gi, '').trim();
        const cleanThienDao = (selectedTang.thienDaoName || 'Thiên Đạo').replace(/[\[\]]/g, '').trim();
        const cleanTangName = cleanName(selectedTang.name);
        const romanNum = ['I', 'II', 'III', 'IV', 'V'][selectedTang.id - 1] || selectedTang.id;

        return (
          <LinhTangDetail onClose={() => setSelectedTangId(null)}>
            <header className={styles.detailHeader}>
              <img src={gateArtUrl} alt="" className={styles.detailArtwork} />
              <div className={styles.detailIdentity}>
                <p className={styles.detailKicker}>Tòa {romanNum} · {isThanTang ? 'Thần Tu Thần Tàng' : 'Tiên Tu Bí Tàng'}</p>
                <h2 id="linh-tang-detail-title">{cleanTangName}</h2>
                {cleanDaoAnhName && <p>Đạo Anh nguồn <strong>{cleanDaoAnhName}</strong></p>}
                <div className={styles.detailBadges}>
                  <span data-state={isGateOpen ? 'complete' : 'pending'}>{isGateOpen ? 'Cổng đã viên mãn' : 'Đang phong cấm'}</span>
                  {selectedTang.isThanLinhThai && <span data-state="complete">Thần Linh Thái</span>}
                </div>
              </div>
              <button type="button" className={styles.detailClose} onClick={() => setSelectedTangId(null)} aria-label="Đóng chi tiết Bí Tàng" autoFocus>
                <Icon name="x" size={20} />
              </button>
            </header>
            <div className={styles.detailBody}>
              {/* PHẦN 1: THIÊN ĐẠO & DƯỠNG ĐẠO */}
              <div className={`${styles.altarSection} ${isThanTang ? styles.altarSectionThanTang : ''}`}>
                <div className={`${styles.altarSectionTitle} ${isThanTang ? styles.altarSectionTitleGold : ''}`}>
                  <span><Icon name="star" size={14} /> Thiên Đạo Trấn Tạng & Khai Mở Tàng Môn</span>
                </div>

                {isGateOpen ? (
                  <div className={styles.sealCard}>
                    <div className={styles.sealCardLeft}>
                      <span className={styles.sealIcon}>✦</span>
                      <div>
                        <div className={styles.sealStatusText}>KHAI THIÊN VIÊN MÃN · THIÊN ĐẠO ĐÃ ĐỊNH VỊ</div>
                        <div className={styles.sealThienDaoName}>Trấn Ngự Bản Nguyên: <strong>{cleanThienDao}</strong></div>
                      </div>
                    </div>
                    <span className={`${styles.typePill} ${styles.typePillBiTang}`} data-state="complete">
                      VIÊN MÃN
                    </span>
                  </div>
                ) : (
                  (() => {
                    const prevTang = linhTangs.find(t => t.id === selectedTang.id - 1);
                    const isLockedByPrev = selectedTang.id > 1 && prevTang && !prevTang.isGateOpen;

                    if (isLockedByPrev) {
                      return (
                        <div className={styles.detailCondition}>
                          TÒA NÀY ĐANG ĐỢI KHẢI MINH: Cần dưỡng hoàn tất mở cổng [<strong>{cleanName(prevTang?.name)}</strong>] (Tòa Thứ {selectedTang.id - 1}) trước khi bồi dưỡng Tòa này!
                        </div>
                      );
                    }

                    return (
                      <div>
                        <p className={styles.detailDescription}>
                          Tích lũy Tu Vi Dưỡng Đạo để ủ Thiên Đạo phôi thai, phá phong khai môn:
                        </p>

                        <div className={styles.pedestalProgressTrack} style={{ width: '100%', height: 8 }}>
                          <div 
                            className={`${styles.pedestalProgressBar} ${isThanTang ? styles.pedestalProgressBarGold : ''}`}
                            style={{ width: `${Math.min(100, Math.floor(((selectedTang.exp || 0) / (selectedTang.maxExp || EXP_PER_THIEN_DAO)) * 100))}%` }}
                          />
                        </div>
                        <div className={styles.detailProgressCaption}>
                          <span>Tiến độ: {Math.min(100, Math.floor(((selectedTang.exp || 0) / (selectedTang.maxExp || EXP_PER_THIEN_DAO)) * 100))}%</span>
                          <span>{(selectedTang.exp || 0).toLocaleString()} / {(selectedTang.maxExp || EXP_PER_THIEN_DAO).toLocaleString()} EXP</span>
                        </div>

                        {thienDaoPhoiCount > 0 && (
                          <div className={styles.altarActionRow}>
                            <button 
                              className={styles.goldBtn}
                              onClick={() => {
                                try {
                                  attachThienDaoFromInventory(selectedTang.id);
                                } catch (e) {
                                  alert(e.message);
                                }
                              }}
                            >
                              <Icon name="sparkle" size={14} /> Khảm Nạp 1 Thiên Đạo Phôi (Mở Cổng Tức Thì)
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()
                )}
              </div>

              {/* PHẦN 2: HỎA LÒ MỆNH ĐĂNG (KHÔNG CÓ DÒNG +20%) */}
              <div className={`${styles.altarSection} ${isThanTang ? styles.altarSectionThanTang : ''}`}>
                <div className={`${styles.altarSectionTitle} ${isThanTang ? styles.altarSectionTitleGold : ''}`}>
                  <span><Icon name="flame" size={14} /> Hỏa Lò Mệnh Đăng · Luyện Tàng Dưỡng Đạo</span>
                </div>

                {assignedHuyenLo[selectedTang.id] ? (
                  (() => {
                    const lampId = assignedHuyenLo[selectedTang.id];
                    const lamp = LIFE_LAMPS.find(l => l.id === lampId);
                    const lampThumb = getLampImageUrl(lampId);

                    return (
                      <div className={styles.lampActiveCard}>
                        <div className={styles.lampActiveLeft}>
                          {lampThumb && (
                            <img src={lampThumb} alt={lamp?.name} className={styles.lampActiveThumb} />
                          )}
                          <div>
                            <div className={styles.lampActiveName}>{lamp?.name}</div>
                            <div className={styles.lampActiveDesc}>Linh hỏa bừng sáng nung nấu Bí Tàng, gia tốc luyện đạo</div>
                          </div>
                        </div>
                        <button 
                          className={styles.unassignBtn}
                          onClick={() => unassignLampHuyenLo(selectedTang.id)}
                        >
                          Tháo Hỏa Lò
                        </button>
                      </div>
                    );
                  })()
                ) : (
                  <div>
                    <p className={styles.detailDescription}>
                      Ghép một Mệnh Đăng đã hấp thụ để hóa thành Hỏa Lò nung nấu Bí Tàng:
                    </p>
                    
                    {absorbedLamps.length === 0 ? (
                      <div className={styles.detailCondition}>
                        Chưa hấp thụ Mệnh Đăng nào để hóa Hỏa Lò.
                      </div>
                    ) : (
                      <div className={styles.lampPickerGrid}>
                        {absorbedLamps.map(lId => {
                          const lamp = LIFE_LAMPS.find(l => l.id === lId);
                          const isUsedElsewhere = Object.entries(assignedHuyenLo).some(([tId, id]) => id === lId && Number(tId) !== selectedTang.id);
                          if (isUsedElsewhere) return null;

                          const lampThumb = getLampImageUrl(lId);

                          return (
                            <button 
                              key={lId}
                              className={styles.lampPickerBtn}
                              onClick={() => assignLampHuyenLo(selectedTang.id, lId)}
                            >
                              <img src={lampThumb} alt={lamp?.name} className={styles.lampPickerThumb} />
                              <span><Icon name="flame" size={14} /> Ghép {lamp?.shortName || lamp?.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* PHẦN 3: BỒI DƯỠNG THẦN HUYẾT NHỤC (NẾU CHƯA LÀ THẦN TÀNG) */}
              {!isThanTang && (
                <div className={styles.altarSection}>
                  <div className={`${styles.altarSectionTitle} ${styles.altarSectionTitleGold}`}>
                    <span><Icon name="drop" size={14} /> Bồi Dưỡng Thần Huyết Nhục · Chuyển Hóa Thần Tàng</span>
                  </div>
                  
                  <div className={styles.convertCard}>
                    <div className={styles.convertCardLeft}>
                      <div className={styles.convertCardTitle}>
                        Chuyển hóa Bí Tàng sang Thần Tàng · Đồng hóa Thần Khí
                      </div>
                      <div className={styles.convertCardCost}>
                        Chi phí: <strong>{THIEN_MENH_PER_THAN_TANG.toLocaleString()} Lực Thiên Mệnh</strong> (Hiện có: {(totalThienMenh || 0).toLocaleString()} TM)
                      </div>
                    </div>

                    <button 
                      className={`${styles.goldBtn} ${(totalThienMenh || 0) < THIEN_MENH_PER_THAN_TANG ? styles.disabledBtn : ''}`}
                      disabled={(totalThienMenh || 0) < THIEN_MENH_PER_THAN_TANG}
                      onClick={() => {
                        try {
                          convertBiTangToThanTang(selectedTang.id);
                        } catch (e) {
                          alert(e.message);
                        }
                      }}
                    >
                      {(totalThienMenh || 0) >= THIEN_MENH_PER_THAN_TANG 
                        ? `Nạp Thần Huyết Nhục (-${THIEN_MENH_PER_THAN_TANG.toLocaleString()} TM)` 
                        : 'Chưa Đủ Thiên Mệnh'}
                    </button>
                  </div>
                </div>
              )}

              {/* PHẦN 4: DỊ TIÊN LƯU & THẦN LINH THÁI (CHO THẦN TÀNG) */}
              {isThanTang && (
                <div className={`${styles.altarSection} ${styles.altarSectionThanTang}`}>
                  <div className={`${styles.altarSectionTitle} ${styles.altarSectionTitleGold}`}>
                    <span><Icon name="orb" size={14} /> Dị Tiên Lưu · Dệt Hồn Ti Thần Linh Thái</span>
                  </div>

                  {selectedTang.isThanLinhThai ? (
                    <div className={styles.sealCard} data-state="complete">
                      <div className={styles.sealCardLeft}>
                        <span className={styles.sealIcon}>✦</span>
                        <div>
                          <div className={styles.sealStatusText}>THẦN LINH THÁI THƯỜNG TRỰC ĐÃ GIẢI PHÓNG</div>
                          <div className={styles.sealThienDaoName}>Thần uy hiển hiện sau lưng, chiến lực tiệm cận Quy Hư</div>
                        </div>
                      </div>
                      <span className={styles.typePillThanThai}>
                        THẦN LINH THÁI
                      </span>
                    </div>
                  ) : (
                    <div>
                      <p className={styles.detailDescription}>
                        Bật Dị Tiên Lưu để Tu Vi đọc sách tự động tích lũy dệt Hồn Ti (Mục tiêu: <strong>{EXP_PER_DI_TIEN_LUU.toLocaleString()} EXP</strong>):
                      </p>

                      <div className={styles.altarActionRow}>
                        <button 
                          className={selectedTang.isNurturingDiTienLuu ? styles.dangerBtn : styles.primaryBtn}
                          onClick={() => toggleDiTienLuu(selectedTang.id)}
                        >
                          {selectedTang.isNurturingDiTienLuu ? 'Tạm Dừng Dị Tiên Lưu' : 'Bật Tích Lũy Dị Tiên Lưu'}
                        </button>

                      </div>

                      <div className={styles.pedestalProgressTrack} style={{ width: '100%', height: 8, marginTop: 14 }}>
                        <div 
                          className={`${styles.pedestalProgressBar} ${styles.pedestalProgressBarGold}`} 
                          style={{ width: `${Math.min(100, Math.floor(((selectedTang.diTienLuuExp || 0) / (selectedTang.maxDiTienLuuExp || EXP_PER_DI_TIEN_LUU)) * 100))}%` }}
                        />
                      </div>
                      <div className={styles.detailProgressCaption}>
                        <span>Tiến độ Hồn Ti: {Math.min(100, Math.floor(((selectedTang.diTienLuuExp || 0) / (selectedTang.maxDiTienLuuExp || EXP_PER_DI_TIEN_LUU)) * 100))}%</span>
                        <span>{(selectedTang.diTienLuuExp || 0).toLocaleString()} / {(selectedTang.maxDiTienLuuExp || EXP_PER_DI_TIEN_LUU).toLocaleString()} EXP</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </LinhTangDetail>
        );
      })()}

    </div>
  );
}

function LinhTangFoundry({ slot, onClose, onConfirm }) {
  const [artifact, setArtifact] = useState(SACRED_GATE_ARTIFACTS[0]);
  const [error, setError] = useState('');
  const artwork = art => resolveGateArtwork({ ...art, isInitialized: true }, true);
  const element = DAO_ANH_LIST.find(entry => entry.sourceId === artifact.id);

  const confirm = () => {
    try {
      onConfirm(artifact);
      onClose();
    } catch (e) {
      setError(e.message || 'Không thể khai mở Tòa Bí Tàng này.');
    }
  };

  return (
    <LinhTangDetail className={styles.foundry} titleId="linh-tang-foundry-title" onClose={onClose}>
      <header className={styles.foundryHeader}>
        <div>
          <p>Tòa {GATE_NUMERALS[slot - 1]}</p>
          <h2 id="linh-tang-foundry-title">Định Phôi Thế Giới</h2>
        </div>
        <button type="button" className={styles.detailClose} aria-label="Đóng" onClick={onClose} autoFocus>
          <Icon name="x" size={20} />
        </button>
      </header>
      <div className={styles.foundryBody}>
        <div className={styles.foundryList} aria-label="Bảo vật định phôi">
          {SACRED_GATE_ARTIFACTS.map(art => (
            <button
              type="button"
              key={art.id}
              aria-pressed={art === artifact}
              onClick={() => { setArtifact(art); setError(''); }}
            >
              <img src={artwork(art)} alt="" />
              <span>{art.name}</span>
            </button>
          ))}
        </div>
        <article className={styles.foundryPreview}>
          <img src={artwork(artifact)} alt={artifact.name} />
          <div>
            {element?.category && <p className={styles.foundryElement}>{getDaoAnhElementType(element.category).name}</p>}
            <h3>{artifact.name}</h3>
            <p>{artifact.desc}</p>
          </div>
        </article>
      </div>
      <footer className={styles.foundryFooter}>
        {error && <p role="alert">{error}</p>}
        <button type="button" onClick={confirm}>Khai Mở</button>
      </footer>
    </LinhTangDetail>
  );
}

function LinhTangDetail({ children, onClose, className = styles.detailDialog, titleId = 'linh-tang-detail-title' }) {
  const dialogRef = useRef(null);

  useLayoutEffect(() => {
    const trigger = document.activeElement;
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => {
      dialog.close();
      trigger?.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <dialog
      ref={dialogRef}
      className={className}
      aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      {children}
    </dialog>,
    document.body
  );
}
