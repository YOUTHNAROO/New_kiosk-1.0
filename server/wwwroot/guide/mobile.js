'use strict';
function drawRoute() {
  const root = document.querySelector('#route');
  const title = document.querySelector('h1');
  root.replaceChildren();
  function add(parent, tag, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  }
  let route;
  try { route = window.NarooGuide.decode(location.hash); } catch { route = null; }
  if (!route) {
    title.textContent = '경로를 찾지 못했어요';
    add(root,'p','키오스크에서 길찾기를 시작한 뒤 QR 코드를 다시 스캔하세요.');
    return;
  }
  const { legs, room, to, kind } = route;
  title.textContent = to.id + ' · ' + room.name;
  const via = kind === 'stairs' ? '계단' : '엘리베이터';
  add(root,'p', legs[0].floor.id + ' 키오스크에서 출발' + (kind === 'accessible' ? ' · 계단 없는 경로' : ''));
  const tabs = add(root,'nav');
  const view = add(root,'section');
  view.setAttribute('aria-live','polite');
  const buttons = legs.map((leg,i) => {
    const b = add(tabs,'button',leg.floor.id + (legs.length > 1 ? (i ? ' 도착' : ' 출발') : ' 경로'));
    b.onclick = () => show(i);
    return b;
  });
  function show(i) {
    buttons.forEach((b,n) => b.setAttribute('aria-pressed',String(n === i)));
    const leg = legs[i], next = legs[i+1];
    view.replaceChildren();
    add(view,'h2',(i ? via : '키오스크') + ' → ' + leg.target.name);
    const map = add(view,'div');
    map.className = 'diagram';
    map.append(window.NarooGuide.diagram(leg));
    add(view,'small','빨간 점에서 출발해 파란 화살표를 따라가세요.');
    const zoom = add(view,'button','경로 확대');
    zoom.onclick = () => {
      const expanded = map.classList.toggle('expanded');
      zoom.textContent = expanded ? '전체 지도' : '경로 확대';
      const dot = map.querySelector('svg > circle:last-child');
      if (expanded) dot.scrollIntoView({ block:'nearest', inline:'center' });
    };
    if (next) {
      const nextButton = add(view,'button',via + '로 ' + next.floor.id + ' 이동 후 다음 경로 보기');
      nextButton.className = 'next';
      nextButton.onclick = () => { show(i+1); window.scrollTo(0,0); };
    } else if (route.tip) add(view,'p',route.tip);
  }
  show(0);
  add(root,'footer','시립마포청소년센터 · 출발 위치는 키오스크 기준입니다. 이동 중 변경 사항은 현장 안내를 확인하세요.');
}
window.addEventListener('hashchange',drawRoute);
drawRoute();
