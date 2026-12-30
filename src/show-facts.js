// 공식 제작사/공연장에서 고정 출생연도 기준을 명시한 식스만 별도 표시.
// https://nol.yanolja.com/ticket/products/26016751
export function admissionAge(show) {
  return show.id === 'PF302744' ? '14세 이상 (2026년 공연: 2013년생 포함 이전 출생자 / 2027년 공연: 2014년생 포함 이전 출생자)' : show.age;
}
