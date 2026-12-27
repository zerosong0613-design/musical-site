// 한 화면 넘게 내려가면 '맨 위로' 버튼을 보여 준다.
const button = document.getElementById('to-top');
if (button) {
  const update = () => { button.hidden = window.scrollY < window.innerHeight; };
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  button.addEventListener('click', () => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  });
  update();
}
