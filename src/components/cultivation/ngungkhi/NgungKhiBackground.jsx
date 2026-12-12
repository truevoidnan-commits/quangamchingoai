import React from 'react';

/**
 * NgungKhiBackground
 * Lớp cảnh nền khí hải 3 tầng không gian:
 * - Hải Sơn Quyết: Núi xa mờ ảo, núi giữa uy nghiêm, tiền cảnh thẫm sắc; Huyết nhật dịu êm; sương mù trôi chậm; tàn hoả bốc lên; lôi điện xa xăm.
 * - Hóa Hải Kinh: Đại dương sâu thẳm, chùm tia sáng tán xạ (caustics), dải hải lưu lượn sóng, tuyết biển linh lực lơ lửng.
 */
export default function NgungKhiBackground({ viewMode, isMobile }) {
  const isThe = viewMode === 'the';
  const emberCount = isMobile ? 10 : 20;
  const bubbleCount = isMobile ? 10 : 20;

  return (
    <g className="ngung-khi-bg-layer">
      {/* ========================================================
          CẢNH 1: HẢI SƠN QUYẾT — KHÍ HUYẾT THIÊN ĐỊA
         ======================================================== */}
      {isThe && (
        <g>
          {/* Huyết Nhật Dịu Quang (Quầng mặt trời máu vi diệu, không viền cứng) */}
          <circle
            cx="460"
            cy="290"
            r="320"
            fill="url(#nkBloodSunGlow)"
            style={{ animation: 'nkPulseSoft 8s ease-in-out infinite' }}
          />

          {/* Tia lôi điện viễn cảnh (xa xa sau rặng núi, mờ ảo, chu kỳ chậm 10s) */}
          <path
            d="M 450,70 L 438,150 L 462,195 L 445,260 L 458,310"
            stroke="#d9a441"
            strokeWidth="1.2"
            strokeOpacity="0.45"
            fill="none"
            style={{ animation: 'nkFaintLightning 10.5s ease-in-out infinite' }}
          />
          <path
            d="M 438,150 L 420,175 M 462,195 L 478,220"
            stroke="#e9d8c4"
            strokeWidth="0.8"
            strokeOpacity="0.35"
            fill="none"
            style={{ animation: 'nkFaintLightning 10.5s ease-in-out infinite' }}
          />

          {/* Sương mù khí huyết lãng đãng (Mist layers) */}
          <ellipse
            cx="460"
            cy="540"
            rx="480"
            ry="75"
            fill="rgba(155, 34, 38, 0.13)"
            style={{ animation: 'nkMistDrift1 48s ease-in-out infinite' }}
          />
          <ellipse
            cx="430"
            cy="460"
            rx="360"
            ry="55"
            fill="rgba(232, 116, 59, 0.10)"
            style={{ animation: 'nkMistDrift2 65s ease-in-out infinite' }}
          />

          {/* Tàn hoả khí huyết bốc lên chậm rãi (Rising Embers) */}
          {Array.from({ length: emberCount }).map((_, idx) => {
            const startX = 60 + ((idx * 43) % 800);
            const startY = 480 + ((idx * 29) % 130);
            const size = 1.2 + (idx % 4) * 0.55;
            const duration = 4.5 + (idx % 5) * 0.9;
            const delay = (idx * 0.35) % 4;
            const emberColor = idx % 3 === 0 ? '#d9a441' : (idx % 2 === 0 ? '#e8743b' : '#9b2226');
            return (
              <circle
                key={`ember-${idx}`}
                cx={startX}
                cy={startY}
                r={size}
                fill={emberColor}
                opacity={0.65}
                style={{
                  animation: `nkEmberRise ${duration}s ease-in-out infinite`,
                  animationDelay: `${delay}s`,
                  willChange: 'transform, opacity'
                }}
              />
            );
          })}
        </g>
      )}

      {/* ========================================================
          CẢNH 2: HÓA HẢI KINH — CẤM HẢI THÂM U
         ======================================================== */}
      {!isThe && (
        <g>
          {/* Quầng sáng đáy biển trung tâm */}
          <circle
            cx="460"
            cy="290"
            r="330"
            fill="url(#nkAbyssOceanGlow)"
            style={{ animation: 'nkPulseSoft 9s ease-in-out infinite' }}
          />

          {/* Tuyết biển & Sinh vật phù du phát quang (Marine snow / plankton) */}
          {Array.from({ length: bubbleCount }).map((_, idx) => {
            const startX = 80 + ((idx * 41) % 760);
            const startY = 380 + ((idx * 27) % 200);
            const size = 1.3 + (idx % 4) * 0.55;
            const duration = 4.2 + (idx % 5) * 0.8;
            const delay = (idx * 0.32) % 3.8;
            const planktonColor = idx % 3 === 0 ? '#cfe9ee' : (idx % 2 === 0 ? '#5fb8c4' : '#1c4e6b');
            return (
              <circle
                key={`plankton-${idx}`}
                cx={startX}
                cy={startY}
                r={size}
                fill={planktonColor}
                opacity={0.7}
                style={{
                  animation: `nkPlanktonDrift ${duration}s ease-in-out infinite`,
                  animationDelay: `${delay}s`,
                  willChange: 'transform, opacity'
                }}
              />
            );
          })}
        </g>
      )}
    </g>
  );
}
