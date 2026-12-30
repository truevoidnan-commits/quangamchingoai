import {test} from 'node:test'
import assert from 'node:assert/strict'
import {formatChapterTitle as format} from '../src/lib/chapterHeader.js'

const cases = [
  ["Chương 1 - Khởi đầu","Chương 1: Khởi đầu"],
  ["Chương 1 – Khởi đầu","Chương 1: Khởi đầu"],
  ["Chương 1 — Khởi đầu","Chương 1: Khởi đầu"],
  ["Chương 1. Khởi đầu","Chương 1: Khởi đầu"],
  ["Chương 1 : Khởi đầu","Chương 1: Khởi đầu"],
  ["Chương 1：Khởi đầu","Chương 1: Khởi đầu"],
  ["Chương 1 Khởi đầu","Chương 1: Khởi đầu"],
  ["CHƯƠNG 1: Khởi đầu","Chương 1: Khởi đầu"],
  ["Chuong 1: Khởi đầu","Chương 1: Khởi đầu"],
  ["Đệ 1 chương Khởi đầu","Chương 1: Khởi đầu"],
  ["Thứ 1 chương: Khởi đầu","Chương 1: Khởi đầu"],
  ["Chương 0001: Khởi đầu","Chương 1: Khởi đầu"],
  ["[Chương 1] Khởi đầu","Chương 1: Khởi đầu"],
  ["【Chương 1】Khởi đầu","Chương 1: Khởi đầu"],
  ["Chapter 1: Beginning","Chương 1: Beginning"],
  ["Phiên ngoại 1 - Đại hôn","Phiên ngoại 1: Đại hôn"],
  ["Ngoại truyện 2: Trở về","Phiên ngoại 2: Trở về"],
  ["Extra 3: Wedding","Phiên ngoại 3: Wedding"],
  ["Side Story 4: Return","Phiên ngoại 4: Return"],
  ["Chương 1","Chương 1"],
  ["Chương 1:","Chương 1"],
  ["Chương 1 -","Chương 1"],
  ["Chương 3611. -","Chương 3611"],
  ["Chương 1.1 - Gặp gỡ","Chương 1.1: Gặp gỡ"],
  ["Chương 1-2 - Tiếp diễn","Chương 1-2: Tiếp diễn"],
  ["Chương 100 (1) - Khởi đầu","Chương 100 (1): Khởi đầu"],
  ["Chương 100 (2): Tiếp diễn","Chương 100 (2): Tiếp diễn"],
  ["Chương 100: Khởi đầu (Thượng)","Chương 100: Khởi đầu (Thượng)"],
  ["Chương 100: Khởi đầu (Hạ)","Chương 100: Khởi đầu (Hạ)"],
  ["Phiên ngoại - Đại hôn","Phiên ngoại: Đại hôn"],
  ["Ngoại truyện: Trở về","Phiên ngoại: Trở về"],
  ["Phiên ngoại","Phiên ngoại"],
  ["Chương 100 - Ta là ai? - Phần kết","Chương 100: Ta là ai? - Phần kết"],
  ["Chương 101: Hệ thống: Nhiệm vụ mới!","Chương 101: Hệ thống: Nhiệm vụ mới!"],
  ["Chương 100: Phiên ngoại của cuộc đời hắn","Chương 100: Phiên ngoại của cuộc đời hắn"],
  ['Chương 1.10 — Tiếp','Chương 1.10: Tiếp'],
  ['Chương 100: Chương 100: Khởi đầu','Chương 100: Khởi đầu'],
  ['Chương 2329 · Chương 2329: Mở','Chương 2329: Mở'],
  ['Chương 1: Chương 2: Vẫn giữ','Chương 1: Chương 2: Vẫn giữ'],
  ['Tựa không số','Tựa không số'],
  ['\ufeff   CHƯƠNG   001  ：  aBC'.normalize('NFD'),'Chương 1: aBC'],
  ['第十二章 开始','Chương 12: 开始'],
  ['Chương 9 - '+ 'aBC'.repeat(100),'Chương 9: '+ 'aBC'.repeat(100)]
]
for (const [raw,expected] of cases) test(raw.slice(0,65),()=>{
  assert.equal(format(raw),expected)
  assert.equal(format(format(raw)),expected)
})
