import React, { useLayoutEffect, useRef } from 'react'
import { domains, limits, ranks, stages } from '../../lib/quyHu'
import './PhapVuc.css'

import thienDao from '../../assets/images/quy-hu/thien-dao.webp'
import honDon from '../../assets/images/quy-hu/hon-don.webp'
import thoiKhong from '../../assets/images/quy-hu/thoi-khong.webp'
import luanHoi from '../../assets/images/quy-hu/luan-hoi.webp'
import nhanQua from '../../assets/images/quy-hu/nhan-qua.webp'
import vanMenh from '../../assets/images/quy-hu/van-menh.webp'
import nguHanh from '../../assets/images/quy-hu/ngu-hanh.webp'
import sinhMenh from '../../assets/images/quy-hu/sinh-menh.webp'
import huyDiet from '../../assets/images/quy-hu/huy-diet.webp'
import chanGia from '../../assets/images/quy-hu/chan-gia.webp'

// Stage-specific scenery and achievements. Progress remains entirely in the cultivation model.
export const landscapes = {
  1: [
    [thienDao, '#ecc584', 'Từng nét khắc trên đạo bi định lại trật tự trời đất.',
      'Thiên Đạo Đạo Bi', 'Trật Tự Thần Văn', 'Thiên Địa Pháp Điển'],
    [honDon, '#f3aa87', 'Một dòng nguyên khí cuộn trào, dần hóa biển Hỗn Độn.',
      'Hỗn Độn Tuyền', 'Bản Nguyên Khí Hải', 'Hỗn Độn Chi Hải'],
    [thoiKhong, '#99d5ec', 'Sau cánh cổng vỡ, năm tháng chảy thành sông.',
      'Không Gian Môn', 'Tuế Nguyệt Đài', 'Tuế Nguyệt Trường Hà'],
    [luanHoi, '#efb098', 'Qua cầu Vãng Sinh, một kiếp tàn lại mở một kiếp mới.',
      'Vãng Sinh Kiều', 'Sinh Tử Môn', 'Lục Đạo Luân Hồi'],
    [nhanQua, '#ffaaa2', 'Mỗi sợi chỉ đỏ nối một nhân xưa với một quả chưa thành.',
      'Nhân Quả Ti', 'Nhân Quả Thụ', 'Nhân Quả Thiên Võng'],
    [vanMenh, '#bdc4ff', 'Từ một mệnh tinh, vạn tinh tú dần hiện quỹ đạo.',
      'Mệnh Tinh', 'Thiên Cơ Đài', 'Túc Mệnh Tinh Hà'],
    [nguHanh, '#dfcf91', 'Năm mạch linh khí giao hòa, dựng núi mở sông.',
      'Ngũ Hành Linh Mạch', 'Ngũ Cực Sơn', 'Ngũ Hành Sơn Hà'],
    [sinhMenh, '#91debb', 'Một hạt đạo chủng bén rễ, gọi vạn linh về dưới tán cây.',
      'Sinh Mệnh Đạo Chủng', 'Sinh Cơ Linh Tuyền', 'Vạn Linh Cổ Mộc'],
    [huyDiet, '#ffab86', 'Lửa tịch diệt xé lòng đất, mở vực sâu giữa tro tàn.',
      'Tịch Diệt Chi Hỏa', 'Phá Diệt Liệt Cốc', 'Tịch Diệt Thâm Uyên'],
    [chanGia, '#dfbdf6', 'Mặt gương vừa lay, bóng lầu đã bước ra ngoài huyễn cảnh.',
      'Huyễn Kính', 'Chân Giả Chi Môn', 'Chân Giả Huyễn Cảnh'],
  ],
}

export default function PhapVuc({index, stage, field, current, onBack, error}) {
  const back = useRef(null)
  useLayoutEffect(()=>{
    back.current.closest('article').focus({preventScroll:true})
    back.current.scrollIntoView({block:'nearest',behavior:'instant'})
  },[])
  const [image, accent, description, ...titles] = landscapes[stage][index]
  const domain = domains[index]
  const {marks, rank, price, exp} = field
  const max = limits[index]
  const milestones = [...titles, domain+' Pháp Vực hoàn chỉnh']
  const threshold = step => Math.ceil(max * step / milestones.length)
  const next = milestones[rank]
  return (
    <article tabIndex={-1} className="pv" aria-labelledby="pv-name" style={{'--accent':accent, '--rank':rank, '--growth':marks/max}}
      onKeyDown={event=>{ if (event.key==='Escape') onBack() }}>
      <div className="pv-nav">
        <button ref={back} type="button" onClick={onBack}>← Quay lại Khư Thổ</button>
        <small>{stages[stage-1].name}</small>
      </div>
      <div className="pv-scene">
        <img src={image} alt="" />
        <div className="pv-reveal" aria-hidden="true">
          <img src={image} alt="" />
        </div>
        <div className="pv-title">
          <small>Pháp Vực</small>
          <h1 id="pv-name">{domain}</h1>
          <p>{description}</p>
        </div>
      </div>
      <div className="pv-record">
        <div className="pv-state">
          <h2>{ranks[rank]}</h2>
          <span><strong>{marks}</strong> / {max} Đạo Ngân</span>
        </div>
        <ol className="pv-path" aria-label="Thành quả Pháp Vực">
          {milestones.map((title,i)=>(
            <li key={title} data-open={i<rank} aria-current={i===rank?'step':undefined}>
              <span>{title}</span>
              <small>{i<rank?'Đã mở':i===rank?'Kế tiếp':'Chưa mở'} · {threshold(i+1)}</small>
            </li>
          ))}
        </ol>
        <div className="pv-more" aria-live="polite">
          {next && <p>Còn <b>{threshold(rank+1)-marks} Đạo Ngân</b> để mở {next}.</p>}
          {!next && <p>Đã mở đủ bốn thành quả của {domain}.</p>}
          <small>{current ? 'Đang tu luyện · '+current : 'Chưa chọn mục tiêu mới'}
            {next && current===domain && '　·　'+exp.toLocaleString('vi-VN')+' / '+price.toLocaleString('vi-VN')+' EXP'}
          </small>
          {error && <p role="alert">{error}</p>}
        </div>
      </div>
    </article>
  )
}
