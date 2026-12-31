// 예매처 공식 안내에서 공연별 고정 출생연도 기준을 확인한 경우만 명시한다.
const ages = {
  // https://nol.yanolja.com/ticket/products/26016751
  PF302744: '14세 이상 (2026년 공연: 2013년생 포함 이전 출생자 / 2027년 공연: 2014년생 포함 이전 출생자)',
  // https://nol.yanolja.com/ticket/products/26014511
  PF303673: '10세 이상 (2026년 공연: 2016년생 포함 이전 출생자 / 2027년 공연: 2017년생 포함 이전 출생자)',
  // https://ticket.clipservice.co.kr/Clipservice/CustomerCenter/Newsdetail?num=1122441
  PF302842: '8세 이상·초등학생 이상 (클립서비스 2027년 공연: 2020년생 포함 이전 출생자)',
  // https://nol.yanolja.com/ticket/products/26014509
  PF303043: '14세 이상 (미취학 아동·초등학생 관람 불가; 2026년 공연: 2013년생 포함 이전 출생자 / 2027년 공연: 2014년생 포함 이전 출생자)',
  // https://www.ticketlink.co.kr/help/notice/66759
  PF305499: '14세 이상 (2027년 공연: 2014년생 포함 이전 출생자)',
};
export function admissionAge(show) {
  return ages[show.id] ?? show.age;
}
